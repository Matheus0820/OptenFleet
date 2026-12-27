import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import Sessao from '../models/sessoes.model.js';
import Usuario from '../models/usuarios.model.js';
import Empresa from '../models/empresas.model.js';
import ConfiguracaoService from './configuracoes.service.js';
import { env } from '../config/env.js';
import { resolverPermissoes } from '../config/permissoes.js';
import { httpError } from '../utils/errors.js';

export const REFRESH_COOKIE = 'opten_rt';
const ACCESS_EXPIRES_IN = '15m';
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias (sujeito ao timeout de inatividade)
const ATUALIZACAO_MIN_INTERVALO_MS = 30_000;

const hashToken = (raw) => crypto.createHash('sha256').update(String(raw)).digest('hex');
const gerarRefreshToken = () => crypto.randomBytes(48).toString('hex');

const opcoesCookie = () => ({
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'strict',
    path: '/api/auth',
    maxAge: REFRESH_TTL_MS,
});

const montarPayload = (usuario, sessaoId, impersonadoPor = null, empresaOverride = null) => {
    const empresaId = empresaOverride ?? (usuario.empresa ? String(usuario.empresa._id ?? usuario.empresa) : null);
    const escopo = empresaOverride ? 'EMPRESA' : (usuario.escopo ?? 'EMPRESA');
    const perfil = empresaOverride ? 'ADMIN_EMPRESA' : (usuario.perfil ?? (escopo === 'OPTEN_ADMIN' ? 'OPTEN_ADMIN' : (usuario.nivelAcesso === 'Gestor' ? 'ADMIN_EMPRESA' : 'TECNICO_CAMPO')));
    const nivelAcesso = empresaOverride ? 'Gestor' : usuario.nivelAcesso;
    const permissoes = resolverPermissoes({ escopo, perfil, nivelAcesso, permissoes: empresaOverride ? [] : usuario.permissoes });

    return {
        id: String(usuario._id ?? usuario.id),
        sid: String(sessaoId),
        login: usuario.email,
        nome: usuario.nome,
        escopo,
        empresaId,
        nivelAcesso,
        perfil,
        permissoes,
        ...(impersonadoPor && { impersonadoPor: String(impersonadoPor) }),
    };
};

class SessaoService {
    static async criar({ usuario, req, res, impersonadoPor = null, empresaOverride = null }) {
        const config = await ConfiguracaoService.obter();
        const rawRefresh = gerarRefreshToken();
        const empresaId = empresaOverride ?? (usuario.empresa ? String(usuario.empresa._id ?? usuario.empresa) : null);

        const sessao = await Sessao.create({
            usuario: usuario._id ?? usuario.id,
            empresa: empresaId,
            refreshTokenHash: hashToken(rawRefresh),
            familia: crypto.randomUUID(),
            ultimaAtividadeEm: new Date(),
            expiraEm: new Date(Date.now() + REFRESH_TTL_MS),
            impersonadoPor,
            ip: req?.ip ?? '',
            userAgent: String(req?.headers?.['user-agent'] ?? '').slice(0, 250),
        });

        const payload = montarPayload(usuario, sessao._id, impersonadoPor, empresaOverride);
        const accessToken = jwt.sign(payload, env.jwtSecret, { algorithm: 'HS256', expiresIn: ACCESS_EXPIRES_IN });

        if (res) res.cookie(REFRESH_COOKIE, rawRefresh, opcoesCookie());

        return {
            accessToken,
            payload,
            sessao,
            configuracaoSessao: {
                timeoutInatividadeMin: config.seguranca.timeoutInatividadeMin,
                avisoInatividadeSeg: config.seguranca.avisoInatividadeSeg,
            },
        };
    }

