import express from 'express';
import fs from 'fs';
import path from 'path';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import swaggerUi from 'swagger-ui-express';

import { env } from './config/env.js';
import { httpLogger } from './utils/logger.js';
import {
    corsMiddleware,
    globalRateLimit,
    rotasRateLimit,
    sanitizeNoSql,
} from './middlewares/security.middleware.js';
import { globalErrorHandler } from './middlewares/error.middleware.js';
import swaggerSpec from './config/swagger.js';

import routesColaboradores from './routes/colaboradores.routes.js';
import routesFrota from './routes/frota.routes.js';
import routesClientes from './routes/clientes.routes.js';
import routesServicos from './routes/servicos.routes.js';
import routesUsuario from './routes/usuarios.routes.js';
import routesRotas from './routes/rotas.routes.js';
import routesPainel from './routes/painel.routes.js';
import routesAuth from './routes/auth.routes.js';
import routesEmpresa from './routes/empresa.routes.js';
import routesSuporte from './routes/suporte.routes.js';
import routesAdmin from './routes/admin.routes.js';
import routesDriver from './routes/driver.routes.js';
import routesClienteTracking from './routes/cliente-tracking.routes.js';
import routesBilling from './routes/billing.routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '../public'); // build do Angular (ver Dockerfile)

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', env.trustProxy);

app.use(httpLogger);
app.use(corsMiddleware);

// Helmet com CSP restritivo na SPA; Swagger UI usa scripts inline e fica restrito fora de produção.
const helmetSpa = helmet({
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", 'https://challenges.cloudflare.com'],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            styleSrcElem: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
            imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
            frameSrc: ["'self'", 'https://challenges.cloudflare.com'],
            connectSrc: ["'self'", 'https://challenges.cloudflare.com'],
            objectSrc: ["'none'"],
            frameAncestors: ["'none'"],
            baseUri: ["'self'"],
            formAction: ["'self'"],
            upgradeInsecureRequests: env.isProd ? [] : null,
        },
    },
});
const helmetSwagger = helmet({ contentSecurityPolicy: false });

app.use((req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(self), microphone=()');
    return req.path.startsWith('/api-docs') ? helmetSwagger(req, res, next) : helmetSpa(req, res, next);
});

app.use(cookieParser());
app.use(express.json({ limit: '100kb' }));
app.use(sanitizeNoSql);

// Swagger UI (desabilitado em produção por padrão; habilite via SWAGGER_ENABLED=true apenas se necessário).
app.use(
    '/api-docs',
    (req, res, next) => (env.swaggerEnabled ? next() : res.status(404).json({ message: 'Documentação indisponível neste ambiente.' })),
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec),
);

// Rate limiting em camadas.
app.use('/api', globalRateLimit);
app.use('/api/rotas', rotasRateLimit);

// Healthcheck real: valida conectividade com o MongoDB (200 ok / 503 degraded).
app.get('/api/saude', (req, res) => {
    const dbConectado = mongoose.connection.readyState === 1;
    res.status(dbConectado ? 200 : 503).json({
        status: dbConectado ? 'ok' : 'degraded',
        database: dbConectado ? 'connected' : 'disconnected',
    });
});

app.use('/api/v1/driver', routesDriver);
app.use('/api/v1/tracking', routesClienteTracking);
app.use('/api/billing', routesBilling);
app.use('/api/admin', routesAdmin);
app.use('/api/empresa', routesEmpresa);
app.use('/api/suporte', routesSuporte);
app.use('/api/colaboradores', routesColaboradores);
app.use('/api/frota', routesFrota);
app.use('/api/clientes', routesClientes);
app.use('/api/servicos', routesServicos);
app.use('/api/usuarios', routesUsuario);
app.use('/api/rotas', routesRotas);
app.use('/api', routesPainel);
app.use('/api', routesAuth);

app.use('/api', (req, res) => res.status(404).json({ message: 'Rota não encontrada.' }));

// Uploads sanitizados (logos e avatares) servidos com proteção nosniff e bloqueio de dotfiles.
app.use('/uploads', express.static(env.uploadDir, {
    dotfiles: 'deny',
    maxAge: '7d',
    setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    },
}));

// Front Angular (SPA) servido pelo mesmo Express.
app.use(express.static(PUBLIC_DIR));
app.get(/^\/(?!api|uploads).*/, (req, res, next) => {
    const index = path.join(PUBLIC_DIR, 'index.html');
    fs.existsSync(index) ? res.sendFile(index) : next();
});

app.use(globalErrorHandler);

export default app;
