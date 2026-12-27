import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import Empresa from '../models/empresas.model.js';
import RelatorioAssinado, { TIPOS_RELATORIO } from '../models/relatorio-assinado.model.js';
import PainelService from './painel.service.js';
import { lerBufferArquivoPorUrl } from './upload.service.js';
import {
    assinarRelatorio,
    gerarCodigoVerificacao,
    mascararCnpj,
    sha256Hex,
    verificarAssinaturaRelatorio,
} from './assinatura.service.js';
import { env } from '../config/env.js';
import { arredondar } from '../utils/co2.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

export const TITULOS_RELATORIO = {
    EMISSOES: 'Relatório ESG de Emissões e Custos Operacionais',
    EQUIPE: 'Relatório Gerencial de Equipe e Jornada',
    COMPLETO: 'Relatório Executivo Completo — Frota, ESG e Equipe',
};

const MESES_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const fmtNum = (n, dec = 1) => Number(n ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const fmtMoeda = (n) => Number(n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtDataHora = (d) => new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short', timeStyle: 'medium', timeZone: 'America/Sao_Paulo',
}).format(new Date(d));
const fmtPeriodoCurto = (periodo) => {
    const m = String(periodo ?? '').match(/^(\d{4})-(\d{2})$/);
    if (!m) return String(periodo ?? '—');
    const mesIdx = Number(m[2]) - 1;
    return `${MESES_PT[mesIdx] ?? m[2]}/${m[1].slice(2)}`;
};

const corHexSegura = (cor, fallback) => (typeof cor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cor) ? cor : fallback);

const hexToRgb = (hex) => {
    const h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};

const tintHex = (hex, fator = 0.90) => {
    const [r, g, b] = hexToRgb(hex);
    const m = (c) => Math.round(c + (255 - c) * fator);
    return `#${[m(r), m(g), m(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};

export async function prepararContextoRelatorio({ empresaId, tipo = 'COMPLETO', formato = 'PDF', usuario, baseUrl }) {
    const tipoNorm = String(tipo).toUpperCase();
    if (!TIPOS_RELATORIO.includes(tipoNorm)) {
        throw httpError(400, 'Tipo de relatório inválido. Use EMISSOES, EQUIPE ou COMPLETO.');
    }

    const empresa = await Empresa.findById(empresaId).lean();
    if (!empresa) throw naoEncontrado('Empresa');

    const [dadosEmissoes, dadosEquipe] = await Promise.all([
        tipoNorm === 'EMISSOES' || tipoNorm === 'COMPLETO' ? PainelService.emissoes(empresaId) : Promise.resolve(null),
        tipoNorm === 'EQUIPE' || tipoNorm === 'COMPLETO' ? PainelService.equipe(empresaId) : Promise.resolve(null),
    ]);

    const emitidoEm = new Date();
    const codigo = gerarCodigoVerificacao();
    const titulo = TITULOS_RELATORIO[tipoNorm];
    const origem = env.publicAppUrl || baseUrl || `http://localhost:${env.port}`;
    const urlValidacao = `${origem}/validar/${codigo}`;

    const resumoPublico = {
        ...(dadosEmissoes && {
            rotasTotal: dadosEmissoes.meses.reduce((t, m) => t + m.rotas, 0),
            distanciaKm: dadosEmissoes.totais.distanciaKm,
            co2Kg: dadosEmissoes.totais.co2Kg,
            reducaoCo2Kg: dadosEmissoes.totais.reducaoCo2Kg,
        }),
        ...(dadosEquipe && {
            colaboradores: dadosEquipe.colaboradores,
            horasSemanaisContratadas: dadosEquipe.horasSemanaisContratadas,
            horasEmRotaNoMes: dadosEquipe.horasEmRotaNoMes,
        }),
    };

    const hashSha256 = sha256Hex({
        codigo,
        empresaId: String(empresa._id),
        empresaNome: empresa.nomeFantasia,
        tipo: tipoNorm,
        formato,
        emitidoEm: emitidoEm.toISOString(),
        resumoPublico,
    });

    const { assinaturaEd25519, chavePublicaFingerprint } = assinarRelatorio({
        codigo,
        empresaId: empresa._id,
        tipo: tipoNorm,
        hashSha256,
        emitidoEm,
    });

    return {
        empresa,
        tipoNorm,
        formato,
        titulo,
        emitidoEm,
        emitidoPorNome: usuario?.nome ?? 'Sistema',
        emitidoPorId: usuario?.id ?? null,
        codigo,
        urlValidacao,
        resumoPublico,
        hashSha256,
        assinaturaEd25519,
        chavePublicaFingerprint,
        dadosEmissoes,
        dadosEquipe,
    };
}

