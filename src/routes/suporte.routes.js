import { Router } from 'express';
import SuporteController from '../controllers/suporte.controller.js';
import { authenticator } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenant.middleware.js';
import { requirePermission } from '../middlewares/authorization.middleware.js';

const router = Router();

// Mesmo empresa suspensa pode consultar/abrir chamado com a Opten Solution.
router.get('/chamados', authenticator, tenantGuard({ permitirSuspensa: true }), requirePermission('suporte:ver'), SuporteController.listar);
router.post('/chamados', authenticator, tenantGuard({ permitirSuspensa: true }), requirePermission('suporte:abrir'), SuporteController.criar);
router.post('/chamados/:id/mensagens', authenticator, tenantGuard({ permitirSuspensa: true }), requirePermission('suporte:abrir'), SuporteController.responder);

export default router;
