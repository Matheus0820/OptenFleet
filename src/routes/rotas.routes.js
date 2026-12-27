import { Router } from 'express';
import RotaController from '../controllers/rotas.controller.js';
import validatorRotas from '../validators/rotas.validator.js';
import verificarErros from '../middlewares/validator.middleware.js';
import { authenticator } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenant.middleware.js';
import { requirePermission } from '../middlewares/authorization.middleware.js';

const router = Router();

router.use(authenticator, tenantGuard());

router.get('/', requirePermission('rotas:ver'), RotaController.findAll);
router.post('/', requirePermission('rotas:gerar'), validatorRotas, verificarErros, RotaController.gerar);
router.get('/:id', requirePermission('rotas:ver'), RotaController.findById);
router.delete('/:id', requirePermission('rotas:excluir'), RotaController.delete);

export default router;