export async function persistirRelatorioAssinado(ctx) {
    const registro = await RelatorioAssinado.create({
        codigo: ctx.codigo,
        empresa: ctx.empresa._id,
        empresaNome: ctx.empresa.nomeFantasia,
        empresaCnpj: ctx.empresa.cnpj ?? null,
        tipo: ctx.tipoNorm,
        formato: ctx.formato,
        titulo: ctx.titulo,
        emitidoPor: ctx.emitidoPorId,
        emitidoPorNome: ctx.emitidoPorNome,
        hashSha256: ctx.hashSha256,
        assinaturaEd25519: ctx.assinaturaEd25519,
        chavePublicaFingerprint: ctx.chavePublicaFingerprint,
        resumoPublico: ctx.resumoPublico,
        emitidoEm: ctx.emitidoEm,
    });

    return {
        id: String(registro._id),
        codigo: registro.codigo,
        tipo: registro.tipo,
        formato: registro.formato ?? 'PDF',
        titulo: registro.titulo,
        emitidoPorNome: registro.emitidoPorNome,
        hashSha256: registro.hashSha256,
        chavePublicaFingerprint: registro.chavePublicaFingerprint,
        emitidoEm: registro.emitidoEm,
        urlValidacao: `/validar/${registro.codigo}`,
    };
}

