import mongoose from 'mongoose';

export const MODOS_CAPTCHA = ['desativado', 'adaptativo', 'sempre'];
export const PROVEDORES_ROTA = ['osrm', 'valhalla', 'here'];

const configuracaoSistemaSchema = new mongoose.Schema({
    chave: { type: String, default: 'global', unique: true },
    seguranca: {
        timeoutInatividadeMin: { type: Number, default: 30, min: 5, max: 240 },
        avisoInatividadeSeg: { type: Number, default: 60, min: 15, max: 300 },
        maxTentativasLogin: { type: Number, default: 5, min: 3, max: 20 },
        lockoutMin: { type: Number, default: 15, min: 1, max: 120 },
        captchaModo: { type: String, enum: MODOS_CAPTCHA, default: 'adaptativo' },
        exigir2faAdmin: { type: Boolean, default: false },
    },
    operacao: {
        solverTimeLimitSeg: { type: Number, default: 10, min: 3, max: 300 },
        provedorRotasPadrao: { type: String, enum: PROVEDORES_ROTA, default: 'osrm' },
        margemImprevistoPct: { type: Number, default: 15, min: 0, max: 50 },
        margemMinPorParada: { type: Number, default: 10, min: 0, max: 60 },
        utilizacaoAlvoMinPct: { type: Number, default: 50, min: 10, max: 90 },
        utilizacaoAlvoMaxPct: { type: Number, default: 85, min: 50, max: 100 },
    },
    comercial: {
        diasTrialPadrao: { type: Number, default: 14, min: 1, max: 90 },
        gracePeriodDias: { type: Number, default: 5, min: 0, max: 30 },
        novosCadastrosAbertos: { type: Boolean, default: true },
        modoManutencao: { type: Boolean, default: false },
        versaoTermos: { type: String, default: '1.0', trim: true },
        versaoPrivacidade: { type: String, default: '1.0', trim: true },
    },
    atualizadoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null },
}, { timestamps: true });

export default mongoose.model('ConfiguracaoSistema', configuracaoSistemaSchema);
