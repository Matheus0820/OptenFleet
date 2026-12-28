import { Router } from 'express';
import BillingController from '../controllers/billing.controller.js';
import { authenticator } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenant.middleware.js';
import { requirePermission } from '../middlewares/authorization.middleware.js';

const router = Router();

// Webhook oficial do Asaas (autenticado por asaas-access-token com comparação em tempo constante).
router.post('/webhook/asaas', BillingController.webhookAsaas);

// Endpoints da empresa (permitirSuspensa: true permite regularizar pagamento quando suspensa!).
router.get('/assinatura', authenticator, tenantGuard({ permitirSuspensa: true }), BillingController.assinatura);
router.post('/plano-gratuito', authenticator, tenantGuard({ permitirSuspensa: true }), requirePermission('empresa:personalizar'), BillingController.ativarGratuito);
router.post('/checkout', authenticator, tenantGuard({ permitirSuspensa: true }), requirePermission('empresa:personalizar'), BillingController.checkout);
router.post('/faturas/:id/simular-pagamento', authenticator, tenantGuard({ permitirSuspensa: true }), requirePermission('empresa:personalizar'), BillingController.simularPagamento);

export default router;
