import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import ExcelJS from 'exceljs';
import Fatura from '../models/fatura.model.js';
import Empresa from '../models/empresas.model.js';
import RelatorioAssinado from '../models/relatorio-assinado.model.js';
import { CATALOGO_PLANOS } from './billing.service.js';
import { assinarRelatorio, gerarCodigoVerificacao, sha256Hex } from './assinatura.service.js';
import { env } from '../config/env.js';
import { arredondar } from '../utils/co2.js';
import { httpError } from '../utils/errors.js';

const MESES_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const COR_PLANO = { Starter: '#0284c7', Pro: '#059669', Enterprise: '#0f172a' };
const COR_CICLO = { MENSAL: '#d97706', ANUAL: '#059669' };

const formatarMoeda = (v) => `R$ ${Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatarCurto = (v) => {
    const n = Number(v || 0);
    if (n >= 1000) return `R$ ${(n / 1000).toFixed(1).replace('.', ',')}k`;
    return `R$ ${Math.round(n).toLocaleString('pt-BR')}`;
};
const formatarDataCurta = (d) => {
    const dt = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(dt.getTime())) return '—';
    return dt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
};

/**
 * Desenha uma fatia de gráfico de rosca (donut) vetorial nativa no PDFKit
 * usando polígono suave de alta resolução para renderização nítida em qualquer leitor PDF.
 */
function desenharFatiaDonut(doc, cx, cy, rExt, rInt, angInicio, angFim, cor) {
    const delta = angFim - angInicio;
    if (delta <= 0.001) return;
    const passos = Math.max(12, Math.ceil((delta / (Math.PI * 2)) * 96));

    doc.save();
    doc.moveTo(cx + Math.cos(angInicio) * rExt, cy + Math.sin(angInicio) * rExt);
    for (let i = 1; i <= passos; i++) {
        const a = angInicio + (delta * i) / passos;
        doc.lineTo(cx + Math.cos(a) * rExt, cy + Math.sin(a) * rExt);
    }
    for (let i = passos; i >= 0; i--) {
        const a = angInicio + (delta * i) / passos;
        doc.lineTo(cx + Math.cos(a) * rInt, cy + Math.sin(a) * rInt);
    }
    doc.closePath().fill(cor);
    doc.restore();
}

function desenharDonutComLegenda(doc, { x, y, largura, titulo, subtitulo, itens, totalReais }) {
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5).text(titulo, x, y, { width: largura });
    doc.fillColor('#64748b').font('Helvetica').fontSize(7.5).text(subtitulo, x, y + 12, { width: largura });

    const cx = x + 39;
    const cy = y + 66;
    const rExt = 34;
    const rInt = 22;

    // Anel base neutro
    desenharFatiaDonut(doc, cx, cy, rExt, rInt, 0, Math.PI * 2, '#f1f5f9');

    const soma = itens.reduce((s, it) => s + (Number(it.valorReais) || 0), 0);
    if (soma > 0) {
        let ang = -Math.PI / 2;
        for (const it of itens) {
            const val = Number(it.valorReais) || 0;
            if (val <= 0) continue;
            const frac = val / soma;
            const proximo = ang + frac * Math.PI * 2;
            desenharFatiaDonut(doc, cx, cy, rExt, rInt, ang, proximo, it.cor);
            ang = proximo;
        }
    }

    // Texto central
    doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(6)
        .text('TOTAL', cx - 22, cy - 8, { width: 44, align: 'center' });
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8)
        .text(formatarCurto(totalReais), cx - 24, cy + 1, { width: 48, align: 'center' });

    // Legenda tabular à direita
    const lx = x + 84;
    const lw = largura - 84;
    let ly = y + 36;
    for (const it of itens) {
        doc.rect(lx, ly + 2.5, 6, 6).fill(it.cor);
        doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8)
            .text(`${it.rotulo} (${it.quantidade})`, lx + 10, ly, { width: lw * 0.50, ellipsis: true });
        doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8)
            .text(formatarMoeda(it.valorReais), lx + lw * 0.48, ly, { width: lw * 0.36, align: 'right' });
        doc.fillColor('#64748b').font('Helvetica').fontSize(7.5)
            .text(`${it.percentual}%`, lx + lw * 0.85, ly + 0.5, { width: lw * 0.15, align: 'right' });

        doc.moveTo(lx, ly + 14).lineTo(x + largura, ly + 14).lineWidth(0.4).strokeColor('#e2e8f0').stroke();
        ly += 19;
    }
}

function desenharGraficoEvolucao(doc, { x, y, largura, evolucao }) {
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5)
        .text('Evolução Mensal (Últimos 6 Meses)', x, y);
    doc.fillColor('#64748b').font('Helvetica').fontSize(7.5)
        .text('Composição mensal de receita liquidada (Anual + Mensal) com curva de tendência', x, y + 12);

    // Legenda à direita
    const legY = y + 3;
    doc.rect(x + largura - 148, legY + 1, 7, 7).fill(COR_CICLO.ANUAL);
    doc.fillColor('#334155').font('Helvetica-Bold').fontSize(7.5).text('Anual', x + largura - 138, legY);
    doc.rect(x + largura - 104, legY + 1, 7, 7).fill(COR_CICLO.MENSAL);
    doc.text('Mensal', x + largura - 94, legY);
    doc.moveTo(x + largura - 54, legY + 4.5).lineTo(x + largura - 42, legY + 4.5).lineWidth(1.5).strokeColor('#0f172a').stroke();
    doc.text('Tendência', x + largura - 38, legY);

    const chartX = x + 46;
    const chartW = largura - 52;
    const chartTop = y + 36;
    const chartBase = y + 132;
    const chartH = chartBase - chartTop;

    const maior = Math.max(100, ...evolucao.map((m) => m.totalReais));
    const escala = Math.ceil(maior / 4000) * 4000 || Math.ceil(maior / 100) * 100;

    // Grade horizontal + eixo Y
    for (let i = 0; i <= 4; i++) {
        const val = (escala * i) / 4;
        const gy = chartBase - (i / 4) * chartH;
        doc.save();
        if (i > 0) doc.dash(2, { space: 2 });
        doc.moveTo(chartX, gy).lineTo(chartX + chartW, gy).lineWidth(i === 0 ? 0.8 : 0.5).strokeColor(i === 0 ? '#94a3b8' : '#e2e8f0').stroke();
        doc.restore();
        doc.fillColor('#64748b').font('Helvetica').fontSize(7)
            .text(val === 0 ? 'R$ 0' : formatarCurto(val), x, gy - 3.5, { width: 40, align: 'right' });
    }

    const n = Math.max(1, evolucao.length);
    const passo = chartW / n;
    const barW = Math.min(34, passo * 0.48);
    const pontos = [];

    evolucao.forEach((m, idx) => {
        const cx = chartX + passo * idx + passo / 2;
        const bx = cx - barW / 2;
        const hAnual = (m.anualReais / escala) * chartH;
        const hMensal = (m.mensalReais / escala) * chartH;
        const yAnual = chartBase - hAnual;
        const yMensal = yAnual - hMensal;

        if (hAnual > 0.5) doc.rect(bx, yAnual, barW, hAnual).fill(COR_CICLO.ANUAL);
        if (hMensal > 0.5) doc.rect(bx, yMensal, barW, hMensal).fill(COR_CICLO.MENSAL);

        pontos.push({ cx, cy: yMensal, total: m.totalReais });

        // Rótulo do mês abaixo da barra
        doc.fillColor('#475569').font('Helvetica-Bold').fontSize(7.5)
            .text(m.rotulo, cx - 22, chartBase + 6, { width: 44, align: 'center' });
    });

    // Curva de tendência
    if (pontos.length >= 2) {
        doc.save();
        doc.moveTo(pontos[0].cx, pontos[0].cy);
        for (let i = 1; i < pontos.length; i++) doc.lineTo(pontos[i].cx, pontos[i].cy);
        doc.lineWidth(1.5).strokeColor('#0f172a').stroke();
        doc.restore();
    }

    // Marcadores e rótulos de valor (com pequeno fundo branco para nunca cruzar a linha de tendência)
    for (const p of pontos) {
        doc.circle(p.cx, p.cy, 3).fillAndStroke('#059669', '#ffffff');
        const rotuloVal = formatarCurto(p.total);
        doc.rect(p.cx - 21, p.cy - 16, 42, 10).fill('#ffffff');
        doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(7)
            .text(rotuloVal, p.cx - 26, p.cy - 14.5, { width: 52, align: 'center', lineBreak: false });
    }
}

const periodoDeData = (d) => {
    const dt = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(dt.getTime())) return '';
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
};

const rotuloPeriodo = (ym) => {
    const [ano, mes] = ym.split('-').map(Number);
    return `${MESES_PT[(mes || 1) - 1]}/${String(ano).slice(-2)}`;
};

const listarUltimosMeses = (ymBase, qtd = 6) => {
    const [ano, mes] = ymBase.split('-').map(Number);
    const lista = [];
    for (let i = qtd - 1; i >= 0; i--) {
        const dt = new Date(Date.UTC(ano, (mes - 1) - i, 1));
        lista.push(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`);
    }
    return lista;
};

