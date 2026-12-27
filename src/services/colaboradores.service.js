import bcrypt from 'bcrypt';
import ColaboradorRepository from '../repositories/colaboradores.repository.js';
import UsuarioRepository from '../repositories/usuarios.repository.js';
import Empresa from '../models/empresas.model.js';
import { ColaboradorDto } from '../dtos/colaboradores.dto.js';
import { env } from '../config/env.js';
import { PERFIS_EMPRESA, nivelParaPerfil, resolverPermissoes } from '../config/permissoes.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

const JORNADA_ESTAGIARIO_H = 6;
const JORNADA_PADRAO_H = 8;

const criarContaParaColaborador = async ({ criarUsuario, nome, empresaId }) => {
    const empresa = await Empresa.findById(empresaId).lean();
    const limite = empresa?.limites?.maxUsuarios;
    if (limite) {
        const ativos = await UsuarioRepository.count({ empresa: empresaId, escopo: 'EMPRESA', ativo: { $ne: false } });
        if (ativos >= limite) {
            throw httpError(403, `Limite de usuários ativos do plano ${empresa.plano} atingido (${limite}).`);
        }
    }
    const email = String(criarUsuario.email).trim().toLowerCase();
    if (await UsuarioRepository.findByEmail(email)) {
        throw httpError(409, 'Já existe um usuário cadastrado com este e-mail.');
    }

    const perfil = criarUsuario.perfil && PERFIS_EMPRESA[criarUsuario.perfil] ? criarUsuario.perfil : 'TECNICO_CAMPO';
    const nivelAcesso = nivelParaPerfil(perfil);
    const permissoes = Array.isArray(criarUsuario.permissoes) && criarUsuario.permissoes.length > 0
        ? resolverPermissoes({ escopo: 'EMPRESA', perfil, nivelAcesso, permissoes: criarUsuario.permissoes })
        : [];

    return UsuarioRepository.create({
        nome,
        email,
        escopo: 'EMPRESA',
        empresa: empresaId,
        nivelAcesso,
        perfil,
        permissoes,
        ativo: true,
        senha: await bcrypt.hash(criarUsuario.senha, env.bcryptRounds),
    });
};

class ColaboradorService {
    static async findAll(empresaId) {
        return (await ColaboradorRepository.findAll({ empresa: empresaId })).map((c) => new ColaboradorDto(c));
    }

    static async findById(id, empresaId) {
        const colaborador = await ColaboradorRepository.findByIdInEmpresa(id, empresaId);
        if (!colaborador) throw naoEncontrado('Colaborador');
        return new ColaboradorDto(colaborador);
    }

    // Regra de negócio: jornada definida pela função; fim = início + jornada.
    // O expediente não pode atravessar a meia-noite (as rotas são planejadas dentro de um único dia).
    static calcularDados({ funcao, horaInicioExpediente }) {
        const horasTrabalhoPorDia = funcao === 'Estagiário' ? JORNADA_ESTAGIARIO_H : JORNADA_PADRAO_H;
        const horaFimExpediente = Number(horaInicioExpediente) + horasTrabalhoPorDia;

        if (horaFimExpediente > 24) {
            throw httpError(422, `Início às ${horaInicioExpediente}h com jornada de ${horasTrabalhoPorDia}h ultrapassa a meia-noite. Informe um início até ${24 - horasTrabalhoPorDia}h.`);
        }
        return { horasTrabalhoPorDia, horaFimExpediente };
    }

