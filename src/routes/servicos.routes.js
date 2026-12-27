import { Router } from 'express';
import TipoServicoController from '../controllers/tipo-servico.controller.js';
import { regrasValidacaoTipoServico, regrasValidacaoTipoServicoPatch } from '../validators/tipo-servico.validator.js';
import verificarErros from '../middlewares/validator.middleware.js';
import { authenticator } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenant.middleware.js';
import { requirePermission } from '../middlewares/authorization.middleware.js';

const router = Router();

router.use(authenticator, tenantGuard());

router.get('/', requirePermission('clientes:ver'), TipoServicoController.findAll);
router.post('/', requirePermission('clientes:gerenciar'), regrasValidacaoTipoServico, verificarErros, TipoServicoController.create);
router.get('/:id', requirePermission('clientes:ver'), TipoServicoController.findById);
router.patch('/:id', requirePermission('clientes:gerenciar'), regrasValidacaoTipoServicoPatch, verificarErros, TipoServicoController.patch);
router.delete('/:id', requirePermission('clientes:gerenciar'), TipoServicoController.delete);

export default router;
