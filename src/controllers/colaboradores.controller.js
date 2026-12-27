import ColaboradorService from '../services/colaboradores.service.js';
import JornadaService from '../services/jornada.service.js';

class ColaboradorController {
    static async findAll(req, res, next) {
        try { res.status(200).json(await ColaboradorService.findAll(req.empresaId)); } catch (e) { next(e); }
    }
    static async findById(req, res, next) {
        try { res.status(200).json(await ColaboradorService.findById(req.params.id, req.empresaId)); } catch (e) { next(e); }
    }
    static async create(req, res, next) {
        try { res.status(201).json(await ColaboradorService.create(req.body, req.empresaId)); } catch (e) { next(e); }
    }
    static async put(req, res, next) {
        try { res.status(200).json(await ColaboradorService.put(req.body, req.params.id, req.empresaId)); } catch (e) { next(e); }
    }
    static async patch(req, res, next) {
        try { res.status(200).json(await ColaboradorService.patch(req.body, req.params.id, req.empresaId)); } catch (e) { next(e); }
    }
    static async delete(req, res, next) {
        try { res.status(200).json(await ColaboradorService.delete(req.params.id, req.empresaId)); } catch (e) { next(e); }
    }
    static async resumoJornada(req, res, next) {
        try { res.status(200).json(await JornadaService.resumoMensal(req.empresaId, req.query.periodo)); } catch (e) { next(e); }
    }
    static async registrarJornada(req, res, next) {
        try { res.status(201).json(await JornadaService.registrarApontamento(req.params.id, req.empresaId, req.body)); } catch (e) { next(e); }
    }
    static async removerJornada(req, res, next) {
        try { res.status(200).json(await JornadaService.removerApontamento(req.params.registroId, req.empresaId)); } catch (e) { next(e); }
    }
    static async adicionarAusencia(req, res, next) {
        try { res.status(201).json(await JornadaService.adicionarAusencia(req.params.id, req.empresaId, req.body ?? {})); } catch (e) { next(e); }
    }
    static async removerAusencia(req, res, next) {
        try { res.status(200).json(await JornadaService.removerAusencia(req.params.id, req.params.ausenciaId, req.empresaId)); } catch (e) { next(e); }
    }
}

export default ColaboradorController;
