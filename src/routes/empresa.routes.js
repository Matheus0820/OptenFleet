import { Router } from 'express';
import EmpresaController from '../controllers/empresa.controller.js';
import { authenticator } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenant.middleware.js';
import { requirePermission } from '../middlewares/authorization.middleware.js';
import { receberUploadImagem } from '../services/upload.service.js';

const router = Router();

router.get('/', authenticator, tenantGuard({ permitirSuspensa: true }), EmpresaController.obter);
router.get('/tarifas-regionais', authenticator, tenantGuard(), EmpresaController.tarifasRegionais);
router.patch('/', authenticator, tenantGuard(), requirePermission('empresa:personalizar'), EmpresaController.atualizar);
router.post('/logo/:tipo', authenticator, tenantGuard(), requirePermission('empresa:personalizar'), receberUploadImagem('arquivo'), EmpresaController.uploadLogo);
router.delete('/logo/:tipo', authenticator, tenantGuard(), requirePermission('empresa:personalizar'), EmpresaController.removerLogo);
router.get('/lgpd/exportar', authenticator, tenantGuard({ permitirSuspensa: true }), requirePermission('empresa:personalizar'), EmpresaController.exportarLgpd);
router.post('/lgpd/encerramento', authenticator, tenantGuard({ permitirSuspensa: true }), requirePermission('empresa:personalizar'), EmpresaController.solicitarEncerramento);
router.delete('/lgpd/encerramento', authenticator, tenantGuard({ permitirSuspensa: true }), requirePermission('empresa:personalizar'), EmpresaController.cancelarEncerramento);

export default router;
