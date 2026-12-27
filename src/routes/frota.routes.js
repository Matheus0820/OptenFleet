import { Router } from 'express';
import FrotaController from '../controllers/frota.controller.js';
import validatorFrota, { regrasValidacaoFrotaPatch } from '../validators/frota.entidades.js';
import verificarErros from '../middlewares/validator.middleware.js';
import { authenticator } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenant.middleware.js';
import { requirePermission } from '../middlewares/authorization.middleware.js';

const router = Router();

router.use(authenticator, tenantGuard());

router.get('/catalogo/modelos', requirePermission('frota:ver'), FrotaController.buscarCatalogoModelos);
router.get('/catalogo/fipe/marcas', requirePermission('frota:ver'), FrotaController.fipeMarcas);
router.get('/catalogo/fipe/modelos', requirePermission('frota:ver'), FrotaController.fipeModelos);
router.get('/catalogo/fipe/anos', requirePermission('frota:ver'), FrotaController.fipeAnos);
router.get('/catalogo/fipe/detalhe', requirePermission('frota:ver'), FrotaController.fipeDetalhe);
router.get('/catalogo/:catalogoId', requirePermission('frota:ver'), FrotaController.obterCatalogoPorId);

router.get('/', requirePermission('frota:ver'), FrotaController.findAll);
router.post('/', requirePermission('frota:gerenciar'), validatorFrota, verificarErros, FrotaController.create);
router.get('/:id', requirePermission('frota:ver'), FrotaController.findById);
router.put('/:id', requirePermission('frota:gerenciar'), validatorFrota, verificarErros, FrotaController.put);
router.patch('/:id', requirePermission('frota:gerenciar'), regrasValidacaoFrotaPatch, verificarErros, FrotaController.patch);
router.delete('/:id', requirePermission('frota:gerenciar'), FrotaController.delete);

export default router;
