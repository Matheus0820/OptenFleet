import mongoose from 'mongoose';

export const TIPOS_TOKEN_SENHA = ['DEFINIR', 'REDEFINIR'];

const tokenSenhaSchema = new mongoose.Schema({
    usuario: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true, index: true },
    tipo: { type: String, enum: TIPOS_TOKEN_SENHA, required: true },
    tokenHash: { type: String, required: true, unique: true, index: true },
    expiraEm: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
    usadoEm: { type: Date, default: null },
    criadoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null },
    ipSolicitacao: { type: String, default: null },
}, { timestamps: true });

export default mongoose.model('TokenSenha', tokenSenhaSchema);
