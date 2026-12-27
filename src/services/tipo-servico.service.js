import TipoServico from '../models/tipo-servico.model.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

const PADROES_INICIAIS = [
    {
        nome: 'Instalação',
        descricao: 'Instalação completa de sistemas fotovoltaicos com transporte de painéis e estrutura.',
        cor: '#10b981',
        icone: 'sun',
        duracaoPadraoMin: 120,
        demandaCargaPadrao: 2,
        veiculoPrioritario: 'CARGA',
        equipeMinima: { quantidade: 2, funcoesObrigatorias: ['Técnico', 'Ajudante'], habilidadesObrigatorias: ['NR-10', 'NR-35'] },
    },
    {
        nome: 'Manutenção',
        descricao: 'Manutenção preventiva, corretiva ou inspeção técnica em campo.',
        cor: '#2563eb',
        icone: 'wrench',
        duracaoPadraoMin: 60,
        demandaCargaPadrao: 1,
        veiculoPrioritario: 'ELETRICO',
        equipeMinima: { quantidade: 1, funcoesObrigatorias: ['Técnico'], habilidadesObrigatorias: ['NR-10'] },
    },
];

const formatar = (d) => ({
    id: String(d._id ?? d.id),
    nome: d.nome,
    descricao: d.descricao ?? '',
    cor: d.cor ?? '#10b981',
    icone: d.icone ?? 'wrench',
    duracaoPadraoMin: d.duracaoPadraoMin ?? 60,
    demandaCargaPadrao: d.demandaCargaPadrao ?? 1,
    veiculoPrioritario: d.veiculoPrioritario ?? 'INDIFERENTE',
    equipeMinima: {
        quantidade: d.equipeMinima?.quantidade ?? 1,
        funcoesObrigatorias: d.equipeMinima?.funcoesObrigatorias ?? [],
        habilidadesObrigatorias: d.equipeMinima?.habilidadesObrigatorias ?? [],
    },
    ativo: d.ativo ?? true,
});

const sanitizarPayload = (dados) => {
    const out = {};
    if (dados.nome !== undefined) out.nome = String(dados.nome).trim();
    if (dados.descricao !== undefined) out.descricao = String(dados.descricao).trim();
    if (dados.cor !== undefined) out.cor = String(dados.cor).trim();
    if (dados.icone !== undefined) out.icone = dados.icone;
    if (dados.duracaoPadraoMin !== undefined) out.duracaoPadraoMin = Number(dados.duracaoPadraoMin);
    if (dados.demandaCargaPadrao !== undefined) out.demandaCargaPadrao = Number(dados.demandaCargaPadrao);
    if (dados.veiculoPrioritario !== undefined) out.veiculoPrioritario = dados.veiculoPrioritario;
    if (dados.ativo !== undefined) out.ativo = Boolean(dados.ativo);
    if (dados.equipeMinima && typeof dados.equipeMinima === 'object') {
        out.equipeMinima = {
            quantidade: Number(dados.equipeMinima.quantidade ?? 1),
            funcoesObrigatorias: Array.isArray(dados.equipeMinima.funcoesObrigatorias) ? dados.equipeMinima.funcoesObrigatorias : [],
            habilidadesObrigatorias: Array.isArray(dados.equipeMinima.habilidadesObrigatorias)
                ? dados.equipeMinima.habilidadesObrigatorias.map((h) => String(h).trim()).filter(Boolean)
                : [],
        };
    }
    return out;
};

class TipoServicoService {
    static async garantirPadroes(empresaId) {
        const total = await TipoServico.countDocuments({ empresa: empresaId });
        if (total > 0) return;
        await TipoServico.insertMany(
            PADROES_INICIAIS.map((p) => ({ ...p, empresa: empresaId })),
            { ordered: false },
        ).catch(() => {});
    }

    static async findAll(empresaId) {
        await this.garantirPadroes(empresaId);
        const lista = await TipoServico.find({ empresa: empresaId }).sort({ ativo: -1, nome: 1 }).lean();
        return lista.map(formatar);
    }

    static async findById(id, empresaId) {
        const doc = await TipoServico.findOne({ _id: id, empresa: empresaId }).lean();
        if (!doc) throw naoEncontrado('Tipo de serviço');
        return formatar(doc);
    }

    static async resolverParaCliente({ tipoServicoId, tipoServico }, empresaId) {
        await this.garantirPadroes(empresaId);
        if (tipoServicoId) {
            const porId = await TipoServico.findOne({ _id: tipoServicoId, empresa: empresaId }).lean();
            if (!porId) throw httpError(404, 'Tipo de serviço selecionado não pertence a esta empresa.');
            return porId;
        }
        if (tipoServico) {
            const porNome = await TipoServico.findOne({
                empresa: empresaId,
                nome: new RegExp(`^${String(tipoServico).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
            }).lean();
            if (porNome) return porNome;
        }
        return null;
    }

    static async create(dados, empresaId) {
        await this.garantirPadroes(empresaId);
        const doc = await TipoServico.create({ ...sanitizarPayload(dados), empresa: empresaId });
        return formatar(doc.toObject());
    }

    static async atualizar(dados, id, empresaId) {
        const doc = await TipoServico.findOneAndUpdate(
            { _id: id, empresa: empresaId },
            { $set: sanitizarPayload(dados) },
            { new: true, runValidators: true },
        ).lean();
        if (!doc) throw naoEncontrado('Tipo de serviço');
        return formatar(doc);
    }

    static async delete(id, empresaId) {
        const total = await TipoServico.countDocuments({ empresa: empresaId });
        if (total <= 1) {
            throw httpError(409, 'Mantenha pelo menos um tipo de serviço cadastrado na empresa.');
        }
        const removido = await TipoServico.findOneAndDelete({ _id: id, empresa: empresaId }).lean();
        if (!removido) throw naoEncontrado('Tipo de serviço');
        return formatar(removido);
    }
}

export default TipoServicoService;