async function montarBufferPdf({ empresa, titulo, emitidoPorNome, emitidoEm, codigo, urlValidacao, hashSha256, fingerprint, dadosEmissoes, dadosEquipe }) {
    const corP = corHexSegura(empresa.tema?.corPrimaria, '#10b981');
    const corS = corHexSegura(empresa.tema?.corSecundaria, '#059669');
    const corSuave = tintHex(corP, 0.90);
    const corBordaSuave = tintHex(corP, 0.65);
    const precoLitro = Number(empresa.tarifas?.combustivelPorLitro ?? 6.19);
    const precoKwh = Number(empresa.tarifas?.energiaKwh ?? 0.89);

    const [logoBuf, qrBuf] = await Promise.all([
        lerBufferArquivoPorUrl(empresa.tema?.logoRelatorioUrl || empresa.tema?.logoDashboardUrl),
        QRCode.toBuffer(urlValidacao, { type: 'png', width: 200, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } }),
    ]);

    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({
            size: 'A4',
            margins: { top: 38, bottom: 44, left: 40, right: 40 },
            bufferPages: true,
            info: {
                Title: `${titulo} — ${empresa.nomeFantasia}`,
                Author: `${empresa.nomeFantasia} via Opt.en Fleet`,
                Subject: `Código de verificação: ${codigo}`,
            },
        });
        const chunks = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        const L = 40;
        const W = doc.page.width - L * 2;
        let secNum = 0;
        const proxSecao = () => `${String(++secNum).padStart(2, '0')}.`;

        const desenharTopoPagina = (compacto = false) => {
            doc.rect(0, 0, doc.page.width, compacto ? 4.5 : 6).fill(corP);
            if (!compacto) doc.rect(0, 6, doc.page.width * 0.35, 2.5).fill(corS);
        };

        const tituloSecao = (num, texto, subtitulo) => {
            const y = doc.y;
            doc.save();
            doc.roundedRect(L, y, 3.5, 24, 1.5).fill(corP);
            doc.fillColor(corS).font('Helvetica-Bold').fontSize(8).text(num, L + 10, y + 1, { lineBreak: false });
            doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(12).text(texto, L + 29, y, { lineBreak: false });
            if (subtitulo) {
                doc.fillColor('#64748b').font('Helvetica').fontSize(7.6).text(subtitulo, L + 10, y + 15, { lineBreak: false });
            }
            doc.restore();
            doc.y = y + 35;
        };

        const desenharKpis = (cards) => {
            const gap = 8;
            const cw = (W - gap * (cards.length - 1)) / cards.length;
            const y = doc.y;
            cards.forEach((c, i) => {
                const x = L + i * (cw + gap);
                doc.save();
                if (c.destaque) {
                    doc.roundedRect(x, y, cw, 64, 9).fill(corP);
                    doc.roundedRect(x, y + 58, cw, 6, 3).fill(corS);
                    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(6.8).text(c.rotulo.toUpperCase(), x + 10, y + 10, { width: cw - 20, lineBreak: false });
                    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(15).text(c.valor, x + 10, y + 24, { width: cw - 20, lineBreak: false });
                    if (c.sub) doc.fillColor('#ecfdf5').font('Helvetica').fontSize(6.8).text(c.sub, x + 10, y + 45, { width: cw - 20, lineBreak: false });
                } else {
                    doc.roundedRect(x, y, cw, 64, 9).fillAndStroke('#ffffff', '#e2e8f0');
                    doc.roundedRect(x + 10, y, 28, 3, 1.5).fill(c.accent ?? corP);
                    doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(6.8).text(c.rotulo.toUpperCase(), x + 10, y + 11, { width: cw - 20, lineBreak: false });
                    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(14.5).text(c.valor, x + 10, y + 24, { width: cw - 20, lineBreak: false });
                    if (c.sub) doc.fillColor('#64748b').font('Helvetica').fontSize(6.8).text(c.sub, x + 10, y + 45, { width: cw - 20, lineBreak: false });
                }
                doc.restore();
            });
            doc.y = y + 76;
        };

        const desenharTabelaExecutiva = (colunas, linhas, totalLinha = null) => {
            const largs = colunas.map((c) => W * c.peso);
            const drawHeader = () => {
                const y = doc.y;
                doc.save();
                doc.roundedRect(L, y, W, 24, 6).fill('#0f172a');
                let x = L;
                colunas.forEach((c, i) => {
                    doc.fillColor('#f8fafc').font('Helvetica-Bold').fontSize(7)
                        .text(c.titulo.toUpperCase(), x + 7, y + 8.5, { width: largs[i] - 14, align: c.align ?? 'left', lineBreak: false });
                    x += largs[i];
                });
                doc.restore();
                doc.y = y + 26;
            };
            drawHeader();

            if (!linhas.length) {
                doc.fillColor('#94a3b8').font('Helvetica').fontSize(8.5).text('Nenhum registro encontrado neste período.', L + 8, doc.y + 6, { lineBreak: false });
                doc.y += 28;
                return;
            }

            linhas.forEach((linha, rIdx) => {
                if (doc.y > doc.page.height - 92) {
                    doc.addPage();
                    desenharTopoPagina(true);
                    doc.y = 32;
                    drawHeader();
                }
                const y = doc.y;
                doc.save();
                if (rIdx % 2 === 1) doc.rect(L, y, W, 22).fill('#f8fafc');
                doc.moveTo(L, y + 22).lineTo(L + W, y + 22).strokeColor('#f1f5f9').lineWidth(0.5).stroke();
                let x = L;
                colunas.forEach((c, i) => {
                    doc.fillColor(c.destaque ? corS : '#1e293b')
                        .font(c.negrito ? 'Helvetica-Bold' : 'Helvetica')
                        .fontSize(8.2)
                        .text(String(linha[i] ?? '-'), x + 7, y + 6.5, { width: largs[i] - 14, align: c.align ?? 'left', ellipsis: true, lineBreak: false });
                    x += largs[i];
                });
                doc.restore();
                doc.y = y + 22;
            });

            if (totalLinha) {
                const y = doc.y + 2;
                doc.save();
                doc.roundedRect(L, y, W, 24, 5).fillAndStroke(corSuave, corBordaSuave);
                let x = L;
                colunas.forEach((c, i) => {
                    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8)
                        .text(String(totalLinha[i] ?? ''), x + 7, y + 7.5, { width: largs[i] - 14, align: c.align ?? 'left', lineBreak: false });
                    x += largs[i];
                });
                doc.restore();
                doc.y = y + 34;
            } else {
                doc.y += 14;
            }
        };

        // ===== CABEÇALHO EDITORIAL WHITE-LABEL =====
        desenharTopoPagina(false);
        const yHead = 24;
        let xLogoEnd = L;
        if (logoBuf) {
            try {
                doc.save();
                doc.roundedRect(L, yHead, 60, 56, 10).fillAndStroke('#ffffff', '#e2e8f0');
                doc.image(logoBuf, L + 7, yHead + 7, { fit: [46, 42], align: 'center', valign: 'center' });
                doc.restore();
                xLogoEnd = L + 72;
            } catch {
                xLogoEnd = L;
            }
        }

        const badgeLabel = dadosEmissoes && dadosEquipe
            ? 'RELATÓRIO EXECUTIVO ESG & FROTA'
            : dadosEmissoes
                ? 'RELATÓRIO ESG DE EMISSÕES & CUSTOS'
                : 'RELATÓRIO GERENCIAL DE EQUIPE';

        doc.save();
        doc.roundedRect(xLogoEnd, yHead, 178, 15, 4).fill(corSuave);
        doc.fillColor(corS).font('Helvetica-Bold').fontSize(6.6)
            .text(badgeLabel, xLogoEnd + 7, yHead + 4.5, { width: 168, lineBreak: false });
        doc.restore();

        doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(17)
            .text(empresa.nomeFantasia, xLogoEnd, yHead + 19, { width: 255, ellipsis: true, lineBreak: false });
        doc.fillColor('#64748b').font('Helvetica').fontSize(7.6)
            .text(
                `${empresa.razaoSocial}${empresa.cnpj ? ` · CNPJ ${empresa.cnpj}` : ''}`,
                xLogoEnd,
                yHead + 41,
                { width: 265, ellipsis: true, lineBreak: false },
            );

        const metaW = 166;
        const metaX = L + W - metaW;
        doc.save();
        doc.roundedRect(metaX, yHead, metaW, 56, 8).fillAndStroke('#f8fafc', '#e2e8f0');
        doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(6.4).text('CÓDIGO DE AUTENTICIDADE', metaX + 10, yHead + 8, { lineBreak: false });
        doc.fillColor(corS).font('Courier-Bold').fontSize(9.5).text(codigo, metaX + 10, yHead + 18, { lineBreak: false });
        doc.fillColor('#475569').font('Helvetica').fontSize(6.9)
            .text(`Emitido: ${fmtDataHora(emitidoEm)}`, metaX + 10, yHead + 32, { width: metaW - 20, ellipsis: true, lineBreak: false })
            .text(`Emissor: ${emitidoPorNome}`, metaX + 10, yHead + 42, { width: metaW - 20, ellipsis: true, lineBreak: false });
        doc.restore();

        doc.moveTo(L, yHead + 68).lineTo(L + W, yHead + 68).strokeColor('#e2e8f0').lineWidth(0.8).stroke();
        doc.y = yHead + 82;

        // ===== SEÇÃO EMISSÕES & CUSTOS =====
        if (dadosEmissoes) {
            tituloSecao(
                proxSecao(),
                'Indicadores ESG, Emissões e Custos Operacionais',
                `Consolidação de rotas otimizadas · Combustível ${fmtMoeda(precoLitro)}/L · Energia ${fmtMoeda(precoKwh)}/kWh`,
            );

            const meses = dadosEmissoes.meses ?? [];
            const totalRotas = meses.reduce((t, m) => t + (m.rotas ?? 0), 0);
            const totalKm = dadosEmissoes.totais?.distanciaKm ?? 0;
            const totalLitros = arredondar(meses.reduce((t, m) => t + (m.litros ?? 0), 0), 1);
            const totalCo2 = dadosEmissoes.totais?.co2Kg ?? 0;
            const totalEvitado = dadosEmissoes.totais?.reducaoCo2Kg ?? 0;
            const totalCusto = arredondar(totalLitros * precoLitro, 2);
            const pctReducao = totalCo2 + totalEvitado > 0 ? (totalEvitado / (totalCo2 + totalEvitado)) * 100 : 0;
            const arvores = totalEvitado > 0 ? Math.max(1, Math.round(totalEvitado / 22)) : 0;
            const custoPorKm = totalKm > 0 ? totalCusto / totalKm : 0;

            desenharKpis([
                { rotulo: 'CO2 Emitido', valor: `${fmtNum(totalCo2)} kg`, sub: `${totalRotas} rotas no período`, accent: '#475569' },
                { rotulo: 'CO2 Evitado (ESG)', valor: `${fmtNum(totalEvitado)} kg`, sub: `-${fmtNum(pctReducao, 1)}% · ~${arvores} árvores/ano`, destaque: true },
                { rotulo: 'Distância Total', valor: `${fmtNum(totalKm)} km`, sub: `${fmtNum(totalLitros)} L consumidos`, accent: '#0284c7' },
                { rotulo: 'Custo Combustível', valor: fmtMoeda(totalCusto), sub: `Média ${fmtMoeda(custoPorKm)}/km`, accent: '#d97706' },
            ]);

            // Gráfico vetorial de barras (até últimos 6 meses)
            const serieGrafico = [...meses].slice(0, 6).reverse();
            if (serieGrafico.length) {
                const chartY = doc.y;
                const chartH = 140;
                doc.save();
                doc.roundedRect(L, chartY, W, chartH, 10).fillAndStroke('#f8fafc', '#e2e8f0');
                doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8.6)
                    .text('Evolução Mensal da Pegada de Carbono (kg CO2)', L + 14, chartY + 12, { lineBreak: false });

                const legX = L + W - 178;
                doc.roundedRect(legX, chartY + 13, 8, 8, 2).fill('#475569');
                doc.fillColor('#475569').font('Helvetica').fontSize(7.2).text('CO2 Emitido', legX + 12, chartY + 13.5, { lineBreak: false });
                doc.roundedRect(legX + 78, chartY + 13, 8, 8, 2).fill(corP);
                doc.fillColor('#475569').font('Helvetica').fontSize(7.2).text('CO2 Evitado', legX + 90, chartY + 13.5, { lineBreak: false });

                const maxVal = Math.max(0.1, ...serieGrafico.flatMap((m) => [m.co2Kg ?? 0, m.reducaoCo2Kg ?? 0]));
                const areaX = L + 22;
                const areaW = W - 44;
                const baseLineY = chartY + chartH - 24;
                const maxBarH = 74;

                [0, 0.5, 1].forEach((f) => {
                    const gy = baseLineY - f * maxBarH;
                    doc.moveTo(areaX, gy).lineTo(areaX + areaW, gy).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
                });

                const slotW = areaW / serieGrafico.length;
                const barW = Math.min(26, Math.max(14, slotW * 0.25));
                serieGrafico.forEach((m, idx) => {
                    const cx = areaX + idx * slotW + slotW / 2;
                    const h1 = Math.max(4, ((m.co2Kg ?? 0) / maxVal) * maxBarH);
                    const h2 = Math.max(4, ((m.reducaoCo2Kg ?? 0) / maxVal) * maxBarH);

                    doc.roundedRect(cx - barW - 2, baseLineY - h1, barW, h1, 3).fill('#475569');
                    doc.fillColor('#334155').font('Helvetica-Bold').fontSize(6.8)
                        .text(fmtNum(m.co2Kg, 1), cx - barW - 6, baseLineY - h1 - 10, { width: barW + 8, align: 'center', lineBreak: false });

                    doc.roundedRect(cx + 2, baseLineY - h2, barW, h2, 3).fill(corP);
                    doc.fillColor(corS).font('Helvetica-Bold').fontSize(6.8)
                        .text(fmtNum(m.reducaoCo2Kg, 1), cx - 2, baseLineY - h2 - 10, { width: barW + 8, align: 'center', lineBreak: false });

                    doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(7.4)
                        .text(fmtPeriodoCurto(m.periodo), cx - 24, baseLineY + 6, { width: 48, align: 'center', lineBreak: false });
                });

                doc.restore();
                doc.y = chartY + chartH + 14;
            }

            desenharTabelaExecutiva(
                [
                    { titulo: 'Período', peso: 0.14, negrito: true },
                    { titulo: 'Rotas', peso: 0.08, align: 'right' },
                    { titulo: 'Distância', peso: 0.16, align: 'right' },
                    { titulo: 'Litros', peso: 0.13, align: 'right' },
                    { titulo: 'Custo Est.', peso: 0.17, align: 'right' },
                    { titulo: 'CO2 Emitido', peso: 0.16, align: 'right' },
                    { titulo: 'CO2 Evitado', peso: 0.16, align: 'right', destaque: true, negrito: true },
                ],
                meses.map((m) => [
                    fmtPeriodoCurto(m.periodo),
                    m.rotas,
                    `${fmtNum(m.distanciaKm)} km`,
                    `${fmtNum(m.litros)} L`,
                    fmtMoeda((m.litros ?? 0) * precoLitro),
                    `${fmtNum(m.co2Kg)} kg`,
                    `${fmtNum(m.reducaoCo2Kg)} kg`,
                ]),
                meses.length ? [
                    'TOTAL',
                    totalRotas,
                    `${fmtNum(totalKm)} km`,
                    `${fmtNum(totalLitros)} L`,
                    fmtMoeda(totalCusto),
                    `${fmtNum(totalCo2)} kg`,
                    `${fmtNum(totalEvitado)} kg`,
                ] : null,
            );

            // Resumo de impacto ESG
            if (doc.y < doc.page.height - 205) {
                const boxY = doc.y;
                const custoMedioRota = totalRotas > 0 ? totalCusto / totalRotas : 0;
                doc.save();
                doc.roundedRect(L, boxY, W, 50, 9).fillAndStroke(corSuave, corBordaSuave);
                doc.fillColor(corS).font('Helvetica-Bold').fontSize(8)
                    .text('IMPACTO AMBIENTAL & EFICIÊNCIA OPERACIONAL', L + 14, boxY + 10, { lineBreak: false });
                doc.fillColor('#1e293b').font('Helvetica').fontSize(7.8)
                    .text(
                        `A otimização de rotas da ${empresa.nomeFantasia} evitou a emissão de ${fmtNum(totalEvitado)} kg de CO2 (-${fmtNum(pctReducao, 1)}% frente ao cenário sem roteirização), equivalente à absorção anual de ~${arvores} árvores, com custo médio estimado de ${fmtMoeda(custoMedioRota)} por rota.`,
                        L + 14,
                        boxY + 23,
                        { width: W - 28 },
                    );
                doc.restore();
                doc.y = boxY + 62;
            }
        }

        // ===== SEÇÃO EQUIPE & JORNADA =====
        if (dadosEquipe) {
            // No relatório Completo, inicia a seção de Equipe em uma nova página limpa.
            if (dadosEmissoes) {
                doc.addPage();
                desenharTopoPagina(true);
                doc.y = 30;
            }

            tituloSecao(
                proxSecao(),
                'Equipe Operacional & Capacidade de Jornada',
                'Resumo de carga semanal contratada, distribuição por função e alocação produtiva em rota',
            );

            const comLogin = dadosEquipe.detalhe.filter((d) => d.temLogin).length;
            const semLogin = dadosEquipe.detalhe.length - comLogin;

            desenharKpis([
                { rotulo: 'Colaboradores Ativos', valor: String(dadosEquipe.colaboradores), sub: `${comLogin} com login · ${semLogin} apenas campo`, accent: '#0284c7' },
                { rotulo: 'Capacidade Semanal', valor: `${dadosEquipe.horasSemanaisContratadas} h`, sub: 'Soma das jornadas úteis', accent: '#475569' },
                { rotulo: 'Horas em Rota (Mês)', valor: `${fmtNum(dadosEquipe.horasEmRotaNoMes)} h`, sub: 'Tempo produtivo registrado', destaque: true },
            ]);

            const funcoesEntries = Object.entries(dadosEquipe.porFuncao ?? {});
            if (funcoesEntries.length && dadosEquipe.colaboradores > 0) {
                const by = doc.y;
                const bh = 66;
                const coresFunc = [corP, '#0284c7', '#f59e0b', '#7c3aed'];
                doc.save();
                doc.roundedRect(L, by, W, bh, 10).fillAndStroke('#f8fafc', '#e2e8f0');
                doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8.2)
                    .text('Distribuição da Equipe por Função', L + 14, by + 10, { lineBreak: false });

                const barX = L + 14;
                const barW = W - 28;
                const barY = by + 26;
                let curX = barX;
                funcoesEntries.forEach(([, info], idx) => {
                    const segW = Math.max(8, (info.colaboradores / dadosEquipe.colaboradores) * barW);
                    doc.rect(curX, barY, Math.max(4, segW - 2), 11).fill(coresFunc[idx % coresFunc.length]);
                    curX += segW;
                });

                const slotLeg = Math.min(165, barW / Math.max(1, funcoesEntries.length));
                funcoesEntries.forEach(([funcao, info], idx) => {
                    const lx = L + 14 + idx * slotLeg;
                    const pct = Math.round((info.colaboradores / dadosEquipe.colaboradores) * 100);
                    doc.circle(lx + 4, by + 50, 3.5).fill(coresFunc[idx % coresFunc.length]);
                    doc.fillColor('#334155').font('Helvetica-Bold').fontSize(7.2)
                        .text(`${funcao}: ${info.colaboradores} (${pct}%)`, lx + 11, by + 46.5, { width: slotLeg - 14, ellipsis: true, lineBreak: false });
                });
                doc.restore();
                doc.y = by + bh + 14;
            }

            desenharTabelaExecutiva(
                [
                    { titulo: 'Colaborador', peso: 0.34, negrito: true },
                    { titulo: 'Função', peso: 0.17 },
                    { titulo: 'Acesso', peso: 0.15 },
                    { titulo: 'Expediente', peso: 0.18 },
                    { titulo: 'Semanal', peso: 0.16, align: 'right', destaque: true, negrito: true },
                ],
                dadosEquipe.detalhe.map((d) => [
                    d.nome,
                    d.funcao,
                    d.temLogin ? 'Com login' : 'Sem login',
                    d.jornada,
                    `${d.cargaSemanalHoras} h`,
                ]),
                dadosEquipe.detalhe.length ? [
                    'TOTAL DA EQUIPE',
                    `${dadosEquipe.colaboradores} pessoas`,
                    '',
                    '',
                    `${dadosEquipe.horasSemanaisContratadas} h/sem`,
                ] : null,
            );
        }

        // ===== SEÇÃO FINAL: ASSINATURA DIGITAL + QR CODE =====
        if (doc.y > doc.page.height - 205) {
            doc.addPage();
            desenharTopoPagina(true);
            doc.y = 32;
        }

        tituloSecao(
            proxSecao(),
            'Assinatura Digital & Certificado de Autenticidade',
            'Documento assinado eletronicamente pelo sistema Opt.en Fleet com validação pública por QR Code',
        );

        const yCert = doc.y;
        const certH = 144;
        doc.save();
        doc.roundedRect(L, yCert, W, certH, 12).fillAndStroke('#f8fafc', '#cbd5e1');
        doc.roundedRect(L, yCert, 5, certH, 2).fill(corP);

        // QR Code em moldura branca + legenda
        doc.roundedRect(L + 16, yCert + 14, 96, 96, 9).fillAndStroke('#ffffff', '#e2e8f0');
        doc.image(qrBuf, L + 21, yCert + 19, { width: 86, height: 86 });
        doc.fillColor('#475569').font('Helvetica-Bold').fontSize(6.6)
            .text('ESCANEIE PARA VALIDAR', L + 14, yCert + 116, { width: 100, align: 'center', lineBreak: false });

        const cx = L + 126;
        const cw = W - 140;

        // Selo + Carimbo de Assinatura Digital
        doc.roundedRect(cx, yCert + 14, 246, 17, 4).fill(corSuave);
        doc.fillColor(corS).font('Helvetica-Bold').fontSize(7.2)
            .text('ASSINADO DIGITALMENTE · OPT.EN FLEET (ED25519 + SHA-256)', cx + 8, yCert + 19, { width: 234, lineBreak: false });

        // Linha visual de assinatura eletrônica do emissor e da plataforma
        const sigBoxY = yCert + 37;
        doc.roundedRect(cx, sigBoxY, cw, 34, 7).fillAndStroke('#ffffff', '#e2e8f0');
        doc.fillColor('#0f172a').font('Helvetica-Oblique').fontSize(10.5)
            .text(`Opt.en Fleet Digital Sign · ${emitidoPorNome}`, cx + 10, sigBoxY + 6, { width: cw - 20, ellipsis: true, lineBreak: false });
        doc.moveTo(cx + 10, sigBoxY + 21).lineTo(cx + cw - 10, sigBoxY + 21).strokeColor('#cbd5e1').lineWidth(0.5).stroke();
        doc.fillColor('#64748b').font('Helvetica').fontSize(6.8)
            .text(`Assinado eletronicamente por ${emitidoPorNome} (${empresa.nomeFantasia}) em ${fmtDataHora(emitidoEm)}`, cx + 10, sigBoxY + 24, { width: cw - 20, ellipsis: true, lineBreak: false });

        // Metadados criptográficos
        doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8)
            .text(`Código: ${codigo}`, cx, yCert + 79, { lineBreak: false })
            .text(`Fingerprint: ${fingerprint}`, cx + 195, yCert + 79, { lineBreak: false });

        doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(6.6)
            .text('SHA-256:', cx, yCert + 95, { lineBreak: false });
        doc.font('Courier').fontSize(6.7).fillColor('#0f172a')
            .text(hashSha256, cx + 38, yCert + 95, { width: cw - 38, lineBreak: false });

        doc.fillColor('#64748b').font('Helvetica').fontSize(7)
            .text('Portal público de verificação:', cx, yCert + 111, { lineBreak: false });
        doc.fillColor(corS).font('Helvetica-Bold').fontSize(7.8)
            .text(urlValidacao, cx, yCert + 123, { width: cw, link: urlValidacao, underline: true, lineBreak: false });
        doc.restore();

        // Rodapé numerado em todas as páginas
        const range = doc.bufferedPageRange();
        for (let i = range.start; i < range.start + range.count; i++) {
            doc.switchToPage(i);
            const origBottom = doc.page.margins.bottom;
            doc.page.margins.bottom = 0;
            const fy = doc.page.height - 26;
            doc.save();
            doc.moveTo(L, fy - 7).lineTo(L + W, fy - 7).strokeColor('#e2e8f0').lineWidth(0.6).stroke();
            const notaRodape = i === range.start && range.count > 1
                ? `Opt.en Fleet · ${empresa.nomeFantasia} · Assinatura digital e QR Code na página ${range.count}`
                : `Opt.en Fleet · Documento assinado digitalmente por ${empresa.nomeFantasia}`;
            doc.fillColor('#94a3b8').font('Helvetica').fontSize(6.9)
                .text(notaRodape, L, fy, { width: W * 0.68, lineBreak: false });
            doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(6.9)
                .text(`Página ${i + 1} de ${range.count} · ${codigo}`, L + W * 0.68, fy, { width: W * 0.32, align: 'right', lineBreak: false });
            doc.restore();
            doc.page.margins.bottom = origBottom;
        }

        doc.end();
    });
}

