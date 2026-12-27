import UsuarioService from '../services/usuarios.service.js';
import { PERFIS_EMPRESA, PERMISSOES } from '../config/permissoes.js';
import { registrarAudit } from '../services/audit.service.js';

class UsuarioController {
    static async catalogoPermissoes(req, res) {
        res.status(200).json({ permissoes: PERMISSOES, perfis: PERFIS_EMPRESA });
    }

    static async findAll(req, res, next) {
        try { res.status(200).json(await UsuarioService.findAll(req.empresaId)); } catch (e) { next(e); }
    }

    static async findById(req, res, next) {
        try { res.status(200).json(await UsuarioService.findById(req.params.id, req.empresaId)); } catch (e) { next(e); }
    }

    static async create(req, res, next) {
        try {
            const novo = await UsuarioService.create(req.body, req.empresaId);
            await registrarAudit({ req, acao: 'CRIAR_USUARIO', recurso: 'Usuario', recursoId: novo.id, detalhes: { perfil: novo.perfil } });
            res.status(201).json(novo);
        } catch (e) { next(e); }
    }

    static async put(req, res, next) {
        try {
            const att = await UsuarioService.put(req.body, req.params.id, req.empresaId, req.usuario);
            await registrarAudit({ req, acao: 'ATUALIZAR_USUARIO', recurso: 'Usuario', recursoId: att.id, detalhes: { perfil: att.perfil, ativo: att.ativo } });
            res.status(200).json(att);
        } catch (e) { next(e); }
    }

    static async patch(req, res, next) {
        try {
            const att = await UsuarioService.patch(req.body, req.params.id, req.empresaId, req.usuario);
            await registrarAudit({ req, acao: 'ATUALIZAR_USUARIO', recurso: 'Usuario', recursoId: att.id, detalhes: { perfil: att.perfil, ativo: att.ativo } });
            res.status(200).json(att);
        } catch (e) { next(e); }
    }

    static async delete(req, res, next) {
        try {
            const rem = await UsuarioService.delete(req.params.id, req.empresaId, req.usuario);
            await registrarAudit({ req, acao: 'REMOVER_USUARIO', recurso: 'Usuario', recursoId: rem.id });
            res.status(200).json(rem);
        } catch (e) { next(e); }
    }

    static async listarConvites(req, res, next) {
        try { res.status(200).json(await UsuarioService.listarConvites(req.empresaId)); } catch (e) { next(e); }
    }

    static async criarConvite(req, res, next) {
        try {
            const convite = await UsuarioService.criarConvite(req.body, req.empresaId, req.usuario);
            await registrarAudit({ req, acao: 'CONVIDAR_USUARIO', recurso: 'ConviteUsuario', recursoId: convite.id, detalhes: { email: convite.email, perfil: convite.perfil } });
            res.status(201).json(convite);
        } catch (e) { next(e); }
    }

    static async cancelarConvite(req, res, next) {
        try { res.status(200).json(await UsuarioService.cancelarConvite(req.params.id, req.empresaId)); } catch (e) { next(e); }
    }
}

export default UsuarioController;
