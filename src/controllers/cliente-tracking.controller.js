import ClienteTrackingService from '../services/cliente-tracking.service.js';

class ClienteTrackingController {
    static async obterEstado(req, res, next) {
        try {
            res.status(200).json(await ClienteTrackingService.obterEstado(req.params.token));
        } catch (e) { next(e); }
    }

    static async avaliar(req, res, next) {
        try {
            res.status(200).json(await ClienteTrackingService.avaliarAtendimento(req.params.token, req.body ?? {}));
        } catch (e) { next(e); }
    }
}

export default ClienteTrackingController;
