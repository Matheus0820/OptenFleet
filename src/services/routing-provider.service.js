import crypto from 'crypto';
import { env } from '../config/env.js';
import { arredondar } from '../utils/co2.js';

const CACHE_TTL_MS = 30 * 60 * 1000;
const cacheMatrizes = new Map();
const VELOCIDADE_MEDIA_KMH = 30;
const FATOR_DESVIO = 1.3;
const BLOCO_OSRM = 50;

const haversineMetros = (a, b) => {
    const R = 6371000;
    const p1 = (a.lat * Math.PI) / 180;
    const p2 = (b.lat * Math.PI) / 180;
    const dp = ((b.lat - a.lat) * Math.PI) / 180;
    const dl = ((b.lng - a.lng) * Math.PI) / 180;
    const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
};

// Estimativa de congestionamento por horário de saída quando o provedor não entrega trânsito ao vivo.
export function fatorTransitoPorHorario(horaSaida = 8) {
    const h = Number(horaSaida);
    if ((h >= 7 && h <= 9) || (h >= 17 && h <= 19)) return 1.22;
    if (h >= 11 && h <= 14) return 1.1;
    return 1.02;
}

const gerarChaveCache = ({ coords, provedor, horaSaida, alturaMaxCm }) => {
    const assinatura = coords.map((c) => `${c.lat.toFixed(4)},${c.lng.toFixed(4)}`).join('|');
    const hash = crypto.createHash('sha1').update(assinatura).digest('hex');
    return `${provedor}:${horaSaida}:${alturaMaxCm}:${hash}`;
};

const calcularHaversine = (coords, fatorTransito) => {
    const n = coords.length;
    const distM = Array.from({ length: n }, () => Array(n).fill(0));
    const tempoS = Array.from({ length: n }, () => Array(n).fill(0));
    for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
            if (i === j) continue;
            const d = haversineMetros(coords[i], coords[j]) * FATOR_DESVIO;
            distM[i][j] = Math.round(d);
            tempoS[i][j] = Math.round((d / (VELOCIDADE_MEDIA_KMH / 3.6)) * fatorTransito);
        }
    }
    return { distM, tempoS, fonte: 'haversine' };
};

async function calcularOsrm(coords, baseUrl, fatorTransito) {
    const n = coords.length;
    const distM = Array.from({ length: n }, () => Array(n).fill(0));
    const tempoS = Array.from({ length: n }, () => Array(n).fill(0));
    const blocos = [];
    for (let i = 0; i < n; i += BLOCO_OSRM) {
        blocos.push(Array.from({ length: Math.min(BLOCO_OSRM, n - i) }, (_, k) => i + k));
    }

    for (const origens of blocos) {
        for (const destinos of blocos) {
            const pts = [...origens.map((i) => coords[i]), ...destinos.map((j) => coords[j])];
            const path = pts.map((p) => `${p.lng},${p.lat}`).join(';');
            const src = origens.map((_, idx) => idx).join(';');
            const dst = destinos.map((_, idx) => origens.length + idx).join(';');
            const url = `${baseUrl.replace(/\/+$/, '')}/table/v1/driving/${path}?sources=${src}&destinations=${dst}&annotations=duration,distance`;
            const resp = await fetch(url, { signal: AbortSignal.timeout(12_000) });
            if (!resp.ok) throw new Error(`OSRM HTTP ${resp.status}`);
            const data = await resp.json();
            if (data.code !== 'Ok') throw new Error(`OSRM ${data.code}`);
            for (let a = 0; a < origens.length; a++) {
                for (let b = 0; b < destinos.length; b++) {
                    const dd = data.distances?.[a]?.[b];
                    const tt = data.durations?.[a]?.[b];
                    if (dd === null || dd === undefined || tt === null || tt === undefined) {
                        throw new Error('OSRM trecho sem rota');
                    }
                    distM[origens[a]][destinos[b]] = Math.round(dd);
                    tempoS[origens[a]][destinos[b]] = Math.round(tt * fatorTransito);
                }
            }
        }
    }
    return { distM, tempoS, fonte: 'osrm' };
}

