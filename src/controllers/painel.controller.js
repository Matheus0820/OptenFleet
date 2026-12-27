import PainelService from '../services/painel.service.js';
import PdfRelatorioService from '../services/pdf-relatorio.service.js';
import PlanilhaRelatorioService from '../services/planilha-relatorio.service.js';
import { registrarAudit } from '../services/audit.service.js';

const rota = (fn) => async (req, res, next) => {
    try { res.status(200).json(await PainelService[fn](req.empresaId)); } catch (e) { next(e); }
};

export default {
    dashboard: rota('dashboard'),
    emissoes: rota('emissoes'),
    equipe: rota('equipe'),

    async historicoRelatorios(req, res, next) {
        try {
            res.status(200).json(await PdfRelatorioService.listarHistorico(req.empresaId));
        } catch (e) { next(e); }
    },

    async exportarPdf(req, res, next) {
        try {
            const tipo = req.body?.tipo || req.query?.tipo || 'COMPLETO';
            const proto = req.headers['x-forwarded-proto']?.split(',')[0]?.trim() || req.protocol;
            const baseUrl = `${proto}://${req.get('host')}`;
            const { pdfBuffer, nomeArquivo, registro } = await PdfRelatorioService.gerarRelatorioAssinado({
                empresaId: req.empresaId,
                tipo,
                usuario: req.usuario,
                baseUrl,
            });

            await registrarAudit({
                req,
                acao: 'EXPORTAR_RELATORIO_PDF',
                recurso: 'RelatorioAssinado',
                recursoId: registro.id,
                detalhes: { codigo: registro.codigo, tipo: registro.tipo, hashSha256: registro.hashSha256 },
            });

            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="${nomeArquivo}"`);
            res.setHeader('X-Opten-Codigo', registro.codigo);
            res.setHeader('X-Opten-Hash-Sha256', registro.hashSha256);
            res.status(200).send(pdfBuffer);
        } catch (e) { next(e); }
    },

    async exportarPlanilha(req, res, next) {
        try {
            const tipo = req.body?.tipo || req.query?.tipo || 'COMPLETO';
            const proto = req.headers['x-forwarded-proto']?.split(',')[0]?.trim() || req.protocol;
            const baseUrl = `${proto}://${req.get('host')}`;
            const { xlsxBuffer, nomeArquivo, registro } = await PlanilhaRelatorioService.gerarPlanilhaAssinada({
                empresaId: req.empresaId,
                tipo,
                usuario: req.usuario,
                baseUrl,
            });

            await registrarAudit({
                req,
                acao: 'EXPORTAR_RELATORIO_PLANILHA',
                recurso: 'RelatorioAssinado',
                recursoId: registro.id,
                detalhes: { codigo: registro.codigo, tipo: registro.tipo, formato: 'XLSX', hashSha256: registro.hashSha256 },
            });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename="${nomeArquivo}"`);
            res.setHeader('X-Opten-Codigo', registro.codigo);
            res.setHeader('X-Opten-Hash-Sha256', registro.hashSha256);
            res.status(200).send(xlsxBuffer);
        } catch (e) { next(e); }
    },

    async validarPublico(req, res, next) {
        try {
            res.status(200).json(await PdfRelatorioService.validarPorCodigo(req.params.codigo));
        } catch (e) { next(e); }
    },
};
