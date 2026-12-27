import mongoose from 'mongoose';
import { FUNCOES } from './colaboradores.model.js';

export const VEICULO_PRIORITARIO = ['INDIFERENTE', 'CARGA', 'PESSOAS', 'ELETRICO'];
export const ICONES_SERVICO = ['wrench', 'sun', 'bolt', 'clipboard', 'truck', 'shield'];

const tipoServicoSchema = new mongoose.Schema({
    empresa: { type: mongoose.Schema.Types.ObjectId, ref: 'Empresa', required: true, index: true },
    nome: { type: String, required: [true, 'O nome do tipo de serviço é obrigatório.'], trim: true },
    descricao: { type: String, trim: true, default: '' },
    cor: { type: String, default: '#10b981', trim: true },
    icone: { type: String, enum: ICONES_SERVICO, default: 'wrench' },
    duracaoPadraoMin: { type: Number, default: 60, min: 5, max: 600 },
    demandaCargaPadrao: { type: Number, default: 1, min: 1, max: 100 },
    veiculoPrioritario: { type: String, enum: VEICULO_PRIORITARIO, default: 'INDIFERENTE' },
    equipeMinima: {
        quantidade: { type: Number, default: 1, min: 1, max: 15 },
        funcoesObrigatorias: { type: [{ type: String, enum: FUNCOES }], default: [] },
        habilidadesObrigatorias: { type: [{ type: String, trim: true }], default: [] },
    },
    ativo: { type: Boolean, default: true },
}, { timestamps: true });

tipoServicoSchema.index({ empresa: 1, nome: 1 }, { unique: true });

export default mongoose.model('TipoServico', tipoServicoSchema);
