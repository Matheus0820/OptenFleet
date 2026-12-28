import crypto from 'crypto';
import { env } from '../config/env.js';
import { arredondar } from '../utils/co2.js';

const CACHE_TTL_MS = 30 * 60 * 1000;
const cacheMatrizes = new Map();
const VELOCIDADE_MEDIA_KMH = 30;
const FATOR_DESVIO = 1.3;
const BLOCO_OSRM = 50;
const SERVIDORES_OSRM_FALLBACK = [
    'https://routing.openstreetmap.de/routed-car',
    'https://router.project-osrm.org',
];

const FLEX_DECODING_TABLE = [
    62, -1, -1, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, -1, -1, -1, -1, -1, -1, -1,
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
    22, 23, 24, 25, -1, -1, -1, -1, 63, -1, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35,
    36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51,
];

// Decodificador compacto da Flexible Polyline oficial do HERE Routing v8.
export function decodificarFlexiblePolyline(encoded) {
    if (!encoded || typeof encoded !== 'string') return [];
    let index = 0;
    const decodeUnsigned = () => {
        let result = 0n;
        let shift = 0n;
        while (index < encoded.length) {
            const code = encoded.charCodeAt(index++) - 45;
            const val = code >= 0 && code < FLEX_DECODING_TABLE.length ? FLEX_DECODING_TABLE[code] : -1;
            if (val < 0) throw new Error('Flexible polyline inválida');
            result |= BigInt(val & 0x1f) << shift;
            if ((val & 0x20) === 0) break;
            shift += 5n;
        }
        return result;
    };
    const toSigned = (v) => ((v & 1n) === 1n ? -((v >> 1n) + 1n) : (v >> 1n));

    const version = Number(decodeUnsigned());
    if (version !== 1) return [];
    const header = Number(decodeUnsigned());
    const precision = header & 0x0f;
    const thirdDim = (header >> 4) & 0x07;
    const factor = 10 ** precision;

    const coords = [];
    let lat = 0n;
    let lng = 0n;
    while (index < encoded.length) {
        lat += toSigned(decodeUnsigned());
        lng += toSigned(decodeUnsigned());
        if (thirdDim) decodeUnsigned();
        coords.push([Number(lat) / factor, Number(lng) / factor]);
    }
    return coords;
}

const listarServidoresOsrm = () => {
    const lista = [env.osrmUrl, ...SERVIDORES_OSRM_FALLBACK]
        .map((u) => String(u ?? '').trim().replace(/\/+$/, ''))
        .filter(Boolean);
    return [...new Set(lista)];
};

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
            const resp = await fetch(url, {
                headers: { 'User-Agent': 'OptenFleet/1.0' },
                signal: AbortSignal.timeout(12_000),
            });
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

