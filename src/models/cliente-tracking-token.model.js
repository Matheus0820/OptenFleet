import mongoose from 'mongoose';

const clienteTrackingTokenSchema = new mongoose.Schema({
    tokenHash: { type: String, required: true, unique: true, index: true },
    empresa: { type: mongoose.Schema.Types.ObjectId, ref: 'Empresa', required: true, index: true },
    rota: { type: mongoose.Schema.Types.ObjectId, ref: 'Rota', required: true, index: true },
    diaIdx: { type: Number, required: true, min: 0 },
    paradaIdx: { type: Number, required: true, min: 0 },
    criadoPorNome: { type: String, default: 'Gestor' },
    expiraEm: { type: Date, required: true, index: true },
    revogado: { type: Boolean, default: false },
    ultimoAcessoEm: { type: Date, default: null },
}, { timestamps: true });

clienteTrackingTokenSchema.index({ empresa: 1, rota: 1, diaIdx: 1, paradaIdx: 1 });

export default mongoose.model('ClienteTrackingToken', clienteTrackingTokenSchema);
