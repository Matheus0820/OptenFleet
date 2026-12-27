import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { resolverPermissoes } from '../config/permissoes.js';
import SessaoService from '../services/sessoes.service.js';

const lerToken = (req) => {
    const [esquema, token] = (req.headers.authorization || '').split(' ');
    return esquema === 'Bearer' && token ? token : null;
};

export const authenticator = async (req, res, next) => {
    if (!req.headers.authorization) {
        return res.status(401).json({ message: 'Token não informado' });
    }

    const token = lerToken(req);
    if (!token) {
        return res.status(401).json({ message: 'Token inválido' });
    }

    let payload;
    try {
        payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
    } catch {
        return res.status(401).json({ message: 'Token inválido ou expirado' });
    }

    // Validação real de inatividade no servidor quando a sessão (sid) está presente.
    if (payload.sid) {
        try {
            await SessaoService.validarAtividade(payload.sid);
        } catch (err) {
            return res.status(err.statusCode ?? 401).json({
                message: err.message,
                ...(err.code && { code: err.code }),
            });
        }
    }

    const escopo = payload.escopo ?? 'EMPRESA';
    req.usuario = {
        ...payload,
        escopo,
        empresaId: payload.empresaId ?? null,
        permissoes: Array.isArray(payload.permissoes)
            ? payload.permissoes
            : resolverPermissoes({ escopo, perfil: payload.perfil, nivelAcesso: payload.nivelAcesso }),
    };
    return next();
};

export const optionalAuthenticator = (req, res, next) => {
    if (!req.headers.authorization) return next();
    return authenticator(req, res, next);
};
