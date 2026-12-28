import crypto from 'crypto';
import bcrypt from 'bcrypt';
import UsuarioRepository from '../repositories/usuarios.repository.js';
import ColaboradorRepository from '../repositories/colaboradores.repository.js';
import Empresa from '../models/empresas.model.js';
import ConviteUsuario from '../models/convites.model.js';
import SessaoService from './sessoes.service.js';
import ColaboradorService from './colaboradores.service.js';
import { registrarAceiteLegal } from './legal.service.js';
import { UsuarioDto } from '../dtos/usuarios.dto.js';
import { env } from '../config/env.js';
import { PERFIS_EMPRESA, nivelParaPerfil, perfilPadraoParaNivel, resolverPermissoes } from '../config/permissoes.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

const hash = (senha) => bcrypt.hash(senha, env.bcryptRounds);
const hashToken = (raw) => crypto.createHash('sha256').update(String(raw)).digest('hex');

const normalizarPerfilEPermissoes = (dados, fallbackNivel = 'Colaborador') => {
    const perfil = dados.perfil && PERFIS_EMPRESA[dados.perfil]
        ? dados.perfil
        : perfilPadraoParaNivel(dados.nivelAcesso ?? fallbackNivel);
    const nivelAcesso = nivelParaPerfil(perfil);
    const permissoes = Array.isArray(dados.permissoes) && dados.permissoes.length > 0
        ? resolverPermissoes({ escopo: 'EMPRESA', perfil, nivelAcesso, permissoes: dados.permissoes })
        : [];
    return { perfil, nivelAcesso, permissoes };
};

class UsuarioService {
    static async findAll(empresaId) {
        const [usuarios, colaboradores] = await Promise.all([
            UsuarioRepository.findAll({ empresa: empresaId, escopo: 'EMPRESA' }),
            ColaboradorRepository.findAll({ empresa: empresaId, user_id: { $ne: null } }),
        ]);
        const colabPorUser = new Map(
            colaboradores.map((c) => [String(c.user_id?._id ?? c.user_id), c]),
        );
        return usuarios.map((u) => new UsuarioDto(u, colabPorUser.get(u.id) ?? null));
    }

    static async findById(id, empresaId) {
        const usuario = await UsuarioRepository.findByIdInEmpresa(id, empresaId);
        if (!usuario) throw naoEncontrado('Usuário');
        const colab = await ColaboradorRepository.findByUserId(id, empresaId);
        return new UsuarioDto(usuario, colab);
    }

    static async verificarCotaUsuarios(empresaId) {
        const empresa = await Empresa.findById(empresaId).lean();
        const limite = empresa?.limites?.maxUsuarios;
        if (!limite) return;
        const ativos = await UsuarioRepository.count({ empresa: empresaId, escopo: 'EMPRESA', ativo: { $ne: false } });
        if (ativos >= limite) {
            throw httpError(403, `Limite de usuários ativos do plano ${empresa.plano} atingido (${limite}). Colaboradores sem login são ilimitados.`);
        }
    }

    // Cria usuário podendo: (a) vincular a colaborador existente sem login (`colaboradorId`),
    // (b) criar também o cadastro de colaborador (`criarColaborador`), ou (c) criar apenas acesso administrativo.
    static async create(dados, empresaId) {
        await this.verificarCotaUsuarios(empresaId);

        let colaboradorExistente = null;
        if (dados.colaboradorId) {
            colaboradorExistente = await ColaboradorRepository.findByIdInEmpresa(dados.colaboradorId, empresaId);
            if (!colaboradorExistente) throw httpError(404, 'Colaborador selecionado não encontrado nesta empresa.');
            if (colaboradorExistente.user_id) throw httpError(409, 'Este colaborador já possui uma conta de acesso vinculada.');
        }

        let dadosColabCalculados = null;
        if (!colaboradorExistente && dados.criarColaborador) {
            dadosColabCalculados = ColaboradorService.calcularDados(dados.criarColaborador);
        }

        const { perfil, nivelAcesso, permissoes } = normalizarPerfilEPermissoes(dados);
        const nomeFinal = dados.nome?.trim() || colaboradorExistente?.nome;

        const senhaEfetiva = dados.senha && String(dados.senha).trim()
            ? String(dados.senha)
            : crypto.randomBytes(32).toString('hex');

        const novo = await UsuarioRepository.create({
            nome: nomeFinal,
            email: dados.email,
            escopo: 'EMPRESA',
            empresa: empresaId,
            nivelAcesso,
            perfil,
            permissoes,
            ativo: true,
            senha: await hash(senhaEfetiva),
        });

        let colabVinculado = null;
        try {
            if (colaboradorExistente) {
                colabVinculado = await ColaboradorRepository.updateInEmpresa(
                    { user_id: novo._id, nome: nomeFinal },
                    colaboradorExistente._id,
                    empresaId,
                );
            } else if (dados.criarColaborador && dadosColabCalculados) {
                colabVinculado = await ColaboradorRepository.create({
                    empresa: empresaId,
                    nome: nomeFinal,
                    user_id: novo._id,
                    funcao: dados.criarColaborador.funcao,
                    horaInicioExpediente: Number(dados.criarColaborador.horaInicioExpediente),
                    ...dadosColabCalculados,
                });
            }
        } catch (err) {
            // Rollback do usuário se a vinculação/criação de colaborador falhar.
            await UsuarioRepository.delete(novo._id).catch(() => {});
            throw err;
        }

        return new UsuarioDto(novo, colabVinculado);
    }

