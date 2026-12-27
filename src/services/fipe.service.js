import CatalogoVeiculoService from './catalogo-veiculo.service.js';
import { httpError } from '../utils/errors.js';

const FIPE_BASE = 'https://fipe.parallelum.com.br/api/v2';
const TIPOS_VALIDOS = new Set(['cars', 'trucks', 'motorcycles']);
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const cache = new Map();

const ALIAS_MARCAS = {
    vw: 'volkswagen',
    volks: 'volkswagen',
    chevrolet: 'gm - chevrolet',
    gm: 'gm - chevrolet',
    mercedes: 'mercedes-benz',
    mb: 'mercedes-benz',
    citroen: 'citroën',
    caoa: 'caoa chery',
    chery: 'caoa chery',
    land: 'land rover',
    royal: 'royal enfield',
};

// Mapeia modelos populares (carros, motos, utilitários, vans, elétricos e caminhões) para a marca na FIPE
// quando o usuário digita apenas o nome do modelo (ex.: "Accelo", "CG 160", "Factor", "Fiorino", "Hilux").
const MODELO_PARA_MARCA = [
    { padrao: /\b(fiorino|strada|ducato|scudo|toro|uno|argo|mobi|cronos|pulse|fastback|doblo|palio|siena)\b/i, marca: 'fiat', tipos: ['cars'] },
    { padrao: /\b(saveiro|gol|polo|virtus|nivus|t-cross|tcross|amarok|kombi|voyage|fox|up|taos|jetta|id\.?4)\b/i, marca: 'volkswagen', tipos: ['cars'] },
    { padrao: /\b(delivery|constellation|worker|meteor|e-delivery)\b/i, marca: 'vw - volkswagen', tipos: ['trucks'] },
    { padrao: /\b(s10|montana|onix|tracker|spin|cruze|trailblazer|equinox|bolt|silverado|prisma|celta|corsa)\b/i, marca: 'gm - chevrolet', tipos: ['cars'] },
    { padrao: /\b(hilux|corolla|yaris|sw4|rav4|etios|prius|camry)\b/i, marca: 'toyota', tipos: ['cars'] },
    { padrao: /\b(master|kangoo|kwid|oroch|duster|sandero|logan|kardian|megane|zoe)\b/i, marca: 'renault', tipos: ['cars'] },
    { padrao: /\b(sprinter|vito|classe|gla|glb|glc|eqa|eqb|eqc|eqe)\b/i, marca: 'mercedes-benz', tipos: ['cars'] },
    { padrao: /\b(accelo|atego|actros|axor|arocs|atron|710|1113|1620)\b/i, marca: 'mercedes-benz', tipos: ['trucks'] },
    { padrao: /\b(daily|tector|stralis|hi-way|s-way|vertis|eurocargo|cityclass)\b/i, marca: 'iveco', tipos: ['trucks', 'cars'] },
    { padrao: /\b(ranger|transit|e-transit|maverick|territory|bronco|ka|ecosport|fiesta|focus|f-150|f150)\b/i, marca: 'ford', tipos: ['cars'] },
    { padrao: /\b(f-350|f-4000|f350|f4000)\b/i, marca: 'ford', tipos: ['trucks'] },
    { padrao: /\b(dolphin|song|yuan|seal|han|tan|king|shark|et3|t3)\b/i, marca: 'byd', tipos: ['cars'] },
    { padrao: /\b(ora|haval)\b/i, marca: 'gwm', tipos: ['cars'] },
    { padrao: /\b(hb20|creta|tucson|kona|ioniq|hr)\b/i, marca: 'hyundai', tipos: ['cars', 'trucks'] },
    { padrao: /\b(bongo|niro|ev6|ev9|sportage|stonic|cerato)\b/i, marca: 'kia', tipos: ['cars'] },
    { padrao: /\b(frontier|kicks|versa|sentra|leaf|march)\b/i, marca: 'nissan', tipos: ['cars'] },
    { padrao: /\b(l200|triton|pajero|eclipse|outlander|asx)\b/i, marca: 'mitsubishi', tipos: ['cars'] },
    { padrao: /\b(partner|expert|boxer|208|2008|3008)\b/i, marca: 'peugeot', tipos: ['cars'] },
    { padrao: /\b(jumpy|jumper|berlingo|c3|basalt|aircross)\b/i, marca: 'citroën', tipos: ['cars'] },
    { padrao: /\b(civic|city|hr-v|hrv|zr-v|cr-v|fit|accord)\b/i, marca: 'honda', tipos: ['cars'] },
    { padrao: /\b(renegade|compass|commander|wrangler|gladiator)\b/i, marca: 'jeep', tipos: ['cars'] },
    { padrao: /\b(rampage|1500|2500|3500)\b/i, marca: 'ram', tipos: ['cars'] },
    { padrao: /\b(e-js1|e-js4|e-jv|e-jt|iev|t40|t50|t60|t80|hunter)\b/i, marca: 'jac', tipos: ['cars', 'trucks'] },
    { padrao: /\b(fh|fm|vm|fmx)\b/i, marca: 'volvo', tipos: ['trucks'] },
    { padrao: /\b(xc40|xc60|xc90|ex30|ex40|c40)\b/i, marca: 'volvo', tipos: ['cars'] },
    { padrao: /\b(r450|r500|r540|p320|g410|s540)\b/i, marca: 'scania', tipos: ['trucks'] },
    // Motocicletas (combustão e elétricas)
    { padrao: /\b(cg|titan|fan|start|bros|nxr|biz|pop|xre|sahara|pcx|adv|cb\s?\d|twister|elite)\b/i, marca: 'honda', tipos: ['motorcycles'] },
    { padrao: /\b(factor|fazer|fz15|fz25|crosser|lander|nmax|fluo|neo|mt-?03|mt-?07|xtz|ybr)\b/i, marca: 'yamaha', tipos: ['motorcycles'] },
    { padrao: /\b(mottu|sport\s?110)\b/i, marca: 'mottu', tipos: ['motorcycles'] },
    { padrao: /\b(dominar|pulsar)\b/i, marca: 'bajaj', tipos: ['motorcycles'] },
    { padrao: /\b(dk\s?150|dk\s?160|chopper|master\s?ride|dr\s?160|lind[yi])\b/i, marca: 'haojue', tipos: ['motorcycles'] },
    { padrao: /\b(she-?s|jet\s?50|jet\s?125|shi\s?175|worker\s?125|phoenix|jolly)\b/i, marca: 'shineray', tipos: ['motorcycles'] },
    { padrao: /\b(evs|ev1|voltz)\b/i, marca: 'voltz', tipos: ['motorcycles'] },
    { padrao: /\b(w125|w160|watts)\b/i, marca: 'watts', tipos: ['motorcycles'] },
    { padrao: /\b(apache|nh\s?190|cruisym|citycom)\b/i, marca: 'dafra', tipos: ['motorcycles'] },
    { padrao: /\b(hunter\s?350|meteor\s?350|classic\s?350|himalayan|scram)\b/i, marca: 'royal enfield', tipos: ['motorcycles'] },
    { padrao: /\b(v-?strom|intruder|burgman|gsx)\b/i, marca: 'suzuki', tipos: ['motorcycles'] },
];

