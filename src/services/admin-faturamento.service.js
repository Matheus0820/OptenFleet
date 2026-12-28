import crypto from 'crypto';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import Fatura from '../models/fatura.model.js';
import Empresa from '../models/empresas.model.js';
import { CATALOGO_PLANOS } from './billing.service.js';
import { arredondar } from '../utils/co2.js';
import { httpError } from '../utils/errors.js';

const MESES_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const COR_PLANO = { Starter: '#3b82f6', Pro: '#10b981', Enterprise: '#8b5cf6' };
const COR_CICLO = { MENSAL: '#f59e0b', ANUAL: '#059669' };

const formatarMoeda = (v) => `R$ ${Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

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

    static async gerarPdf(mesBruto, emitidoPorNome = 'Admin Opten Solution') {
        const rel = await this.obterRelatorio(mesBruto);
        const hash = crypto.createHash('sha256').update(JSON.stringify(rel)).digest('hex');

        const pdfBuffer = await new Promise((resolve, reject) => {
            const doc = new PDFDocument({ size: 'A4', margin: 40 });
            const chunks = [];
            doc.on('data', (c) => chunks.push(c));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', reject);

            // Cabeçalho corporativo Opten Solution
            doc.rect(0, 0, doc.page.width, 84).fill('#065f46');
            doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(18).text('Opten Solution — Relatório de Faturamento', 40, 22);
            doc.font('Helvetica').fontSize(10).fillColor('#d1fae5')
                .text(`Competência: ${rel.mes} (${rel.rotuloMes})  ·  Emitido por: ${emitidoPorNome}  ·  ${new Date().toLocaleDateString('pt-BR')}`, 40, 50);

            // KPIs
            let y = 104;
            const cards = [
                { titulo: 'Faturamento do Mês', valor: formatarMoeda(rel.kpis.faturamentoMesReais), sub: `${rel.kpis.faturasPagas} fatura(s) paga(s)` },
                { titulo: 'MRR Estimado', valor: formatarMoeda(rel.kpis.mrrEstimadoReais), sub: `${rel.kpis.empresasPagantes} empresa(s) pagante(s)` },
                { titulo: 'Ticket Médio', valor: formatarMoeda(rel.kpis.ticketMedioReais), sub: `Var. mês ant.: ${rel.kpis.variacaoMesAnteriorPct >= 0 ? '+' : ''}${rel.kpis.variacaoMesAnteriorPct}%` },
                { titulo: 'Em Aberto / Pendente', valor: formatarMoeda(rel.kpis.valorPendenteReais), sub: `${rel.kpis.faturasPendentes} cobrança(s)` },
            ];
            const cw = 122;
            cards.forEach((c, idx) => {
                const x = 40 + idx * (cw + 9);
                doc.roundedRect(x, y, cw, 58, 8).fillAndStroke('#f8fafc', '#e2e8f0');
                doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(7.5).text(c.titulo.toUpperCase(), x + 8, y + 9, { width: cw - 16 });
                doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(12).text(c.valor, x + 8, y + 23, { width: cw - 16 });
                doc.fillColor('#059669').font('Helvetica').fontSize(7.5).text(c.sub, x + 8, y + 41, { width: cw - 16 });
            });

            // Quebra por Plano & Fidelidade lado a lado
            y += 78;
            doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11).text('Faturamento por Tipo de Plano', 40, y);
            doc.text('Faturamento por Fidelidade', 310, y);
            y += 18;
            rel.porPlano.forEach((p, idx) => {
                const ry = y + idx * 20;
                doc.fillColor('#334155').font('Helvetica-Bold').fontSize(9).text(p.plano, 40, ry);
                doc.font('Helvetica').text(`${p.quantidade} fat. · ${formatarMoeda(p.valorReais)} (${p.percentual}%)`, 115, ry);
            });
            rel.porFidelidade.forEach((c, idx) => {
                const ry = y + idx * 20;
                doc.fillColor('#334155').font('Helvetica-Bold').fontSize(9).text(c.rotulo, 310, ry);
                doc.font('Helvetica').text(`${c.quantidade} fat. · ${formatarMoeda(c.valorReais)} (${c.percentual}%)`, 415, ry);
            });

            // Evolução Mensal
            y += 78;
            doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11).text('Evolução Mensal (Últimos 6 Meses)', 40, y);
            y += 18;
            doc.rect(40, y, 515, 18).fill('#ecfdf5');
            doc.fillColor('#065f46').font('Helvetica-Bold').fontSize(8.5);
            doc.text('Período', 48, y + 5);
            doc.text('Mensal', 150, y + 5);
            doc.text('Anual', 260, y + 5);
            doc.text('Faturas Pagas', 365, y + 5);
            doc.text('Total Recebido', 455, y + 5);
            y += 22;
            for (const m of rel.evolucaoMensal) {
                doc.fillColor('#334155').font('Helvetica').fontSize(8.5);
                doc.text(`${m.periodo} (${m.rotulo})`, 48, y);
                doc.text(formatarMoeda(m.mensalReais), 150, y);
                doc.text(formatarMoeda(m.anualReais), 260, y);
                doc.text(String(m.faturasPagas), 365, y);
                doc.font('Helvetica-Bold').fillColor('#0f172a').text(formatarMoeda(m.totalReais), 455, y);
                y += 17;
            }

            // Detalhamento das Faturas do Mês
            y += 14;
            doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11).text(`Faturas da Competência (${rel.faturasMes.length})`, 40, y);
            y += 18;
            doc.rect(40, y, 515, 18).fill('#f1f5f9');
            doc.fillColor('#334155').font('Helvetica-Bold').fontSize(8);
            doc.text('Empresa', 46, y + 5);
            doc.text('Plano / Ciclo', 210, y + 5);
            doc.text('Meio', 320, y + 5);
            doc.text('Status', 390, y + 5);
            doc.text('Valor', 475, y + 5);
            y += 22;

            for (const f of rel.faturasMes.slice(0, 18)) {
                if (y > 740) { doc.addPage(); y = 48; }
                doc.fillColor('#1e293b').font('Helvetica').fontSize(8);
                doc.text(String(f.empresaNome).slice(0, 28), 46, y);
                doc.text(`${f.plano} · ${f.ciclo}`, 210, y);
                doc.text(f.formaPagamento, 320, y);
                doc.text(f.status, 390, y);
                doc.font('Helvetica-Bold').text(formatarMoeda(f.valorReais), 475, y);
                y += 16;
            }

            // Rodapé de integridade
            doc.font('Helvetica').fontSize(7.5).fillColor('#64748b')
                .text(`Opten Solution · Documento administrativo gerado eletronicamente · SHA-256: ${hash.slice(0, 32)}…`, 40, 790);
            doc.end();
        });

        return { pdfBuffer, nomeArquivo: `opten-faturamento-${rel.mes}.pdf`, relatorio: rel };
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
