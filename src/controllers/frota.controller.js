import FrotaService from '../services/frota.service.js';
import CatalogoVeiculoService from '../services/catalogo-veiculo.service.js';

class FrotaController {
    static async buscarCatalogoModelos(req, res, next) {
        try {
            res.status(200).json(await CatalogoVeiculoService.buscarModelos({
                q: req.query.q,
                propulsao: req.query.propulsao,
                limite: req.query.limite,
            }));
        } catch (e) { next(e); }
    }
    static async obterCatalogoPorId(req, res, next) {
        try { res.status(200).json(await CatalogoVeiculoService.obterPorId(req.params.catalogoId)); } catch (e) { next(e); }
    }
    static async findAll(req, res, next) {
        try { res.status(200).json(await FrotaService.findAll(req.empresaId)); } catch (e) { next(e); }
    }
    static async findById(req, res, next) {
        try { res.status(200).json(await FrotaService.findById(req.params.id, req.empresaId)); } catch (e) { next(e); }
    }
    static async create(req, res, next) {
        try { res.status(201).json(await FrotaService.create(req.body, req.empresaId)); } catch (e) { next(e); }
    }
    static async put(req, res, next) {
        try { res.status(200).json(await FrotaService.put(req.body, req.params.id, req.empresaId)); } catch (e) { next(e); }
    }
    static async patch(req, res, next) {
        try { res.status(200).json(await FrotaService.patch(req.body, req.params.id, req.empresaId)); } catch (e) { next(e); }
    }
    static async delete(req, res, next) {
        try { res.status(200).json(await FrotaService.delete(req.params.id, req.empresaId)); } catch (e) { next(e); }
    }
}

export default FrotaController;
