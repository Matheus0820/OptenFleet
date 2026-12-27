import RotaService from '../services/rotas.service.js';
import { registrarAudit } from '../services/audit.service.js';

class RotaController {
    static async findAll(req, res, next) {
        try { res.status(200).json(await RotaService.findAll(req.empresaId)); } catch (e) { next(e); }
    }
    static async findById(req, res, next) {
        try { res.status(200).json(await RotaService.findById(req.params.id, req.empresaId)); } catch (e) { next(e); }
    }
    static async gerar(req, res, next) {
        try {
            const rota = await RotaService.gerar(req.body, req.usuario, req.empresaId);
            await registrarAudit({ req, acao: 'GERAR_ROTA', recurso: 'Rota', recursoId: rota.id, detalhes: { horizonte: rota.horizonte } });
            res.status(201).json(rota);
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
