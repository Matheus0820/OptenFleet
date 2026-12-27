import mongoose from 'mongoose';
import AuditLog from '../models/audit.model.js';
import { logger } from '../utils/logger.js';

export async function registrarAudit({ req, empresaId = null, ator = null, acao, recurso, recursoId = null, detalhes = {} }) {
    if (mongoose.connection.readyState !== 1) return;
    try {
        const u = ator ?? req?.usuario ?? null;
        await AuditLog.create({
            empresa: empresaId ?? u?.empresaId ?? null,
            ator: u?.id ?? null,
            atorNome: u?.nome ?? 'Sistema',
            escopoAtor: u?.escopo ?? 'SISTEMA',
            acao,
            recurso,
            recursoId: recursoId ? String(recursoId) : null,
            detalhes,
            impersonando: Boolean(u?.impersonadoPor),
            ip: req?.ip ?? '',
            userAgent: String(req?.headers?.['user-agent'] ?? '').slice(0, 250),
        });
    } catch (error) {
        logger.warn({ err: error, acao, recurso }, 'Falha ao gravar registro de auditoria');
    }
}