export function agregarFaturamento({ mes, faturas = [], empresas = [] }) {
    const mesesEvolucao = listarUltimosMeses(mes, 6);
    const mesAnterior = mesesEvolucao[mesesEvolucao.length - 2];

    const evolucaoMapa = new Map(mesesEvolucao.map((p) => [p, {
        periodo: p,
        rotulo: rotuloPeriodo(p),
        totalReais: 0,
        mensalReais: 0,
        anualReais: 0,
        faturasPagas: 0,
    }]));

    const faturasMes = [];
    let faturamentoMesReais = 0;
    let faturamentoMesAnteriorReais = 0;
    let faturasPagas = 0;
    let faturasPendentes = 0;
    let valorPendenteReais = 0;

    const mapaPlano = new Map(['Starter', 'Pro', 'Enterprise'].map((p) => [p, { plano: p, valorReais: 0, quantidade: 0, cor: COR_PLANO[p] }]));
    const mapaCiclo = new Map([
        ['MENSAL', { ciclo: 'MENSAL', rotulo: 'Mensal', valorReais: 0, quantidade: 0, cor: COR_CICLO.MENSAL }],
        ['ANUAL', { ciclo: 'ANUAL', rotulo: 'Anual (Fidelidade)', valorReais: 0, quantidade: 0, cor: COR_CICLO.ANUAL }],
    ]);

    for (const f of faturas) {
        const dataRef = f.status === 'PAGA' && f.pagaEm ? f.pagaEm : f.createdAt;
        const per = periodoDeData(dataRef);
        const valor = Number(f.valorReais) || 0;

        if (f.status === 'PAGA') {
            const bucket = evolucaoMapa.get(per);
            if (bucket) {
                bucket.totalReais = arredondar(bucket.totalReais + valor, 2);
                if (f.ciclo === 'ANUAL') bucket.anualReais = arredondar(bucket.anualReais + valor, 2);
                else bucket.mensalReais = arredondar(bucket.mensalReais + valor, 2);
                bucket.faturasPagas++;
            }
            if (per === mesAnterior) faturamentoMesAnteriorReais = arredondar(faturamentoMesAnteriorReais + valor, 2);
        }

        if (per === mes) {
            faturasMes.push({
                id: String(f._id ?? f.id),
                empresaNome: f.empresa?.nomeFantasia ?? f.empresaNome ?? 'Empresa',
                plano: f.plano,
                ciclo: f.ciclo,
                formaPagamento: f.formaPagamento,
                provedor: f.provedor,
                valorReais: arredondar(valor, 2),
                status: f.status,
                pagaEm: f.pagaEm ?? null,
                createdAt: f.createdAt,
            });

            if (f.status === 'PAGA') {
                faturamentoMesReais = arredondar(faturamentoMesReais + valor, 2);
                faturasPagas++;
                const pBucket = mapaPlano.get(f.plano);
                if (pBucket) {
                    pBucket.valorReais = arredondar(pBucket.valorReais + valor, 2);
                    pBucket.quantidade++;
                }
                const cBucket = mapaCiclo.get(f.ciclo === 'ANUAL' ? 'ANUAL' : 'MENSAL');
                if (cBucket) {
                    cBucket.valorReais = arredondar(cBucket.valorReais + valor, 2);
                    cBucket.quantidade++;
                }
            } else if (f.status === 'PENDENTE' || f.status === 'VENCIDA') {
                faturasPendentes++;
                valorPendenteReais = arredondar(valorPendenteReais + valor, 2);
            }
        }
    }

    const totalBase = faturamentoMesReais > 0 ? faturamentoMesReais : 1;
    const porPlano = [...mapaPlano.values()].map((p) => ({
        ...p,
        percentual: faturamentoMesReais > 0 ? arredondar((p.valorReais / totalBase) * 100, 1) : 0,
    }));
    const porFidelidade = [...mapaCiclo.values()].map((c) => ({
        ...c,
        percentual: faturamentoMesReais > 0 ? arredondar((c.valorReais / totalBase) * 100, 1) : 0,
    }));

    // MRR estimado a partir das empresas ativas pagantes
    const planosPorId = new Map(CATALOGO_PLANOS.map((p) => [p.id, p]));
    let mrrEstimadoReais = 0;
    let empresasPagantes = 0;
    let empresasGratuitas = 0;
    for (const e of empresas) {
        if (e.plano === 'Gratuito' || e.status === 'TRIAL') {
            empresasGratuitas++;
            continue;
        }
        if (e.status === 'ATIVA') {
            empresasPagantes++;
            const spec = planosPorId.get(e.plano);
            if (spec) {
                mrrEstimadoReais += e.billing?.ciclo === 'ANUAL' ? spec.precoAnualMensal : spec.precoMensal;
            }
        }
    }

    const variacaoMesAnteriorPct = faturamentoMesAnteriorReais > 0
        ? arredondar(((faturamentoMesReais - faturamentoMesAnteriorReais) / faturamentoMesAnteriorReais) * 100, 1)
        : (faturamentoMesReais > 0 ? 100 : 0);

    return {
        mes,
        rotuloMes: rotuloPeriodo(mes),
        kpis: {
            faturamentoMesReais,
            faturamentoMesAnteriorReais,
            variacaoMesAnteriorPct,
            mrrEstimadoReais: arredondar(mrrEstimadoReais, 2),
            ticketMedioReais: faturasPagas > 0 ? arredondar(faturamentoMesReais / faturasPagas, 2) : 0,
            faturasPagas,
            faturasPendentes,
            valorPendenteReais,
            empresasPagantes,
            empresasGratuitas,
        },
        porPlano,
        porFidelidade,
        evolucaoMensal: [...evolucaoMapa.values()],
        faturasMes: faturasMes.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    };
}

