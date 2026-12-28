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
router.get('/:id/status', requirePermission('rotas:ver'), RotaController.status);
router.get('/:id/eventos', requirePermission('rotas:ver'), RotaController.eventos);
router.get('/:id/dias/:diaIdx/geometria', requirePermission('rotas:ver'), RotaController.geometriaDia);
router.get('/:id/dias/:diaIdx/imprevistos', requirePermission('rotas:ver'), RotaController.imprevistosDia);
router.delete('/imprevistos/:imprevistoId', requirePermission('rotas:gerar'), RotaController.resolverImprevisto);
router.get('/:id/dias/:diaIdx/exportar', requirePermission('rotas:ver'), RotaController.exportarDia);
router.get('/:id/dias/:diaIdx/sugestoes-equipe', requirePermission('rotas:gerar'), RotaController.sugestoesEquipe);
router.patch('/:id/dias/:diaIdx/equipe', requirePermission('rotas:gerar'), RotaController.realocarEquipe);
router.post('/:id/dias/:diaIdx/magic-link', requirePermission('rotas:gerar'), RotaController.gerarMagicLink);
router.delete('/:id/dias/:diaIdx/magic-link', requirePermission('rotas:gerar'), RotaController.revogarMagicLink);
router.post('/:id/dias/:diaIdx/paradas/:paradaIdx/link-cliente', requirePermission('rotas:gerar'), RotaController.gerarLinkCliente);
router.get('/:id', requirePermission('rotas:ver'), RotaController.findById);
router.delete('/:id', requirePermission('rotas:excluir'), RotaController.delete);

export default router;
