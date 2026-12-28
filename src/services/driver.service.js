import crypto from 'crypto';
import DriverToken from '../models/driver-token.model.js';
import Rota from '../models/rotas.model.js';
import Empresa from '../models/empresas.model.js';
import { inferirTipoVeiculo } from '../models/frota.model.js';
import RegistroJornada from '../models/registro-jornada.model.js';
import {
    gerarTrechosGoogleMaps,
    montarTextoWhatsApp,
    urlAppleMaps,
    urlGoogleMapsParada,
    urlWaze,
    urlWhatsApp,
} from './exportacao-rota.service.js';
import { httpError, naoEncontrado } from '../utils/errors.js';
import ClienteTrackingService, {
    calcularDistanciaKm,
    calcularDuracaoParadaMin,
} from './cliente-tracking.service.js';

const DIAS_VALIDADE_LINK = 7;
const RAIO_AUTO_CHECKIN_KM = 0.12; // 120 metros

export const hashDriverToken = (tokenBruto) =>
    crypto.createHash('sha256').update(String(tokenBruto ?? '')).digest('hex');

const dataParaIso = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d ?? '').slice(0, 10));

const montarRespostaDriver = ({ empresa, rota, dia, diaIdx, expiraEm }) => {
    const paradas = (dia.paradas ?? []).map((p, idx) => ({
        indice: idx,
        cliente: String(p.cliente ?? ''),
        nome: p.nome,
        tipoServico: p.tipoServico,
        corServico: p.corServico || '#10b981',
        latitude: p.latitude,
        longitude: p.longitude,
        chegada: p.chegada,
        saida: p.saida,
        statusExecucao: p.statusExecucao ?? 'PENDENTE',
        checkinEm: p.checkinEm ?? null,
        checkoutEm: p.checkoutEm ?? null,
        observacaoCampo: p.observacaoCampo ?? '',
        motivoNaoAtendimento: p.motivoNaoAtendimento ?? '',
        links: {
            waze: urlWaze(p.latitude, p.longitude),
            googleMaps: urlGoogleMapsParada(p.latitude, p.longitude),
            appleMaps: urlAppleMaps(p.latitude, p.longitude),
        },
    }));

    const concluidas = paradas.filter((p) => p.statusExecucao === 'CONCLUIDA').length;
    const naoAtendidas = paradas.filter((p) => p.statusExecucao === 'NAO_ATENDIDA').length;
    const finalizadas = concluidas + naoAtendidas;
    const indiceAtual = paradas.findIndex((p) => p.statusExecucao === 'EM_ATENDIMENTO' || p.statusExecucao === 'PENDENTE');

    return {
        empresa: {
            nomeFantasia: empresa?.nomeFantasia ?? 'Opt.en Fleet',
            corPrimaria: empresa?.tema?.corPrimaria ?? '#10b981',
            corSecundaria: empresa?.tema?.corSecundaria ?? '#059669',
            logoUrl: empresa?.tema?.logoDashboardUrl ?? null,
        },
        rota: {
            id: String(rota._id),
            nome: rota.nome,
            horizonte: rota.horizonte,
            deposito: rota.deposito,
        },
        diaIdx,
        dia: {
            dia: dia.dia,
            data: dataParaIso(dia.data),
            modelo: dia.modelo,
            placa: dia.placa,
            propulsao: dia.propulsao ?? 'COMBUSTAO',
            tipoVeiculo: inferirTipoVeiculo(dia),
            distanciaKm: dia.distanciaKm,
            tempoMin: dia.tempoMin,
            margemImprevistoMin: dia.margemImprevistoMin ?? 0,
            tempoDebitadoMin: dia.tempoDebitadoMin ?? dia.tempoMin,
            statusExecucao: dia.statusExecucao ?? 'PLANEJADA',
            iniciadaEm: dia.iniciadaEm ?? null,
            finalizadaEm: dia.finalizadaEm ?? null,
            equipe: dia.equipe ?? [],
            trechosGoogleMaps: gerarTrechosGoogleMaps(rota.deposito, dia.paradas),
        },
        progresso: {
            total: paradas.length,
            concluidas,
            naoAtendidas,
            finalizadas,
            pct: paradas.length ? Math.round((finalizadas / paradas.length) * 100) : 100,
            indiceAtual: indiceAtual >= 0 ? indiceAtual : null,
        },
        paradas,
        expiraEm,
    };
};

