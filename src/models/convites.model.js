import mongoose from 'mongoose';
import { PERFIS_EMPRESA, PERMISSOES } from '../config/permissoes.js';

const conviteUsuarioSchema = new mongoose.Schema({
    empresa: { type: mongoose.Schema.Types.ObjectId, ref: 'Empresa', required: true, index: true },
    nome: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    perfil: { type: String, enum: Object.keys(PERFIS_EMPRESA), default: 'TECNICO_CAMPO' },
    permissoes: { type: [{ type: String, enum: PERMISSOES }], default: [] },
    tokenHash: { type: String, required: true, unique: true },
    expiraEm: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
    usadoEm: { type: Date, default: null },
    criadoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true },
}, { timestamps: true });

export default mongoose.model('ConviteUsuario', conviteUsuarioSchema);
