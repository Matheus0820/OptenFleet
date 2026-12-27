import mongoose from 'mongoose';

export const FUNCOES = ['Ajudante', 'Técnico', 'Engenheiro', 'Estagiário'];

const hora = (rotulo, max) => ({
    type: Number,
    required: [true, `${rotulo} é obrigatória.`],
    min: [0, `${rotulo} deve ser maior ou igual a 0.`],
    max: [max, `${rotulo} deve ser menor ou igual a ${max}.`],
});

const colaboradorSchema = new mongoose.Schema({
    empresa: { type: mongoose.Schema.Types.ObjectId, ref: 'Empresa', required: true, index: true },
    // Nome próprio do colaborador (funciona com ou sem usuário de login vinculado).
    nome: { type: String, required: [true, 'O nome do colaborador é obrigatório.'], trim: true },
    // Vínculo opcional com um usuário de login da mesma empresa (desacoplado do perfil de acesso).
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null },
    funcao: { type: String, required: [true, 'A função é obrigatória.'], enum: FUNCOES },
    horaInicioExpediente: hora('A hora de início do expediente', 23),
    horaFimExpediente: hora('A hora de fim do expediente', 24),
    horasTrabalhoPorDia: hora('A jornada diária', 24),
    ativo: { type: Boolean, default: true },
}, { timestamps: true });

colaboradorSchema.index(
    { empresa: 1, user_id: 1 },
    { unique: true, partialFilterExpression: { user_id: { $type: 'objectId' } } },
);

export default mongoose.model('Colaborador', colaboradorSchema);
