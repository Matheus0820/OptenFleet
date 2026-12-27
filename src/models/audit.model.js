import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema({
    empresa: { type: mongoose.Schema.Types.ObjectId, ref: 'Empresa', default: null, index: true },
    ator: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null },
    atorNome: { type: String, default: 'Sistema' },
    escopoAtor: { type: String, enum: ['EMPRESA', 'OPTEN_ADMIN', 'SISTEMA'], default: 'SISTEMA' },
    acao: { type: String, required: true, index: true },
    recurso: { type: String, required: true },
    recursoId: { type: String, default: null },
    detalhes: { type: mongoose.Schema.Types.Mixed, default: {} },
    impersonando: { type: Boolean, default: false },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '' },
}, { timestamps: true });

auditLogSchema.index({ createdAt: -1 });

export default mongoose.model('AuditLog', auditLogSchema);
