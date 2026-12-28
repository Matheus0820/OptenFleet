import BillingService from '../services/billing.service.js';
import EmailService from '../services/email.service.js';
import { obterBaseUrlPublica } from '../services/senha-token.service.js';
import Empresa from '../models/empresas.model.js';
import { registrarAudit } from '../services/audit.service.js';

class BillingController {
    static async assinatura(req, res, next) {
        try {
            res.status(200).json(await BillingService.obterResumoAssinatura(req.empresaId));
        } catch (e) { next(e); }
    }

    static async checkout(req, res, next) {
        try {
            const { plano, ciclo = 'MENSAL', formaPagamento = 'PIX' } = req.body ?? {};
            const resultado = await BillingService.criarCheckout({
                empresaId: req.empresaId,
                plano,
                ciclo,
                formaPagamento,
                usuario: req.usuario,
            });
            await registrarAudit({
                req,
                acao: 'SOLICITAR_CHECKOUT_ASSINATURA',
                recurso: 'Fatura',
                recursoId: resultado.fatura.id,
                detalhes: { plano, ciclo, formaPagamento, valorReais: resultado.fatura.valorReais, provedor: resultado.modoGateway },
            });
            if (req.usuario?.email) {
                const emp = await Empresa.findById(req.empresaId).select('nomeFantasia').lean();
                EmailService.enviarAvisoFatura({
                    email: req.usuario.email,
                    empresaNome: emp?.nomeFantasia ?? 'Empresa',
                    plano: resultado.fatura.plano,
                    ciclo: resultado.fatura.ciclo,
                    valorReais: resultado.fatura.valorReais,
                    status: resultado.fatura.status,
                    linkAssinatura: `${obterBaseUrlPublica(req)}/assinatura`,
                    empresaId: req.empresaId,
                });
            }
            res.status(201).json(resultado);
        } catch (e) { next(e); }
    }

    static async simularPagamento(req, res, next) {
        try {
            const resultado = await BillingService.simularPagamentoSandbox({
                faturaId: req.params.id,
                empresaId: req.empresaId,
            });
            await registrarAudit({
                req,
                acao: 'CONFIRMAR_PAGAMENTO_SANDBOX',
                recurso: 'Fatura',
                recursoId: resultado.fatura.id,
                detalhes: { plano: resultado.fatura.plano, valorReais: resultado.fatura.valorReais },
            });
            if (req.usuario?.email) {
                const emp = await Empresa.findById(req.empresaId).select('nomeFantasia').lean();
                EmailService.enviarAvisoFatura({
                    email: req.usuario.email,
                    empresaNome: emp?.nomeFantasia ?? 'Empresa',
                    plano: resultado.fatura.plano,
                    ciclo: resultado.fatura.ciclo,
                    valorReais: resultado.fatura.valorReais,
                    status: 'PAGA',
                    linkAssinatura: `${obterBaseUrlPublica(req)}/assinatura`,
                    empresaId: req.empresaId,
                });
            }
            res.status(200).json(resultado);
        } catch (e) { next(e); }
    }

    static async ativarGratuito(req, res, next) {
        try {
            const resumo = await BillingService.ativarPlanoGratuito(req.empresaId);
            await registrarAudit({
                req,
                acao: 'ATIVAR_PLANO_GRATUITO',
                recurso: 'Empresa',
                recursoId: req.empresaId,
                detalhes: { plano: 'Gratuito' },
            });
            res.status(200).json(resumo);
        } catch (e) { next(e); }
    }

    static async webhookAsaas(req, res, next) {
        try {
            const tokenRecebido = req.headers['asaas-access-token'];
            const resultado = await BillingService.processarWebhookAsaas({
                tokenRecebido,
                payload: req.body ?? {},
            });
            res.status(200).json(resultado);
        } catch (e) { next(e); }
    }
}

export default BillingController;
