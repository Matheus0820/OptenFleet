import mongoose from 'mongoose';

export const STATUS_EMPRESA = ['TRIAL', 'ATIVA', 'SUSPENSA'];
export const PLANOS_EMPRESA = ['Gratuito', 'Starter', 'Pro', 'Enterprise'];

export const LIMITES_POR_PLANO = {
    Gratuito: { maxVeiculos: 2, maxUsuarios: 1, maxRotasMes: 5 },
    Starter: { maxVeiculos: 5, maxUsuarios: 3, maxRotasMes: 30 },
    Pro: { maxVeiculos: 20, maxUsuarios: 15, maxRotasMes: 200 },
    Enterprise: { maxVeiculos: 500, maxUsuarios: 200, maxRotasMes: 5000 },
};

const empresaSchema = new mongoose.Schema({
    razaoSocial: { type: String, required: [true, 'A razão social é obrigatória.'], trim: true },
    nomeFantasia: { type: String, required: [true, 'O nome fantasia é obrigatório.'], trim: true },
    cnpj: { type: String, trim: true, default: null },
    status: { type: String, enum: STATUS_EMPRESA, default: 'TRIAL' },
    plano: { type: String, enum: PLANOS_EMPRESA, default: 'Starter' },
    limites: {
        maxVeiculos: { type: Number, default: 5, min: 1 },
        maxUsuarios: { type: Number, default: 3, min: 1 },
        maxRotasMes: { type: Number, default: 30, min: 1 },
    },
    trialAte: { type: Date, default: null },
    deposito: {
        nome: { type: String, trim: true, default: 'Depósito Principal' },
        uf: { type: String, trim: true, uppercase: true, default: 'RN' },
        latitude: { type: Number, default: -5.843444, min: -90, max: 90 },
        longitude: { type: Number, default: -35.199407, min: -180, max: 180 },
    },
    tema: {
        corPrimaria: { type: String, default: '#10b981', trim: true },
        corSecundaria: { type: String, default: '#059669', trim: true },
        modoPadrao: { type: String, enum: ['claro', 'escuro'], default: 'claro' },
        logoDashboardUrl: { type: String, default: null },
        logoRelatorioUrl: { type: String, default: null },
    },
    tarifas: {
        combustivelPorLitro: { type: Number, default: 6.19, min: 0 },
        gasolinaPorLitro: { type: Number, default: 6.29, min: 0 },
        etanolPorLitro: { type: Number, default: 4.59, min: 0 },
        dieselPorLitro: { type: Number, default: 6.09, min: 0 },
        energiaKwh: { type: Number, default: 0.89, min: 0 },
        moeda: { type: String, default: 'BRL', trim: true },
    },
    parametrosOperacao: {
        margemImprevistoPct: { type: Number, default: null, min: 0, max: 50 },
        margemMinPorParada: { type: Number, default: null, min: 0, max: 60 },
        pesoCo2ReaisKg: { type: Number, default: null, min: 0, max: 10 },
    },
    billing: {
        provedor: { type: String, enum: ['SIMULADO', 'ASAAS'], default: 'SIMULADO' },
        clienteExternoId: { type: String, default: null },
        assinaturaExternaId: { type: String, default: null },
        ciclo: { type: String, enum: ['MENSAL', 'ANUAL'], default: 'MENSAL' },
        formaPagamento: { type: String, enum: ['PIX', 'BOLETO', 'CARTAO'], default: 'PIX' },
        proximaCobrancaEm: { type: Date, default: null },
        gracePeriodAte: { type: Date, default: null },
    },
    lgpd: {
        encerramentoSolicitadoEm: { type: Date, default: null },
        encerramentoAgendadoPara: { type: Date, default: null },
        motivoEncerramento: { type: String, trim: true, maxlength: 300, default: '' },
    },
    ativo: { type: Boolean, default: true },
}, { timestamps: true });

empresaSchema.index({ cnpj: 1 }, { unique: true, partialFilterExpression: { cnpj: { $type: 'string', $gt: '' } } });

export default mongoose.model('Empresa', empresaSchema);
