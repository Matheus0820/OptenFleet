import ColaboradorService from '../services/colaboradores.service.js';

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
}

export default ColaboradorController;
