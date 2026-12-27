import mongoose from 'mongoose';

export const CATEGORIAS_CHAMADO = ['Dúvida', 'Erro em Rota', 'Catálogo de Veículos', 'Financeiro/Plano', 'Outro'];
export const PRIORIDADES_CHAMADO = ['Baixa', 'Média', 'Alta'];
export const STATUS_CHAMADO = ['ABERTO', 'EM_ATENDIMENTO', 'AGUARDANDO_CLIENTE', 'RESOLVIDO'];

const mensagemChamadoSchema = new mongoose.Schema({
    autor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true },
    autorNome: { type: String, required: true },
    escopoAutor: { type: String, enum: ['EMPRESA', 'OPTEN_ADMIN'], required: true },
    texto: { type: String, required: true, trim: true },
    interna: { type: Boolean, default: false },
    criadaEm: { type: Date, default: () => new Date() },
}, { _id: false });

const chamadoSuporteSchema = new mongoose.Schema({
    empresa: { type: mongoose.Schema.Types.ObjectId, ref: 'Empresa', required: true, index: true },
    abertoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true },
    abertoPorNome: { type: String, required: true },
    titulo: { type: String, required: [true, 'O título do chamado é obrigatório.'], trim: true },
    categoria: { type: String, enum: CATEGORIAS_CHAMADO, default: 'Dúvida' },
    prioridade: { type: String, enum: PRIORIDADES_CHAMADO, default: 'Média' },
    status: { type: String, enum: STATUS_CHAMADO, default: 'ABERTO', index: true },
    rotaRelacionada: { type: mongoose.Schema.Types.ObjectId, ref: 'Rota', default: null },
    mensagens: [mensagemChamadoSchema],
}, { timestamps: true });

export default mongoose.model('ChamadoSuporte', chamadoSuporteSchema);
