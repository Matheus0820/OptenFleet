import ImprevistoVia, { METADADOS_IMPREVISTO, TIPOS_IMPREVISTO } from '../models/imprevisto-via.model.js';
import RoutingProviderService from './routing-provider.service.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

const HORAS_VALIDADE_PADRAO = 4;
const ECONOMIA_MINIMA_SUGESTAO_MIN = 2;

const haversineMetros = (lat1, lng1, lat2, lng2) => {
    const R = 6371000;
    const p1 = (lat1 * Math.PI) / 180;
    const p2 = (lat2 * Math.PI) / 180;
    const dp = ((lat2 - lat1) * Math.PI) / 180;
    const dl = ((lng2 - lng1) * Math.PI) / 180;
    const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
};

// Distância mínima (em metros) entre um ponto P e um segmento de reta A->B em projeção local plana.
function distanciaPontoSegmentoMetros(pLat, pLng, aLat, aLng, bLat, bLng) {
    const cosLat = Math.cos(((aLat + bLat) / 2) * (Math.PI / 180));
    const kx = 111320 * cosLat;
    const ky = 110540;
    const px = (pLng - aLng) * kx;
    const py = (pLat - aLat) * ky;
    const vx = (bLng - aLng) * kx;
    const vy = (bLat - aLat) * ky;
    const len2 = vx * vx + vy * vy;
    if (len2 <= 1e-6) return Math.hypot(px, py);
    const t = Math.max(0, Math.min(1, (px * vx + py * vy) / len2));
    return Math.hypot(px - t * vx, py - t * vy);
}

export function distanciaPontoPolilinhaMetros(lat, lng, coordenadas = []) {
    if (!Array.isArray(coordenadas) || !coordenadas.length) return Infinity;
    if (coordenadas.length === 1) return haversineMetros(lat, lng, coordenadas[0][0], coordenadas[0][1]);
    let min = Infinity;
    for (let i = 0; i < coordenadas.length - 1; i++) {
        const d = distanciaPontoSegmentoMetros(
            lat, lng,
            coordenadas[i][0], coordenadas[i][1],
            coordenadas[i + 1][0], coordenadas[i + 1][1],
        );
        if (d < min) min = d;
    }
    return min;
}

export function filtrarImprevistosNoTrajeto(coordenadas = [], imprevistos = []) {
    if (!coordenadas.length || !imprevistos.length) return [];
    const encontrados = [];
    for (const imp of imprevistos) {
        const distM = distanciaPontoPolilinhaMetros(imp.latitude, imp.longitude, coordenadas);
        const raio = Math.max(Number(imp.raioMetros) || 75, 60);
        if (distM <= raio) {
            encontrados.push({ ...imp, distanciaViaM: Math.round(distM) });
        }
    }
    return encontrados;
}

// Regra pura e testável de decisão: escolhe a melhor alternativa apenas se reduzir tempo real ou evitar bloqueio crítico.
export function escolherMelhorAlternativa({
    duracaoBaseAtualMin,
    imprevistosNoCaminho = [],
    alternativas = [],
    todosImprevistos = [],
}) {
    const atrasoAtualMin = imprevistosNoCaminho.reduce((t, i) => t + (Number(i.atrasoEstimadoMin) || 10), 0);
    const temBloqueioCritico = imprevistosNoCaminho.some((i) => i.severidade === 'CRITICA');
    const tempoEfetivoAtualMin = Math.max(1, Number(duracaoBaseAtualMin) || 1) + atrasoAtualMin;

    let melhor = null;
    for (const alt of alternativas) {
        if (!alt?.coordenadas?.length) continue;
        const hitsAlt = filtrarImprevistosNoTrajeto(alt.coordenadas, todosImprevistos);
        const atrasoAlt = hitsAlt.reduce((t, i) => t + (Number(i.atrasoEstimadoMin) || 10), 0);
        const tempoEfetivoAlt = Math.max(1, Number(alt.duracaoRealMin) || 1) + atrasoAlt;
        const economiaMin = tempoEfetivoAtualMin - tempoEfetivoAlt;
        const evitaCritico = temBloqueioCritico && !hitsAlt.some((i) => i.severidade === 'CRITICA');

        if (economiaMin >= ECONOMIA_MINIMA_SUGESTAO_MIN || (evitaCritico && economiaMin >= 0)) {
            if (!melhor || tempoEfetivoAlt < melhor.tempoEfetivoMin) {
                const principal = imprevistosNoCaminho[0];
                const rotuloPrincipal = principal ? (METADADOS_IMPREVISTO[principal.tipo]?.rotulo ?? principal.tipo) : 'trânsito';
                melhor = {
                    maisVantajosa: true,
                    economiaMin: Math.round(economiaMin),
                    tempoEfetivoMin: Math.round(tempoEfetivoAlt),
                    duracaoMin: Math.round(alt.duracaoRealMin),
                    distanciaKm: alt.distanciaRealKm,
                    fonte: alt.fonte,
                    coordenadas: alt.coordenadas,
                    imprevistosRestantes: hitsAlt.length,
                    motivo: economiaMin > 0
                        ? `Desvia de ${rotuloPrincipal} e economiza ${Math.round(economiaMin)} min`
                        : `Evita bloqueio crítico (${rotuloPrincipal})`,
                };
            }
        }
    }

    return {
        atrasoAtualMin,
        tempoEfetivoAtualMin,
        sugestao: melhor,
    };
}

