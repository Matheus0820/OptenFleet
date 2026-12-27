import crypto from 'crypto';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { env } from '../config/env.js';

export const logger = pino({
    level: env.logLevel,
    redact: {
        paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'res.headers["set-cookie"]',
            '*.senha',
            '*.password',
            '*.token',
            '*.token_user',
            '*.jwtSecret',
        ],
        censor: '[REDACTED]',
    },
});

export const httpLogger = pinoHttp({
    logger,
    genReqId: (req, res) => {
        const existente = req.headers['x-request-id'];
        const id = typeof existente === 'string' && existente.trim() ? existente.trim().slice(0, 64) : crypto.randomUUID();
        res.setHeader('x-request-id', id);
        return id;
    },
    autoLogging: {
        ignore: (req) => req.url === '/api/saude',
    },
    customLogLevel: (req, res, err) => {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
    },
});
