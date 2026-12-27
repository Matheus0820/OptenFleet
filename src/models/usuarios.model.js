import mongoose from 'mongoose';
import { ESCOPOS, NOMES_PERFIS, PERMISSOES } from '../config/permissoes.js';

export const NIVEIS_ACESSO = ['Colaborador', 'Gestor'];

const usuarioSchema = new mongoose.Schema({
    nome: { type: String, required: [true, 'O nome é obrigatório.'], trim: true },
    email: {
        type: String,
        required: [true, 'O email é obrigatório.'],
        unique: true,
        lowercase: true,
        trim: true,
        match: [/\S+@\S+\.\S+/, 'O email deve ser válido.'],
    },
    escopo: {
        type: String,
        enum: ESCOPOS,
        default: 'EMPRESA',
        index: true,
    },
    empresa: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Empresa',
        default: null,
        index: true,
    },
    nivelAcesso: {
        type: String,
        required: [true, 'O nível de acesso é obrigatório.'],
        enum: { values: NIVEIS_ACESSO, message: 'O nível de acesso deve ser: Colaborador ou Gestor.' },
        default: 'Colaborador',
    },
    perfil: {
        type: String,
        enum: NOMES_PERFIS,
        default: 'TECNICO_CAMPO',
    },
    // Permissões personalizadas (quando preenchido, substitui o padrão do perfil).
    permissoes: {
        type: [{ type: String, enum: PERMISSOES }],
        default: [],
    },
    ativo: { type: Boolean, default: true },
    avatarUrl: { type: String, default: null },
    tentativasFalhasLogin: { type: Number, default: 0 },
    bloqueadoAte: { type: Date, default: null },
    // Hash bcrypt; nunca retorna em consultas (select:false).
    senha: { type: String, required: [true, 'A senha é obrigatória.'], select: false },
}, { timestamps: true });

export default mongoose.model('Usuario', usuarioSchema);