    static async atualizar(dados, id, empresaId, solicitante) {
        const salvo = await UsuarioRepository.findByIdInEmpresa(id, empresaId);
        if (!salvo) throw naoEncontrado('Usuário');

        const novoPerfil = dados.perfil && PERFIS_EMPRESA[dados.perfil]
            ? dados.perfil
            : dados.nivelAcesso
                ? perfilPadraoParaNivel(dados.nivelAcesso)
                : salvo.perfil;
        const novoNivel = nivelParaPerfil(novoPerfil);
        const novoAtivo = dados.ativo !== undefined ? Boolean(dados.ativo) : salvo.ativo;

        if (solicitante?.id === id && !novoAtivo) {
            throw httpError(409, 'Você não pode desativar o próprio usuário.');
        }

        if ((salvo.perfil === 'ADMIN_EMPRESA' || salvo.nivelAcesso === 'Gestor') && (novoPerfil !== 'ADMIN_EMPRESA' || !novoAtivo)) {
            await this.garantirOutroAdmin(id, empresaId);
        }

        if (!salvo.ativo && novoAtivo) {
            await this.verificarCotaUsuarios(empresaId);
        }

        const update = {
            nome: dados.nome ?? salvo.nome,
            email: dados.email ?? salvo.email,
            perfil: novoPerfil,
            nivelAcesso: novoNivel,
            ativo: novoAtivo,
        };
        if (Array.isArray(dados.permissoes)) {
            update.permissoes = dados.permissoes.length > 0
                ? resolverPermissoes({ escopo: 'EMPRESA', perfil: novoPerfil, nivelAcesso: novoNivel, permissoes: dados.permissoes })
                : [];
        }
        if (dados.senha) {
            update.senha = await hash(dados.senha);
            await SessaoService.revogarTodasDoUsuario(id, 'TROCA_SENHA');
        }
        if (!novoAtivo) {
            await SessaoService.revogarTodasDoUsuario(id, 'USUARIO_DESATIVADO');
        }

        let colab = await ColaboradorRepository.findByUserId(id, empresaId);
        let colabAlvo = null;
        let colabCalc = null;
        if (!colab && dados.colaboradorId) {
            colabAlvo = await ColaboradorRepository.findByIdInEmpresa(dados.colaboradorId, empresaId);
            if (!colabAlvo) throw httpError(404, 'Colaborador selecionado não encontrado nesta empresa.');
            if (colabAlvo.user_id) throw httpError(409, 'Este colaborador já possui acesso vinculado.');
        } else if (!colab && dados.criarColaborador) {
            colabCalc = ColaboradorService.calcularDados(dados.criarColaborador);
        }

        const atualizado = await UsuarioRepository.update(update, id);

        // Permite vincular/criar perfil de campo também ao editar um usuário sem colaborador associado.
        if (colabAlvo) {
            colab = await ColaboradorRepository.updateInEmpresa({ user_id: atualizado._id, nome: atualizado.nome }, colabAlvo._id, empresaId);
        } else if (colabCalc) {
            colab = await ColaboradorRepository.create({
                empresa: empresaId,
                nome: atualizado.nome,
                user_id: atualizado._id,
                funcao: dados.criarColaborador.funcao,
                horaInicioExpediente: Number(dados.criarColaborador.horaInicioExpediente),
                ...colabCalc,
            });
        }

        return new UsuarioDto(atualizado, colab);
    }