class DriverService {
    static async gerarMagicLink({ rotaId, diaIdxBruto, empresaId, usuario, baseUrl }) {
        const rota = await Rota.findOne({ _id: rotaId, empresa: empresaId }).lean();
        if (!rota) throw naoEncontrado('Rota');
        const diaIdx = Number(diaIdxBruto);
        const dia = rota.dias?.[diaIdx];
        if (!Number.isInteger(diaIdx) || !dia) throw naoEncontrado('Dia/veículo da rota');

        const empresa = await Empresa.findById(empresaId).lean();
        // Gera token de 256 bits (64 hex chars) e grava apenas o hash SHA-256.
        const tokenBruto = crypto.randomBytes(32).toString('hex');
        const expiraEm = new Date(Date.now() + DIAS_VALIDADE_LINK * 24 * 60 * 60 * 1000);

        await DriverToken.create({
            tokenHash: hashDriverToken(tokenBruto),
            empresa: empresaId,
            rota: rota._id,
            diaIdx,
            criadoPorNome: usuario?.nome ?? 'Gestor',
            expiraEm,
        });

        const urlCampo = `${baseUrl.replace(/\/+$/, '')}/campo/${tokenBruto}`;
        const textoWhatsApp = montarTextoWhatsApp({
            empresaNome: empresa?.nomeFantasia ?? 'Opt.en Fleet',
            rota,
            dia,
            magicLinkUrl: urlCampo,
        });

        return {
            token: tokenBruto,
            urlCampo,
            urlWhatsApp: urlWhatsApp(textoWhatsApp),
            textoWhatsApp,
            expiraEm,
        };
    }

    static async revogarMagicLinks({ rotaId, diaIdxBruto, empresaId }) {
        const diaIdx = Number(diaIdxBruto);
        const res = await DriverToken.updateMany(
            { empresa: empresaId, rota: rotaId, diaIdx, revogado: false },
            { $set: { revogado: true } },
        );
        return { revogados: res.modifiedCount ?? 0 };
    }

    static async _validarToken(tokenBruto) {
        const limpo = String(tokenBruto ?? '').trim();
        if (!/^[a-f0-9]{64}$/i.test(limpo)) throw httpError(404, 'Link de roteiro inválido ou expirado.');

        const registro = await DriverToken.findOne({ tokenHash: hashDriverToken(limpo) });
        if (!registro || registro.revogado || registro.expiraEm < new Date()) {
            throw httpError(404, 'Link de roteiro inválido, revogado ou expirado.');
        }

        const rota = await Rota.findOne({ _id: registro.rota, empresa: registro.empresa });
        if (!rota || !rota.dias?.[registro.diaIdx]) {
            throw httpError(404, 'Rota não encontrada.');
        }

        registro.ultimoAcessoEm = new Date();
        await registro.save().catch(() => {});

        const empresa = await Empresa.findById(registro.empresa).lean();
        return { registro, rota, dia: rota.dias[registro.diaIdx], empresa };
    }

    static async obterRoteiro(tokenBruto) {
        const { registro, rota, dia, empresa } = await this._validarToken(tokenBruto);
        return montarRespostaDriver({ empresa, rota, dia, diaIdx: registro.diaIdx, expiraEm: registro.expiraEm });
    }

    static async validarContexto(tokenBruto) {
        return this._validarToken(tokenBruto);
    }