const normalizarTexto = (s = '') =>
    String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const limparNomeMarcaFipe = (nome = '') =>
    String(nome).replace(/^(GM|VW)\s*-\s*/i, '').trim();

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
    if (!TIPOS_VALIDOS.has(norm)) throw httpError(400, 'Tipo FIPE inválido. Use "cars", "trucks" ou "motorcycles".');
    return norm;
};

const validarCodigo = (valor, nome) => {
    const limpo = String(valor ?? '').trim();
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(limpo)) throw httpError(400, `${nome} inválido.`);
    return encodeURIComponent(limpo);
};

export function detectarPropulsaoFipe(fuel = '', model = '') {
    const txt = `${fuel} ${model}`.toUpperCase();
    if (txt.includes('ELÉTR') || txt.includes('ELETR') || /\bEV\b|\bEVS\b|\bEV1\b|\bBEV\b|E-TECH|E-JS|E-JV|SHE-S|W125|W160|VOLTZ|WATTS/.test(txt)) return 'ELETRICO';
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
    const propulsao = detectarPropulsaoFipe(detalhe.fuel, `${marca} ${modeloBruto}`);
    const modUpper = modeloBruto.toUpperCase();
    const ehCaminhao = tipo === 'trucks';
    const ehMoto = tipo === 'motorcycles';
    const ehFurgaoOuPicape = ehCaminhao || /FURG|VAN|MASTER|DUCATO|SPRINTER|DAILY|HR|BONGO|FIORINO|PARTNER|EXPERT|SCUDO|KANGOO|STRADA|SAVEIRO|HILUX|S10|RANGER|L200|FRONTIER|AMAROK|TORO|MONTANA|OROCH|RAM/.test(modUpper);

    if (ehMoto) {
        const cargaUn = /CARGO/.test(modUpper) ? 3 : 2;
        const cargaKg = /CARGO/.test(modUpper) ? 45 : 30;
        const pessoas = /CARGO/.test(modUpper) ? 1 : 2;
        if (propulsao === 'ELETRICO') {
            return {
                id: null,
                marca,
                modelo: modeloBruto,
                versao: `${detalhe.fuel || 'Elétrica'} · FIPE ${detalhe.codeFipe ?? ''}`.trim(),
                ano,
                propulsao: 'ELETRICO',
                categoriaSugerida: 'Insumos',
                capacidadeCargaUnidades: cargaUn,
                capacidadeCargaKg: cargaKg,
                capacidadePessoas: pessoas,
                capacidadeTanqueL: null,
                capacidadeBateriaKwh: 3.6,
                consumoKmPorL: null,
                consumoKwhPorKm: 0.045,
                autonomiaBaseKm: 80,
                alturaMetros: 1.15,
                emissoes: { co2GPorKm: 0, noxGPorKm: 0, coGPorKm: 0, mpGPorKm: 0 },
                fonte: `Tabela FIPE Motos (${detalhe.codeFipe || 'estimativa técnica'})`,
                origemDados: 'FIPE_ESTIMADO',
                codigoFipe: detalhe.codeFipe ?? null,
                precoFipe: detalhe.price ?? null,
            };
        }

        const tanqueMoto = /BIZ|POP|NEO|FLUO|PCX|ELITE/.test(modUpper) ? 5.2 : (/CG|FACTOR|FAZER|BRO|CROSSER|LANDER|TITAN|FAN|START|DOMINAR/.test(modUpper) ? 14.5 : 13.5);
        const kmLMoto = /BIZ|POP|110|125/.test(modUpper) ? 44 : (/250|300|350|500|650/.test(modUpper) ? 28 : 38);
        const co2Moto = Math.round((2310 / kmLMoto) * 10) / 10;
        return {
            id: null,
            marca,
            modelo: modeloBruto,
            versao: `${detalhe.fuel || propulsao} · FIPE ${detalhe.codeFipe ?? ''}`.trim(),
            ano,
            propulsao,
            categoriaSugerida: 'Insumos',
            capacidadeCargaUnidades: cargaUn,
            capacidadeCargaKg: cargaKg,
            capacidadePessoas: pessoas,
            capacidadeTanqueL: tanqueMoto,
            capacidadeBateriaKwh: null,
            consumoKmPorL: kmLMoto,
            consumoKwhPorKm: null,
            autonomiaBaseKm: Math.round(tanqueMoto * kmLMoto),
            alturaMetros: 1.15,
            emissoes: { co2GPorKm: co2Moto, noxGPorKm: 0.04, coGPorKm: 0.45, mpGPorKm: 0.001 },
            fonte: `Tabela FIPE Motos (${detalhe.codeFipe || 'estimativa técnica'})`,
            origemDados: 'FIPE_ESTIMADO',
            codigoFipe: detalhe.codeFipe ?? null,
            precoFipe: detalhe.price ?? null,
        };
    }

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
        return Array.isArray(lista)
            ? lista.map((a) => ({
                codigo: String(a.code),
                nome: String(a.name ?? '').replace(/^32000\b/, 'Zero KM'),
            }))
            : [];
    }

    static async obterFichaHibrida(tipoBruto, marcaId, modeloId, anoId) {
        const tipo = validarTipo(tipoBruto);
        const marca = validarCodigo(marcaId, 'marcaId');
        const modelo = validarCodigo(modeloId, 'modeloId');
        const ano = validarCodigo(anoId, 'anoId');

        const detalhe = await buscarJsonFipe(`/${tipo}/brands/${marca}/models/${modelo}/years/${ano}`);
        const estimada = estimarFichaFipe(detalhe, tipo);

        // Cruzamento inteligente com o catálogo local (carros, utilitários e motos)
        if (tipo === 'cars' || tipo === 'motorcycles') {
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

    // Busca unificada silenciosa na Tabela FIPE (carros, utilitários e caminhões) para compor o autocomplete único.
    static async buscarUnificado(termoBruto, { limite = 12, propulsao = '' } = {}) {
        const termo = String(termoBruto ?? '').trim();
        if (termo.length < 2) return [];

        const termoNorm = normalizarTexto(termo);
        const tokens = termoNorm.split(/\s+/).filter(Boolean);
        if (!tokens.length) return [];

        // 1. Carrega marcas de carros, caminhões e motos em paralelo (24h em cache)
        const [marcasCarros, marcasCaminhoes, marcasMotos] = await Promise.all([
            this.listarMarcas('cars').catch(() => []),
            this.listarMarcas('trucks').catch(() => []),
            this.listarMarcas('motorcycles').catch(() => []),
        ]);

        const todasMarcas = [
            ...marcasCarros.map((m) => ({ ...m, tipo: 'cars', norm: normalizarTexto(m.nome) })),
            ...marcasCaminhoes.map((m) => ({ ...m, tipo: 'trucks', norm: normalizarTexto(m.nome) })),
            ...marcasMotos.map((m) => ({ ...m, tipo: 'motorcycles', norm: normalizarTexto(m.nome) })),
        ];

        // 2. Identifica marcas-alvo: primeiro por nome/alias nos tokens digitados, depois por tabela de modelos populares
        const alvos = [];
        const vistosAlvo = new Set();
        const addAlvo = (m, tokensRestantes) => {
            const k = `${m.tipo}:${m.codigo}`;
            if (vistosAlvo.has(k)) return;
            vistosAlvo.add(k);
            alvos.push({ marca: m, tokensRestantes });
        };

        for (const tok of tokens) {
            if (tok.length < 2) continue;
            const alias = ALIAS_MARCAS[tok] ?? tok;
            const aliasNorm = normalizarTexto(alias);
            for (const m of todasMarcas) {
                if (m.norm === aliasNorm || m.norm.startsWith(aliasNorm) || m.norm.includes(` ${aliasNorm}`) || m.norm.includes(`-${aliasNorm}`)) {
                    const restantes = tokens.filter((t) => t !== tok);
                    addAlvo(m, restantes);
                }
            }
        }

        if (!alvos.length) {
            for (const regra of MODELO_PARA_MARCA) {
                if (regra.padrao.test(termo)) {
                    const alvoNorm = normalizarTexto(regra.marca);
                    for (const m of todasMarcas) {
                        if (regra.tipos.includes(m.tipo) && (m.norm === alvoNorm || m.norm.includes(alvoNorm))) {
                            addAlvo(m, tokens);
                        }
                    }
                }
            }
        }

        if (!alvos.length) return [];

        // Limita a no máximo 3 combinações (marca, tipo) por busca para manter latência baixíssima
        const selecionados = alvos.slice(0, 3);
        const listas = await Promise.all(
            selecionados.map(async ({ marca, tokensRestantes }) => {
                const modelos = await this.listarModelos(marca.tipo, marca.codigo).catch(() => []);
                const marcaLimpa = limparNomeMarcaFipe(marca.nome);
                const filtrados = modelos.filter((mod) => {
                    const modNorm = normalizarTexto(mod.nome);
                    if (tokensRestantes.length && !tokensRestantes.every((t) => modNorm.includes(t))) return false;
                    if (propulsao) {
                        const propDetectada = detectarPropulsaoFipe(marca.tipo === 'trucks' ? 'Diesel' : '', mod.nome);
                        if (propulsao === 'ELETRICO' && propDetectada !== 'ELETRICO') return false;
                        if (propulsao === 'HIBRIDO' && propDetectada !== 'HIBRIDO') return false;
                        if (propulsao === 'DIESEL' && propDetectada !== 'DIESEL') return false;
                    }
                    return true;
                });

                return filtrados.slice(0, 8).map((mod) => {
                    const propDetectada = detectarPropulsaoFipe(marca.tipo === 'trucks' ? 'Diesel' : '', `${marcaLimpa} ${mod.nome}`);
                    const rotuloTipo = marca.tipo === 'trucks'
                        ? 'Caminhão / Pesado'
                        : marca.tipo === 'motorcycles'
                            ? 'Motocicleta'
                            : 'Todos os anos disponíveis';
                    return {
                        chave: `fipe||${marca.tipo}||${marca.codigo}||${mod.codigo}`,
                        origem: 'fipe',
                        fipeTipo: marca.tipo,
                        fipeMarcaId: marca.codigo,
                        fipeModeloId: mod.codigo,
                        marca: marcaLimpa,
                        modelo: mod.nome,
                        versao: rotuloTipo,
                        rotulo: `${marcaLimpa} ${mod.nome}`,
                        propulsao: propDetectada,
                        categoriaSugerida: marca.tipo === 'trucks' || marca.tipo === 'motorcycles' ? 'Insumos' : 'Pessoas',
                        anos: [],
                    };
                });
            }),
        );

        return listas.flat().slice(0, limite);
    }
}

export default FipeService;
