import mongoose from 'mongoose';
import { PLANOS_EMPRESA } from './empresas.model.js';

export const CICLOS_COBRANCA = ['MENSAL', 'ANUAL'];
export const FORMAS_PAGAMENTO = ['PIX', 'BOLETO', 'CARTAO'];
export const STATUS_FATURA = ['PENDENTE', 'PAGA', 'VENCIDA', 'CANCELADA'];

const faturaSchema = new mongoose.Schema({
    empresa: { type: mongoose.Schema.Types.ObjectId, ref: 'Empresa', required: true, index: true },
    provedor: { type: String, enum: ['SIMULADO', 'ASAAS'], default: 'SIMULADO' },
    idExterno: { type: String, default: null, index: true },
    assinaturaExternaId: { type: String, default: null },
    plano: { type: String, enum: PLANOS_EMPRESA, required: true },
    ciclo: { type: String, enum: CICLOS_COBRANCA, default: 'MENSAL' },
    formaPagamento: { type: String, enum: FORMAS_PAGAMENTO, default: 'PIX' },
    valorReais: { type: Number, required: true, min: 0 },
    status: { type: String, enum: STATUS_FATURA, default: 'PENDENTE', index: true },
    vencimentoEm: { type: Date, required: true },
    pagaEm: { type: Date, default: null },
    pixCopiaECola: { type: String, default: '' },
    linhaDigitavel: { type: String, default: '' },
    urlFatura: { type: String, default: '' },
    criadaPorNome: { type: String, default: 'Gestor' },
}, { timestamps: true });

faturaSchema.index({ empresa: 1, createdAt: -1 });

export default mongoose.model('Fatura', faturaSchema);
