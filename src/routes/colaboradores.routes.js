import { Router } from 'express';
import ColaboradorController from '../controllers/colaboradores.controller.js';
import validatorColaboradores, { regrasValidacaoColaboradorPatch } from '../validators/colaboradores.validator.js';
import verificarErros from '../middlewares/validator.middleware.js';
import { authenticator } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenant.middleware.js';
import { requirePermission } from '../middlewares/authorization.middleware.js';

const router = Router();

router.use(authenticator, tenantGuard());

router.get('/jornada/resumo', requirePermission('colaboradores:ver'), ColaboradorController.resumoJornada);
router.delete('/jornada/:registroId', requirePermission('colaboradores:gerenciar'), ColaboradorController.removerJornada);

router.get('/', requirePermission('colaboradores:ver'), ColaboradorController.findAll);
router.post('/', requirePermission('colaboradores:gerenciar'), validatorColaboradores, verificarErros, ColaboradorController.create);
router.get('/:id', requirePermission('colaboradores:ver'), ColaboradorController.findById);
router.put('/:id', requirePermission('colaboradores:gerenciar'), validatorColaboradores, verificarErros, ColaboradorController.put);
router.patch('/:id', requirePermission('colaboradores:gerenciar'), regrasValidacaoColaboradorPatch, verificarErros, ColaboradorController.patch);
router.delete('/:id', requirePermission('colaboradores:gerenciar'), ColaboradorController.delete);

router.post('/:id/jornada', requirePermission('colaboradores:gerenciar'), ColaboradorController.registrarJornada);
router.post('/:id/ausencias', requirePermission('colaboradores:gerenciar'), ColaboradorController.adicionarAusencia);
router.delete('/:id/ausencias/:ausenciaId', requirePermission('colaboradores:gerenciar'), ColaboradorController.removerAusencia);

export default router;
