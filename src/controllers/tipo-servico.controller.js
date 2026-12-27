import TipoServicoService from '../services/tipo-servico.service.js';
import { registrarAudit } from '../services/audit.service.js';

class TipoServicoController {
    static async findAll(req, res, next) {
        try { res.status(200).json(await TipoServicoService.findAll(req.empresaId)); } catch (e) { next(e); }
    }
    static async findById(req, res, next) {
        try { res.status(200).json(await TipoServicoService.findById(req.params.id, req.empresaId)); } catch (e) { next(e); }
    }
    static async create(req, res, next) {
        try {
            const criado = await TipoServicoService.create(req.body, req.empresaId);
            await registrarAudit({ req, acao: 'CRIAR_TIPO_SERVICO', recurso: 'TipoServico', recursoId: criado.id, detalhes: { nome: criado.nome } });
            res.status(201).json(criado);
        } catch (e) { next(e); }
    }
    static async patch(req, res, next) {
        try {
            const att = await TipoServicoService.atualizar(req.body, req.params.id, req.empresaId);
            await registrarAudit({ req, acao: 'ATUALIZAR_TIPO_SERVICO', recurso: 'TipoServico', recursoId: att.id, detalhes: { nome: att.nome } });
            res.status(200).json(att);
        } catch (e) { next(e); }
    }
    static async delete(req, res, next) {
        try {
            const rem = await TipoServicoService.delete(req.params.id, req.empresaId);
            await registrarAudit({ req, acao: 'REMOVER_TIPO_SERVICO', recurso: 'TipoServico', recursoId: rem.id, detalhes: { nome: rem.nome } });
            res.status(200).json(rem);
        } catch (e) { next(e); }
    }
}

export default TipoServicoController;
