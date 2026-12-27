import CatalogoVeiculoService from './catalogo-veiculo.service.js';
import { httpError } from '../utils/errors.js';

const FIPE_BASE = 'https://fipe.parallelum.com.br/api/v2';
const TIPOS_VALIDOS = new Set(['cars', 'trucks']);
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const cache = new Map();

const limparCacheSeCheio = () => {
    if (cache.size > 500) {
        const primeiraChave = cache.keys().next().value;
        cache.delete(primeiraChave);
    }
};

async function buscarJsonFipe(caminho) {
    const agora = Date.now();
    const emCache = cache.get(caminho);
    if (emCache && emCache.expiraEm > agora) return emCache.dados;

    try {
        const resp = await fetch(`${FIPE_BASE}${caminho}`, {
            headers: { Accept: 'application/json', 'User-Agent': 'OptenFleet/1.0' },
            signal: AbortSignal.timeout(8000),
        });
        if (!resp.ok) {
            if (resp.status === 429) throw httpError(429, 'Limite temporário da API Tabela FIPE atingido. Tente em instantes ou use o Catálogo PBEV local.');
            if (resp.status === 404) throw httpError(404, 'Registro não encontrado na Tabela FIPE.');
            throw httpError(502, `Tabela FIPE retornou status ${resp.status}.`);
        }
        const dados = await resp.json();
        limparCacheSeCheio();
        cache.set(caminho, { dados, expiraEm: agora + CACHE_TTL_MS });
        return dados;
    } catch (err) {
        if (err.statusCode) throw err;
        throw httpError(503, 'Não foi possível consultar a Tabela FIPE no momento. Use o Catálogo INMETRO PBEV local.');
    }
}

const validarTipo = (tipo) => {
    const norm = String(tipo ?? 'cars').trim().toLowerCase();
    if (!TIPOS_VALIDOS.has(norm)) throw httpError(400, 'Tipo FIPE inválido. Use "cars" ou "trucks".');
    return norm;
};

const validarCodigo = (valor, nome) => {
    const limpo = String(valor ?? '').trim();
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(limpo)) throw httpError(400, `${nome} inválido.`);
    return encodeURIComponent(limpo);
};

export function detectarPropulsaoFipe(fuel = '', model = '') {
    const txt = `${fuel} ${model}`.toUpperCase();
    if (txt.includes('ELÉTR') || txt.includes('ELETR') || /\bEV\b|\bBEV\b|E-TECH|E-JS|E-JV/.test(txt)) return 'ELETRICO';
    if (txt.includes('HÍBR') || txt.includes('HIBR') || txt.includes('HYBRID') || txt.includes('PHEV')) return 'HIBRIDO';
    if (txt.includes('DIESEL') || /\bTDI\b|\bTD\b|\bDCI\b/.test(txt)) return 'DIESEL';
    if (txt.includes('FLEX') || txt.includes('ÁLCOOL') || txt.includes('ALCOOL') || txt.includes('ETANOL')) return 'FLEX';
    return 'GASOLINA';
}

export function estimarFichaFipe(detalhe, tipo = 'cars') {
    const marca = String(detalhe.brand ?? '').trim();
    const modeloBruto = String(detalhe.model ?? '').trim();
    const anoBruto = Number(detalhe.modelYear);
    const ano = anoBruto >= 1980 && anoBruto <= 2035 ? anoBruto : new Date().getFullYear();
    const propulsao = detectarPropulsaoFipe(detalhe.fuel, modeloBruto);
    const modUpper = modeloBruto.toUpperCase();
    const ehCaminhao = tipo === 'trucks';
    const ehFurgaoOuPicape = ehCaminhao || /FURG|VAN|MASTER|DUCATO|SPRINTER|DAILY|HR|BONGO|FIORINO|PARTNER|EXPERT|SCUDO|KANGOO|STRADA|SAVEIRO|HILUX|S10|RANGER|L200|FRONTIER|AMAROK|TORO|MONTANA|OROCH|RAM/.test(modUpper);

    let categoriaSugerida = ehFurgaoOuPicape ? 'Insumos' : 'Pessoas';
    const capacidadeCargaUnidades = ehCaminhao ? 24 : (ehFurgaoOuPicape ? 10 : 5);
    const capacidadeCargaKg = ehCaminhao ? 3500 : (ehFurgaoOuPicape ? 1000 : 480);
    const capacidadePessoas = ehCaminhao ? 3 : (/MINIBUS|VAN|PASSAGEIR|SPRINTER.*15|MASTER.*16/.test(modUpper) ? 15 : 5);
    const alturaMetros = ehCaminhao ? 2.95 : (/FURG|MASTER|DUCATO|SPRINTER|DAILY/.test(modUpper) ? 2.45 : (ehFurgaoOuPicape ? 1.82 : 1.58));

    if (/MINIBUS|PASSAGEIR|EXECUTIV/.test(modUpper)) categoriaSugerida = 'Pessoas';

    if (propulsao === 'ELETRICO') {
        const bateria = ehCaminhao ? 105 : (ehFurgaoOuPicape ? 55 : 45);
        const consumoKwh = ehCaminhao ? 0.45 : (ehFurgaoOuPicape ? 0.23 : 0.16);
        const autonomia = Math.round(bateria / consumoKwh);
        return {
            id: null,
            marca,
            modelo: modeloBruto,
            versao: `${detalhe.fuel || 'Elétrico'} · FIPE ${detalhe.codeFipe ?? ''}`.trim(),
            ano,
            propulsao: 'ELETRICO',
            categoriaSugerida,
            capacidadeCargaUnidades,
            capacidadeCargaKg,
            capacidadePessoas,
            capacidadeTanqueL: null,
            capacidadeBateriaKwh: bateria,
            consumoKmPorL: null,
            consumoKwhPorKm: consumoKwh,
            autonomiaBaseKm: autonomia,
            alturaMetros,
            emissoes: { co2GPorKm: 0, noxGPorKm: 0, coGPorKm: 0, mpGPorKm: 0 },
            fonte: `Tabela FIPE (${detalhe.codeFipe || 'estimativa técnica'})`,
            origemDados: 'FIPE_ESTIMADO',
            codigoFipe: detalhe.codeFipe ?? null,
            precoFipe: detalhe.price ?? null,
        };
    }

    const tanque = ehCaminhao ? 150 : (ehFurgaoOuPicape ? 75 : 52);
    const consumoKmL = ehCaminhao
        ? 5.8
        : propulsao === 'HIBRIDO'
            ? 17.5
            : propulsao === 'DIESEL'
                ? 10.2
                : 11.8;
    const autonomia = Math.round(tanque * consumoKmL);
    const fatorCo2 = propulsao === 'DIESEL' ? 2680 : 2310;
    const co2GPorKm = Math.round((fatorCo2 / consumoKmL) * 10) / 10;

    return {
        id: null,
        marca,
        modelo: modeloBruto,
        versao: `${detalhe.fuel || propulsao} · FIPE ${detalhe.codeFipe ?? ''}`.trim(),
        ano,
        propulsao,
        categoriaSugerida,
        capacidadeCargaUnidades,
        capacidadeCargaKg,
        capacidadePessoas,
        capacidadeTanqueL: tanque,
        capacidadeBateriaKwh: null,
        consumoKmPorL: consumoKmL,
        consumoKwhPorKm: null,
        autonomiaBaseKm: autonomia,
        alturaMetros,
        emissoes: {
            co2GPorKm,
            noxGPorKm: propulsao === 'DIESEL' ? (ehCaminhao ? 0.18 : 0.08) : 0.025,
            coGPorKm: propulsao === 'DIESEL' ? 0.25 : 0.28,
            mpGPorKm: propulsao === 'DIESEL' ? (ehCaminhao ? 0.012 : 0.005) : 0.0015,
        },
        fonte: `Tabela FIPE (${detalhe.codeFipe || 'estimativa técnica'})`,
        origemDados: 'FIPE_ESTIMADO',
        codigoFipe: detalhe.codeFipe ?? null,
        precoFipe: detalhe.price ?? null,
    };
}

