import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import CatalogoVeiculo, { PROPULSOES_CATALOGO } from '../models/catalogo-veiculo.model.js';
import { env } from '../config/env.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAMINHO_JSON = path.resolve(__dirname, '../data/catalogo-pbev.json');
const CAMINHO_ETL = path.resolve(__dirname, '../../scripts/etl_pbev.py');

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

const formatarSpec = (doc) => ({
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
    capacidadeTanqueL: doc.capacidadeTanqueL ?? null,
    capacidadeBateriaKwh: doc.capacidadeBateriaKwh ?? null,
    consumoKmPorL: doc.consumoKmPorL ?? null,
    consumoKwhPorKm: doc.consumoKwhPorKm ?? null,
    autonomiaBaseKm: doc.autonomiaBaseKm,
    alturaMetros: doc.alturaMetros,
    emissoes: doc.emissoes,
    fonte: doc.fonte,
});

const normalizarEntradaCatalogo = (d) => {
    const marca = String(d.marca ?? '').trim();
    const modelo = String(d.modelo ?? '').trim();
    const versao = String(d.versao ?? 'Padrão').trim() || 'Padrão';
    const ano = Number(d.ano);
    const propulsao = String(d.propulsao ?? '').trim().toUpperCase();
    const categoriaSugerida = d.categoriaSugerida === 'Insumos' ? 'Insumos' : 'Pessoas';

    if (marca.length < 2 || modelo.length < 1) throw httpError(400, 'Informe marca e modelo válidos.');
    if (!Number.isInteger(ano) || ano < 1980 || ano > 2035) throw httpError(400, 'Ano-modelo deve estar entre 1980 e 2035.');
    if (!PROPULSOES_CATALOGO.includes(propulsao)) throw httpError(400, 'Propulsão inválida.');

    const autonomiaBaseKm = Number(d.autonomiaBaseKm);
    if (!Number.isFinite(autonomiaBaseKm) || autonomiaBaseKm <= 0) throw httpError(400, 'Informe autonomiaBaseKm maior que zero.');

    const ehEletrico = propulsao === 'ELETRICO';
    return {
        marca,
        modelo,
        versao,
        ano,
        propulsao,
        categoriaSugerida,
        capacidadeCargaUnidades: Math.max(1, Number(d.capacidadeCargaUnidades ?? 6)),
        capacidadeCargaKg: Math.max(0, Number(d.capacidadeCargaKg ?? 500)),
        capacidadePessoas: Math.max(1, Number(d.capacidadePessoas ?? 5)),
        capacidadeTanqueL: ehEletrico ? null : (d.capacidadeTanqueL !== null && d.capacidadeTanqueL !== undefined && d.capacidadeTanqueL !== '' ? Number(d.capacidadeTanqueL) : 55),
        capacidadeBateriaKwh: d.capacidadeBateriaKwh !== null && d.capacidadeBateriaKwh !== undefined && d.capacidadeBateriaKwh !== '' ? Number(d.capacidadeBateriaKwh) : null,
        consumoKmPorL: ehEletrico ? null : (d.consumoKmPorL !== null && d.consumoKmPorL !== undefined && d.consumoKmPorL !== '' ? Number(d.consumoKmPorL) : 11),
        consumoKwhPorKm: d.consumoKwhPorKm !== null && d.consumoKwhPorKm !== undefined && d.consumoKwhPorKm !== '' ? Number(d.consumoKwhPorKm) : null,
        autonomiaBaseKm,
        alturaMetros: Number(d.alturaMetros ?? 1.7),
        emissoes: ehEletrico
            ? { co2GPorKm: 0, noxGPorKm: 0, coGPorKm: 0, mpGPorKm: 0 }
            : {
                co2GPorKm: Math.max(0, Number(d.emissoes?.co2GPorKm ?? d.co2GPorKm ?? 140)),
                noxGPorKm: Math.max(0, Number(d.emissoes?.noxGPorKm ?? d.noxGPorKm ?? 0.025)),
                coGPorKm: Math.max(0, Number(d.emissoes?.coGPorKm ?? d.coGPorKm ?? 0.25)),
                mpGPorKm: Math.max(0, Number(d.emissoes?.mpGPorKm ?? d.mpGPorKm ?? 0.002)),
            },
        fonte: String(d.fonte ?? 'Cadastro Opten Admin').trim() || 'Cadastro Opten Admin',
    };
};

