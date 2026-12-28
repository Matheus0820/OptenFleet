import mongoose from 'mongoose';

const emailLogSchema = new mongoose.Schema({
    para: { type: String, required: true, lowercase: true, trim: true, index: true },
    assunto: { type: String, required: true, trim: true },
    template: { type: String, required: true, trim: true, index: true },
    status: { type: String, enum: ['ENVIADO', 'SIMULADO', 'ERRO'], required: true, index: true },
    provedor: { type: String, default: 'SIMULADO', trim: true },
    messageId: { type: String, default: null },
    erro: { type: String, default: null },
    // Em modo simulado (dev/demo), guarda o link de ação para facilitar testes sem SMTP real.
    // Em modo SMTP real, fica sempre null para não persistir tokens em logs.
    previewLink: { type: String, default: null },
    empresa: { type: mongoose.Schema.Types.ObjectId, ref: 'Empresa', default: null, index: true },
}, { timestamps: true });

emailLogSchema.index({ createdAt: -1 });

export default mongoose.model('EmailLog', emailLogSchema);
