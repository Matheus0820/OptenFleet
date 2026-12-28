import mongoose from 'mongoose';

export const TIPOS_IMPREVISTO = ['OBRA', 'TRANSITO', 'ACIDENTE', 'ALAGAMENTO', 'ALTURA_BLOQUEIO'];

export const METADADOS_IMPREVISTO = {
    OBRA: { rotulo: 'Obra / Interdição', atrasoMin: 12, severidade: 'ALTA' },
    TRANSITO: { rotulo: 'Trânsito Intenso', atrasoMin: 10, severidade: 'MEDIA' },
    ACIDENTE: { rotulo: 'Acidente na Via', atrasoMin: 18, severidade: 'ALTA' },
    ALAGAMENTO: { rotulo: 'Alagamento / Obstáculo', atrasoMin: 15, severidade: 'ALTA' },
    ALTURA_BLOQUEIO: { rotulo: 'Via Bloqueada / Altura', atrasoMin: 25, severidade: 'CRITICA' },
};

const imprevistoViaSchema = new mongoose.Schema({
    empresa: { type: mongoose.Schema.Types.ObjectId, ref: 'empresas', required: true, index: true },
    rota: { type: mongoose.Schema.Types.ObjectId, ref: 'rotas', default: null },
    tipo: { type: String, enum: TIPOS_IMPREVISTO, required: true },
    severidade: { type: String, enum: ['MEDIA', 'ALTA', 'CRITICA'], default: 'ALTA' },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    raioMetros: { type: Number, default: 75, min: 30, max: 2000 },
    atrasoEstimadoMin: { type: Number, default: 12, min: 1, max: 180 },
    descricao: { type: String, trim: true, maxlength: 200, default: '' },
    reportadoPorNome: { type: String, trim: true, default: 'Equipe de Campo' },
    origem: { type: String, enum: ['CAMPO', 'GESTOR', 'HERE'], default: 'CAMPO' },
    ativo: { type: Boolean, default: true, index: true },
    expiraEm: { type: Date, required: true, index: true },
}, { timestamps: true });

imprevistoViaSchema.index({ empresa: 1, ativo: 1, expiraEm: 1 });

export default mongoose.model('imprevistos_via', imprevistoViaSchema);