    static async iniciarDia(tokenBruto) {
        const { registro, rota, dia, empresa } = await this._validarToken(tokenBruto);
        if (dia.statusExecucao === 'PLANEJADA') {
            dia.statusExecucao = 'EM_ANDAMENTO';
            dia.iniciadaEm = new Date();
            await rota.save();
        }
        return montarRespostaDriver({ empresa, rota, dia, diaIdx: registro.diaIdx, expiraEm: registro.expiraEm });
    }

    static async checkinParada(tokenBruto, paradaIdxBruto) {
        const { registro, rota, dia, empresa } = await this._validarToken(tokenBruto);
        const idx = Number(paradaIdxBruto);
        const parada = dia.paradas?.[idx];
        if (!Number.isInteger(idx) || !parada) throw naoEncontrado('Parada');

        if (dia.statusExecucao === 'PLANEJADA') {
            dia.statusExecucao = 'EM_ANDAMENTO';
            dia.iniciadaEm = new Date();
        }
        parada.statusExecucao = 'EM_ATENDIMENTO';
        parada.checkinEm = parada.checkinEm ?? new Date();
        if (!parada.previsaoTerminoEm) {
            const durMin = calcularDuracaoParadaMin(parada);
            parada.previsaoTerminoEm = new Date(new Date(parada.checkinEm).getTime() + durMin * 60_000);
        }
        await rota.save();

        return montarRespostaDriver({ empresa, rota, dia, diaIdx: registro.diaIdx, expiraEm: registro.expiraEm });
    }

    static async atualizarLocalizacao(tokenBruto, { lat, lng, precisaoM = null }) {
        const nLat = Number(lat);
        const nLng = Number(lng);
        if (!Number.isFinite(nLat) || !Number.isFinite(nLng) || Math.abs(nLat) > 90 || Math.abs(nLng) > 180) {
            throw httpError(400, 'Coordenadas GPS inválidas.');
        }

        const { registro, rota, dia, empresa } = await this._validarToken(tokenBruto);
        const agora = new Date();
        dia.ultimaPosicao = {
            lat: nLat,
            lng: nLng,
            precisaoM: Number.isFinite(Number(precisaoM)) ? Number(precisaoM) : null,
            atualizadaEm: agora,
        };

        let autoCheckinParadaIdx = null;
        if (dia.statusExecucao === 'EM_ANDAMENTO') {
            const proxIdx = (dia.paradas ?? []).findIndex((p) => (p.statusExecucao ?? 'PENDENTE') === 'PENDENTE');
            const existeEmAtendimento = (dia.paradas ?? []).some((p) => p.statusExecucao === 'EM_ATENDIMENTO');
            if (!existeEmAtendimento && proxIdx >= 0) {
                const prox = dia.paradas[proxIdx];
                const distKm = calcularDistanciaKm(nLat, nLng, prox.latitude, prox.longitude);
                if (distKm !== null && distKm <= RAIO_AUTO_CHECKIN_KM) {
                    prox.statusExecucao = 'EM_ATENDIMENTO';
                    prox.checkinEm = prox.checkinEm ?? agora;
                    const durMin = calcularDuracaoParadaMin(prox);
                    prox.previsaoTerminoEm = new Date(agora.getTime() + durMin * 60_000);
                    autoCheckinParadaIdx = proxIdx;
                }
            }
        }

        await rota.save();
        return {
            ok: true,
            autoCheckinParadaIdx,
            roteiro: autoCheckinParadaIdx !== null
                ? montarRespostaDriver({ empresa, rota, dia, diaIdx: registro.diaIdx, expiraEm: registro.expiraEm })
                : null,
        };
    }

