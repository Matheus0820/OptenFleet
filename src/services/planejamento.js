// Lógica pura de planejamento (sem banco): monta a entrada do solver e interpreta o resultado.
import { co2Kg, litrosConsumidos, arredondar } from '../utils/co2.js';
import { TEMPO_SERVICO_PADRAO_MIN } from '../models/clientes.model.js';
import { inferirTipoVeiculo } from '../models/frota.model.js';

// Dias úteis de execução por horizonte (seg–sex): diário 1, semanal 5, mensal 22.
export const DIAS_POR_HORIZONTE = { 'Diário': 1, 'Semanal': 5, 'Mensal': 22 };

const TURNO_PADRAO = { inicioH: 8, fimH: 17 };

export const hhmm = (min) =>
    `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

// Próximos N dias úteis a partir de `inicio` (inclusive), em UTC.
export function diasUteis(inicio, n) {
    const datas = [];
    const d = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), inicio.getUTCDate()));
    while (datas.length < n) {
        if (![0, 6].includes(d.getUTCDay())) datas.push(new Date(d));
        d.setUTCDate(d.getUTCDate() + 1);
    }
    return datas;
}

// Turno comum da equipe = interseção dos expedientes (maior início, menor fim).
export function turnoDaEquipe(colaboradores) {
    if (!colaboradores.length) return { ...TURNO_PADRAO };
    const inicioH = Math.max(...colaboradores.map((c) => c.horaInicioExpediente));
    const fimH = Math.min(...colaboradores.map((c) => c.horaFimExpediente));
    return { inicioH, fimH };
}

const expandirAusenciasDatas = (ausencias = []) => {
    const datas = new Set();
    for (const a of ausencias) {
        if (!a?.dataInicio || !a?.dataFim) continue;
        const cur = new Date(`${a.dataInicio}T00:00:00Z`);
        const fim = new Date(`${a.dataFim}T00:00:00Z`);
        let guard = 0;
        while (cur <= fim && guard < 120) {
            datas.add(cur.toISOString().slice(0, 10));
            cur.setUTCDate(cur.getUTCDate() + 1);
            guard++;
        }
    }
    return [...datas];
};

export const precoCombustivelParaVeiculo = (veiculo, tarifas = {}) => {
    const prop = String(veiculo?.propulsao ?? 'COMBUSTAO').toUpperCase();
    const padrao = Number(tarifas.combustivelPorLitro ?? 6.29);
    if (prop === 'DIESEL') return Number(tarifas.dieselPorLitro ?? padrao);
    if (prop === 'ETANOL') return Number(tarifas.etanolPorLitro ?? 4.59);
    return Number(tarifas.gasolinaPorLitro ?? padrao);
};

export function montarEntrada({
    deposito,
    clientes,
    veiculos,
    colaboradores = [],
    tiposServicoPorId = new Map(),
    tiposServicoPorNome = new Map(),
    saldoHorasPorColab = new Map(),
    datasIso = [],
    tarifas = {},
    configOperacao = {},
    horizonte,
    turno,
    osrmUrl,
    timeLimit,
    matrizPrecalculada = null,
    fatorTransito = 1.0,
}) {
    const resolverServico = (c) => {
        if (c.tipoServicoId) {
            const porId = tiposServicoPorId.get(String(c.tipoServicoId?._id ?? c.tipoServicoId));
            if (porId) return porId;
        }
        return tiposServicoPorNome.get(String(c.tipoServico ?? '').toLowerCase()) ?? null;
    };

    return {
        depot: { lat: deposito.latitude, lng: deposito.longitude },
        clientes: clientes.map((c) => {
            const srv = resolverServico(c);
            return {
                id: String(c.id),
                lat: c.latitude,
                lng: c.longitude,
                demanda: c.demanda ?? 1,
                servicoMin: c.tempoServicoMin ?? srv?.duracaoPadraoMin ?? TEMPO_SERVICO_PADRAO_MIN[c.tipoServico] ?? 60,
                prazoDia: c.prazoDias ?? null,
                janelaInicioMin: (c.janelaInicio ?? 8) * 60,
                janelaFimMin: (c.janelaFim ?? 17) * 60,
                veiculoPrioritario: srv?.veiculoPrioritario ?? c.veiculoPrioritario ?? 'INDIFERENTE',
                equipeMinima: srv?.equipeMinima ?? { quantidade: 1, funcoesObrigatorias: [], habilidadesObrigatorias: [] },
                alturaMaxM: c.alturaMaxM ?? null,
            };
        }),
        veiculos: veiculos.map((v) => {
            const ehEletrico = v.propulsao === 'ELETRICO';
            const alcanceKm = v.autonomiaBaseKm && v.autonomiaBaseKm > 0
                ? v.autonomiaBaseKm
                : (v.capacidadeMaximaTanque ?? 0) * (v.quilometroPorLitro ?? 0);
            const co2KgKm = ehEletrico
                ? 0
                : v.emissoes?.co2GPorKm !== undefined && v.emissoes?.co2GPorKm !== null
                    ? v.emissoes.co2GPorKm / 1000
                    : co2Kg(1, v.quilometroPorLitro ?? 10);

            return {
                id: String(v.id),
                propulsao: v.propulsao ?? 'COMBUSTAO',
                categoria: v.categoria ?? 'Insumos',
                capacidade: v.capacidadeCarga,
                capacidadePessoas: v.capacidadePessoas ?? (v.categoria === 'Pessoas' ? v.capacidadeCarga : 2),
                alcanceKm,
                quilometroPorLitro: v.quilometroPorLitro ?? 0,
                consumoKwhPorKm: v.consumoKwhPorKm ?? (ehEletrico ? 0.2 : null),
                emissaoCo2KgPorKm: co2KgKm,
                alturaMetros: v.alturaMetros ?? 1.85,
            };
        }),
        colaboradores: colaboradores.map((c) => {
            const id = String(c.id ?? c._id);
            const saldo = saldoHorasPorColab.get(id);
            return {
                id,
                nome: c.nome ?? c.user_id?.nome ?? 'Colaborador',
                funcao: c.funcao,
                podeDirigir: Boolean(c.podeDirigir),
                categoriaCnh: c.categoriaCnh ?? '',
                habilidades: Array.isArray(c.habilidades) ? c.habilidades : [],
                custoHora: Number(c.custoHora ?? 0),
                metaUtilizacaoPct: Number(c.metaUtilizacaoPct ?? 80),
                horasContratadasMes: saldo?.horasContratadasMes ?? (c.horasTrabalhoPorDia ?? 8) * 22,
                horasJaDebitadasMes: saldo?.horasAlocadas ?? 0,
                ausenciasDatas: expandirAusenciasDatas(c.ausencias),
                horaInicioExpediente: c.horaInicioExpediente,
                horaFimExpediente: c.horaFimExpediente,
            };
        }),
        datasIso,
        tarifas: {
            combustivelPorLitro: Number(tarifas.gasolinaPorLitro ?? tarifas.combustivelPorLitro ?? 6.29),
            gasolinaPorLitro: Number(tarifas.gasolinaPorLitro ?? tarifas.combustivelPorLitro ?? 6.29),
            etanolPorLitro: Number(tarifas.etanolPorLitro ?? 4.59),
            dieselPorLitro: Number(tarifas.dieselPorLitro ?? tarifas.combustivelPorLitro ?? 6.09),
            energiaKwh: Number(tarifas.energiaKwh ?? 0.89),
        },
        configOperacao: {
            margemImprevistoPct: Number(configOperacao.margemImprevistoPct ?? 15),
            margemMinPorParada: Number(configOperacao.margemMinPorParada ?? 10),
            utilizacaoAlvoMaxPct: Number(configOperacao.utilizacaoAlvoMaxPct ?? 85),
            pesoCo2ReaisKg: Number(configOperacao.pesoCo2ReaisKg ?? 0.45),
        },
        dias: DIAS_POR_HORIZONTE[horizonte],
        turno: { inicioMin: turno.inicioH * 60, fimMin: turno.fimH * 60 },
        timeLimit,
        osrmUrl,
        ...(matrizPrecalculada ? { matrizPrecalculada } : {}),
        fatorTransito,
    };
}

export const urlRotaGoogleMaps = (deposito, paradas) =>
    'https://www.google.com/maps/dir/' +
    [deposito, ...paradas, deposito].map((p) => `${p.latitude},${p.longitude}`).join('/');

// Converte a saída do solver em dias/paradas/indicadores (custos reais, EVs, emissões multigás e equipe CP-SAT).
export function interpretarResultado({
    resultado,
    deposito,
    clientes,
    veiculos,
    datas,
    tarifas = {},
    tiposServicoPorId = new Map(),
    tiposServicoPorNome = new Map(),
}) {
    const clientePorId = new Map(clientes.map((c) => [String(c.id), c]));
    const veiculoPorId = new Map(veiculos.map((v) => [String(v.id), v]));
    const precoGasolinaRef = Number(tarifas.gasolinaPorLitro ?? tarifas.combustivelPorLitro ?? 6.29);
    const precoKwh = Number(tarifas.energiaKwh ?? 0.89);

    const resolverCor = (c) => {
        if (c.corServico) return c.corServico;
        const srv = (c.tipoServicoId && tiposServicoPorId.get(String(c.tipoServicoId?._id ?? c.tipoServicoId)))
            || tiposServicoPorNome.get(String(c.tipoServico ?? '').toLowerCase());
        return srv?.cor ?? '#10b981';
    };

    let economiaEvReais = 0;

    const dias = resultado.rotas
        .map((r) => {
            const v = veiculoPorId.get(r.veiculoId);
            const km = r.distanciaM / 1000;
            const ehEletrico = v.propulsao === 'ELETRICO';
            const litros = ehEletrico ? 0 : arredondar(litrosConsumidos(km, v.quilometroPorLitro), 2);
            const kwhConsumidos = ehEletrico ? arredondar(km * (v.consumoKwhPorKm ?? 0.2), 2) : 0;

            const co2EmissaoKg = ehEletrico
                ? 0
                : v.emissoes?.co2GPorKm !== undefined && v.emissoes?.co2GPorKm !== null
                    ? arredondar((km * v.emissoes.co2GPorKm) / 1000, 3)
                    : arredondar(co2Kg(km, v.quilometroPorLitro), 3);
            const noxG = ehEletrico ? 0 : arredondar(km * (v.emissoes?.noxGPorKm ?? 0.03), 2);
            const coG = ehEletrico ? 0 : arredondar(km * (v.emissoes?.coGPorKm ?? 0.25), 2);
            const mpG = ehEletrico ? 0 : arredondar(km * (v.emissoes?.mpGPorKm ?? 0.002), 3);

            const precoCombVeiculo = precoCombustivelParaVeiculo(v, tarifas);
            const custoCombustivelReais = ehEletrico ? 0 : arredondar(litros * precoCombVeiculo, 2);
            const custoEnergiaReais = ehEletrico ? arredondar(kwhConsumidos * precoKwh, 2) : 0;
            if (ehEletrico) {
                const custoCombEquivalente = (km / 10.5) * precoGasolinaRef;
                economiaEvReais += Math.max(0, custoCombEquivalente - custoEnergiaReais);
            }

            const margemImprevistoMin = r.margemImprevistoMin ?? 0;
            const tempoDebitadoMin = r.tempoDebitadoMin ?? (r.tempoMin + margemImprevistoMin);
            const equipe = Array.isArray(r.equipe) ? r.equipe : [];
            const custoMaoDeObraReais = arredondar(
                equipe.reduce((t, m) => t + ((tempoDebitadoMin / 60) * (Number(m.custoHora) || 0)), 0),
                2,
            );
            const custoTotalReais = arredondar(custoCombustivelReais + custoEnergiaReais + custoMaoDeObraReais, 2);

            const paradas = r.paradas.map((p) => {
                const c = clientePorId.get(p.clienteId);
                return {
                    cliente: c.id,
                    nome: c.nome,
                    tipoServico: c.tipoServico,
                    corServico: resolverCor(c),
                    latitude: c.latitude,
                    longitude: c.longitude,
                    urlMaps: c.urlMaps,
                    chegada: hhmm(p.chegadaMin),
                    saida: hhmm(p.saidaMin),
                };
            });

            return {
                dia: r.dia,
                data: datas[r.dia - 1],
                veiculo: v.id,
                placa: v.placa,
                modelo: v.modelo,
                propulsao: v.propulsao ?? 'COMBUSTAO',
                tipoVeiculo: inferirTipoVeiculo(v),
                alturaMetros: v.alturaMetros ?? 1.85,
                distanciaKm: arredondar(km),
                tempoMin: r.tempoMin,
                margemImprevistoMin,
                tempoDebitadoMin,
                litros,
                kwhConsumidos,
                co2Kg: arredondar(co2EmissaoKg, 2),
                emissoes: { co2Kg: arredondar(co2EmissaoKg, 2), noxG, coG, mpG },
                custoCombustivelReais,
                custoEnergiaReais,
                custoMaoDeObraReais,
                custoTotalReais,
                equipe,
                avisosEquipe: r.avisosEquipe ?? [],
                mapsUrl: urlRotaGoogleMaps(deposito, paradas),
                paradas,
            };
        })
        .sort((a, b) => a.dia - b.dia || a.placa.localeCompare(b.placa));

    const soma = (campo, casas = 2) => arredondar(dias.reduce((t, d) => t + (d[campo] ?? 0), 0), casas);
    const atendidos = dias.reduce((t, d) => t + d.paradas.length, 0);
    const usados = [...new Set(dias.map((d) => String(d.veiculo)))].map((id) => veiculoPorId.get(id));

    // Redução de CO₂ vs. atender cada cliente em viagem individual a combustão (inclui ganho real de EVs!).
    const combustaoUsados = usados.filter((v) => v?.propulsao !== 'ELETRICO' && v?.quilometroPorLitro > 0);
    const kmlRef = combustaoUsados.length
        ? combustaoUsados.reduce((t, v) => t + v.quilometroPorLitro, 0) / combustaoUsados.length
        : 10.5;
    const baselineKm = (resultado.baselineDistanciaM ?? 0) / 1000;
    const baselineCo2Kg = co2Kg(baselineKm, kmlRef);
    const co2TotalKg = soma('co2Kg', 2);
    const reducaoCo2Kg = arredondar(Math.max(0, baselineCo2Kg - co2TotalKg), 2);

    const horasDebitadasEquipe = arredondar(
        dias.reduce((t, d) => t + ((d.tempoDebitadoMin / 60) * Math.max(1, d.equipe.length)), 0),
        1,
    );

    return {
        dias,
        naoAtendidos: resultado.naoAtendidos.map((n) => ({
            cliente: clientePorId.get(n.clienteId).id,
            nome: clientePorId.get(n.clienteId).nome,
            motivo: n.motivo,
        })),
        resumo: {
            destinos: clientes.length,
            atendidos,
            naoAtendidos: resultado.naoAtendidos.length,
            veiculosUsados: usados.length,
            distanciaKm: soma('distanciaKm', 1),
            tempoMin: dias.reduce((t, d) => t + d.tempoMin, 0),
            litros: soma('litros', 2),
            kwhTotal: soma('kwhConsumidos', 2),
            co2Kg: co2TotalKg,
            reducaoCo2Kg,
            noxG: arredondar(dias.reduce((t, d) => t + (d.emissoes?.noxG ?? 0), 0), 2),
            coG: arredondar(dias.reduce((t, d) => t + (d.emissoes?.coG ?? 0), 0), 2),
            mpG: arredondar(dias.reduce((t, d) => t + (d.emissoes?.mpG ?? 0), 0), 3),
            custoEnergiaCombustivelReais: arredondar(soma('custoCombustivelReais', 2) + soma('custoEnergiaReais', 2), 2),
            custoMaoDeObraReais: soma('custoMaoDeObraReais', 2),
            custoTotalReais: soma('custoTotalReais', 2),
            economiaEvReais: arredondar(economiaEvReais, 2),
            horasDebitadasEquipe,
        },
    };
}
