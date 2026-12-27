import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import CatalogoVeiculo from '../models/catalogo-veiculo.model.js';
import { httpError } from '../utils/errors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAMINHO_JSON = path.resolve(__dirname, '../data/catalogo-pbev.json');

let catalogoSeedPromise = null;

export function lerCatalogoBaseArquivo() {
    return JSON.parse(fs.readFileSync(CAMINHO_JSON, 'utf8'));
}

export async function garantirCatalogoPopulado() {
    if (!catalogoSeedPromise) {
        catalogoSeedPromise = (async () => {
            const total = await CatalogoVeiculo.countDocuments();
            if (total > 0) return;
            const itens = lerCatalogoBaseArquivo();
            await CatalogoVeiculo.insertMany(itens, { ordered: false }).catch(() => {});
        })().catch((err) => {
            catalogoSeedPromise = null;
            throw err;
        });
    }
    return catalogoSeedPromise;
}

class CatalogoVeiculoService {
    // Autocomplete de modelos agrupados por marca + modelo + versão com lista de anos disponíveis.
    static async buscarModelos({ q = '', propulsao = '', limite = 20 } = {}) {
        await garantirCatalogoPopulado();
        const filtro = {};
        const termo = String(q ?? '').trim();
        if (termo) {
            const escaped = termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const rx = new RegExp(escaped, 'i');
            filtro.$or = [{ marca: rx }, { modelo: rx }, { versao: rx }];
        }
        if (propulsao && ['ELETRICO', 'HIBRIDO', 'FLEX', 'GASOLINA', 'DIESEL'].includes(propulsao.toUpperCase())) {
            filtro.propulsao = propulsao.toUpperCase();
        }

        const docs = await CatalogoVeiculo.find(filtro)
            .sort({ propulsao: 1, marca: 1, modelo: 1, ano: -1 })
            .lean();

        const grupos = new Map();
        for (const d of docs) {
            const chave = `${d.marca}||${d.modelo}||${d.versao}`;
            if (!grupos.has(chave)) {
                grupos.set(chave, {
                    chave,
                    marca: d.marca,
                    modelo: d.modelo,
                    versao: d.versao,
                    rotulo: `${d.marca} ${d.modelo} — ${d.versao}`,
                    propulsao: d.propulsao,
                    categoriaSugerida: d.categoriaSugerida,
                    anos: [],
                });
            }
            grupos.get(chave).anos.push({
                id: String(d._id),
                ano: d.ano,
                autonomiaBaseKm: d.autonomiaBaseKm,
                co2GPorKm: d.emissoes?.co2GPorKm ?? 0,
            });
        }

        const max = Math.min(50, Math.max(5, Number(limite) || 20));
        return [...grupos.values()].slice(0, max);
    }

    static async obterPorId(id) {
        await garantirCatalogoPopulado();
        const doc = await CatalogoVeiculo.findById(id).lean();
        if (!doc) throw httpError(404, 'Veículo não encontrado no catálogo PBEV.');
        return {
            id: String(doc._id),
            marca: doc.marca,
            modelo: doc.modelo,
            versao: doc.versao,
            ano: doc.ano,
            propulsao: doc.propulsao,
            categoriaSugerida: doc.categoriaSugerida,
            capacidadeCargaUnidades: doc.capacidadeCargaUnidades,
            capacidadeCargaKg: doc.capacidadeCargaKg,
            capacidadePessoas: doc.capacidadePessoas,
            capacidadeTanqueL: doc.capacidadeTanqueL,
            capacidadeBateriaKwh: doc.capacidadeBateriaKwh,
            consumoKmPorL: doc.consumoKmPorL,
            consumoKwhPorKm: doc.consumoKwhPorKm,
            autonomiaBaseKm: doc.autonomiaBaseKm,
            alturaMetros: doc.alturaMetros,
            emissoes: doc.emissoes,
            fonte: doc.fonte,
        };
    }
}

export default CatalogoVeiculoService;
