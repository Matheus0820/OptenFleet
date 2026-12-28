import mongoose from 'mongoose';

export const HORIZONTES = ['Diário', 'Semanal', 'Mensal'];
export const STATUS_ROTA = ['NA_FILA', 'PROCESSANDO', 'CONCLUIDA', 'ERRO'];
export const STATUS_PARADA_CAMPO = ['PENDENTE', 'EM_ATENDIMENTO', 'CONCLUIDA', 'NAO_ATENDIDA'];
export const STATUS_DIA_CAMPO = ['PLANEJADA', 'EM_ANDAMENTO', 'CONCLUIDA'];

const paradaSchema = new mongoose.Schema({
    cliente: { type: mongoose.Schema.Types.ObjectId, ref: 'Cliente' },
    nome: String,
    tipoServico: String,
    corServico: String,
    latitude: Number,
    longitude: Number,
    urlMaps: String,
    chegada: String, // HH:MM
    saida: String,
    duracaoPrevistaMin: { type: Number, default: null },
    previsaoTerminoEm: { type: Date, default: null },
    statusExecucao: { type: String, enum: STATUS_PARADA_CAMPO, default: 'PENDENTE' },
    checkinEm: { type: Date, default: null },
    checkoutEm: { type: Date, default: null },
    observacaoCampo: { type: String, default: '' },
    motivoNaoAtendimento: { type: String, default: '' },
    avaliacaoCliente: {
        nota: { type: Number, min: 1, max: 5, default: null },
        comentario: { type: String, default: '' },
        avaliadoEm: { type: Date, default: null },
    },
}, { _id: false });

const membroEquipeSchema = new mongoose.Schema({
    colaboradorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Colaborador' },
    nome: String,
    funcao: String,
    motorista: { type: Boolean, default: false },
    habilidades: { type: [String], default: [] },
    custoHora: { type: Number, default: 0 },
}, { _id: false });

// Um veículo em um dia de execução.
const diaSchema = new mongoose.Schema({
    dia: Number, // 1..N dentro do horizonte
    data: Date,
    veiculo: { type: mongoose.Schema.Types.ObjectId, ref: 'Frota' },
    placa: String,
    modelo: String,
    propulsao: { type: String, default: 'COMBUSTAO' },
    tipoVeiculo: { type: String, default: 'CARRO' },
    alturaMetros: { type: Number, default: 1.85 },
    distanciaKm: Number,
    tempoMin: Number,
    margemImprevistoMin: { type: Number, default: 0 },
    tempoDebitadoMin: { type: Number, default: 0 },
    litros: { type: Number, default: 0 },
    kwhConsumidos: { type: Number, default: 0 },
    co2Kg: { type: Number, default: 0 },
    emissoes: {
        co2Kg: { type: Number, default: 0 },
        noxG: { type: Number, default: 0 },
        coG: { type: Number, default: 0 },
        mpG: { type: Number, default: 0 },
    },
    custoCombustivelReais: { type: Number, default: 0 },
    custoEnergiaReais: { type: Number, default: 0 },
    custoMaoDeObraReais: { type: Number, default: 0 },
    custoTotalReais: { type: Number, default: 0 },
    equipe: { type: [membroEquipeSchema], default: [] },
    avisosEquipe: { type: [String], default: [] },
    statusExecucao: { type: String, enum: STATUS_DIA_CAMPO, default: 'PLANEJADA' },
    iniciadaEm: { type: Date, default: null },
    finalizadaEm: { type: Date, default: null },
    ultimaPosicao: {
        lat: { type: Number, default: null },
        lng: { type: Number, default: null },
        precisaoM: { type: Number, default: null },
        atualizadaEm: { type: Date, default: null },
    },
    mapsUrl: String,
    paradas: [paradaSchema],
}, { _id: false });

const rotaSchema = new mongoose.Schema({
    empresa: { type: mongoose.Schema.Types.ObjectId, ref: 'Empresa', required: true, index: true },
    nome: { type: String, required: [true, 'O nome da rota é obrigatório.'], trim: true },
    horizonte: { type: String, required: true, enum: HORIZONTES },
    dataInicio: { type: Date, required: true },
    deposito: { nome: String, latitude: Number, longitude: Number },
    status: { type: String, enum: STATUS_ROTA, default: 'CONCLUIDA', index: true },
    progressoPct: { type: Number, default: 100, min: 0, max: 100 },
    etapaAtual: { type: String, default: 'Concluída' },
    etaSegundos: { type: Number, default: 0 },
    erroMensagem: { type: String, default: '' },
    fonteMatriz: { type: String, enum: ['here', 'valhalla', 'osrm', 'haversine'], default: 'osrm' },
    fatorTransito: { type: Number, default: 1 },
    alertasVia: { type: [String], default: [] },
    criadaPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario' },
    resumo: {
        destinos: { type: Number, default: 0 },
        atendidos: { type: Number, default: 0 },
        naoAtendidos: { type: Number, default: 0 },
        veiculosUsados: { type: Number, default: 0 },
        distanciaKm: { type: Number, default: 0 },
        tempoMin: { type: Number, default: 0 },
        litros: { type: Number, default: 0 },
        kwhTotal: { type: Number, default: 0 },
        co2Kg: { type: Number, default: 0 },
        reducaoCo2Kg: { type: Number, default: 0 },
        noxG: { type: Number, default: 0 },
        coG: { type: Number, default: 0 },
        mpG: { type: Number, default: 0 },
        custoEnergiaCombustivelReais: { type: Number, default: 0 },
        custoMaoDeObraReais: { type: Number, default: 0 },
        custoTotalReais: { type: Number, default: 0 },
        economiaEvReais: { type: Number, default: 0 },
        horasDebitadasEquipe: { type: Number, default: 0 },
    },
    dias: [diaSchema],
    naoAtendidos: [{ _id: false, cliente: mongoose.Schema.Types.ObjectId, nome: String, motivo: String }],
}, { timestamps: true });

rotaSchema.index({ empresa: 1, createdAt: -1 });

export default mongoose.model('Rota', rotaSchema);