class FipeService {
    static async listarMarcas(tipoBruto) {
        const tipo = validarTipo(tipoBruto);
        const lista = await buscarJsonFipe(`/${tipo}/brands`);
        return Array.isArray(lista) ? lista.map((m) => ({ codigo: String(m.code), nome: m.name })) : [];
    }

    static async listarModelos(tipoBruto, marcaId) {
        const tipo = validarTipo(tipoBruto);
        const marca = validarCodigo(marcaId, 'marcaId');
        const lista = await buscarJsonFipe(`/${tipo}/brands/${marca}/models`);
        return Array.isArray(lista) ? lista.map((m) => ({ codigo: String(m.code), nome: m.name })) : [];
    }

    static async listarAnos(tipoBruto, marcaId, modeloId) {
        const tipo = validarTipo(tipoBruto);
        const marca = validarCodigo(marcaId, 'marcaId');
        const modelo = validarCodigo(modeloId, 'modeloId');
        const lista = await buscarJsonFipe(`/${tipo}/brands/${marca}/models/${modelo}/years`);
        return Array.isArray(lista) ? lista.map((a) => ({ codigo: String(a.code), nome: a.name })) : [];
    }

    static async obterFichaHibrida(tipoBruto, marcaId, modeloId, anoId) {
        const tipo = validarTipo(tipoBruto);
        const marca = validarCodigo(marcaId, 'marcaId');
        const modelo = validarCodigo(modeloId, 'modeloId');
        const ano = validarCodigo(anoId, 'anoId');

        const detalhe = await buscarJsonFipe(`/${tipo}/brands/${marca}/models/${modelo}/years/${ano}`);
        const estimada = estimarFichaFipe(detalhe, tipo);

        // Cruzamento inteligente com o catálogo oficial INMETRO PBEV (para carros/utilitários)
        if (tipo === 'cars') {
            const pbev = await CatalogoVeiculoService.buscarMatchParaFipe({
                marca: estimada.marca,
                modelo: estimada.modelo,
                propulsao: estimada.propulsao,
            });
            if (pbev) {
                return {
                    ...estimada,
                    id: pbev.id,
                    categoriaSugerida: pbev.categoriaSugerida,
                    capacidadeCargaUnidades: pbev.capacidadeCargaUnidades,
                    capacidadeCargaKg: pbev.capacidadeCargaKg,
                    capacidadePessoas: pbev.capacidadePessoas,
                    capacidadeTanqueL: pbev.capacidadeTanqueL,
                    capacidadeBateriaKwh: pbev.capacidadeBateriaKwh,
                    consumoKmPorL: pbev.consumoKmPorL,
                    consumoKwhPorKm: pbev.consumoKwhPorKm,
                    autonomiaBaseKm: pbev.autonomiaBaseKm,
                    alturaMetros: pbev.alturaMetros,
                    emissoes: pbev.emissoes,
                    fonte: `Tabela FIPE + ${pbev.fonte}`,
                    origemDados: 'FIPE_COM_PBEV',
                };
            }
        }

        return estimada;
    }
}

export default FipeService;
