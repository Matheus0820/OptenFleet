import { Router } from 'express';
import ClienteController from '../controllers/clientes.controller.js';
import validatorClientes, { regrasValidacaoClientePatch } from '../validators/clientes.validator.js';
import verificarErros from '../middlewares/validator.middleware.js';
import { authenticator } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenant.middleware.js';
import { requirePermission } from '../middlewares/authorization.middleware.js';

const router = Router();

router.use(authenticator, tenantGuard());

router.get('/', requirePermission('clientes:ver'), ClienteController.findAll);
router.post('/', requirePermission('clientes:gerenciar'), validatorClientes, verificarErros, ClienteController.create);
router.get('/:id', requirePermission('clientes:ver'), ClienteController.findById);
router.put('/:id', requirePermission('clientes:gerenciar'), validatorClientes, verificarErros, ClienteController.put);
router.patch('/:id', requirePermission('clientes:gerenciar'), regrasValidacaoClientePatch, verificarErros, ClienteController.patch);
router.delete('/:id', requirePermission('clientes:gerenciar'), ClienteController.delete);

export default router;