class PdfRelatorioService {
    static async gerarRelatorioAssinado({ empresaId, tipo = 'COMPLETO', usuario, baseUrl }) {
        const ctx = await prepararContextoRelatorio({ empresaId, tipo, formato: 'PDF', usuario, baseUrl });

        const pdfBuffer = await montarBufferPdf({
            empresa: ctx.empresa,
            titulo: ctx.titulo,
            emitidoPorNome: ctx.emitidoPorNome,
            emitidoEm: ctx.emitidoEm,
            codigo: ctx.codigo,
            urlValidacao: ctx.urlValidacao,
            hashSha256: ctx.hashSha256,
            fingerprint: ctx.chavePublicaFingerprint,
            dadosEmissoes: ctx.dadosEmissoes,
            dadosEquipe: ctx.dadosEquipe,
        });

        const registro = await persistirRelatorioAssinado(ctx);

        return {
            pdfBuffer,
            nomeArquivo: `opten-relatorio-${ctx.tipoNorm.toLowerCase()}-${ctx.codigo.toLowerCase()}.pdf`,
            registro,
        };
    }

    static async listarHistorico(empresaId) {
        const lista = await RelatorioAssinado.find({ empresa: empresaId })
            .sort({ emitidoEm: -1 })
            .limit(50)
            .lean();
        return lista.map((r) => ({
            id: String(r._id),
            codigo: r.codigo,
            tipo: r.tipo,
            formato: r.formato ?? 'PDF',
            titulo: r.titulo,
            emitidoPorNome: r.emitidoPorNome,
            hashSha256: r.hashSha256,
            chavePublicaFingerprint: r.chavePublicaFingerprint,
            emitidoEm: r.emitidoEm,
            urlValidacao: `/validar/${r.codigo}`,
        }));
    }

