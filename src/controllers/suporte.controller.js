import ChamadoSuporte, { CATEGORIAS_CHAMADO, PRIORIDADES_CHAMADO } from '../models/chamados.model.js';
import { registrarAudit } from '../services/audit.service.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

const paraDtoEmpresa = (c) => ({
    id: String(c._id),
    titulo: c.titulo,
    categoria: c.categoria,
    prioridade: c.prioridade,
    status: c.status,
    abertoPorNome: c.abertoPorNome,
    rotaRelacionada: c.rotaRelacionada ? String(c.rotaRelacionada) : null,
    // Empresa nunca vê notas internas da equipe Opten.
    mensagens: (c.mensagens || []).filter((m) => !m.interna),
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
});

class SuporteController {
    static async listar(req, res, next) {
        try {
            const chamados = await ChamadoSuporte.find({ empresa: req.empresaId }).sort({ updatedAt: -1 }).lean();
            res.status(200).json(chamados.map(paraDtoEmpresa));
        } catch (error) {
            next(error);
        }
    }

    static async criar(req, res, next) {
        try {
            const { titulo, categoria = 'Dúvida', prioridade = 'Média', mensagem, rotaRelacionada = null } = req.body ?? {};
            if (!titulo?.trim() || !mensagem?.trim()) {
                throw httpError(400, 'Informe o título e a descrição do chamado.');
            }
            if (!CATEGORIAS_CHAMADO.includes(categoria)) throw httpError(400, 'Categoria de chamado inválida.');
            if (!PRIORIDADES_CHAMADO.includes(prioridade)) throw httpError(400, 'Prioridade de chamado inválida.');

            const criado = await ChamadoSuporte.create({
                empresa: req.empresaId,
                abertoPor: req.usuario.id,
                abertoPorNome: req.usuario.nome,
                titulo: titulo.trim(),
                categoria,
                prioridade,
                rotaRelacionada: rotaRelacionada || null,
                mensagens: [{
                    autor: req.usuario.id,
                    autorNome: req.usuario.nome,
                    escopoAutor: 'EMPRESA',
                    texto: mensagem.trim(),
                    interna: false,
                }],
            });

            await registrarAudit({ req, acao: 'ABRIR_CHAMADO', recurso: 'ChamadoSuporte', recursoId: criado._id });
            res.status(201).json(paraDtoEmpresa(criado.toObject()));
        } catch (error) {
            next(error);
        }
    }

    static async responder(req, res, next) {
        try {
            const { texto } = req.body ?? {};
            if (!texto?.trim()) throw httpError(400, 'Informe o texto da mensagem.');

            const chamado = await ChamadoSuporte.findOne({ _id: req.params.id, empresa: req.empresaId });
            if (!chamado) throw naoEncontrado('Chamado');

            chamado.mensagens.push({
                autor: req.usuario.id,
                autorNome: req.usuario.nome,
                escopoAutor: 'EMPRESA',
                texto: texto.trim(),
                interna: false,
            });
            if (chamado.status === 'AGUARDANDO_CLIENTE' || chamado.status === 'RESOLVIDO') {
                chamado.status = 'ABERTO';
            }
            await chamado.save();
            res.status(200).json(paraDtoEmpresa(chamado.toObject()));
        } catch (error) {
            next(error);
        }
    }
}

export default SuporteController;
