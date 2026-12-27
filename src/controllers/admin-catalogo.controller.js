import multer from 'multer';
import CatalogoVeiculoService from '../services/catalogo-veiculo.service.js';
import { registrarAudit } from '../services/audit.service.js';
import { httpError } from '../utils/errors.js';

export const uploadCatalogo = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB (PDF oficial PBEV tem ~1 MB)
});

class AdminCatalogoController {
    static async listar(req, res, next) {
        try {
            res.status(200).json(await CatalogoVeiculoService.listarAdmin({
                q: req.query.q,
                propulsao: req.query.propulsao,
                limite: req.query.limite,
                pagina: req.query.pagina,
            }));
        } catch (e) { next(e); }
    }

    static async criar(req, res, next) {
        try {
            const criado = await CatalogoVeiculoService.criar(req.body);
            await registrarAudit({
                req,
                acao: 'ADMIN_CRIAR_CATALOGO',
                recurso: 'CatalogoVeiculo',
                recursoId: criado.id,
                detalhes: { marca: criado.marca, modelo: criado.modelo, ano: criado.ano, propulsao: criado.propulsao },
            });
            res.status(201).json(criado);
        } catch (e) { next(e); }
    }

    static async atualizar(req, res, next) {
        try {
            const atualizado = await CatalogoVeiculoService.atualizar(req.params.id, req.body);
            await registrarAudit({
                req,
                acao: 'ADMIN_ATUALIZAR_CATALOGO',
                recurso: 'CatalogoVeiculo',
                recursoId: atualizado.id,
                detalhes: { marca: atualizado.marca, modelo: atualizado.modelo, ano: atualizado.ano },
            });
            res.status(200).json(atualizado);
        } catch (e) { next(e); }
    }

    static async remover(req, res, next) {
        try {
            const removido = await CatalogoVeiculoService.remover(req.params.id);
            await registrarAudit({
                req,
                acao: 'ADMIN_REMOVER_CATALOGO',
                recurso: 'CatalogoVeiculo',
                recursoId: removido.id,
                detalhes: { marca: removido.marca, modelo: removido.modelo, ano: removido.ano },
            });
            res.status(200).json({ message: 'Veículo removido do catálogo global.', id: removido.id });
        } catch (e) { next(e); }
    }

    static async importar(req, res, next) {
        try {
            if (!req.file) throw httpError(400, 'Envie um arquivo .pdf, .csv ou .json no campo "arquivo".');
            const resultado = await CatalogoVeiculoService.importarArquivo({
                buffer: req.file.buffer,
                nomeArquivo: req.file.originalname,
                ano: req.body?.ano ? Number(req.body.ano) : null,
            });
            await registrarAudit({
                req,
                acao: 'ADMIN_IMPORTAR_CATALOGO',
                recurso: 'CatalogoVeiculo',
                detalhes: { arquivo: req.file.originalname, ...resultado },
            });
            res.status(200).json(resultado);
        } catch (e) { next(e); }
    }
}

export default AdminCatalogoController;