async function calcularHere(coords, apiKey, { alturaMaxCm, dataInicio }) {
    if (coords.length > 50) throw new Error('HERE matrix síncrona limitada a 50 pontos por bloco');
    const body = {
        origins: coords.map((c) => ({ lat: c.lat, lng: c.lng })),
        destinations: coords.map((c) => ({ lat: c.lat, lng: c.lng })),
        regionDefinition: { type: 'world' },
        profile: alturaMaxCm >= 260 ? 'truckFast' : 'carFast',
        matrixAttributes: ['distances', 'travelTimes'],
        departureTime: (dataInicio ? new Date(dataInicio) : new Date()).toISOString(),
        ...(alturaMaxCm >= 260 ? { truck: { height: alturaMaxCm } } : {}),
    };
    const resp = await fetch(`https://matrix.router.hereapi.com/v8/matrix?async=false&apiKey=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
    });
    if (!resp.ok) throw new Error(`HERE HTTP ${resp.status}`);
    const data = await resp.json();
    const n = coords.length;
    const distFlat = data?.matrix?.distances;
    const timeFlat = data?.matrix?.travelTimes;
    if (!Array.isArray(distFlat) || !Array.isArray(timeFlat)) throw new Error('HERE resposta incompleta');

    const distM = Array.from({ length: n }, () => Array(n).fill(0));
    const tempoS = Array.from({ length: n }, () => Array(n).fill(0));
    for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
            distM[i][j] = Math.round(distFlat[i * n + j] ?? 0);
            tempoS[i][j] = Math.round(timeFlat[i * n + j] ?? 0);
        }
    }
    return { distM, tempoS, fonte: 'here' };
}

class RoutingProviderService {
    static async obterMatriz({
        coords,
        provedorPreferido = 'osrm',
        planoEmpresa = 'Starter',
        horaSaida = 8,
        alturaMaxMetros = 1.85,
        dataInicio = null,
    }) {
        const alturaMaxCm = Math.round((Number(alturaMaxMetros) || 1.85) * 100);
        const usaHere = provedorPreferido === 'here' && Boolean(env.hereApiKey) && ['Pro', 'Enterprise'].includes(planoEmpresa);
        const fatorTransito = usaHere ? 1.0 : fatorTransitoPorHorario(horaSaida);
        const provedorAlvo = usaHere ? 'here' : (env.osrmUrl ? 'osrm' : 'haversine');

        const alertasVia = [];
        if (fatorTransito >= 1.2) {
            alertasVia.push(`Horário de pico detectado (${horaSaida}h): tempos de deslocamento ajustados em +${Math.round((fatorTransito - 1) * 100)}% para refletir trânsito urbano.`);
        }
        if (alturaMaxMetros >= 2.6) {
            alertasVia.push(
                usaHere
                    ? `Restrição vertical ativa no HERE Routing para veículos com até ${arredondar(alturaMaxMetros, 2)} m (evitando pontes/túneis baixos e obras).`
                    : `Frota contém veículo alto (${arredondar(alturaMaxMetros, 2)} m): ative HERE_API_KEY para roteamento com restrição vertical e obras em tempo real.`,
            );
        }

        const chave = gerarChaveCache({ coords, provedor: provedorAlvo, horaSaida, alturaMaxCm });
        const emCache = cacheMatrizes.get(chave);
        if (emCache && emCache.expiraEm > Date.now()) {
            return { ...emCache.dados, doCache: true, fatorTransito, alertasVia };
        }

        let resultado;
        try {
            if (usaHere) {
                resultado = await calcularHere(coords, env.hereApiKey, { alturaMaxCm, dataInicio });
            } else if (env.osrmUrl) {
                resultado = await calcularOsrm(coords, env.osrmUrl, fatorTransito);
            } else {
                resultado = calcularHaversine(coords, fatorTransito);
            }
        } catch {
            // Fallback em cascata: HERE -> OSRM -> Haversine
            if (usaHere && env.osrmUrl) {
                try {
                    resultado = await calcularOsrm(coords, env.osrmUrl, fatorTransitoPorHorario(horaSaida));
                } catch {
                    resultado = calcularHaversine(coords, fatorTransitoPorHorario(horaSaida));
                }
            } else {
                resultado = calcularHaversine(coords, fatorTransito);
            }
        }

        if (cacheMatrizes.size > 100) {
            cacheMatrizes.delete(cacheMatrizes.keys().next().value);
        }
        cacheMatrizes.set(chave, { dados: resultado, expiraEm: Date.now() + CACHE_TTL_MS });
        return { ...resultado, doCache: false, fatorTransito, alertasVia };
    }

    // Retorna polilinha real das vias ([[lat, lng], ...]) para desenhar no mapa interativo (OSRM com cache e fallback direto).
    static async obterGeometriaTrecho(pontos = []) {
        if (!Array.isArray(pontos) || pontos.length < 2) {
            return { fonte: 'direta', coordenadas: [] };
        }
        const assinatura = pontos.map((p) => `${Number(p.lat).toFixed(5)},${Number(p.lng).toFixed(5)}`).join('|');
        const chave = `geom:${crypto.createHash('sha1').update(assinatura).digest('hex')}`;
        const emCache = cacheMatrizes.get(chave);
        if (emCache && emCache.expiraEm > Date.now()) return emCache.dados;

        const fallback = {
            fonte: 'direta',
            coordenadas: pontos.map((p) => [Number(p.lat), Number(p.lng)]),
        };

        if (!env.osrmUrl) return fallback;

        try {
            const path = pontos.map((p) => `${p.lng},${p.lat}`).join(';');
            const url = `${env.osrmUrl.replace(/\/+$/, '')}/route/v1/driving/${path}?overview=full&geometries=geojson`;
            const resp = await fetch(url, { signal: AbortSignal.timeout(8_000) });
            if (!resp.ok) throw new Error(`OSRM route HTTP ${resp.status}`);
            const data = await resp.json();
            const coordsGeo = data?.routes?.[0]?.geometry?.coordinates;
            if (!Array.isArray(coordsGeo) || coordsGeo.length < 2) throw new Error('Sem geometria');
            const resultado = {
                fonte: 'osrm',
                coordenadas: coordsGeo.map(([lng, lat]) => [lat, lng]),
            };
            if (cacheMatrizes.size > 150) cacheMatrizes.delete(cacheMatrizes.keys().next().value);
            cacheMatrizes.set(chave, { dados: resultado, expiraEm: Date.now() + CACHE_TTL_MS });
            return resultado;
        } catch {
            return fallback;
        }
    }
}

export default RoutingProviderService;
