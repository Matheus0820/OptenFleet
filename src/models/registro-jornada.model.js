import mongoose from 'mongoose';

export const STATUS_JORNADA = ['PLANEJADO', 'EM_ANDAMENTO', 'CONCLUIDO', 'ESTORNADO'];
export const ORIGENS_JORNADA = ['SOLVER', 'MANUAL', 'REALOCACAO'];

const registroJornadaSchema = new mongoose.Schema({
    empresa: { type: mongoose.Schema.Types.ObjectId, ref: 'Empresa', required: true, index: true },
    colaborador: { type: mongoose.Schema.Types.ObjectId, ref: 'Colaborador', required: true, index: true },
    rota: { type: mongoose.Schema.Types.ObjectId, ref: 'Rota', default: null },
    data: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    minutosRotaPrevisto: { type: Number, required: true, min: 0 },
    minutosMargemPrevisto: { type: Number, default: 0, min: 0 },
    minutosDebitados: { type: Number, required: true, min: 0 },
    minutosRealizados: { type: Number, default: null, min: 0 },
    status: { type: String, enum: STATUS_JORNADA, default: 'PLANEJADO' },
    origem: { type: String, enum: ORIGENS_JORNADA, default: 'MANUAL' },
    observacao: { type: String, trim: true, default: '' },
}, { timestamps: true });

registroJornadaSchema.index({ empresa: 1, colaborador: 1, data: -1 });

export default mongoose.model('RegistroJornada', registroJornadaSchema);