    static async validarAtividade(sid, { forcarAtualizacao = false } = {}) {
        if (!sid || mongoose.connection.readyState !== 1) return null;

        const [sessao, config] = await Promise.all([
            Sessao.findById(sid),
            ConfiguracaoService.obter(),
        ]);

        if (!sessao || sessao.revogadaEm || sessao.expiraEm < new Date()) {
            const err = httpError(401, 'Sessão inválida ou encerrada.');
            err.code = 'SESSION_REVOKED';
            throw err;
        }

        const timeoutMs = config.seguranca.timeoutInatividadeMin * 60 * 1000;
        const inativoMs = Date.now() - new Date(sessao.ultimaAtividadeEm).getTime();

        if (inativoMs > timeoutMs) {
            sessao.revogadaEm = new Date();
            sessao.motivoRevogacao = 'INATIVIDADE';
            await sessao.save();
            const err = httpError(401, 'Sessão encerrada por inatividade.');
            err.code = 'SESSION_IDLE_EXPIRED';
            throw err;
        }

        if (forcarAtualizacao || inativoMs >= ATUALIZACAO_MIN_INTERVALO_MS) {
            sessao.ultimaAtividadeEm = new Date();
            await sessao.save();
        }

        return {
            sessao,
            timeoutInatividadeMin: config.seguranca.timeoutInatividadeMin,
            avisoInatividadeSeg: config.seguranca.avisoInatividadeSeg,
            ultimaAtividadeEm: sessao.ultimaAtividadeEm,
        };
    }

    static async refresh(rawRefresh, req, res) {
        if (!rawRefresh) throw httpError(401, 'Sessão expirada. Faça login novamente.');

        const sessao = await Sessao.findOne({ refreshTokenHash: hashToken(rawRefresh) });
        if (!sessao) {
            throw httpError(401, 'Sessão inválida. Faça login novamente.');
        }

        if (sessao.revogadaEm) {
            // Reuso de refresh token revogado -> invalida toda a família por segurança.
            await Sessao.updateMany(
                { familia: sessao.familia, revogadaEm: null },
                { $set: { revogadaEm: new Date(), motivoRevogacao: 'REUSO_DETECTADO' } },
            );
            res?.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
            throw httpError(401, 'Sessão revogada por segurança. Faça login novamente.');
        }

        const config = await ConfiguracaoService.obter();
        const timeoutMs = config.seguranca.timeoutInatividadeMin * 60 * 1000;
        const inativoMs = Date.now() - new Date(sessao.ultimaAtividadeEm).getTime();

        if (sessao.expiraEm < new Date() || inativoMs > timeoutMs) {
            sessao.revogadaEm = new Date();
            sessao.motivoRevogacao = 'INATIVIDADE';
            await sessao.save();
            res?.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
            const err = httpError(401, 'Sessão encerrada por inatividade.');
            err.code = 'SESSION_IDLE_EXPIRED';
            throw err;
        }

        const usuario = await Usuario.findById(sessao.usuario);
        if (!usuario || usuario.ativo === false) {
            sessao.revogadaEm = new Date();
            sessao.motivoRevogacao = 'USUARIO_INATIVO';
            await sessao.save();
            res?.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
            throw httpError(401, 'Usuário inativo ou não encontrado.');
        }

        // Rotaciona o refresh token mantendo a família e renovando a atividade.
        const novoRawRefresh = gerarRefreshToken();
        sessao.refreshTokenHash = hashToken(novoRawRefresh);
        sessao.ultimaAtividadeEm = new Date();
        sessao.expiraEm = new Date(Date.now() + REFRESH_TTL_MS);
        await sessao.save();

        const empresaOverride = sessao.impersonadoPor && sessao.empresa ? String(sessao.empresa) : null;
        const payload = montarPayload(usuario, sessao._id, sessao.impersonadoPor, empresaOverride);
        const accessToken = jwt.sign(payload, env.jwtSecret, { algorithm: 'HS256', expiresIn: ACCESS_EXPIRES_IN });
        const empresa = payload.empresaId ? await Empresa.findById(payload.empresaId).lean() : null;

        res?.cookie(REFRESH_COOKIE, novoRawRefresh, opcoesCookie());

        return {
            accessToken,
            payload,
            usuario,
            empresa,
            configuracaoSessao: {
                timeoutInatividadeMin: config.seguranca.timeoutInatividadeMin,
                avisoInatividadeSeg: config.seguranca.avisoInatividadeSeg,
            },
        };
    }

    static async revogar(sid, res, motivo = 'LOGOUT') {
        if (sid && mongoose.connection.readyState === 1) {
            await Sessao.findByIdAndUpdate(sid, { revogadaEm: new Date(), motivoRevogacao: motivo });
        }
        res?.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
    }

    static async revogarTodasDoUsuario(usuarioId, motivo = 'REVOGACAO_GERAL') {
        if (mongoose.connection.readyState !== 1) return;
        await Sessao.updateMany(
            { usuario: usuarioId, revogadaEm: null },
            { $set: { revogadaEm: new Date(), motivoRevogacao: motivo } },
        );
    }
}

export default SessaoService;
