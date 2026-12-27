import { Router } from 'express';
import PainelController from '../controllers/painel.controller.js';
import { authenticator } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenant.middleware.js';
import { requirePermission } from '../middlewares/authorization.middleware.js';
import { validacaoRateLimit } from '../middlewares/security.middleware.js';

const router = Router();

router.get('/dashboard', authenticator, tenantGuard({ permitirSuspensa: true }), requirePermission('dashboard:ver'), PainelController.dashboard);
router.get('/relatorios/emissoes', authenticator, tenantGuard(), requirePermission('relatorios:ver'), PainelController.emissoes);
router.get('/relatorios/equipe', authenticator, tenantGuard(), requirePermission('relatorios:ver'), PainelController.equipe);
router.get('/relatorios/historico', authenticator, tenantGuard(), requirePermission('relatorios:ver'), PainelController.historicoRelatorios);
router.post('/relatorios/pdf', authenticator, tenantGuard(), requirePermission('relatorios:exportar'), PainelController.exportarPdf);
router.post('/relatorios/planilha', authenticator, tenantGuard(), requirePermission('relatorios:exportar'), PainelController.exportarPlanilha);

// Rota pública com rate limit estrito para validação de autenticidade de relatórios assinados (QR Code / código).
router.get('/validar/:codigo', validacaoRateLimit, PainelController.validarPublico);

export default router;
