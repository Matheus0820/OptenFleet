import { Router } from 'express';
import DriverController from '../controllers/driver.controller.js';

const router = Router();

// Endpoints públicos do Modo Execução em Campo autenticados exclusivamente por Magic Link de 256 bits.
router.get('/:token', DriverController.obterRoteiro);
router.get('/:token/geometria', DriverController.obterGeometria);
router.get('/:token/imprevistos', DriverController.listarImprevistos);
router.post('/:token/imprevistos', DriverController.reportarImprevisto);
router.post('/:token/recalcular', DriverController.recalcularRota);
router.post('/:token/iniciar', DriverController.iniciar);
router.post('/:token/localizacao', DriverController.atualizarLocalizacao);
router.post('/:token/paradas/:paradaIdx/checkin', DriverController.checkin);
router.post('/:token/paradas/:paradaIdx/checkout', DriverController.checkout);
router.post('/:token/paradas/:paradaIdx/estender-previsao', DriverController.estenderPrevisao);
router.post('/:token/paradas/:paradaIdx/link-cliente', DriverController.gerarLinkCliente);
router.post('/:token/finalizar', DriverController.finalizar);

export default router;
