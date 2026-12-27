import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { arredondar } from '../utils/co2.js';
import { httpError } from '../utils/errors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_REGIONAL = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../data/tarifas-regionais.json'), 'utf8'));

const ANEEL_ENDPOINT = 'https://dadosabertos.aneel.gov.br/api/3/action/datastore_search';
const ANEEL_RESOURCE_ID = 'fcf2906c-7c32-4b9b-a637-054e7a5234f4';
const FATOR_TRIBUTOS_CONTA_LUZ = 1.27; // estimativa ICMS + PIS/COFINS sobre TUSD+TE homologada
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const cacheAneel = new Map();

export const UFS_BRASIL = Object.keys(BASE_REGIONAL).sort();

const parseBrFloat = (v) => {
    const n = Number(String(v ?? '').replace(',', '.').trim());
    return Number.isFinite(n) ? n : null;
};

async function consultarTarifaAneelAoVivo(siglaAneel) {
    if (!siglaAneel || process.env.NODE_ENV === 'test') return null;
    const emCache = cacheAneel.get(siglaAneel);
    if (emCache && emCache.expiraEm > Date.now()) return emCache.valor;

    try {
        const params = new URLSearchParams({
            resource_id: ANEEL_RESOURCE_ID,
            q: siglaAneel,
            limit: '60',
        });
        const resp = await fetch(`${ANEEL_ENDPOINT}?${params.toString()}`, {
            headers: { Accept: 'application/json', 'User-Agent': 'OptenFleet/1.0' },
            signal: AbortSignal.timeout(4500),
        });
        if (!resp.ok) return null;
        const json = await resp.json();
        const records = json?.result?.records ?? [];

        // Filtra Grupo B (B3 Comercial ou B1 Convencional) com modalidade Convencional e valores positivos
        const validos = records.filter((r) => {
            const sub = String(r.DscSubGrupo ?? '').toUpperCase();
            const mod = String(r.DscModalidadeTarifaria ?? '').toUpperCase();
            const tusd = parseBrFloat(r.VlrTusd);
            const te = parseBrFloat(r.VlrTe);
            return (sub === 'B3' || sub === 'B1') && mod.includes('CONVENCIONAL') && tusd !== null && te !== null && (tusd + te) > 100;
        });

        const preferido = validos.find((r) => String(r.DscSubGrupo ?? '').toUpperCase() === 'B3') ?? validos[0];
        if (!preferido) return null;

        const mwhTotal = (parseBrFloat(preferido.VlrTusd) ?? 0) + (parseBrFloat(preferido.VlrTe) ?? 0);
        const kwhComTributos = arredondar((mwhTotal / 1000) * FATOR_TRIBUTOS_CONTA_LUZ, 2);
        if (kwhComTributos < 0.4 || kwhComTributos > 2.5) return null;

        cacheAneel.set(siglaAneel, { valor: kwhComTributos, expiraEm: Date.now() + CACHE_TTL_MS });
        return kwhComTributos;
    } catch {
        return null;
    }
}

class TarifasRegionaisService {
    static listarUfs() {
        return UFS_BRASIL.map((uf) => ({ uf, estado: BASE_REGIONAL[uf].estado, distribuidora: BASE_REGIONAL[uf].distribuidora }));
    }

    static async obterSugestaoPorUf(ufBruta) {
        const uf = String(ufBruta ?? 'RN').trim().toUpperCase();
        const base = BASE_REGIONAL[uf];
        if (!base) throw httpError(400, `UF inválida: "${uf}". Informe uma sigla de estado brasileiro (ex.: RN, SP, MG).`);

        const aoVivoAneel = await consultarTarifaAneelAoVivo(base.siglaAneel);
        const energiaKwh = aoVivoAneel ?? base.energiaKwh;

        return {
            uf,
            estado: base.estado,
            distribuidora: base.distribuidora,
            gasolinaPorLitro: base.gasolinaPorLitro,
            etanolPorLitro: base.etanolPorLitro,
            dieselPorLitro: base.dieselPorLitro,
            energiaKwh,
            fonteEnergia: aoVivoAneel ? `ANEEL Dados Abertos ao vivo (${base.distribuidora} · Grupo B + tributos est.)` : `Referência ANEEL (${base.distribuidora} · Grupo B3)`,
            fonteCombustivel: `Média estadual ANP (${uf})`,
            ufsDisponiveis: this.listarUfs(),
        };
    }
}

export default TarifasRegionaisService;
