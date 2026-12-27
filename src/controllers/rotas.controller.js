import RotaService from '../services/rotas.service.js';
import RotaQueueService from '../services/rota-queue.service.js';
import { registrarAudit } from '../services/audit.service.js';

class RotaController {
    static async findAll(req, res, next) {
        try { res.status(200).json(await RotaService.findAll(req.empresaId)); } catch (e) { next(e); }
    }
    static async findById(req, res, next) {
        try { res.status(200).json(await RotaService.findById(req.params.id, req.empresaId)); } catch (e) { next(e); }
    }
    static async status(req, res, next) {
        try { res.status(200).json(await RotaService.obterStatus(req.params.id, req.empresaId)); } catch (e) { next(e); }
    }
    static async eventos(req, res, next) {
        try {
            const atual = await RotaService.obterStatus(req.params.id, req.empresaId);
            res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-transform');
            res.setHeader('Connection', 'keep-alive');
            res.flushHeaders?.();

            const enviar = (dados) => res.write(`data: ${JSON.stringify(dados)}\n\n`);
            enviar(atual);

            if (atual.status === 'CONCLUIDA' || atual.status === 'ERRO') {
                return res.end();
            }

            const cancelar = RotaQueueService.assinar(atual.id, (ev) => {
                enviar(ev);
                if (ev.status === 'CONCLUIDA' || ev.status === 'ERRO') {
                    cancelar();
                    res.end();
                }
            });

            const heartbeat = setInterval(() => res.write(': ping\n\n'), 15_000);
            req.on('close', () => {
                clearInterval(heartbeat);
                cancelar();
            });
        } catch (e) { next(e); }
    }
    static async gerar(req, res, next) {
        try {
            const rota = await RotaService.gerar(req.body, req.usuario, req.empresaId);
            await registrarAudit({
                req,
                acao: 'GERAR_ROTA',
                recurso: 'Rota',
                recursoId: rota.id,
                detalhes: { horizonte: rota.horizonte, assincrono: Boolean(req.body.assincrono) },
            });
            res.status(req.body.assincrono ? 202 : 201).json(rota);
        } catch (e) { next(e); }
    }
    static async sugestoesEquipe(req, res, next) {
        try {
            res.status(200).json(await RotaService.sugerirSubstitutosEquipe(req.params.id, req.params.diaIdx, req.empresaId));
        } catch (e) { next(e); }
    }
    static async realocarEquipe(req, res, next) {
        try {
            const resultado = await RotaService.realocarEquipeDia(req.params.id, req.params.diaIdx, req.body, req.empresaId);
            await registrarAudit({
                req,
                acao: 'REALOCAR_EQUIPE_ROTA',
                recurso: 'Rota',
                recursoId: req.params.id,
                detalhes: {
                    diaIdx: Number(req.params.diaIdx),
                    motivo: req.body.motivo ?? '',
                    estornados: resultado.estornados,
                    debitados: resultado.debitados,
                },
            });
            res.status(200).json(resultado);
        } catch (e) { next(e); }
    }
    static async delete(req, res, next) {
        try {
            const rem = await RotaService.delete(req.params.id, req.empresaId);
            await registrarAudit({ req, acao: 'REMOVER_ROTA', recurso: 'Rota', recursoId: rem.id });
            res.status(200).json(rem);
        } catch (e) { next(e); }
    }
}

export default RotaController;
