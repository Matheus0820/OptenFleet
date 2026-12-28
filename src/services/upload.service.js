import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import multer from 'multer';
import sharp from 'sharp';
import { del, put } from '@vercel/blob';
import { env } from '../config/env.js';
import { httpError } from '../utils/errors.js';

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB

const PERFIS_IMAGEM = {
    avatar: { subdir: 'usuarios', prefixo: 'avatar', largura: 256, altura: 256, fit: 'cover' },
    'logo-dashboard': { subdir: 'empresas', prefixo: 'logo-dashboard', largura: 400, altura: 160, fit: 'inside' },
    'logo-relatorio': { subdir: 'empresas', prefixo: 'logo-relatorio', largura: 520, altura: 200, fit: 'inside' },
};

// Validação estrita por magic bytes (nunca confia apenas em extensão ou Content-Type).
export function detectarTipoImagemPorMagicBytes(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
        && buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
    ) {
        return 'png';
    }

    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return 'jpeg';
    }

    // WebP: RIFF....WEBP
    if (
        buffer.subarray(0, 4).toString('ascii') === 'RIFF'
        && buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
        return 'webp';
    }

    return null;
}

const multerMemoria = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
});

export const receberUploadImagem = (campo = 'arquivo') => (req, res, next) => {
    multerMemoria.single(campo)(req, res, (err) => {
        if (!err) return next();
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
            return next(httpError(413, 'Imagem muito grande. O tamanho máximo permitido é 2 MB.'));
        }
        return next(httpError(400, 'Falha ao receber arquivo de imagem.'));
    });
};

const sanitizarSegmento = (id) => String(id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');

const ehUrlVercelBlob = (url) => typeof url === 'string'
    && /^https:\/\/[^/]*\.blob\.vercel-storage\.com\//.test(url);

const resolverCaminhoSeguro = (url) => {
    if (!url || typeof url !== 'string' || !url.startsWith('/uploads/')) return null;
    const relativo = url.slice('/uploads/'.length);
    const base = path.resolve(env.uploadDir);
    const destino = path.resolve(base, relativo);
    if (!destino.startsWith(`${base}${path.sep}`)) return null;
    return destino;
};

export async function salvarImagemProcessada({ buffer, categoria, donoId }) {
    const perfil = PERFIS_IMAGEM[categoria];
    if (!perfil) throw httpError(400, 'Categoria de imagem inválida.');
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw httpError(400, 'Nenhum arquivo de imagem enviado.');
    if (buffer.length > MAX_UPLOAD_BYTES) throw httpError(413, 'Imagem muito grande. O tamanho máximo permitido é 2 MB.');

    const tipo = detectarTipoImagemPorMagicBytes(buffer);
    if (!tipo) {
        throw httpError(415, 'Formato de imagem não suportado. Envie PNG, JPEG ou WebP válido.');
    }

    let processada;
    try {
        // Reprocessa com sharp sem `.withMetadata()` -> remove automaticamente EXIF, GPS e perfis maliciosos.
        processada = await sharp(buffer, { limitInputPixels: 25_000_000 })
            .rotate()
            .resize(perfil.largura, perfil.altura, {
                fit: perfil.fit,
                withoutEnlargement: true,
                background: { r: 0, g: 0, b: 0, alpha: 0 },
            })
            .png({ compressionLevel: 9 })
            .toBuffer();
    } catch {
        throw httpError(422, 'Arquivo de imagem corrompido ou inválido.');
    }

    const donoLimpo = sanitizarSegmento(donoId) || 'geral';
    const nomeArquivo = `${perfil.prefixo}-${crypto.randomBytes(8).toString('hex')}.png`;

    if (env.useVercelBlob) {
        const blob = await put(`uploads/${perfil.subdir}/${donoLimpo}/${nomeArquivo}`, processada, {
            access: 'public',
            contentType: 'image/png',
            addRandomSuffix: false,
        });
        return {
            url: blob.url,
            bytes: processada.length,
        };
    }

    const pasta = path.join(env.uploadDir, perfil.subdir, donoLimpo);
    await fs.mkdir(pasta, { recursive: true });
    await fs.writeFile(path.join(pasta, nomeArquivo), processada);

    return {
        url: `/uploads/${perfil.subdir}/${donoLimpo}/${nomeArquivo}`,
        bytes: processada.length,
    };
}

export async function removerArquivoPorUrl(url) {
    if (ehUrlVercelBlob(url)) {
        if (env.useVercelBlob) await del(url).catch(() => {});
        return;
    }
    const caminho = resolverCaminhoSeguro(url);
    if (!caminho) return;
    await fs.unlink(caminho).catch(() => {});
}

export async function lerBufferArquivoPorUrl(url) {
    if (ehUrlVercelBlob(url)) {
        try {
            const resp = await fetch(url, { signal: AbortSignal.timeout(8_000) });
            if (!resp.ok) return null;
            return Buffer.from(await resp.arrayBuffer());
        } catch {
            return null;
        }
    }
    const caminho = resolverCaminhoSeguro(url);
    if (!caminho) return null;
    try {
        return await fs.readFile(caminho);
    } catch {
        return null;
    }
}
