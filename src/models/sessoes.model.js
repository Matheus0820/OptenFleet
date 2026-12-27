import mongoose from 'mongoose';

const sessaoSchema = new mongoose.Schema({
    usuario: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true, index: true },
    empresa: { type: mongoose.Schema.Types.ObjectId, ref: 'Empresa', default: null },
    refreshTokenHash: { type: String, required: true, unique: true },
    familia: { type: String, required: true, index: true },
    ultimaAtividadeEm: { type: Date, default: () => new Date(), required: true },
    expiraEm: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
    revogadaEm: { type: Date, default: null },
    motivoRevogacao: { type: String, default: null },
    impersonadoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '' },
}, { timestamps: true });

export default mongoose.model('Sessao', sessaoSchema);