async function calcularGeometriaHere(pontos, apiKey, alturaMetros = 1.85) {
    const alturaCm = Math.round((Number(alturaMetros) || 1.85) * 100);
    const params = new URLSearchParams({
        origin: `${pontos[0].lat},${pontos[0].lng}`,
        destination: `${pontos[pontos.length - 1].lat},${pontos[pontos.length - 1].lng}`,
        transportMode: alturaCm >= 260 ? 'truck' : 'car',
        routingMode: 'fast',
        return: 'polyline,summary,notices',
        apiKey,
    });
    for (let i = 1; i < pontos.length - 1; i++) {
        params.append('via', `${pontos[i].lat},${pontos[i].lng}`);
    }
    if (alturaCm >= 260) params.set('truck[height]', String(alturaCm));

    const resp = await fetch(`https://router.hereapi.com/v8/routes?${params.toString()}`, {
        signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) throw new Error(`HERE route HTTP ${resp.status}`);
    const data = await resp.json();
    const sections = data?.routes?.[0]?.sections ?? [];
    if (!sections.length) throw new Error('HERE sem seções');

    const coordenadas = [];
    let distM = 0;
    let durS = 0;
    const avisos = new Set();
    for (const sec of sections) {
        const pts = decodificarFlexiblePolyline(sec.polyline);
        if (coordenadas.length && pts.length) pts.shift();
        coordenadas.push(...pts);
        distM += sec.summary?.length ?? 0;
        durS += sec.summary?.duration ?? 0;
        for (const n of sec.notices ?? []) {
            if (n?.title) avisos.add(n.title);
        }
    }
    if (coordenadas.length < 2) throw new Error('HERE geometria vazia');

    return {
        fonte: 'here',
        coordenadas,
        distanciaRealKm: arredondar(distM / 1000, 1),
        duracaoRealMin: Math.round(durS / 60),
        avisosVia: [...avisos],
    };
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

    // Retorna polilinha real das vias ([[lat, lng], ...]) para desenhar no mapa interativo (HERE -> OSRM redundante -> fallback).
    static async obterGeometriaTrecho(pontos = [], { alturaMetros = 1.85 } = {}) {
        if (!Array.isArray(pontos) || pontos.length < 2) {
            return { fonte: 'direta', coordenadas: [], distanciaRealKm: 0, duracaoRealMin: 0, avisosVia: [] };
        }
        const alturaCm = Math.round((Number(alturaMetros) || 1.85) * 100);
        const assinatura = pontos.map((p) => `${Number(p.lat).toFixed(5)},${Number(p.lng).toFixed(5)}`).join('|');
        const chave = `geom:${alturaCm}:${crypto.createHash('sha1').update(assinatura).digest('hex')}`;
        const emCache = cacheMatrizes.get(chave);
        if (emCache && emCache.expiraEm > Date.now()) return emCache.dados;

        const fallback = {
            fonte: 'direta',
            coordenadas: pontos.map((p) => [Number(p.lat), Number(p.lng)]),
            distanciaRealKm: null,
            duracaoRealMin: null,
            avisosVia: [],
        };

        if (process.env.NODE_ENV === 'test') return fallback;

        // 1) HERE Routing v8 (trânsito ao vivo, obras e restrição vertical de caminhões/vans) quando configurado
        if (env.hereApiKey) {
            try {
                const resHere = await calcularGeometriaHere(pontos, env.hereApiKey, alturaMetros);
                if (cacheMatrizes.size > 150) cacheMatrizes.delete(cacheMatrizes.keys().next().value);
                cacheMatrizes.set(chave, { dados: resHere, expiraEm: Date.now() + CACHE_TTL_MS });
                return resHere;
            } catch {
                // segue para OSRM redundante
            }
        }

        // 2) OSRM (vias reais, sentidos de mão única, rotatórias e retornos viáveis) com redundância entre servidores
        const path = pontos.map((p) => `${p.lng},${p.lat}`).join(';');
        for (const base of listarServidoresOsrm()) {
            try {
                const url = `${base}/route/v1/driving/${path}?overview=full&geometries=geojson&continue_straight=false`;
                const resp = await fetch(url, {
                    headers: { 'User-Agent': 'OptenFleet/1.0' },
                    signal: AbortSignal.timeout(8_000),
                });
                if (!resp.ok) continue;
                const data = await resp.json();
                const rota = data?.routes?.[0];
                const coordsGeo = rota?.geometry?.coordinates;
                if (!Array.isArray(coordsGeo) || coordsGeo.length < 2) continue;

                const resultado = {
                    fonte: 'osrm',
                    coordenadas: coordsGeo.map(([lng, lat]) => [lat, lng]),
                    distanciaRealKm: rota.distance ? arredondar(rota.distance / 1000, 1) : null,
                    duracaoRealMin: rota.duration ? Math.round(rota.duration / 60) : null,
                    avisosVia: [],
                };
                if (cacheMatrizes.size > 150) cacheMatrizes.delete(cacheMatrizes.keys().next().value);
                cacheMatrizes.set(chave, { dados: resultado, expiraEm: Date.now() + CACHE_TTL_MS });
                return resultado;
            } catch {
                // tenta o próximo servidor OSRM
            }
        }

        return fallback;
    }

    // Busca incidentes reais de trânsito/obras ao vivo via HERE Traffic Incidents v7 (quando HERE_API_KEY estiver ativa).
    static async obterIncidentesHereNaBbox(coordenadas = []) {
        if (!env.hereApiKey || process.env.NODE_ENV === 'test' || coordenadas.length < 2) return [];
        let minLat = Infinity; let maxLat = -Infinity; let minLng = Infinity; let maxLng = -Infinity;
        for (const [lat, lng] of coordenadas) {
            if (lat < minLat) minLat = lat;
            if (lat > maxLat) maxLat = lat;
            if (lng < minLng) minLng = lng;
            if (lng > maxLng) maxLng = lng;
        }
        const pad = 0.01;
        const bbox = `bbox:${(minLng - pad).toFixed(4)},${(minLat - pad).toFixed(4)},${(maxLng + pad).toFixed(4)},${(maxLat + pad).toFixed(4)}`;
        try {
            const url = `https://data.traffic.hereapi.com/v7/incidents?in=${encodeURIComponent(bbox)}&locationReferencing=shape&apiKey=${encodeURIComponent(env.hereApiKey)}`;
            const resp = await fetch(url, { signal: AbortSignal.timeout(6_000) });
            if (!resp.ok) return [];
            const data = await resp.json();
            const itens = [];
            for (const r of (data?.results ?? []).slice(0, 20)) {
                const pt = r?.location?.shape?.links?.[0]?.points?.[0];
                if (!pt) continue;
                const tipoHere = String(r?.incidentDetails?.type ?? '').toUpperCase();
                const tipo = tipoHere.includes('ACCIDENT') ? 'ACIDENTE'
                    : tipoHere.includes('CONSTRUCTION') || tipoHere.includes('ROAD_CLOSURE') ? 'OBRA'
                        : tipoHere.includes('WEATHER') ? 'ALAGAMENTO' : 'TRANSITO';
                const fechado = Boolean(r?.incidentDetails?.roadClosed);
                itens.push({
                    id: `here-${r?.incidentDetails?.id ?? itens.length}`,
                    tipo: fechado ? 'ALTURA_BLOQUEIO' : tipo,
                    severidade: fechado ? 'CRITICA' : 'ALTA',
                    latitude: pt.lat,
                    longitude: pt.lng,
                    raioMetros: 200,
                    atrasoEstimadoMin: fechado ? 25 : 12,
                    descricao: r?.incidentDetails?.description?.value || r?.incidentDetails?.summary?.value || 'Incidente ao vivo HERE Traffic',
                    reportadoPorNome: 'HERE Traffic Ao Vivo',
                    origem: 'HERE',
                    criadoEm: new Date().toISOString(),
                });
            }
            return itens;
        } catch {
            return [];
        }
    }

    // Calcula rotas alternativas viárias reais (HERE alternatives + avoid[areas] ou OSRM alternatives + desvios laterais).
    static async obterAlternativasTrecho(pontos = [], { alturaMetros = 1.85, evitarPontos = [] } = {}) {
        if (!Array.isArray(pontos) || pontos.length < 2 || process.env.NODE_ENV === 'test') return [];
        const candidatos = [];

        // 1) HERE Routing v8 com avoid[areas] + alternatives=2
        if (env.hereApiKey) {
            try {
                const alturaCm = Math.round((Number(alturaMetros) || 1.85) * 100);
                const params = new URLSearchParams({
                    origin: `${pontos[0].lat},${pontos[0].lng}`,
                    destination: `${pontos[pontos.length - 1].lat},${pontos[pontos.length - 1].lng}`,
                    transportMode: alturaCm >= 260 ? 'truck' : 'car',
                    routingMode: 'fast',
                    alternatives: '2',
                    return: 'polyline,summary',
                    apiKey: env.hereApiKey,
                });
                for (let i = 1; i < pontos.length - 1; i++) {
                    params.append('via', `${pontos[i].lat},${pontos[i].lng}`);
                }
                if (alturaCm >= 260) params.set('truck[height]', String(alturaCm));
                if (evitarPontos.length) {
                    const areas = evitarPontos.slice(0, 5).map((ev) => {
                        const d = 0.0018; // ~200m ao redor do imprevisto
                        return `bbox:${(ev.lng - d).toFixed(5)},${(ev.lat - d).toFixed(5)},${(ev.lng + d).toFixed(5)},${(ev.lat + d).toFixed(5)}`;
                    }).join('|');
                    params.set('avoid[areas]', areas);
                }
                const resp = await fetch(`https://router.hereapi.com/v8/routes?${params.toString()}`, {
                    signal: AbortSignal.timeout(9_000),
                });
                if (resp.ok) {
                    const data = await resp.json();
                    for (const rt of data?.routes ?? []) {
                        const coords = [];
                        let distM = 0; let durS = 0;
                        for (const sec of rt.sections ?? []) {
                            const pts = decodificarFlexiblePolyline(sec.polyline);
                            if (coords.length && pts.length) pts.shift();
                            coords.push(...pts);
                            distM += sec.summary?.length ?? 0;
                            durS += sec.summary?.duration ?? 0;
                        }
                        if (coords.length >= 2) {
                            candidatos.push({
                                fonte: 'here',
                                coordenadas: coords,
                                distanciaRealKm: arredondar(distM / 1000, 1),
                                duracaoRealMin: Math.max(1, Math.round(durS / 60)),
                            });
                        }
                    }
                }
            } catch { /* segue para OSRM */ }
        }

        if (candidatos.length) return candidatos;

        // 2) OSRM: solicita alternativas naturais + 2 desvios viários laterais ao redor do imprevisto principal
        const consultarOsrm = async (pts, pedirAlt = false) => {
            const path = pts.map((p) => `${p.lng},${p.lat}`).join(';');
            const qs = `overview=full&geometries=geojson&continue_straight=false${pedirAlt ? '&alternatives=3' : ''}`;
            for (const base of listarServidoresOsrm()) {
                try {
                    const resp = await fetch(`${base}/route/v1/driving/${path}?${qs}`, {
                        headers: { 'User-Agent': 'OptenFleet/1.0' },
                        signal: AbortSignal.timeout(7_000),
                    });
                    if (!resp.ok) continue;
                    const data = await resp.json();
                    const rotas = (data?.routes ?? [])
                        .filter((r) => Array.isArray(r?.geometry?.coordinates) && r.geometry.coordinates.length >= 2)
                        .map((r) => ({
                            fonte: 'osrm',
                            coordenadas: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
                            distanciaRealKm: arredondar((r.distance ?? 0) / 1000, 1),
                            duracaoRealMin: Math.max(1, Math.round((r.duration ?? 0) / 60)),
                        }));
                    if (rotas.length) return rotas;
                } catch { /* tenta próximo servidor */ }
            }
            return [];
        };

        // 2a) Alternativas naturais do OSRM
        const naturais = await consultarOsrm(pontos, true);
        candidatos.push(...naturais);

        // 2b) Se há imprevisto no caminho, gera desvios reais pelas vias paralelas (300m e 650m esq/dir) e inversão de paradas
        if (evitarPontos.length) {
            const principal = evitarPontos[0];
            // Encontra o trecho (pontos[i] -> pontos[i+1]) mais próximo do imprevisto
            let melhorIdx = 0;
            let melhorDist = Infinity;
            for (let i = 0; i < pontos.length - 1; i++) {
                const a = pontos[i];
                const b = pontos[i + 1];
                const mid = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
                const d = Math.min(haversineMetros(mid, principal), (haversineMetros(a, principal) + haversineMetros(b, principal)) / 2);
                if (d < melhorDist) { melhorDist = d; melhorIdx = i; }
            }
            const a = pontos[melhorIdx];
            const b = pontos[melhorIdx + 1];
            const dLat = b.lat - a.lat;
            const dLng = b.lng - a.lng;
            const norm = Math.hypot(dLat, dLng) || 1;
            const uLat = -dLng / norm;
            const uLng = dLat / norm;

            const desvios = [];
            for (const offset of [0.0028, 0.0058]) { // ~310m e ~640m perpendiculares à via
                desvios.push(
                    [...pontos.slice(0, melhorIdx + 1), { lat: principal.lat + uLat * offset, lng: principal.lng + uLng * offset }, ...pontos.slice(melhorIdx + 1)],
                    [...pontos.slice(0, melhorIdx + 1), { lat: principal.lat - uLat * offset, lng: principal.lng - uLng * offset }, ...pontos.slice(melhorIdx + 1)],
                );
            }
            // Se houver 2+ paradas intermediárias, também testa inverter a ordem de visita para evitar o trecho bloqueado
            if (pontos.length >= 4) {
                const miolo = pontos.slice(1, -1).reverse();
                desvios.push([pontos[0], ...miolo, pontos[pontos.length - 1]]);
            }

            const resultadosDesvios = await Promise.all(desvios.map((ptsDesvio) => consultarOsrm(ptsDesvio, false)));
            for (const lista of resultadosDesvios) {
                candidatos.push(...lista);
            }
        }

        return candidatos;
    }
}

export default RoutingProviderService;