const executarEtlPython = (caminhoArquivo, ano) => new Promise((resolve, reject) => {
    const args = [CAMINHO_ETL, '--entrada', caminhoArquivo, '--stdout-json'];
    if (ano && Number.isInteger(Number(ano))) args.push('--ano', String(ano));

    const filho = spawn(env.pythonBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let saida = '';
    let erro = '';
    const prazo = setTimeout(() => {
        filho.kill('SIGKILL');
        reject(httpError(504, 'O processamento do arquivo PBEV excedeu o tempo limite.'));
    }, 60_000);

    filho.stdout.on('data', (d) => (saida += d));
    filho.stderr.on('data', (d) => (erro += d));
    filho.on('error', (e) => { clearTimeout(prazo); reject(httpError(503, `ETL Python indisponível: ${e.message}`)); });
    filho.on('close', (code) => {
        clearTimeout(prazo);
        if (code !== 0) return reject(httpError(422, `Falha ao processar arquivo PBEV: ${erro.trim() || 'formato inválido.'}`));
        try {
            const lista = JSON.parse(saida);
            if (!Array.isArray(lista) || !lista.length) {
                return reject(httpError(422, 'Nenhum veículo válido foi identificado no arquivo enviado.'));
            }
            resolve(lista);
        } catch {
            reject(httpError(422, 'Não foi possível ler os dados extraídos do arquivo.'));
        }
    });
});

class CatalogoVeiculoService {
    // Autocomplete de modelos agrupados por marca + modelo + versão com lista de anos disponíveis.
    static async buscarModelos({ q = '', propulsao = '', limite = 25 } = {}) {
        await garantirCatalogoPopulado();
        const filtro = {};
        const termo = String(q ?? '').trim();
        if (termo) {
            const tokens = termo.split(/\s+/).filter(Boolean).slice(0, 5);
            filtro.$and = tokens.map((t) => {
                const rx = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
                return { $or: [{ marca: rx }, { modelo: rx }, { versao: rx }] };
            });
        }
        if (propulsao && PROPULSOES_CATALOGO.includes(propulsao.toUpperCase())) {
            filtro.propulsao = propulsao.toUpperCase();
        }

        const docs = await CatalogoVeiculo.find(filtro)
            .sort({ marca: 1, modelo: 1, ano: -1 })
            .limit(400)
            .lean();

        const grupos = new Map();
        for (const d of docs) {
            const chave = `${d.marca.toUpperCase()}||${d.modelo.toUpperCase()}||${d.versao.toUpperCase()}`;
            if (!grupos.has(chave)) {
                grupos.set(chave, {
                    chave,
                    origem: 'pbev',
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

        const max = Math.min(60, Math.max(5, Number(limite) || 25));
        return [...grupos.values()].slice(0, max);
    }

    static async obterPorId(id) {
        await garantirCatalogoPopulado();
        const doc = await CatalogoVeiculo.findById(id).lean();
        if (!doc) throw httpError(404, 'Veículo não encontrado no catálogo PBEV.');
        return formatarSpec(doc);
    }

    // Cruzamento inteligente de um veículo vindo da API FIPE com o catálogo INMETRO PBEV.
    static async buscarMatchParaFipe({ marca, modelo, propulsao }) {
        await garantirCatalogoPopulado();
        const marcaLimpa = String(marca ?? '').split('-')[0].trim();
        const primeiroTokenModelo = String(modelo ?? '').trim().split(/\s+/)[0] ?? '';
        if (!marcaLimpa || primeiroTokenModelo.length < 2) return null;

        const rxMarca = new RegExp(`^${marcaLimpa.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
        const rxModelo = new RegExp(primeiroTokenModelo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        const candidatos = await CatalogoVeiculo.find({ marca: rxMarca, modelo: rxModelo })
            .sort({ ano: -1 })
            .limit(15)
            .lean();
        if (!candidatos.length) return null;

        const mesmoTipo = candidatos.find((c) => c.propulsao === propulsao);
        return formatarSpec(mesmoTipo ?? candidatos[0]);
    }

    // --- Gestão Global do Catálogo (Painel Opten Admin) ---
    static async listarAdmin({ q = '', propulsao = '', limite = 50, pagina = 1 } = {}) {
        await garantirCatalogoPopulado();
        const filtro = {};
        const termo = String(q ?? '').trim();
        if (termo) {
            const tokens = termo.split(/\s+/).filter(Boolean).slice(0, 5);
            filtro.$and = tokens.map((t) => {
                const rx = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
                return { $or: [{ marca: rx }, { modelo: rx }, { versao: rx }, { fonte: rx }] };
            });
        }
        if (propulsao && PROPULSOES_CATALOGO.includes(propulsao.toUpperCase())) {
            filtro.propulsao = propulsao.toUpperCase();
        }

        const lim = Math.min(100, Math.max(10, Number(limite) || 50));
        const pag = Math.max(1, Number(pagina) || 1);

        const [totalFiltrado, itens, totalGeral, eletricos, hibridos] = await Promise.all([
            CatalogoVeiculo.countDocuments(filtro),
            CatalogoVeiculo.find(filtro)
                .sort({ ano: -1, marca: 1, modelo: 1 })
                .skip((pag - 1) * lim)
                .limit(lim)
                .lean(),
            CatalogoVeiculo.countDocuments(),
            CatalogoVeiculo.countDocuments({ propulsao: 'ELETRICO' }),
            CatalogoVeiculo.countDocuments({ propulsao: 'HIBRIDO' }),
        ]);

        return {
            total: totalFiltrado,
            pagina: pag,
            limite: lim,
            resumo: {
                total: totalGeral,
                eletricos,
                hibridos,
                combustao: Math.max(0, totalGeral - eletricos - hibridos),
            },
            itens: itens.map(formatarSpec),
        };
    }

    static async criar(dados) {
        await garantirCatalogoPopulado();
        const limpo = normalizarEntradaCatalogo(dados);
        const doc = await CatalogoVeiculo.create(limpo);
        return formatarSpec(doc.toObject());
    }

    static async atualizar(id, dados) {
        await garantirCatalogoPopulado();
        const atual = await CatalogoVeiculo.findById(id).lean();
        if (!atual) throw naoEncontrado('Veículo do catálogo');
        const mesclado = normalizarEntradaCatalogo({ ...atual, ...dados, emissoes: { ...atual.emissoes, ...(dados.emissoes ?? {}) } });
        const doc = await CatalogoVeiculo.findByIdAndUpdate(id, { $set: mesclado }, { new: true, runValidators: true }).lean();
        return formatarSpec(doc);
    }

    static async remover(id) {
        const rem = await CatalogoVeiculo.findByIdAndDelete(id).lean();
        if (!rem) throw naoEncontrado('Veículo do catálogo');
        return formatarSpec(rem);
    }

    static async importarArquivo({ buffer, nomeArquivo, ano }) {
        await garantirCatalogoPopulado();
        const ext = path.extname(String(nomeArquivo ?? '')).toLowerCase();
        if (!['.pdf', '.csv', '.json'].includes(ext)) {
            throw httpError(400, 'Formato não suportado. Envie um arquivo .pdf (tabela oficial INMETRO PBEV), .csv ou .json.');
        }

        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opten-pbev-'));
        const tmpFile = path.join(tmpDir, `upload${ext}`);
        try {
            fs.writeFileSync(tmpFile, buffer);
            const extraidos = await executarEtlPython(tmpFile, ano);
            const operacoes = extraidos.map((item) => {
                const limpo = normalizarEntradaCatalogo(item);
                return {
                    updateOne: {
                        filter: { marca: limpo.marca, modelo: limpo.modelo, versao: limpo.versao, ano: limpo.ano },
                        update: { $set: limpo },
                        upsert: true,
                    },
                };
            });
            const resultado = await CatalogoVeiculo.bulkWrite(operacoes, { ordered: false });
            const totalCatalogo = await CatalogoVeiculo.countDocuments();
            return {
                processados: extraidos.length,
                inseridos: resultado.upsertedCount ?? 0,
                atualizados: resultado.modifiedCount ?? 0,
                totalCatalogo,
            };
        } finally {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    }
}

export default CatalogoVeiculoService;
