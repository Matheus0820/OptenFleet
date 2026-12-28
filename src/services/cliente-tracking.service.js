import crypto from 'crypto';
import ClienteTrackingToken from '../models/cliente-tracking-token.model.js';
import Rota from '../models/rotas.model.js';
import Empresa from '../models/empresas.model.js';
import { inferirTipoVeiculo } from '../models/frota.model.js';
import RoutingProviderService from './routing-provider.service.js';
import { urlWhatsApp } from './exportacao-rota.service.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

const DIAS_VALIDADE_LINK = 7;
const HORAS_POS_CONCLUSAO = 24;
export const RAIO_APROXIMADO_METROS = 900;

export const hashTrackingToken = (tokenBruto) =>
    crypto.createHash('sha256').update(String(tokenBruto ?? '')).digest('hex');

export function calcularDistanciaKm(lat1, lng1, lat2, lng2) {
    if (![lat1, lng1, lat2, lng2].every((v) => Number.isFinite(Number(v)))) return null;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2
        + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Ofuscação server-side em grade aproximada (~900m) para preservar a privacidade de outros clientes (LGPD).
export function ofuscarCoordenadaAproximada(lat, lng, raioMetros = RAIO_APROXIMADO_METROS) {
    if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return null;
    const nLat = Number(lat);
    const nLng = Number(lng);
    const passoLat = raioMetros / 111_320;
    const cosLat = Math.max(0.2, Math.cos((nLat * Math.PI) / 180));
    const passoLng = raioMetros / (111_320 * cosLat);
    const latAprox = (Math.floor(nLat / passoLat) + 0.5) * passoLat;
    const lngAprox = (Math.floor(nLng / passoLng) + 0.5) * passoLng;
    return {
        lat: Number(latAprox.toFixed(4)),
        lng: Number(lngAprox.toFixed(4)),
        raioMetros,
        aproximada: true,
    };
}

const hhmmParaMin = (hhmm) => {
    const m = String(hhmm ?? '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
};

export function calcularDuracaoParadaMin(parada) {
    if (Number.isFinite(Number(parada?.duracaoPrevistaMin)) && Number(parada.duracaoPrevistaMin) > 0) {
        return Math.round(Number(parada.duracaoPrevistaMin));
    }
    const ini = hhmmParaMin(parada?.chegada);
    const fim = hhmmParaMin(parada?.saida);
    if (ini !== null && fim !== null && fim > ini) {
        return fim - ini;
    }
    return 60;
}

const formatarHoraHHMM = (data) => {
    if (!(data instanceof Date) || Number.isNaN(data.getTime())) return null;
    const h = String(data.getHours()).padStart(2, '0');
    const m = String(data.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
};

const primeiroNome = (nome) => String(nome ?? '').trim().split(/\s+/)[0] || 'Técnico';

const descreverProximidade = (distKm) => {
    if (distKm === null) return 'Na região de atendimento';
    if (distKm <= 2) return 'Muito perto (na sua região)';
    if (distKm <= 5) return `Próximo (~${distKm.toFixed(1).replace('.', ',')} km de você)`;
    return `A ~${Math.round(distKm)} km de distância`;
};

export function montarEstadoTrackingCliente({
    empresa,
    rota,
    dia,
    diaIdx,
    paradaIdx,
    expiraEm,
    geometriaAtiva = null,
    agora = new Date(),
}) {
    const paradas = dia?.paradas ?? [];
    const parada = paradas[paradaIdx];
    if (!parada) throw naoEncontrado('Parada');

    const statusParada = parada.statusExecucao ?? 'PENDENTE';
    const statusDia = dia.statusExecucao ?? 'PLANEJADA';

    const paradasAnterioresPendentes = paradas
        .slice(0, paradaIdx)
        .filter((p) => !['CONCLUIDA', 'NAO_ATENDIDA'].includes(p.statusExecucao ?? 'PENDENTE'));
    const paradasAntes = paradasAnterioresPendentes.length;
    const paradaAtivaAnterior = paradasAnterioresPendentes.find((p) => p.statusExecucao === 'EM_ATENDIMENTO') ?? null;

    let estado = 'AGENDADO';
    if (statusParada === 'CONCLUIDA') estado = 'CONCLUIDO';
    else if (statusParada === 'NAO_ATENDIDA') estado = 'NAO_ATENDIDO';
    else if (statusParada === 'EM_ATENDIMENTO') estado = 'NO_LOCAL';
    else if (statusDia === 'EM_ANDAMENTO') estado = paradasAntes > 0 ? 'EM_FILA' : 'A_CAMINHO';

    const duracaoPrevistaMin = calcularDuracaoParadaMin(parada);
    const gpsValido = Number.isFinite(Number(dia.ultimaPosicao?.lat)) && Number.isFinite(Number(dia.ultimaPosicao?.lng))
        ? {
            lat: Number(dia.ultimaPosicao.lat),
            lng: Number(dia.ultimaPosicao.lng),
            atualizadaEm: dia.ultimaPosicao.atualizadaEm ?? null,
        }
        : null;

    let equipePosicao = null;
    let trajeto = null;
    let etaMinutos = null;
    let horaPrevistaChegada = parada.chegada || null;
    let atendimento = null;
    let conclusao = null;

    if (estado === 'EM_FILA') {
        // Determina referência de posição da equipe e SEMPRE ofusca no servidor (~900m) para privacidade LGPD.
        const refBruta = gpsValido
            ?? (paradaAtivaAnterior ? { lat: paradaAtivaAnterior.latitude, lng: paradaAtivaAnterior.longitude } : null)
            ?? (paradasAnterioresPendentes[0] ? { lat: paradasAnterioresPendentes[0].latitude, lng: paradasAnterioresPendentes[0].longitude } : null)
            ?? (Number.isFinite(Number(rota.deposito?.latitude)) ? { lat: rota.deposito.latitude, lng: rota.deposito.longitude } : null);

        const aprox = refBruta ? ofuscarCoordenadaAproximada(refBruta.lat, refBruta.lng, RAIO_APROXIMADO_METROS) : null;
        const distBrutaKm = refBruta
            ? calcularDistanciaKm(refBruta.lat, refBruta.lng, parada.latitude, parada.longitude)
            : null;
        const distAproxKm = distBrutaKm !== null
            ? Math.max(0.5, Math.round(distBrutaKm * 2) / 2)
            : null;

        // Estima tempo restante: soma duração restante das paradas anteriores + deslocamento médio (~15 min por parada).
        let minutosRestantesFila = 0;
        for (const pAnt of paradasAnterioresPendentes) {
            if (pAnt.statusExecucao === 'EM_ATENDIMENTO' && pAnt.previsaoTerminoEm) {
                const rest = Math.max(5, Math.round((new Date(pAnt.previsaoTerminoEm).getTime() - agora.getTime()) / 60_000));
                minutosRestantesFila += rest + 15;
            } else if (pAnt.statusExecucao === 'EM_ATENDIMENTO' && pAnt.checkinEm) {
                const dur = calcularDuracaoParadaMin(pAnt);
                const decorrido = Math.max(0, Math.round((agora.getTime() - new Date(pAnt.checkinEm).getTime()) / 60_000));
                minutosRestantesFila += Math.max(5, dur - decorrido) + 15;
            } else {
                minutosRestantesFila += calcularDuracaoParadaMin(pAnt) + 15;
            }
        }
        etaMinutos = Math.max(10, minutosRestantesFila);
        const previstaDate = new Date(agora.getTime() + etaMinutos * 60_000);
        horaPrevistaChegada = formatarHoraHHMM(previstaDate);

        if (aprox) {
            equipePosicao = {
                ...aprox,
                emAtendimentoOutroLocal: Boolean(paradaAtivaAnterior),
                distanciaAproximadaKm: distAproxKm,
                proximidadeLabel: descreverProximidade(distAproxKm),
                atualizadaEm: gpsValido?.atualizadaEm ?? null,
            };
        }
    } else if (estado === 'A_CAMINHO') {
        const ultimoConcluido = [...paradas.slice(0, paradaIdx)]
            .reverse()
            .find((p) => ['CONCLUIDA', 'NAO_ATENDIDA'].includes(p.statusExecucao));
        const origem = gpsValido
            ?? (ultimoConcluido ? { lat: ultimoConcluido.latitude, lng: ultimoConcluido.longitude, atualizadaEm: ultimoConcluido.checkoutEm ?? null } : null)
            ?? (Number.isFinite(Number(rota.deposito?.latitude)) ? { lat: rota.deposito.latitude, lng: rota.deposito.longitude, atualizadaEm: dia.iniciadaEm ?? null } : null);

        if (origem) {
            const distKm = geometriaAtiva?.distanciaKm
                ?? calcularDistanciaKm(origem.lat, origem.lng, parada.latitude, parada.longitude);
            const durMin = geometriaAtiva?.duracaoMin
                ?? (distKm !== null ? Math.max(2, Math.round((distKm / 30) * 60)) : 10);

            etaMinutos = Math.max(1, Math.round(durMin));
            horaPrevistaChegada = formatarHoraHHMM(new Date(agora.getTime() + etaMinutos * 60_000));

            equipePosicao = {
                lat: Number(origem.lat),
                lng: Number(origem.lng),
                aproximada: false,
                distanciaKm: distKm !== null ? Number(distKm.toFixed(1)) : null,
                proximidadeLabel: distKm !== null && distKm < 0.3
                    ? 'Chegando agora ao seu endereço!'
                    : `A ${distKm !== null ? distKm.toFixed(1).replace('.', ',') : '?'} km de você`,
                atualizadaEm: origem.atualizadaEm ?? null,
            };

            trajeto = {
                coordenadas: geometriaAtiva?.coordenadas?.length
                    ? geometriaAtiva.coordenadas
                    : [[Number(origem.lat), Number(origem.lng)], [Number(parada.latitude), Number(parada.longitude)]],
                distanciaKm: distKm !== null ? Number(distKm.toFixed(1)) : null,
                duracaoMin: etaMinutos,
            };
        }
    } else if (estado === 'NO_LOCAL') {
        const chegouEm = parada.checkinEm ? new Date(parada.checkinEm) : agora;
        const previsaoTermino = parada.previsaoTerminoEm
            ? new Date(parada.previsaoTerminoEm)
            : new Date(chegouEm.getTime() + duracaoPrevistaMin * 60_000);
        const minutosRestantes = Math.max(0, Math.round((previsaoTermino.getTime() - agora.getTime()) / 60_000));
        const minutosDecorridos = Math.max(0, Math.round((agora.getTime() - chegouEm.getTime()) / 60_000));

        atendimento = {
            chegouEm: chegouEm.toISOString(),
            duracaoPrevistaMin,
            previsaoTerminoEm: previsaoTermino.toISOString(),
            horaPrevistaTermino: formatarHoraHHMM(previsaoTermino),
            minutosDecorridos,
            minutosRestantes,
        };
    } else if (estado === 'CONCLUIDO' || estado === 'NAO_ATENDIDO') {
        const chegouEm = parada.checkinEm ? new Date(parada.checkinEm) : null;
        const concluiuEm = parada.checkoutEm ? new Date(parada.checkoutEm) : null;
        const duracaoRealMin = chegouEm && concluiuEm
            ? Math.max(1, Math.round((concluiuEm.getTime() - chegouEm.getTime()) / 60_000))
            : null;
        conclusao = {
            chegouEm: chegouEm?.toISOString() ?? null,
            concluiuEm: concluiuEm?.toISOString() ?? null,
            duracaoRealMin,
            motivoNaoAtendimento: parada.motivoNaoAtendimento || '',
            avaliacao: parada.avaliacaoCliente?.nota
                ? {
                    nota: parada.avaliacaoCliente.nota,
                    comentario: parada.avaliacaoCliente.comentario || '',
                    avaliadoEm: parada.avaliacaoCliente.avaliadoEm ?? null,
                }
                : null,
        };
    }

    return {
        estado,
        empresa: {
            nomeFantasia: empresa?.nomeFantasia ?? 'Opt.en Fleet',
            corPrimaria: empresa?.tema?.corPrimaria ?? '#10b981',
            corSecundaria: empresa?.tema?.corSecundaria ?? '#059669',
            logoUrl: empresa?.tema?.logoDashboardUrl ?? null,
        },
        cliente: {
            nome: parada.nome,
            tipoServico: parada.tipoServico || 'Atendimento técnico',
            corServico: parada.corServico || '#10b981',
            // Ponto do próprio cliente (exibido no mapa apenas enquanto aguarda chegada).
            latitude: ['EM_FILA', 'A_CAMINHO'].includes(estado) ? parada.latitude : null,
            longitude: ['EM_FILA', 'A_CAMINHO'].includes(estado) ? parada.longitude : null,
            janelaPrevista: parada.chegada && parada.saida ? `${parada.chegada} – ${parada.saida}` : (parada.chegada || null),
            duracaoPrevistaMin,
        },
        equipe: {
            veiculo: dia.modelo || 'Veículo da equipe',
            tipoVeiculo: inferirTipoVeiculo(dia),
            membros: (dia.equipe ?? []).map((m) => ({
                nome: primeiroNome(m.nome),
                funcao: m.funcao || 'Técnico',
            })),
        },
        fila: {
            paradasAntes: ['AGENDADO', 'EM_FILA', 'A_CAMINHO'].includes(estado) ? paradasAntes : 0,
            etaMinutos,
            horaPrevistaChegada,
        },
        equipePosicao,
        trajeto,
        atendimento,
        conclusao,
        diaIdx,
        paradaIdx,
        expiraEm,
        atualizadoEm: agora.toISOString(),
    };
}

class ClienteTrackingService {
    static async gerarLinkCliente({ rotaId, diaIdxBruto, paradaIdxBruto, empresaId, usuario, baseUrl }) {
        const rota = await Rota.findOne({ _id: rotaId, empresa: empresaId }).lean();
        if (!rota) throw naoEncontrado('Rota');
        const diaIdx = Number(diaIdxBruto);
        const paradaIdx = Number(paradaIdxBruto);
        const dia = rota.dias?.[diaIdx];
        const parada = dia?.paradas?.[paradaIdx];
        if (!Number.isInteger(diaIdx) || !dia) throw naoEncontrado('Dia/veículo da rota');
        if (!Number.isInteger(paradaIdx) || !parada) throw naoEncontrado('Parada');

        const empresa = await Empresa.findById(empresaId).lean();
        const tokenBruto = crypto.randomBytes(32).toString('hex');
        const expiraEm = new Date(Date.now() + DIAS_VALIDADE_LINK * 24 * 60 * 60 * 1000);

        await ClienteTrackingToken.create({
            tokenHash: hashTrackingToken(tokenBruto),
            empresa: empresaId,
            rota: rota._id,
            diaIdx,
            paradaIdx,
            criadoPorNome: usuario?.nome ?? 'Equipe',
            expiraEm,
        });

        const urlAcompanhamento = `${baseUrl.replace(/\/+$/, '')}/acompanhar/${tokenBruto}`;
        const nomeEmpresa = empresa?.nomeFantasia ?? 'Opt.en Fleet';
        const janela = parada.chegada ? ` (previsão: ${parada.chegada})` : '';
        const textoWhatsApp = [
            `Olá, ${parada.nome}! 👋`,
            `A equipe da *${nomeEmpresa}* está programada para o serviço de *${parada.tipoServico || 'atendimento'}*${janela}.`,
            `Acompanhe o deslocamento e o status em tempo real pelo link:`,
            urlAcompanhamento,
        ].join('\n');

        return {
            token: tokenBruto,
            urlAcompanhamento,
            urlWhatsApp: urlWhatsApp(textoWhatsApp),
            textoWhatsApp,
            clienteNome: parada.nome,
            expiraEm,
        };
    }

    static async _validarToken(tokenBruto) {
        const limpo = String(tokenBruto ?? '').trim();
        if (!/^[a-f0-9]{64}$/i.test(limpo)) {
            throw httpError(404, 'Link de acompanhamento inválido ou expirado.');
        }

        const registro = await ClienteTrackingToken.findOne({ tokenHash: hashTrackingToken(limpo) });
        if (!registro || registro.revogado || registro.expiraEm < new Date()) {
            throw httpError(404, 'Link de acompanhamento inválido, revogado ou expirado.');
        }

        const rota = await Rota.findOne({ _id: registro.rota, empresa: registro.empresa });
        const dia = rota?.dias?.[registro.diaIdx];
        const parada = dia?.paradas?.[registro.paradaIdx];
        if (!rota || !dia || !parada) {
            throw httpError(404, 'Atendimento não encontrado.');
        }

        // Expira automaticamente 24h após a conclusão do serviço.
        if (parada.checkoutEm) {
            const limitePosConclusao = new Date(new Date(parada.checkoutEm).getTime() + HORAS_POS_CONCLUSAO * 3_600_000);
            if (new Date() > limitePosConclusao) {
                throw httpError(404, 'Este link de acompanhamento expirou após a conclusão do serviço.');
            }
        }

        registro.ultimoAcessoEm = new Date();
        await registro.save().catch(() => {});

        const empresa = await Empresa.findById(registro.empresa).lean();
        return { registro, rota, dia, parada, empresa };
    }

    static async obterEstado(tokenBruto) {
        const { registro, rota, dia, parada, empresa } = await this._validarToken(tokenBruto);
        const paradasAntes = (dia.paradas ?? [])
            .slice(0, registro.paradaIdx)
            .filter((p) => !['CONCLUIDA', 'NAO_ATENDIDA'].includes(p.statusExecucao ?? 'PENDENTE')).length;

        const estaACaminho = (dia.statusExecucao === 'EM_ANDAMENTO')
            && (parada.statusExecucao ?? 'PENDENTE') === 'PENDENTE'
            && paradasAntes === 0;

        let geometriaAtiva = null;
        if (estaACaminho) {
            const gps = Number.isFinite(Number(dia.ultimaPosicao?.lat)) && Number.isFinite(Number(dia.ultimaPosicao?.lng))
                ? { lat: Number(dia.ultimaPosicao.lat), lng: Number(dia.ultimaPosicao.lng) }
                : (Number.isFinite(Number(rota.deposito?.latitude)) ? { lat: rota.deposito.latitude, lng: rota.deposito.longitude } : null);
            if (gps && Number.isFinite(Number(parada.latitude)) && Number.isFinite(Number(parada.longitude))) {
                try {
                    geometriaAtiva = await RoutingProviderService.obterGeometriaTrecho(
                        [gps, { lat: Number(parada.latitude), lng: Number(parada.longitude) }],
                        { alturaMetros: dia.alturaMetros },
                    );
                } catch { /* fallback linha reta no montarEstadoTrackingCliente */ }
            }
        }

        return montarEstadoTrackingCliente({
            empresa,
            rota,
            dia,
            diaIdx: registro.diaIdx,
            paradaIdx: registro.paradaIdx,
            expiraEm: registro.expiraEm,
            geometriaAtiva,
        });
    }

    static async avaliarAtendimento(tokenBruto, { nota, comentario = '' }) {
        const n = Number(nota);
        if (!Number.isInteger(n) || n < 1 || n > 5) {
            throw httpError(400, 'Informe uma nota inteira de 1 a 5 estrelas.');
        }

        const { registro, rota, dia, parada, empresa } = await this._validarToken(tokenBruto);
        if (!['CONCLUIDA', 'NAO_ATENDIDA'].includes(parada.statusExecucao)) {
            throw httpError(400, 'A avaliação fica disponível somente após a conclusão do atendimento.');
        }
        if (parada.avaliacaoCliente?.nota) {
            throw httpError(409, 'Este atendimento já foi avaliado.');
        }

        parada.avaliacaoCliente = {
            nota: n,
            comentario: String(comentario ?? '').trim().slice(0, 400),
            avaliadoEm: new Date(),
        };
        await rota.save();

        return montarEstadoTrackingCliente({
            empresa,
            rota,
            dia,
            diaIdx: registro.diaIdx,
            paradaIdx: registro.paradaIdx,
            expiraEm: registro.expiraEm,
        });
    }
}

export default ClienteTrackingService;