    // Validação pública: exposição mínima de dados (zero PII de colaboradores ou clientes).
    static async validarPorCodigo(codigoBruto) {
        const codigo = String(codigoBruto ?? '').trim().toUpperCase();
        if (!/^OPT-\d{4}-[A-F0-9]{8}$/.test(codigo)) {
            throw httpError(404, 'Código de verificação inválido ou relatório não encontrado.');
        }

        const doc = await RelatorioAssinado.findOne({ codigo }).lean();
        if (!doc) {
            throw httpError(404, 'Relatório não encontrado. Verifique se o código foi digitado corretamente.');
        }

        const integridadeCriptografica = verificarAssinaturaRelatorio({
            codigo: doc.codigo,
            empresaId: doc.empresa,
            tipo: doc.tipo,
            hashSha256: doc.hashSha256,
            emitidoEm: doc.emitidoEm,
            assinaturaEd25519: doc.assinaturaEd25519,
        });

        return {
            valido: integridadeCriptografica,
            integridadeCriptografica,
            algoritmo: 'Ed25519 + SHA-256',
            codigo: doc.codigo,
            tipo: doc.tipo,
            formato: doc.formato ?? 'PDF',
            titulo: doc.titulo,
            empresa: {
                nomeFantasia: doc.empresaNome,
                cnpjMascarado: mascararCnpj(doc.empresaCnpj),
            },
            emitidoEm: doc.emitidoEm,
            hashSha256: doc.hashSha256,
            chavePublicaFingerprint: doc.chavePublicaFingerprint,
            resumoPublico: doc.resumoPublico ?? {},
        };
    }
}

export default PdfRelatorioService;
