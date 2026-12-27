import crypto from 'crypto';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

let parChavesCache = null;

function obterParChaves() {
    if (parChavesCache) return parChavesCache;

    if (env.signingPrivateKeyPem) {
        const privateKey = crypto.createPrivateKey(env.signingPrivateKeyPem);
        const publicKey = crypto.createPublicKey(privateKey);
        const pubDer = publicKey.export({ type: 'spki', format: 'der' });
        const fingerprint = crypto.createHash('sha256').update(pubDer).digest('hex').slice(0, 16).toUpperCase();
        parChavesCache = { privateKey, publicKey, fingerprint, persistente: true };
        return parChavesCache;
    }

    if (env.isProd) {
        logger.warn('SIGNING_PRIVATE_KEY_PEM não configurada em produção — usando chave Ed25519 efêmera na sessão atual.');
    }

    const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
    const pubDer = publicKey.export({ type: 'spki', format: 'der' });
    const fingerprint = crypto.createHash('sha256').update(pubDer).digest('hex').slice(0, 16).toUpperCase();
    parChavesCache = { privateKey, publicKey, fingerprint, persistente: false };
    return parChavesCache;
}

export function gerarCodigoVerificacao() {
    const ano = new Date().getFullYear();
    const sufixo = crypto.randomBytes(4).toString('hex').toUpperCase();
    return `OPT-${ano}-${sufixo}`;
}

export function sha256Hex(dados) {
    const buf = Buffer.isBuffer(dados) ? dados : Buffer.from(typeof dados === 'string' ? dados : JSON.stringify(dados));
    return crypto.createHash('sha256').update(buf).digest('hex');
}

export function montarManifestoAssinatura({ codigo, empresaId, tipo, hashSha256, emitidoEm }) {
    return JSON.stringify({
        v: 1,
        codigo: String(codigo).toUpperCase(),
        empresaId: String(empresaId),
        tipo: String(tipo),
        hashSha256: String(hashSha256),
        emitidoEm: new Date(emitidoEm).toISOString(),
    });
}

export function assinarRelatorio({ codigo, empresaId, tipo, hashSha256, emitidoEm }) {
    const { privateKey, fingerprint } = obterParChaves();
    const manifesto = montarManifestoAssinatura({ codigo, empresaId, tipo, hashSha256, emitidoEm });
    const assinatura = crypto.sign(null, Buffer.from(manifesto, 'utf8'), privateKey).toString('base64');
    return {
        assinaturaEd25519: assinatura,
        chavePublicaFingerprint: fingerprint,
    };
}

export function verificarAssinaturaRelatorio({ codigo, empresaId, tipo, hashSha256, emitidoEm, assinaturaEd25519 }) {
    try {
        const { publicKey } = obterParChaves();
        const manifesto = montarManifestoAssinatura({ codigo, empresaId, tipo, hashSha256, emitidoEm });
        return crypto.verify(
            null,
            Buffer.from(manifesto, 'utf8'),
            publicKey,
            Buffer.from(String(assinaturaEd25519), 'base64'),
        );
    } catch {
        return false;
    }
}

export function mascararCnpj(cnpj) {
    if (!cnpj) return null;
    const digitos = String(cnpj).replace(/\D/g, '');
    if (digitos.length !== 14) return null;
    return `${digitos.slice(0, 2)}.***.***/${digitos.slice(8, 12)}-${digitos.slice(12)}`;
}