class AdminFaturamentoService {
    static validarMes(mesBruto) {
        const mes = String(mesBruto || new Date().toISOString().slice(0, 7)).trim();
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
            throw httpError(400, 'Mês inválido. Use o formato YYYY-MM (ex.: 2026-12).');
        }
        return mes;
    }

    static async obterRelatorio(mesBruto) {
        const mes = this.validarMes(mesBruto);
        const [faturas, empresas] = await Promise.all([
            Fatura.find().populate('empresa', 'nomeFantasia plano status').lean(),
            Empresa.find().select('plano status billing').lean(),
        ]);
        return agregarFaturamento({ mes, faturas, empresas });
    }

    static async gerarPdf(mesBruto, usuarioOuNome = 'Admin Opten Solution', baseUrl = '') {
        const rel = await this.obterRelatorio(mesBruto);
        const emitidoPorNome = typeof usuarioOuNome === 'string'
            ? usuarioOuNome
            : (usuarioOuNome?.nome ?? 'Admin Opten Solution');
        const emitidoPorId = typeof usuarioOuNome === 'object' ? (usuarioOuNome?.id ?? null) : null;

        // Assinatura criptográfica Ed25519 + SHA-256 + QR Code de verificação pública
        const emitidoEm = new Date();
        const codigo = gerarCodigoVerificacao();
        const origem = env.publicAppUrl || baseUrl || `http://localhost:${env.port}`;
        const urlValidacao = `${origem}/validar/${codigo}`;
        const resumoPublico = {
            competencia: rel.mes,
            faturamentoMesReais: rel.kpis.faturamentoMesReais,
            mrrEstimadoReais: rel.kpis.mrrEstimadoReais,
            faturasPagas: rel.kpis.faturasPagas,
        };
        const hashSha256 = sha256Hex({
            codigo,
            tipo: 'FATURAMENTO',
            competencia: rel.mes,
            emitidoEm: emitidoEm.toISOString(),
            kpis: rel.kpis,
            porPlano: rel.porPlano,
            porFidelidade: rel.porFidelidade,
        });
        const { assinaturaEd25519, chavePublicaFingerprint } = assinarRelatorio({
            codigo,
            empresaId: null,
            tipo: 'FATURAMENTO',
            hashSha256,
            emitidoEm,
        });

        await RelatorioAssinado.create({
            codigo,
            empresa: null,
            empresaNome: 'Opten Solution',
            empresaCnpj: null,
            tipo: 'FATURAMENTO',
            formato: 'PDF',
            titulo: `Demonstrativo Mensal de Faturamento — ${rel.rotuloMes.toUpperCase()}`,
            emitidoPor: emitidoPorId,
            emitidoPorNome,
            hashSha256,
            assinaturaEd25519,
            chavePublicaFingerprint,
            resumoPublico,
            emitidoEm,
        });

        const qrBuffer = await QRCode.toBuffer(urlValidacao, {
            type: 'png',
            margin: 1,
            width: 180,
            color: { dark: '#0f172a', light: '#ffffff' },
        });

        const pdfBuffer = await new Promise((resolve, reject) => {
            const doc = new PDFDocument({
                size: 'A4',
                margins: { top: 42, bottom: 20, left: 42, right: 42 },
                bufferPages: true,
            });
            const chunks = [];
            doc.on('data', (c) => chunks.push(c));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', reject);

            const M = 42;
            const W = doc.page.width - M * 2; // 511.28pt

            // 1. Filete superior Editorial Esmeralda
            doc.rect(0, 0, doc.page.width, 4).fill('#047857');

            // 2. Cabeçalho Editorial Financeiro
            doc.rect(M, 20, 7, 7).fill('#047857');
            doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8.5)
                .text('OPT.EN SOLUTION', M + 12, 20, { characterSpacing: 1.4 });
            doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(16)
                .text('Demonstrativo Mensal de Faturamento', M, 33);
            doc.fillColor('#64748b').font('Helvetica').fontSize(8.5)
                .text('Consolidação de receita SaaS por plano, fidelidade e evolução semestral', M, 53);

            // Metadados à direita
            doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8.5)
                .text(`Competência: ${rel.rotuloMes.toUpperCase()}`, M + W - 165, 22, { width: 165, align: 'right' });
            doc.fillColor('#475569').font('Helvetica').fontSize(8)
                .text(`Emissão: ${formatarDataCurta(emitidoEm)}`, M + W - 165, 35, { width: 165, align: 'right' });
            doc.fillColor('#64748b').font('Courier').fontSize(7.5)
                .text(`Ref: ${codigo}`, M + W - 165, 48, { width: 165, align: 'right' });

            doc.moveTo(M, 70).lineTo(M + W, 70).lineWidth(0.75).strokeColor('#cbd5e1').stroke();

            // 3. Faixa de 4 KPIs Executivos (divisórias verticais limpas, sem caixas pesadas)
            const kpiY = 80;
            const colW = W / 4;
            const varSinal = rel.kpis.variacaoMesAnteriorPct >= 0 ? '+' : '';
            const kpis = [
                {
                    rotulo: 'RECEITA LIQUIDADA',
                    valor: formatarMoeda(rel.kpis.faturamentoMesReais),
                    sub: `${varSinal}${rel.kpis.variacaoMesAnteriorPct}% vs mês ant. · ${rel.kpis.faturasPagas} pagas`,
                    corValor: '#0f172a',
                    corSub: rel.kpis.variacaoMesAnteriorPct >= 0 ? '#047857' : '#dc2626',
                },
                {
                    rotulo: 'MRR RECORRENTE',
                    valor: formatarMoeda(rel.kpis.mrrEstimadoReais),
                    sub: `${rel.kpis.empresasPagantes} pagante(s) · ${rel.kpis.empresasGratuitas} gratuita(s)`,
                    corValor: '#0f172a',
                    corSub: '#64748b',
                },
                {
                    rotulo: 'TICKET MÉDIO',
                    valor: formatarMoeda(rel.kpis.ticketMedioReais),
                    sub: 'Média por cobrança paga',
                    corValor: '#0f172a',
                    corSub: '#64748b',
                },
                {
                    rotulo: 'EM ABERTO',
                    valor: formatarMoeda(rel.kpis.valorPendenteReais),
                    sub: `${rel.kpis.faturasPendentes} fatura(s) pendente(s)`,
                    corValor: rel.kpis.valorPendenteReais > 0 ? '#b45309' : '#0f172a',
                    corSub: '#64748b',
                },
            ];

            kpis.forEach((k, idx) => {
                const kx = M + idx * colW + (idx > 0 ? 10 : 0);
                const kw = colW - (idx > 0 ? 10 : 6);
                if (idx > 0) {
                    doc.moveTo(M + idx * colW, kpiY + 2).lineTo(M + idx * colW, kpiY + 46)
                        .lineWidth(0.6).strokeColor('#e2e8f0').stroke();
                }
                doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(7).text(k.rotulo, kx, kpiY, { width: kw, characterSpacing: 0.4 });
                doc.fillColor(k.corValor).font('Helvetica-Bold').fontSize(12.5).text(k.valor, kx, kpiY + 13, { width: kw });
                doc.fillColor(k.corSub).font('Helvetica').fontSize(7.2).text(k.sub, kx, kpiY + 32, { width: kw });
            });

            doc.moveTo(M, 134).lineTo(M + W, 134).lineWidth(0.75).strokeColor('#e2e8f0').stroke();

            // 4. Dois Gráficos de Rosca Vetoriais Lado a Lado
            const donutY = 146;
            const halfW = (W - 22) / 2;
            desenharDonutComLegenda(doc, {
                x: M,
                y: donutY,
                largura: halfW,
                titulo: 'Receita por Tipo de Plano',
                subtitulo: 'Distribuição entre Starter, Pro e Enterprise',
                itens: rel.porPlano.map((p) => ({
                    rotulo: p.plano,
                    quantidade: p.quantidade,
                    valorReais: p.valorReais,
                    percentual: p.percentual,
                    cor: p.cor,
                })),
                totalReais: rel.kpis.faturamentoMesReais,
            });
            desenharDonutComLegenda(doc, {
                x: M + halfW + 22,
                y: donutY,
                largura: halfW,
                titulo: 'Receita por Tipo de Fidelidade',
                subtitulo: 'Comparativo Mensal × Anual',
                itens: rel.porFidelidade.map((c) => ({
                    rotulo: c.ciclo === 'ANUAL' ? 'Anual' : 'Mensal',
                    quantidade: c.quantidade,
                    valorReais: c.valorReais,
                    percentual: c.percentual,
                    cor: c.cor,
                })),
                totalReais: rel.kpis.faturamentoMesReais,
            });

            doc.moveTo(M, 260).lineTo(M + W, 260).lineWidth(0.75).strokeColor('#e2e8f0').stroke();

            // 5. Gráfico Vetorial de Evolução Mensal (Últimos 6 Meses)
            desenharGraficoEvolucao(doc, {
                x: M,
                y: 270,
                largura: W,
                evolucao: rel.evolucaoMensal,
            });

            doc.moveTo(M, 424).lineTo(M + W, 424).lineWidth(0.75).strokeColor('#e2e8f0').stroke();

            // 6. Tabela Contábil Limpa de Faturas da Competência
            let y = 434;
            doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5)
                .text(`Detalhamento das Cobranças (${rel.rotuloMes})`, M, y);
            doc.fillColor('#64748b').font('Helvetica').fontSize(7.5)
                .text(`${rel.faturasMes.length} registro(s)`, M + W - 80, y + 1, { width: 80, align: 'right' });

            const desenharCabecalhoTabela = (ty) => {
                doc.fillColor('#475569').font('Helvetica-Bold').fontSize(7);
                doc.text('EMPRESA', M, ty, { width: 155 });
                doc.text('PLANO', M + 158, ty, { width: 58 });
                doc.text('FIDELIDADE', M + 218, ty, { width: 56 });
                doc.text('MEIO', M + 276, ty, { width: 50 });
                doc.text('DATA', M + 328, ty, { width: 52 });
                doc.text('STATUS', M + 382, ty, { width: 50 });
                doc.text('VALOR (R$)', M + 433, ty, { width: 78, align: 'right' });
                doc.moveTo(M, ty + 11).lineTo(M + W, ty + 11).lineWidth(1.1).strokeColor('#0f172a').stroke();
                return ty + 16;
            };

            y = desenharCabecalhoTabela(y + 18);

            const limitePagina = 700;
            rel.faturasMes.forEach((f, idx) => {
                if (y > limitePagina) {
                    doc.addPage();
                    doc.rect(0, 0, doc.page.width, 4).fill('#047857');
                    y = desenharCabecalhoTabela(32);
                }
                if (idx % 2 === 1) {
                    doc.rect(M, y - 3, W, 16).fill('#f8fafc');
                }
                const statusCor = f.status === 'PAGA' ? '#047857' : (f.status === 'PENDENTE' ? '#b45309' : '#dc2626');
                doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(7.8)
                    .text(String(f.empresaNome).slice(0, 30), M, y, { width: 155, ellipsis: true });
                doc.fillColor('#334155').font('Helvetica').fontSize(7.8)
                    .text(f.plano, M + 158, y, { width: 58 });
                doc.text(f.ciclo === 'ANUAL' ? 'Anual' : 'Mensal', M + 218, y, { width: 56 });
                doc.fillColor('#64748b').text(f.formaPagamento || '—', M + 276, y, { width: 50 });
                doc.text(formatarDataCurta(f.pagaEm || f.createdAt), M + 328, y, { width: 52 });
                doc.fillColor(statusCor).font('Helvetica-Bold').text(f.status, M + 382, y, { width: 50 });
                doc.fillColor('#0f172a').font('Helvetica-Bold')
                    .text(Number(f.valorReais || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), M + 433, y, { width: 78, align: 'right' });

                doc.moveTo(M, y + 13).lineTo(M + W, y + 13).lineWidth(0.35).strokeColor('#e2e8f0').stroke();
                y += 16;
            });

            if (rel.faturasMes.length === 0) {
                doc.fillColor('#64748b').font('Helvetica').fontSize(8)
                    .text('Nenhuma fatura registrada nesta competência.', M, y + 4, { width: W, align: 'center' });
                y += 22;
            }

            // Totalizador contábil da tabela
            doc.moveTo(M, y + 2).lineTo(M + W, y + 2).lineWidth(1.1).strokeColor('#0f172a').stroke();
            doc.fillColor('#475569').font('Helvetica-Bold').fontSize(7.5)
                .text('TOTAL LIQUIDADO NO MÊS', M, y + 8, { width: 425, align: 'right' });
            doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9)
                .text(formatarMoeda(rel.kpis.faturamentoMesReais), M + 433, y + 7, { width: 78, align: 'right' });

            // 7. Bloco de Certificação Digital + QR Code no rodapé da última página
            if (y > 690) {
                doc.addPage();
                doc.rect(0, 0, doc.page.width, 4).fill('#047857');
            }
            const certY = 720;
            doc.roundedRect(M, certY, W, 68, 5).fillAndStroke('#f8fafc', '#cbd5e1');
            doc.image(qrBuffer, M + 7, certY + 6, { width: 56, height: 56 });

            const tx = M + 72;
            const tw = W - 82;
            doc.fillColor('#047857').font('Helvetica-Bold').fontSize(7)
                .text('CERTIFICAÇÃO E ASSINATURA DIGITAL · OPT.EN SOLUTION', tx, certY + 8, { width: tw, characterSpacing: 0.5 });
            doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8)
                .text(`Código: ${codigo}   ·   Algoritmo: Ed25519 + SHA-256   ·   Chave: ${chavePublicaFingerprint}`, tx, certY + 20, { width: tw });
            doc.fillColor('#475569').font('Courier').fontSize(6.8)
                .text(`SHA-256: ${hashSha256}`, tx, certY + 34, { width: tw, ellipsis: true });
            doc.fillColor('#64748b').font('Helvetica').fontSize(7)
                .text(`Escaneie o QR Code ou acesse ${urlValidacao} para verificar a autenticidade deste demonstrativo.`, tx, certY + 48, { width: tw });

            // Numeração de páginas e rodapé editorial em todas as páginas
            const faixa = doc.bufferedPageRange();
            for (let i = 0; i < faixa.count; i++) {
                doc.switchToPage(i);
                doc.moveTo(M, 800).lineTo(M + W, 800).lineWidth(0.5).strokeColor('#e2e8f0').stroke();
                doc.fillColor('#64748b').font('Helvetica').fontSize(7)
                    .text(`Opt.en Solution · Demonstrativo Gerencial Confidencial · Emitido por ${emitidoPorNome}`, M, 806, { width: W - 80, lineBreak: false });
                doc.text(`Página ${i + 1} de ${faixa.count}`, M + W - 75, 806, { width: 75, align: 'right', lineBreak: false });
            }

            doc.end();
        });

        return { pdfBuffer, nomeArquivo: `opten-faturamento-${rel.mes}-${codigo.toLowerCase()}.pdf`, relatorio: rel, codigo };
    }

    static async gerarPlanilha(mesBruto, emitidoPorNome = 'Admin Opten Solution') {
        const rel = await this.obterRelatorio(mesBruto);
        const wb = new ExcelJS.Workbook();
        wb.creator = emitidoPorNome;
        wb.created = new Date();

        const estilizarCabecalho = (row) => {
            row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
            row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } };
        };

        // Aba 1: Resumo & Quebras
        const s1 = wb.addWorksheet('Resumo & Quebras');
        s1.columns = [{ width: 32 }, { width: 18 }, { width: 18 }, { width: 16 }];
        s1.addRow(['Opten Solution — Relatório de Faturamento', rel.mes]).font = { bold: true, size: 13 };
        s1.addRow([]);
        estilizarCabecalho(s1.addRow(['Indicador', 'Valor', 'Detalhe', '']));
        s1.addRow(['Faturamento do Mês (Pagas)', rel.kpis.faturamentoMesReais, `${rel.kpis.faturasPagas} faturas pagas`]);
        s1.addRow(['MRR Estimado (Ativas)', rel.kpis.mrrEstimadoReais, `${rel.kpis.empresasPagantes} empresas pagantes`]);
        s1.addRow(['Ticket Médio', rel.kpis.ticketMedioReais, `Variação vs mês anterior: ${rel.kpis.variacaoMesAnteriorPct}%`]);
        s1.addRow(['Pendente / Em Aberto', rel.kpis.valorPendenteReais, `${rel.kpis.faturasPendentes} cobranças`]);
        s1.addRow(['Empresas Gratuitas / Trial', rel.kpis.empresasGratuitas, 'Base freemium']);
        s1.addRow([]);

        estilizarCabecalho(s1.addRow(['Distribuição por Plano', 'Faturas Pagas', 'Valor (R$)', '%']));
        for (const p of rel.porPlano) s1.addRow([p.plano, p.quantidade, p.valorReais, `${p.percentual}%`]);
        s1.addRow([]);

        estilizarCabecalho(s1.addRow(['Distribuição por Fidelidade', 'Faturas Pagas', 'Valor (R$)', '%']));
        for (const c of rel.porFidelidade) s1.addRow([c.rotulo, c.quantidade, c.valorReais, `${c.percentual}%`]);

        // Aba 2: Evolução Mensal
        const s2 = wb.addWorksheet('Evolução Mensal');
        s2.columns = [{ width: 16 }, { width: 14 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 14 }];
        estilizarCabecalho(s2.addRow(['Período', 'Mês', 'Mensal (R$)', 'Anual (R$)', 'Total (R$)', 'Faturas Pagas']));
        for (const m of rel.evolucaoMensal) {
            s2.addRow([m.periodo, m.rotulo, m.mensalReais, m.anualReais, m.totalReais, m.faturasPagas]);
        }

        // Aba 3: Faturas do Mês
        const s3 = wb.addWorksheet('Faturas do Mês');
        s3.columns = [{ width: 28 }, { width: 14 }, { width: 12 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 18 }];
        estilizarCabecalho(s3.addRow(['Empresa', 'Plano', 'Fidelidade', 'Forma Pagto', 'Provedor', 'Status', 'Valor (R$)']));
        for (const f of rel.faturasMes) {
            s3.addRow([f.empresaNome, f.plano, f.ciclo, f.formaPagamento, f.provedor, f.status, f.valorReais]);
        }

        const xlsxBuffer = Buffer.from(await wb.xlsx.writeBuffer());
        return { xlsxBuffer, nomeArquivo: `opten-faturamento-${rel.mes}.xlsx`, relatorio: rel };
    }
}

export default AdminFaturamentoService;
