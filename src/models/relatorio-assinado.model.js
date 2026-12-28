import mongoose from 'mongoose';

export const TIPOS_RELATORIO = ['EMISSOES', 'EQUIPE', 'COMPLETO', 'FATURAMENTO'];

const relatorioAssinadoSchema = new mongoose.Schema({
    codigo: { type: String, required: true, unique: true, uppercase: true, trim: true, index: true },
    empresa: { type: mongoose.Schema.Types.ObjectId, ref: 'Empresa', default: null, index: true },
    empresaNome: { type: String, required: true, trim: true },
    empresaCnpj: { type: String, default: null, trim: true },
    tipo: { type: String, enum: TIPOS_RELATORIO, required: true },
    formato: { type: String, enum: ['PDF', 'XLSX'], default: 'PDF' },
    titulo: { type: String, required: true, trim: true },
    emitidoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null },
    emitidoPorNome: { type: String, default: 'Sistema', trim: true },
    hashSha256: { type: String, required: true },
    assinaturaEd25519: { type: String, required: true },
    chavePublicaFingerprint: { type: String, required: true },
    // Apenas métricas agregadas (sem PII: sem nomes/e-mails de clientes ou colaboradores).
    resumoPublico: { type: mongoose.Schema.Types.Mixed, default: {} },
    emitidoEm: { type: Date, required: true, default: Date.now },
}, { timestamps: true });

relatorioAssinadoSchema.index({ empresa: 1, emitidoEm: -1 });

export default mongoose.model('RelatorioAssinado', relatorioAssinadoSchema);
