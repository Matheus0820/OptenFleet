import ExcelJS from 'exceljs';
import { persistirRelatorioAssinado, prepararContextoRelatorio } from './pdf-relatorio.service.js';
import { arredondar } from '../utils/co2.js';

const argb = (hex, fallback = '10B981') => {
    const limpo = typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1).toUpperCase() : fallback;
    return `FF${limpo}`;
};

const estilizarCabecalho = (row, corHex) => {
    row.height = 24;
    row.eachCell((cell) => {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(corHex, '0F172A') } };
        cell.alignment = { vertical: 'middle', horizontal: cell.alignment?.horizontal ?? 'left' };
        cell.border = { bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } } };
    });
};

const estilizarTotal = (row) => {
    row.height = 22;
    row.eachCell((cell) => {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
        cell.border = {
            top: { style: 'thin', color: { argb: 'FF10B981' } },
            bottom: { style: 'double', color: { argb: 'FF10B981' } },
        };
    });
};

export async function montarBufferPlanilha(ctx) {
    const wb = new ExcelJS.Workbook();
    wb.creator = `${ctx.empresa.nomeFantasia} via Opt.en Fleet`;
    wb.created = ctx.emitidoEm;

    const corP = ctx.empresa.tema?.corPrimaria ?? '#10b981';
    const precoLitro = Number(ctx.empresa.tarifas?.combustivelPorLitro ?? 6.19);
    const precoKwh = Number(ctx.empresa.tarifas?.energiaKwh ?? 0.89);

    // ===== ABA 1: RESUMO & ASSINATURA DIGITAL =====
    const abaResumo = wb.addWorksheet('Resumo & Assinatura', { views: [{ state: 'frozen', ySplit: 3 }] });
    abaResumo.columns = [
        { width: 32 },
        { width: 58 },
    ];

    abaResumo.mergeCells('A1:B1');
    const tituloCell = abaResumo.getCell('A1');
    tituloCell.value = `${ctx.empresa.nomeFantasia} — ${ctx.titulo}`;
    tituloCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    tituloCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(corP) } };
    tituloCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    abaResumo.getRow(1).height = 30;

    abaResumo.mergeCells('A2:B2');
    const subCell = abaResumo.getCell('A2');
    subCell.value = `Assinado digitalmente pelo sistema Opt.en Fleet (Ed25519 + SHA-256) · Código ${ctx.codigo}`;
    subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF334155' } };
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    abaResumo.getRow(2).height = 20;

    const linhasResumo = [
        ['Empresa (Nome Fantasia)', ctx.empresa.nomeFantasia],
        ['Razão Social', ctx.empresa.razaoSocial],
        ['CNPJ', ctx.empresa.cnpj || '—'],
        ['Emitido por', ctx.emitidoPorNome],
        ['Data/Hora de Emissão', new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'America/Sao_Paulo' }).format(ctx.emitidoEm)],
        ['Tarifa Combustível (R$/L)', precoLitro],
        ['Tarifa Energia (R$/kWh)', precoKwh],
        ['', ''],
        ['ASSINATURA DIGITAL & AUTENTICIDADE', ''],
        ['Código de Verificação', ctx.codigo],
        ['Algoritmo Criptográfico', 'Ed25519 + SHA-256'],
        ['Fingerprint da Chave Pública', ctx.chavePublicaFingerprint],
        ['Digest SHA-256', ctx.hashSha256],
        ['Link Público de Validação', ctx.urlValidacao],
    ];

    const headerResumo = abaResumo.addRow(['Campo', 'Valor']);
    estilizarCabecalho(headerResumo, '#0f172a');

    linhasResumo.forEach(([k, v]) => {
        const row = abaResumo.addRow([k, v]);
        row.height = 20;
        if (k === 'ASSINATURA DIGITAL & AUTENTICIDADE') {
            estilizarCabecalho(row, corP);
            return;
        }
        row.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF334155' } };
        row.getCell(2).font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
        if (k.includes('R$/')) row.getCell(2).numFmt = 'R$ #,##0.00';
        if (k === 'Link Público de Validação') {
            row.getCell(2).value = { text: ctx.urlValidacao, hyperlink: ctx.urlValidacao };
            row.getCell(2).font = { name: 'Calibri', size: 10, bold: true, underline: true, color: { argb: argb(corP) } };
        }
    });

    // ===== ABA 2: EMISSÕES & CUSTOS =====
    if (ctx.dadosEmissoes) {
        const abaEm = wb.addWorksheet('Emissões & Custos', { views: [{ state: 'frozen', ySplit: 1 }] });
        abaEm.columns = [
            { header: 'Período', key: 'periodo', width: 14 },
            { header: 'Rotas', key: 'rotas', width: 10 },
            { header: 'Distância (km)', key: 'distanciaKm', width: 16 },
            { header: 'Combustível (L)', key: 'litros', width: 16 },
            { header: 'Custo Estimado (R$)', key: 'custo', width: 20 },
            { header: 'CO2 Emitido (kg)', key: 'co2Kg', width: 18 },
            { header: 'CO2 Evitado (kg)', key: 'reducaoCo2Kg', width: 18 },
        ];
        estilizarCabecalho(abaEm.getRow(1), corP);

        const meses = ctx.dadosEmissoes.meses ?? [];
        meses.forEach((m, idx) => {
            const r = abaEm.addRow({
                periodo: m.periodo,
                rotas: m.rotas,
                distanciaKm: m.distanciaKm,
                litros: m.litros,
                custo: arredondar((m.litros ?? 0) * precoLitro, 2),
                co2Kg: m.co2Kg,
                reducaoCo2Kg: m.reducaoCo2Kg,
            });
            r.height = 20;
            if (idx % 2 === 1) {
                r.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } }; });
            }
            r.getCell('rotas').numFmt = '#,##0';
            r.getCell('distanciaKm').numFmt = '#,##0.0';
            r.getCell('litros').numFmt = '#,##0.0';
            r.getCell('custo').numFmt = 'R$ #,##0.00';
            r.getCell('co2Kg').numFmt = '#,##0.0';
            r.getCell('reducaoCo2Kg').numFmt = '#,##0.0';
        });

        if (meses.length) {
            const ult = meses.length + 1;
            const totalRow = abaEm.addRow({
                periodo: 'TOTAL',
                rotas: { formula: `SUM(B2:B${ult})` },
                distanciaKm: { formula: `SUM(C2:C${ult})` },
                litros: { formula: `SUM(D2:D${ult})` },
                custo: { formula: `SUM(E2:E${ult})` },
                co2Kg: { formula: `SUM(F2:F${ult})` },
                reducaoCo2Kg: { formula: `SUM(G2:G${ult})` },
            });
            estilizarTotal(totalRow);
            totalRow.getCell('rotas').numFmt = '#,##0';
            totalRow.getCell('distanciaKm').numFmt = '#,##0.0';
            totalRow.getCell('litros').numFmt = '#,##0.0';
            totalRow.getCell('custo').numFmt = 'R$ #,##0.00';
            totalRow.getCell('co2Kg').numFmt = '#,##0.0';
            totalRow.getCell('reducaoCo2Kg').numFmt = '#,##0.0';
        }
    }

    // ===== ABA 3: EQUIPE & JORNADA =====
    if (ctx.dadosEquipe) {
        const abaEq = wb.addWorksheet('Equipe & Jornada', { views: [{ state: 'frozen', ySplit: 1 }] });
        abaEq.columns = [
            { header: 'Colaborador', key: 'nome', width: 30 },
            { header: 'Função', key: 'funcao', width: 16 },
            { header: 'Acesso ao Sistema', key: 'acesso', width: 18 },
            { header: 'Expediente', key: 'jornada', width: 18 },
            { header: 'Carga Semanal (h)', key: 'cargaSemanalHoras', width: 18 },
        ];
        estilizarCabecalho(abaEq.getRow(1), corP);

        const detalhes = ctx.dadosEquipe.detalhe ?? [];
        detalhes.forEach((d, idx) => {
            const r = abaEq.addRow({
                nome: d.nome,
                funcao: d.funcao,
                acesso: d.temLogin ? 'Com login' : 'Sem login',
                jornada: d.jornada,
                cargaSemanalHoras: d.cargaSemanalHoras,
            });
            r.height = 20;
            if (idx % 2 === 1) {
                r.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } }; });
            }
            r.getCell('cargaSemanalHoras').numFmt = '#,##0';
        });

        if (detalhes.length) {
            const ult = detalhes.length + 1;
            const totalRow = abaEq.addRow({
                nome: 'TOTAL DA EQUIPE',
                funcao: `${detalhes.length} pessoas`,
                acesso: '',
                jornada: '',
                cargaSemanalHoras: { formula: `SUM(E2:E${ult})` },
            });
            estilizarTotal(totalRow);
            totalRow.getCell('cargaSemanalHoras').numFmt = '#,##0';
        }
    }

    return Buffer.from(await wb.xlsx.writeBuffer());
}

class PlanilhaRelatorioService {
    static async gerarPlanilhaAssinada({ empresaId, tipo = 'COMPLETO', usuario, baseUrl }) {
        const ctx = await prepararContextoRelatorio({ empresaId, tipo, formato: 'XLSX', usuario, baseUrl });
        const xlsxBuffer = await montarBufferPlanilha(ctx);
        const registro = await persistirRelatorioAssinado(ctx);

        return {
            xlsxBuffer,
            nomeArquivo: `opten-relatorio-${ctx.tipoNorm.toLowerCase()}-${ctx.codigo.toLowerCase()}.xlsx`,
            registro,
        };
    }
}

export default PlanilhaRelatorioService;
