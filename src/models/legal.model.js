import mongoose from 'mongoose';

export const TIPOS_DOCUMENTO_LEGAL = ['TERMOS_USO', 'POLITICA_PRIVACIDADE'];

const aceiteLegalSchema = new mongoose.Schema({
    usuario: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true, index: true },
    empresa: { type: mongoose.Schema.Types.ObjectId, ref: 'Empresa', default: null, index: true },
    tipoDocumento: { type: String, enum: TIPOS_DOCUMENTO_LEGAL, required: true },
    versao: { type: String, required: true },
    hashDocumento: { type: String, required: true },
    aceitoEm: { type: Date, default: () => new Date(), required: true },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '' },
}, { timestamps: false });

export default mongoose.model('AceiteLegal', aceiteLegalSchema);
