import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const detectarPython = () => {
    if (process.env.PYTHON_BIN) return process.env.PYTHON_BIN;
    const candidatos = [
        path.join(ROOT_DIR, '.venv', 'Scripts', 'python.exe'),
        path.join(ROOT_DIR, '.venv', 'bin', 'python'),
    ];
    for (const c of candidatos) {
        if (fs.existsSync(c)) return c;
    }
    return 'python3';
};

const parseTrustProxy = (valor, isProd) => {
    if (valor === undefined || valor === '') return isProd ? 1 : false;
    if (valor === 'true') return true;
    if (valor === 'false') return false;
    const n = Number(valor);
    return Number.isNaN(n) ? valor : n;
};

const SEGREDOS_FRACOS = new Set([
    'changeme', 'secret', 'jwt_secret', 'optenfleet', '1234567890123456',
    'troque-por-um-segredo-forte', 'segredo', 'password',
]);

// Configurações lidas em tempo de uso (getters) para facilitar testes.
export const env = {
    get nodeEnv() { return process.env.NODE_ENV || 'development'; },
    get isProd() { return this.nodeEnv === 'production'; },
    get port() { return Number(process.env.PORT) || 3000; },
    get jwtSecret() { return process.env.JWT_SECRET; },
    get mongoUrl() { return (process.env.MONGODB_URL || process.env.MONGODB_URI || '').trim(); },
    get redisUrl() { return (process.env.REDIS_URL || process.env.KV_URL || '').trim(); },
    get pythonBin() { return detectarPython(); },
    get solverTimeLimit() { return Number(process.env.SOLVER_TIME_LIMIT) || 10; },
    // Servidor OSRM para matriz de distância/tempo. Vazio = usa estimativa haversine.
    get osrmUrl() { return process.env.OSRM_URL ?? 'https://router.project-osrm.org'; },
    get hereApiKey() { return (process.env.HERE_API_KEY || '').trim(); },
    get valhallaUrl() { return (process.env.VALHALLA_URL || '').trim(); },
    get trustProxy() { return parseTrustProxy(process.env.TRUST_PROXY, this.isProd); },
    get corsOrigins() {
        return (process.env.CORS_ORIGINS || '')
            .split(',')
            .map((o) => o.trim())
            .filter(Boolean);
    },
    get swaggerEnabled() {
        if (process.env.SWAGGER_ENABLED === 'true') return true;
        if (process.env.SWAGGER_ENABLED === 'false') return false;
        return !this.isProd;
    },
    get bcryptRounds() {
        const rounds = Number(process.env.BCRYPT_ROUNDS) || 12;
        return Math.min(15, Math.max(10, rounds));
    },
    get logLevel() {
        return process.env.LOG_LEVEL || (this.nodeEnv === 'test' ? 'silent' : 'info');
    },
    get turnstileSecret() { return (process.env.TURNSTILE_SECRET || '').trim(); },
    get turnstileSiteKey() { return (process.env.TURNSTILE_SITE_KEY || '').trim(); },
    get optenAdminEmail() { return (process.env.OPTEN_ADMIN_EMAIL || '').trim(); },
    get optenAdminSenha() { return process.env.OPTEN_ADMIN_SENHA || ''; },
    get uploadDir() {
        const custom = (process.env.UPLOAD_DIR || '').trim();
        return custom ? path.resolve(ROOT_DIR, custom) : path.join(ROOT_DIR, 'uploads');
    },
    get blobReadWriteToken() { return (process.env.BLOB_READ_WRITE_TOKEN || '').trim(); },
    get useVercelBlob() { return Boolean(this.blobReadWriteToken || (process.env.BLOB_STORE_ID || '').trim()); },
    get publicAppUrl() { return (process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, ''); },
    get signingPrivateKeyPem() {
        const raw = (process.env.SIGNING_PRIVATE_KEY_PEM || '').trim();
        return raw ? raw.replace(/\\n/g, '\n') : '';
    },
    get asaasApiKey() { return (process.env.ASAAS_API_KEY || '').trim(); },
    get asaasBaseUrl() { return (process.env.ASAAS_BASE_URL || 'https://sandbox.asaas.com/api/v3').trim().replace(/\/+$/, ''); },
    get asaasWebhookToken() { return (process.env.ASAAS_WEBHOOK_TOKEN || '').trim(); },
    get smtp() {
        const user = (process.env.SMTP_USER || '').trim();
        const pass = (process.env.SMTP_PASS || '').trim();
        const host = (process.env.SMTP_HOST || (user.endsWith('@gmail.com') ? 'smtp.gmail.com' : '')).trim();
        const port = Number(process.env.SMTP_PORT) || 465;
        const secure = process.env.SMTP_SECURE !== undefined && process.env.SMTP_SECURE !== ''
            ? process.env.SMTP_SECURE === 'true'
            : port === 465;
        const fromEmail = (process.env.SMTP_FROM_EMAIL || user || 'noreply@optensolution.com').trim();
        const fromName = (process.env.SMTP_FROM_NAME || 'Opt.en Solution').trim();
        const replyTo = (process.env.SMTP_REPLY_TO || fromEmail).trim();
        return {
            host,
            port,
            secure,
            user,
            pass,
            fromName,
            fromEmail,
            replyTo,
            configurado: Boolean(host && user && pass),
        };
    },
    get deposito() {
        return {
            nome: process.env.DEPOT_NOME || 'Depósito Opt.en',
            lat: Number(process.env.DEPOT_LAT ?? -5.843444),
            lng: Number(process.env.DEPOT_LNG ?? -35.199407),
        };
    },
};

export function validateEnv() {
    const faltando = [];
    if (!env.jwtSecret) faltando.push('JWT_SECRET');
    if (!env.mongoUrl) faltando.push('MONGODB_URL (ou MONGODB_URI)');
    if (faltando.length) {
        throw new Error(`Variáveis de ambiente obrigatórias ausentes: ${faltando.join(', ')}`);
    }

    const secret = process.env.JWT_SECRET;
    const minLen = env.isProd ? 32 : 16;
    if (secret.length < minLen) {
        throw new Error(`JWT_SECRET deve ter pelo menos ${minLen} caracteres${env.isProd ? ' em produção' : ''}.`);
    }
    if (env.isProd && SEGREDOS_FRACOS.has(secret.toLowerCase())) {
        throw new Error('JWT_SECRET inseguro detectado em produção. Gere um segredo aleatório forte.');
    }
}
