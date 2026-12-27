import rateLimit from 'express-rate-limit';
import Redis from 'ioredis';
import { RedisStore } from 'rate-limit-redis';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

const CHAVES_PROIBIDAS = new Set(['__proto__', 'constructor', 'prototype']);

let redisClient = null;
const obterRedis = () => {
    if (!env.redisUrl) return null;
    if (!redisClient) {
        redisClient = new Redis(env.redisUrl, { maxRetriesPerRequest: 2, enableReadyCheck: true });
        redisClient.on('error', (err) => logger.warn({ err }, 'Erro na conexão Redis'));
    }
    return redisClient;
};

export const fecharRedis = async () => {
    if (redisClient) {
        await redisClient.quit().catch(() => {});
        redisClient = null;
    }
};

const sanitizarValor = (valor) => {
    if (Array.isArray(valor)) {
        for (let i = 0; i < valor.length; i++) {
            valor[i] = sanitizarValor(valor[i]);
        }
        return valor;
    }
    if (valor && typeof valor === 'object') {
        for (const chave of Object.keys(valor)) {
            if (chave.startsWith('$') || chave.includes('.') || CHAVES_PROIBIDAS.has(chave)) {
                delete valor[chave];
            } else {
                valor[chave] = sanitizarValor(valor[chave]);
            }
        }
    }
    return valor;
};

// Proteção contra NoSQL Injection e Prototype Pollution (compatível com Express 5: muta req.query in-place).
export const sanitizeNoSql = (req, res, next) => {
    if (req.body && typeof req.body === 'object') sanitizarValor(req.body);
    if (req.query && typeof req.query === 'object') sanitizarValor(req.query);
    if (req.params && typeof req.params === 'object') sanitizarValor(req.params);
    next();
};

// CORS com allowlist explícita (CORS_ORIGINS no .env). Mesma origem é sempre aceita.
export const corsMiddleware = (req, res, next) => {
    const origin = req.headers.origin;
    if (!origin) return next();

    const host = req.headers.host;
    const mesmaOrigem = host && (origin === `http://${host}` || origin === `https://${host}`);
    const permitidas = env.corsOrigins;
    const permitida = Boolean(mesmaOrigem || permitidas.includes(origin));

    res.setHeader('Vary', 'Origin');

    if (permitida) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type,X-Request-Id');
        res.setHeader('Access-Control-Expose-Headers', 'X-Opten-Codigo,X-Opten-Hash-Sha256,Content-Disposition');
        if (req.method === 'OPTIONS') return res.sendStatus(204);
        return next();
    }

    if (req.method === 'OPTIONS' || req.path.startsWith('/api')) {
        return res.status(403).json({ message: 'Origem não permitida pela política de CORS.' });
    }
    return next();
};

const criarLimiter = ({ prefix, windowMs, limit, message, skip, skipSuccessfulRequests = false }) => {
    const client = obterRedis();
    const store = client
        ? new RedisStore({
            prefix: `rl:${prefix}:`,
            sendCommand: (...args) => client.call(...args),
        })
        : undefined;

    return rateLimit({
        windowMs,
        limit,
        store,
        standardHeaders: true,
        legacyHeaders: false,
        skipSuccessfulRequests,
        skip: (req) => process.env.DISABLE_RATE_LIMIT === 'true' || Boolean(skip?.(req)),
        message: { message },
    });
};

// Limite global da API: 300 requisições / 15 min por IP (exceto healthcheck).
export const globalRateLimit = criarLimiter({
    prefix: 'global',
    windowMs: 15 * 60 * 1000,
    limit: 300,
    skip: (req) => req.path === '/saude',
    message: 'Muitas requisições. Aguarde alguns minutos antes de tentar novamente.',
});

// Força bruta no login e onboarding: 15 tentativas falhas / 15 min por IP.
export const loginRateLimit = criarLimiter({
    prefix: 'login',
    windowMs: 15 * 60 * 1000,
    limit: 15,
    skipSuccessfulRequests: true,
    message: 'Muitas tentativas de acesso. Aguarde alguns minutos e tente novamente.',
});

// Proteção contra abuso de CPU no solver OR-Tools: 20 gerações / 15 min por IP.
export const rotasRateLimit = criarLimiter({
    prefix: 'rotas',
    windowMs: 15 * 60 * 1000,
    limit: 20,
    skip: (req) => req.method !== 'POST',
    message: 'Limite de gerações de rotas atingido. Aguarde alguns minutos.',
});

// Proteção contra enumeração de códigos públicos de validação de relatórios: 30 req / 15 min por IP.
export const validacaoRateLimit = criarLimiter({
    prefix: 'validar',
    windowMs: 15 * 60 * 1000,
    limit: 30,
    message: 'Muitas consultas de validação. Aguarde alguns minutos e tente novamente.',
});
