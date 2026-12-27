import { Router } from 'express';
import PainelController from '../controllers/painel.controller.js';
import { authenticator } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenant.middleware.js';
import { requirePermission } from '../middlewares/authorization.middleware.js';

const router = Router();

router.get('/dashboard', authenticator, tenantGuard({ permitirSuspensa: true }), requirePermission('dashboard:ver'), PainelController.dashboard);
router.get('/relatorios/emissoes', authenticator, tenantGuard(), requirePermission('relatorios:ver'), PainelController.emissoes);
router.get('/relatorios/equipe', authenticator, tenantGuard(), requirePermission('relatorios:ver'), PainelController.equipe);

export default router;
