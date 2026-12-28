import mongoose from 'mongoose';

// Insumos: capacidade em itens/volumes. Pessoas: capacidade em passageiros (demo Opt.en).
export const CATEGORIAS_VEICULO = ['Insumos', 'Pessoas'];
export const PROPULSOES_VEICULO = ['COMBUSTAO', 'FLEX', 'GASOLINA', 'DIESEL', 'HIBRIDO', 'ELETRICO'];
export const TIPOS_VEICULO = ['CARRO', 'MOTO', 'VAN', 'CAMINHAO'];

export function inferirTipoVeiculo(v = {}) {
    const explícito = String(v?.tipoVeiculo ?? '').trim().toUpperCase();
    if (TIPOS_VEICULO.includes(explícito)) return explícito;

    const texto = `${v?.marca ?? ''} ${v?.modelo ?? ''} ${v?.versao ?? ''}`.toLowerCase();
    const altura = Number(v?.alturaMetros);
    const cargaKg = Number(v?.capacidadeCargaKg);

    if ((Number.isFinite(altura) && altura > 0 && altura <= 1.35)
        || /\b(cg\s?\d|bros|biz|pop\s?\d|fazer|factor|lander|xtz|twister|nmax|pcx|scooter|moto|voltz|evs|cargo\s*160)\b/i.test(texto)) {
        return 'MOTO';
    }
    if ((Number.isFinite(altura) && altura >= 2.55)
        || (Number.isFinite(cargaKg) && cargaKg >= 2500)
        || /\b(accelo|delivery|atego|actros|constellation|tector|caminh[aã]o|truck|vuc|ba[uú])\b/i.test(texto)) {
        return 'CAMINHAO';
    }
    if ((Number.isFinite(altura) && altura >= 1.84)
        || /\b(kangoo|fiorino|dobl[oò]|partner|berlingo|master|sprinter|ducato|transit|jumper|boxer|scudo|expert|jumpy|furg[aã]o|van|kombi|e-deliver)\b/i.test(texto)) {
        return 'VAN';
    }
    return 'CARRO';
}

const positivo = (rotulo, min = 0) => ({
    type: Number,
    required: [true, `${rotulo} é obrigatório.`],
    min: [min, `${rotulo} deve ser maior ou igual a ${min}.`],
});

const frotaSchema = new mongoose.Schema({
    empresa: { type: mongoose.Schema.Types.ObjectId, ref: 'Empresa', required: true, index: true },
    catalogoId: { type: mongoose.Schema.Types.ObjectId, ref: 'CatalogoVeiculo', default: null },
    marca: { type: String, required: [true, 'A marca é obrigatória.'], trim: true },
    modelo: { type: String, required: [true, 'O modelo é obrigatório.'], trim: true },
    versao: { type: String, trim: true, default: '' },
    propulsao: {
        type: String,
        enum: { values: PROPULSOES_VEICULO, message: 'Propulsão inválida.' },
        default: 'COMBUSTAO',
    },
    tipoVeiculo: {
        type: String,
        enum: { values: TIPOS_VEICULO, message: 'Tipo de veículo inválido (CARRO, MOTO, VAN ou CAMINHAO).' },
        default: 'CARRO',
    },
    categoria: {
        type: String,
        required: [true, 'A categoria é obrigatória.'],
        enum: { values: CATEGORIAS_VEICULO, message: 'A categoria deve ser: Insumos ou Pessoas.' },
    },
    anoFabricacao: positivo('O ano de fabricação', 1900),
    placa: { type: String, required: [true, 'A placa é obrigatória.'], uppercase: true, trim: true },
    capacidadeCarga: positivo('A capacidade de carga', 1),
    capacidadeCargaKg: { type: Number, default: 600, min: 0 },
    capacidadePessoas: { type: Number, default: 2, min: 1 },
    capacidadeMaximaTanque: { type: Number, default: 0, min: 0 },
    quilometroPorLitro: { type: Number, default: 0, min: 0 },
    capacidadeBateriaKwh: { type: Number, default: null, min: 0 },
    consumoKwhPorKm: { type: Number, default: null, min: 0 },
    autonomiaBaseKm: { type: Number, default: null, min: 0 },
    alturaMetros: { type: Number, default: 1.85, min: 1, max: 4.5 },
    emissoes: {
        co2GPorKm: { type: Number, default: null, min: 0 },
        noxGPorKm: { type: Number, default: 0, min: 0 },
        coGPorKm: { type: Number, default: 0, min: 0 },
        mpGPorKm: { type: Number, default: 0, min: 0 },
    },
}, { timestamps: true });

frotaSchema.index({ empresa: 1, placa: 1 }, { unique: true });

export default mongoose.model('Frota', frotaSchema);
