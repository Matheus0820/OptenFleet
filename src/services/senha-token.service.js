import crypto from 'crypto';
import bcrypt from 'bcrypt';
import TokenSenha from '../models/token-senha.model.js';
import Usuario from '../models/usuarios.model.js';
import Sessao from '../models/sessoes.model.js';
import EmailService from './email.service.js';
import { env } from '../config/env.js';
import { httpError } from '../utils/errors.js';

export const hashTokenSenha = (token) => crypto.createHash('sha256').update(String(token || '')).digest('hex');

export function mascararEmail(email) {
    const [local, dominio] = String(email || '').split('@');
    if (!local || !dominio) return '***';
    const visivel = local.length <= 2 ? local[0] : local.slice(0, 2);
    return `${visivel}***@${dominio}`;
}

export function obterBaseUrlPublica(req) {
    if (env.publicAppUrl) return env.publicAppUrl;
    if (req) return `${req.protocol}://${req.get('host')}`;
    return `http://localhost:${env.port}`;
}

class SenhaTokenService {
    static async gerarToken({ usuarioId, tipo, criadoPorId = null, ip = null }) {
        const horas = tipo === 'DEFINIR' ? 48 : 1;
        const token = crypto.randomBytes(32).toString('hex');
        const tokenHash = hashTokenSenha(token);
        const expiraEm = new Date(Date.now() + horas * 60 * 60 * 1000);

        // Invalida tokens anteriores ainda não utilizados do mesmo tipo para este usuário.
        await TokenSenha.updateMany(
            { usuario: usuarioId, tipo, usadoEm: null },
            { $set: { usadoEm: new Date() } },
        );

        await TokenSenha.create({
            usuario: usuarioId,
            tipo,
            tokenHash,
            expiraEm,
            criadoPor: criadoPorId,
            ipSolicitacao: ip,
        });

        return { token, expiraEm, expiraHoras: horas, expiraMinutos: horas * 60 };
    }

    static async validarToken(tokenBruto) {
        const token = String(tokenBruto || '').trim();
        if (!/^[a-f0-9]{64}$/i.test(token)) {
            throw httpError(400, 'Link de senha inválido ou expirado.');
        }

        const doc = await TokenSenha.findOne({
            tokenHash: hashTokenSenha(token),
            usadoEm: null,
            expiraEm: { $gt: new Date() },
        }).populate('usuario', 'nome email ativo empresa');

        if (!doc || !doc.usuario) {
            throw httpError(400, 'Link de senha inválido, já utilizado ou expirado.');
        }

        return {
            valido: true,
            tipo: doc.tipo,
            nome: doc.usuario.nome,
            emailMascarado: mascararEmail(doc.usuario.email),
            expiraEm: doc.expiraEm,
        };
    }

    static async consumirEDefinirSenha({ tokenBruto, novaSenha, ip = null }) {
        const token = String(tokenBruto || '').trim();
        const senha = String(novaSenha || '');
        if (!/^[a-f0-9]{64}$/i.test(token)) {
            throw httpError(400, 'Link de senha inválido ou expirado.');
        }
        if (senha.length < 8) {
            throw httpError(400, 'A nova senha deve ter no mínimo 8 caracteres.');
        }

        const doc = await TokenSenha.findOne({
            tokenHash: hashTokenSenha(token),
            usadoEm: null,
            expiraEm: { $gt: new Date() },
        });
        if (!doc) {
            throw httpError(400, 'Link de senha inválido, já utilizado ou expirado.');
        }

        const usuario = await Usuario.findById(doc.usuario);
        if (!usuario) throw httpError(404, 'Usuário não encontrado.');

        usuario.senha = await bcrypt.hash(senha, env.bcryptRounds);
        usuario.ativo = true;
        await usuario.save();

        doc.usadoEm = new Date();
        await doc.save();

        // Por segurança, encerra todas as sessões ativas do usuário ao alterar a senha.
        await Sessao.updateMany(
            { usuario: usuario._id, revogadaEm: null },
            { $set: { revogadaEm: new Date(), motivoRevogacao: 'TROCA_SENHA' } },
        );

        if (doc.tipo === 'REDEFINIR') {
            EmailService.enviarAlertaSenhaAlterada({
                nome: usuario.nome,
                email: usuario.email,
                ip,
                empresaId: usuario.empresa ?? null,
            });
        }

        return {
            message: doc.tipo === 'DEFINIR'
                ? 'Senha definida com sucesso! Você já pode fazer login.'
                : 'Senha redefinida com sucesso! Faça login com sua nova senha.',
            tipo: doc.tipo,
            usuarioId: String(usuario._id),
            empresaId: usuario.empresa ? String(usuario.empresa) : null,
        };
    }
}

export default SenhaTokenService;
