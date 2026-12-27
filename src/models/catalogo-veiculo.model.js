import mongoose from 'mongoose';

export const PROPULSOES_CATALOGO = ['ELETRICO', 'HIBRIDO', 'FLEX', 'GASOLINA', 'DIESEL'];

const catalogoVeiculoSchema = new mongoose.Schema({
    marca: { type: String, required: true, trim: true, index: true },
    modelo: { type: String, required: true, trim: true, index: true },
    versao: { type: String, required: true, trim: true },
    ano: { type: Number, required: true, min: 1990, max: 2035, index: true },
    propulsao: { type: String, enum: PROPULSOES_CATALOGO, required: true, index: true },
    categoriaSugerida: { type: String, enum: ['Insumos', 'Pessoas'], default: 'Insumos' },
    capacidadeCargaUnidades: { type: Number, default: 6, min: 1 },
    capacidadeCargaKg: { type: Number, default: 500, min: 50 },
    capacidadePessoas: { type: Number, default: 2, min: 1 },
    capacidadeTanqueL: { type: Number, default: null },
    capacidadeBateriaKwh: { type: Number, default: null },
    consumoKmPorL: { type: Number, default: null },
    consumoKwhPorKm: { type: Number, default: null },
    autonomiaBaseKm: { type: Number, required: true, min: 10 },
    alturaMetros: { type: Number, default: 1.8, min: 1.0, max: 4.5 },
    emissoes: {
        co2GPorKm: { type: Number, default: 0, min: 0 },
        noxGPorKm: { type: Number, default: 0, min: 0 },
        coGPorKm: { type: Number, default: 0, min: 0 },
        mpGPorKm: { type: Number, default: 0, min: 0 },
    },
    fonte: { type: String, default: 'INMETRO_PBEV' },
}, { timestamps: true });

catalogoVeiculoSchema.index({ marca: 1, modelo: 1, versao: 1, ano: 1 }, { unique: true });

export default mongoose.model('CatalogoVeiculo', catalogoVeiculoSchema);
