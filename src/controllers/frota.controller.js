import FrotaService from '../services/frota.service.js';
import CatalogoVeiculoService from '../services/catalogo-veiculo.service.js';
import FipeService from '../services/fipe.service.js';

class FrotaController {
    static async buscarCatalogoModelos(req, res, next) {
        try {
            const termo = String(req.query.q ?? '').trim();
            const propulsao = String(req.query.propulsao ?? '').trim().toUpperCase();
            const limite = Math.min(60, Math.max(5, Number(req.query.limite) || 30));

            const [locais, fipe] = await Promise.all([
                CatalogoVeiculoService.buscarModelos({ q: termo, propulsao, limite }),
                termo.length >= 2
                    ? FipeService.buscarUnificado(termo, { limite: 12, propulsao }).catch(() => [])
                    : Promise.resolve([]),
            ]);

            const combinados = [...locais];
            for (const item of fipe) {
                if (combinados.length >= limite) break;
                combinados.push(item);
            }
            res.status(200).json(combinados.slice(0, limite));
        } catch (e) { next(e); }
    }
    static async obterCatalogoPorId(req, res, next) {
        try { res.status(200).json(await CatalogoVeiculoService.obterPorId(req.params.catalogoId)); } catch (e) { next(e); }
    }
    static async fipeMarcas(req, res, next) {
        try { res.status(200).json(await FipeService.listarMarcas(req.query.tipo)); } catch (e) { next(e); }
    }
    static async fipeModelos(req, res, next) {
        try { res.status(200).json(await FipeService.listarModelos(req.query.tipo, req.query.marcaId)); } catch (e) { next(e); }
    }
    static async fipeAnos(req, res, next) {
        try { res.status(200).json(await FipeService.listarAnos(req.query.tipo, req.query.marcaId, req.query.modeloId)); } catch (e) { next(e); }
    }
    static async fipeDetalhe(req, res, next) {
        try {
            res.status(200).json(await FipeService.obterFichaHibrida(
                req.query.tipo,
                req.query.marcaId,
                req.query.modeloId,
                req.query.anoId,
            ));
        } catch (e) { next(e); }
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