    static put(dados, id, empresaId, solicitante) { return this.atualizar(dados, id, empresaId, solicitante); }
    static patch(dados, id, empresaId, solicitante) { return this.atualizar(dados, id, empresaId, solicitante); }

    static async delete(id, empresaId, solicitante) {
        const salvo = await UsuarioRepository.findByIdInEmpresa(id, empresaId);
        if (!salvo) throw naoEncontrado('Usuário');

        if (solicitante?.id === id) throw httpError(409, 'Você não pode remover o próprio usuário.');
        if (salvo.perfil === 'ADMIN_EMPRESA' || salvo.nivelAcesso === 'Gestor') {
            await this.garantirOutroAdmin(id, empresaId);
        }

        await SessaoService.revogarTodasDoUsuario(id, 'USUARIO_REMOVIDO');
        // Mantém o cadastro de colaborador desvinculado para preservar histórico operacional.
        await ColaboradorRepository.unlinkUserId(id);
        await UsuarioRepository.delete(id);
        return new UsuarioDto(salvo);
    }

    static async garantirOutroAdmin(idExcluido, empresaId) {
        const outros = await UsuarioRepository.count({
            empresa: empresaId,
            escopo: 'EMPRESA',
            ativo: { $ne: false },
            $or: [{ perfil: 'ADMIN_EMPRESA' }, { nivelAcesso: 'Gestor' }],
            _id: { $ne: idExcluido },
        });
        if (outros === 0) throw httpError(409, 'A empresa não pode ficar sem nenhum Administrador ativo.');
    }

    // Fluxo de convite por link com expiração de 72h.
    static async listarConvites(empresaId) {
        const lista = await ConviteUsuario.find({ empresa: empresaId, usadoEm: null, expiraEm: { $gt: new Date() } }).sort({ createdAt: -1 }).lean();
        return lista.map((c) => ({
            id: String(c._id),
            nome: c.nome,
            email: c.email,
            perfil: c.perfil,
            permissoes: c.permissoes,
            expiraEm: c.expiraEm,
            createdAt: c.createdAt,
        }));
    }

    static async criarConvite(dados, empresaId, solicitante) {
        await this.verificarCotaUsuarios(empresaId);
        const email = String(dados.email).trim().toLowerCase();
        if (await UsuarioRepository.findByEmail(email)) {
            throw httpError(409, 'Já existe um usuário cadastrado com este e-mail.');
        }

        const { perfil, permissoes } = normalizarPerfilEPermissoes(dados);
        const token = crypto.randomBytes(32).toString('hex');
        const expiraEm = new Date(Date.now() + 72 * 60 * 60 * 1000);

        const convite = await ConviteUsuario.create({
            empresa: empresaId,
            nome: dados.nome.trim(),
            email,
            perfil,
            permissoes,
            tokenHash: hashToken(token),
            expiraEm,
            criadoPor: solicitante.id,
        });

        return {
            id: String(convite._id),
            nome: convite.nome,
            email: convite.email,
            perfil: convite.perfil,
            expiraEm: convite.expiraEm,
            token,
            linkConvite: `/login?convite=${token}`,
        };
    }

    static async cancelarConvite(id, empresaId) {
        const removido = await ConviteUsuario.findOneAndDelete({ _id: id, empresa: empresaId });
        if (!removido) throw naoEncontrado('Convite');
        return { id: String(removido._id) };
    }

    static async aceitarConvite({ token, senha, aceiteTermos, req }) {
        if (!aceiteTermos) {
            throw httpError(400, 'É obrigatório aceitar os Termos de Uso e a Política de Privacidade.');
        }
        const convite = await ConviteUsuario.findOne({
            tokenHash: hashToken(token),
            usadoEm: null,
            expiraEm: { $gt: new Date() },
        });
        if (!convite) throw httpError(400, 'Convite inválido ou expirado.');

        await this.verificarCotaUsuarios(convite.empresa);

        const usuario = await UsuarioRepository.create({
            nome: convite.nome,
            email: convite.email,
            escopo: 'EMPRESA',
            empresa: convite.empresa,
            perfil: convite.perfil,
            nivelAcesso: nivelParaPerfil(convite.perfil),
            permissoes: convite.permissoes,
            ativo: true,
            senha: await hash(senha),
        });

        convite.usadoEm = new Date();
        await convite.save();
        await registrarAceiteLegal({ usuarioId: usuario._id, empresaId: convite.empresa, req });

        return new UsuarioDto(usuario);
    }
}

export default UsuarioService;
