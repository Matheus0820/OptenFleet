import mongoose from 'mongoose';

export const FUNCOES = ['Ajudante', 'Técnico', 'Engenheiro', 'Estagiário'];
export const CATEGORIAS_CNH = ['', 'A', 'B', 'AB', 'C', 'D', 'E'];
export const TIPOS_AUSENCIA = ['FERIAS', 'ATESTADO', 'FOLGA', 'TREINAMENTO', 'OUTRO'];

const hora = (rotulo, max) => ({
    type: Number,
    required: [true, `${rotulo} é obrigatória.`],
    min: [0, `${rotulo} deve ser maior ou igual a 0.`],
    max: [max, `${rotulo} deve ser menor ou igual a ${max}.`],
});

const ausenciaSchema = new mongoose.Schema({
    tipo: { type: String, enum: TIPOS_AUSENCIA, required: true },
    dataInicio: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    dataFim: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    motivo: { type: String, trim: true, default: '' },
}, { _id: true });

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
    // Atributos operacionais para alocação inteligente de força de trabalho (Fase 3/4).
    habilidades: { type: [{ type: String, trim: true }], default: [] },
    podeDirigir: { type: Boolean, default: false },
    categoriaCnh: { type: String, enum: CATEGORIAS_CNH, default: '' },
    custoHora: { type: Number, default: 0, min: 0 },
    metaUtilizacaoPct: { type: Number, default: 80, min: 30, max: 100 },
    ausencias: { type: [ausenciaSchema], default: [] },
    ativo: { type: Boolean, default: true },
}, { timestamps: true });

colaboradorSchema.index(
    { empresa: 1, user_id: 1 },
    { unique: true, partialFilterExpression: { user_id: { $type: 'objectId' } } },
);

export default mongoose.model('Colaborador', colaboradorSchema);