const formatarImprevisto = (doc) => ({
    id: String(doc._id ?? doc.id),
    tipo: doc.tipo,
    rotulo: METADADOS_IMPREVISTO[doc.tipo]?.rotulo ?? doc.tipo,
    severidade: doc.severidade ?? METADADOS_IMPREVISTO[doc.tipo]?.severidade ?? 'ALTA',
    latitude: doc.latitude,
    longitude: doc.longitude,
    raioMetros: doc.raioMetros ?? 75,
    atrasoEstimadoMin: doc.atrasoEstimadoMin ?? METADADOS_IMPREVISTO[doc.tipo]?.atrasoMin ?? 12,
    descricao: doc.descricao ?? '',
    reportadoPorNome: doc.reportadoPorNome ?? 'Equipe de Campo',
    origem: doc.origem ?? 'CAMPO',
    criadoEm: doc.createdAt ? new Date(doc.createdAt).toISOString() : (doc.criadoEm ?? new Date().toISOString()),
    expiraEm: doc.expiraEm ? new Date(doc.expiraEm).toISOString() : null,
});

class ImprevistoViaService {
    static async listarAtivosEmpresa(empresaId) {
        const docs = await ImprevistoVia.find({
            empresa: empresaId,
            ativo: true,
            expiraEm: { $gt: new Date() },
        }).sort({ createdAt: -1 }).limit(50).lean();
        return docs.map(formatarImprevisto);
    }

    static async reportar({ empresaId, rotaId = null, tipo, latitude, longitude, descricao = '', reportadoPorNome = 'Equipe de Campo', origem = 'CAMPO' }) {
        const tipoNorm = String(tipo ?? '').trim().toUpperCase();
        if (!TIPOS_IMPREVISTO.includes(tipoNorm)) {
            throw httpError(400, `Tipo de imprevisto inválido. Use: ${TIPOS_IMPREVISTO.join(', ')}.`);
        }
        const lat = Number(latitude);
        const lng = Number(longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
            throw httpError(400, 'Coordenadas do imprevisto inválidas.');
        }

        const meta = METADADOS_IMPREVISTO[tipoNorm];
        const criado = await ImprevistoVia.create({
            empresa: empresaId,
            rota: rotaId,
            tipo: tipoNorm,
            severidade: meta.severidade,
            latitude: lat,
            longitude: lng,
            raioMetros: tipoNorm === 'ALTURA_BLOQUEIO' ? 95 : 75,
            atrasoEstimadoMin: meta.atrasoMin,
            descricao: String(descricao ?? '').trim().slice(0, 200),
            reportadoPorNome: String(reportadoPorNome ?? 'Equipe de Campo').slice(0, 80),
            origem,
            ativo: true,
            expiraEm: new Date(Date.now() + HORAS_VALIDADE_PADRAO * 60 * 60 * 1000),
        });
        return formatarImprevisto(criado);
    }

    static async resolver(imprevistoId, empresaId) {
        const doc = await ImprevistoVia.findOneAndUpdate(
            { _id: imprevistoId, empresa: empresaId },
            { $set: { ativo: false } },
            { new: true },
        );
        if (!doc) throw naoEncontrado('Imprevisto viário');
        return formatarImprevisto(doc);
    }

    // Analisa os imprevistos no caminho de um dia de rota e calcula se há desvio mais vantajoso em tempo.
    static async analisarTrechoComRecalculo({
        empresaId,
        pontos,
        alturaMetros = 1.85,
        duracaoPrevistaMin = 30,
        forcarBuscaAlternativas = false,
    }) {
        const geomAtual = await RoutingProviderService.obterGeometriaTrecho(pontos, { alturaMetros });
        const [ativosDb, ativosHere] = await Promise.all([
            this.listarAtivosEmpresa(empresaId),
            RoutingProviderService.obterIncidentesHereNaBbox(geomAtual.coordenadas),
        ]);

        const todos = [...ativosDb, ...ativosHere.map(formatarImprevisto)];
        const noCaminho = filtrarImprevistosNoTrajeto(geomAtual.coordenadas, todos);
        const duracaoBaseMin = geomAtual.duracaoRealMin ?? duracaoPrevistaMin ?? 30;

        let decisao = {
            atrasoAtualMin: noCaminho.reduce((t, i) => t + (i.atrasoEstimadoMin ?? 10), 0),
            tempoEfetivoAtualMin: duracaoBaseMin + noCaminho.reduce((t, i) => t + (i.atrasoEstimadoMin ?? 10), 0),
            sugestao: null,
        };

        if (noCaminho.length > 0 || forcarBuscaAlternativas) {
            const alternativas = await RoutingProviderService.obterAlternativasTrecho(pontos, {
                alturaMetros,
                evitarPontos: noCaminho.map((i) => ({ lat: i.latitude, lng: i.longitude })),
            });
            decisao = escolherMelhorAlternativa({
                duracaoBaseAtualMin: duracaoBaseMin,
                imprevistosNoCaminho: noCaminho,
                alternativas,
                todosImprevistos: todos,
            });
        }

        return {
            fonteAtual: geomAtual.fonte,
            distanciaAtualKm: geomAtual.distanciaRealKm,
            duracaoBaseAtualMin: duracaoBaseMin,
            atrasoAtualMin: decisao.atrasoAtualMin,
            tempoEfetivoAtualMin: decisao.tempoEfetivoAtualMin,
            imprevistosAtivos: todos,
            imprevistosNoCaminho: noCaminho,
            sugestao: decisao.sugestao,
        };
    }
}

export default ImprevistoViaService;