    // Suporta 3 fluxos: (1) sem login, (2) vincular usuário existente (`user_id`), (3) criar conta de acesso agora (`criarUsuario`).
    static async create(dados, empresaId) {
        const calculado = this.calcularDados(dados);

        let userId = null;
        let usuarioCriado = null;
        let nome = dados.nome?.trim() || '';

        if (dados.user_id) {
            const usuario = await UsuarioRepository.findByIdInEmpresa(dados.user_id, empresaId);
            if (!usuario) throw httpError(404, 'Usuário informado não existe nesta empresa.');
            if (await ColaboradorRepository.findByUserId(dados.user_id, empresaId)) {
                throw httpError(409, 'Usuário informado já está vinculado a um colaborador.');
            }
            userId = usuario._id;
            if (!nome) nome = usuario.nome;
        } else if (dados.criarUsuario) {
            if (!nome) throw httpError(400, 'Informe o nome do colaborador para criar a conta de acesso.');
            usuarioCriado = await criarContaParaColaborador({ criarUsuario: dados.criarUsuario, nome, empresaId });
            userId = usuarioCriado._id;
        }

        if (!nome) throw httpError(400, 'Informe o nome do colaborador ou selecione um usuário.');

        const habilidades = Array.isArray(dados.habilidades)
            ? [...new Set(dados.habilidades.map((h) => String(h).trim()).filter(Boolean))]
            : [];
        const podeDirigir = Boolean(dados.podeDirigir);
        const categoriaCnh = podeDirigir ? String(dados.categoriaCnh ?? 'B') : '';

        try {
            const novo = await ColaboradorRepository.create({
                empresa: empresaId,
                nome,
                user_id: userId,
                funcao: dados.funcao,
                horaInicioExpediente: dados.horaInicioExpediente,
                habilidades,
                podeDirigir,
                categoriaCnh,
                custoHora: Number(dados.custoHora ?? 0),
                metaUtilizacaoPct: Number(dados.metaUtilizacaoPct ?? 80),
                ...calculado,
            });
            return new ColaboradorDto(novo);
        } catch (err) {
            if (usuarioCriado) await UsuarioRepository.delete(usuarioCriado._id).catch(() => {});
            throw err;
        }
    }

    static async atualizar(dados, id, empresaId) {
        const salvo = await ColaboradorRepository.findByIdInEmpresa(id, empresaId);
        if (!salvo) throw naoEncontrado('Colaborador');

        const mesclado = {
            funcao: dados.funcao ?? salvo.funcao,
            horaInicioExpediente: dados.horaInicioExpediente ?? salvo.horaInicioExpediente,
        };
        const update = { ...mesclado, ...this.calcularDados(mesclado) };
        const nomeFinal = dados.nome !== undefined && dados.nome.trim() ? dados.nome.trim() : salvo.nome;
        update.nome = nomeFinal;
        if (dados.ativo !== undefined) update.ativo = Boolean(dados.ativo);
        if (Array.isArray(dados.habilidades)) {
            update.habilidades = [...new Set(dados.habilidades.map((h) => String(h).trim()).filter(Boolean))];
        }
        if (dados.podeDirigir !== undefined) {
            update.podeDirigir = Boolean(dados.podeDirigir);
            if (!update.podeDirigir) update.categoriaCnh = '';
        }
        if (dados.categoriaCnh !== undefined && (update.podeDirigir ?? salvo.podeDirigir)) {
            update.categoriaCnh = String(dados.categoriaCnh);
        }
        if (dados.custoHora !== undefined) update.custoHora = Number(dados.custoHora);
        if (dados.metaUtilizacaoPct !== undefined) update.metaUtilizacaoPct = Number(dados.metaUtilizacaoPct);

        let usuarioCriado = null;
        if (dados.criarUsuario) {
            if (salvo.user_id) throw httpError(409, 'Este colaborador já possui conta de acesso vinculada.');
            usuarioCriado = await criarContaParaColaborador({ criarUsuario: dados.criarUsuario, nome: nomeFinal, empresaId });
            update.user_id = usuarioCriado._id;
        } else if (dados.user_id !== undefined) {
            if (dados.user_id === null || dados.user_id === '') {
                update.user_id = null;
            } else {
                const usuario = await UsuarioRepository.findByIdInEmpresa(dados.user_id, empresaId);
                if (!usuario) throw httpError(404, 'Usuário informado não existe nesta empresa.');
                const jaVinculado = await ColaboradorRepository.findByUserId(dados.user_id, empresaId);
                if (jaVinculado && String(jaVinculado._id) !== String(id)) {
                    throw httpError(409, 'Este usuário já está vinculado a outro colaborador.');
                }
                update.user_id = usuario._id;
            }
        }

        try {
            const atualizado = await ColaboradorRepository.updateInEmpresa(update, id, empresaId);
            return new ColaboradorDto(atualizado);
        } catch (err) {
            if (usuarioCriado) await UsuarioRepository.delete(usuarioCriado._id).catch(() => {});
            throw err;
        }
    }

    static put(dados, id, empresaId) { return this.atualizar(dados, id, empresaId); }
    static patch(dados, id, empresaId) { return this.atualizar(dados, id, empresaId); }

    static async delete(id, empresaId) {
        const salvo = await ColaboradorRepository.findByIdInEmpresa(id, empresaId);
        if (!salvo) throw naoEncontrado('Colaborador');
        await ColaboradorRepository.deleteInEmpresa(id, empresaId);
        return new ColaboradorDto(salvo);
    }
}

export default ColaboradorService;