    static async estenderPrevisaoParada(tokenBruto, paradaIdxBruto, { minutos = 15 } = {}) {
        const extra = Number(minutos);
        if (!Number.isFinite(extra) || extra < 5 || extra > 180) {
            throw httpError(400, 'Informe entre 5 e 180 minutos para ajustar a previsão.');
        }
        const { registro, rota, dia, empresa } = await this._validarToken(tokenBruto);
        const idx = Number(paradaIdxBruto);
        const parada = dia.paradas?.[idx];
        if (!Number.isInteger(idx) || !parada) throw naoEncontrado('Parada');

        const base = parada.previsaoTerminoEm
            ? new Date(parada.previsaoTerminoEm)
            : new Date((parada.checkinEm ? new Date(parada.checkinEm) : new Date()).getTime() + calcularDuracaoParadaMin(parada) * 60_000);
        const novaPrevisao = new Date(Math.max(Date.now(), base.getTime()) + extra * 60_000);
        parada.previsaoTerminoEm = novaPrevisao;
        await rota.save();

        return {
            previsaoTerminoEm: novaPrevisao.toISOString(),
            roteiro: montarRespostaDriver({ empresa, rota, dia, diaIdx: registro.diaIdx, expiraEm: registro.expiraEm }),
        };
    }

    static async gerarLinkCliente(tokenBruto, paradaIdxBruto, baseUrl) {
        const { registro, rota } = await this._validarToken(tokenBruto);
        return ClienteTrackingService.gerarLinkCliente({
            rotaId: rota._id,
            diaIdxBruto: registro.diaIdx,
            paradaIdxBruto,
            empresaId: registro.empresa,
            usuario: { nome: 'Equipe em Campo' },
            baseUrl,
        });
    }

    static async checkoutParada(tokenBruto, paradaIdxBruto, { status = 'CONCLUIDA', observacao = '', motivo = '' }) {
        if (!['CONCLUIDA', 'NAO_ATENDIDA'].includes(status)) {
            throw httpError(400, 'Status de finalização deve ser CONCLUIDA ou NAO_ATENDIDA.');
        }
        const { registro, rota, dia, empresa } = await this._validarToken(tokenBruto);
        const idx = Number(paradaIdxBruto);
        const parada = dia.paradas?.[idx];
        if (!Number.isInteger(idx) || !parada) throw naoEncontrado('Parada');

        if (dia.statusExecucao === 'PLANEJADA') {
            dia.statusExecucao = 'EM_ANDAMENTO';
            dia.iniciadaEm = new Date();
        }
        parada.statusExecucao = status;
        parada.checkinEm = parada.checkinEm ?? new Date();
        parada.checkoutEm = new Date();
        parada.observacaoCampo = String(observacao ?? '').trim().slice(0, 300);
        parada.motivoNaoAtendimento = status === 'NAO_ATENDIDA' ? String(motivo ?? '').trim().slice(0, 200) : '';
        await rota.save();

        return montarRespostaDriver({ empresa, rota, dia, diaIdx: registro.diaIdx, expiraEm: registro.expiraEm });
    }

    static async finalizarDia(tokenBruto) {
        const { registro, rota, dia, empresa } = await this._validarToken(tokenBruto);
        const agora = new Date();
        dia.iniciadaEm = dia.iniciadaEm ?? agora;
        dia.finalizadaEm = agora;
        dia.statusExecucao = 'CONCLUIDA';
        await rota.save();

        // Calcula duração real em minutos (ou usa o previsto se concluída em < 1 min em testes) e concilia o Banco de Horas!
        const decorridosMin = Math.round((agora.getTime() - new Date(dia.iniciadaEm).getTime()) / 60_000);
        const minutosRealizados = decorridosMin >= 5 ? decorridosMin : (dia.tempoMin ?? 60);
        const dataIso = dataParaIso(dia.data);

        await RegistroJornada.updateMany(
            { empresa: registro.empresa, rota: rota._id, data: dataIso, status: { $ne: 'ESTORNADO' } },
            { $set: { minutosRealizados, status: 'CONCLUIDO' } },
        ).catch(() => {});

        return montarRespostaDriver({ empresa, rota, dia, diaIdx: registro.diaIdx, expiraEm: registro.expiraEm });
    }
}

export default DriverService;
