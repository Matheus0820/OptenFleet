import { env } from '../config/env.js';
import { httpError } from '../utils/errors.js';

// Validação server-side do Cloudflare Turnstile.
// Quando TURNSTILE_SECRET não está configurado (ex.: dev/testes locais), não bloqueia o fluxo.
export async function verificarTurnstile(token, ip, { obrigatorio = false } = {}) {
    if (!env.turnstileSecret) return true;
    if (!token) {
        if (obrigatorio) throw httpError(400, 'Verificação anti-bot (CAPTCHA) obrigatória.');
        return false;
    }

    try {
        const body = new URLSearchParams({
            secret: env.turnstileSecret,
            response: String(token),
            ...(ip && { remoteip: String(ip) }),
        });
        const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            signal: AbortSignal.timeout(10_000),
            body,
        });
        if (!resp.ok) {
            throw httpError(503, 'Não foi possível validar o CAPTCHA no momento.');
        }
        const data = await resp.json();
        if (data?.success !== true) {
            throw httpError(400, 'Falha na validação do CAPTCHA. Tente novamente.');
        }
        return true;
    } catch (err) {
        if (err.statusCode) throw err;
        throw httpError(503, 'Não foi possível validar o CAPTCHA no momento.');
    }
}
