import { Router } from 'express';
import ClienteTrackingController from '../controllers/cliente-tracking.controller.js';

const router = Router();

// Endpoints públicos do Portal de Acompanhamento do Cliente (autenticados por token de 256 bits).
router.get('/:token', ClienteTrackingController.obterEstado);
router.post('/:token/avaliar', ClienteTrackingController.avaliar);

export default router;
