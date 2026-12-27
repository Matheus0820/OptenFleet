import DriverService from '../services/driver.service.js';
import RoutingProviderService from '../services/routing-provider.service.js';

class DriverController {
    static async obterRoteiro(req, res, next) {
        try { res.status(200).json(await DriverService.obterRoteiro(req.params.token)); } catch (e) { next(e); }
    }
    static async obterGeometria(req, res, next) {
        try {
            const dados = await DriverService.obterRoteiro(req.params.token);
            const dep = dados.rota.deposito;
            const pontos = [
                ...(dep ? [{ lat: dep.latitude, lng: dep.longitude }] : []),
                ...dados.paradas.map((p) => ({ lat: p.latitude, lng: p.longitude })),
                ...(dep ? [{ lat: dep.latitude, lng: dep.longitude }] : []),
            ];
            res.status(200).json(await RoutingProviderService.obterGeometriaTrecho(pontos));
        } catch (e) { next(e); }
    }
    static async iniciar(req, res, next) {
        try { res.status(200).json(await DriverService.iniciarDia(req.params.token)); } catch (e) { next(e); }
    }
    static async checkin(req, res, next) {
        try { res.status(200).json(await DriverService.checkinParada(req.params.token, req.params.paradaIdx)); } catch (e) { next(e); }
    }
    static async checkout(req, res, next) {
        try { res.status(200).json(await DriverService.checkoutParada(req.params.token, req.params.paradaIdx, req.body ?? {})); } catch (e) { next(e); }
    }
    static async finalizar(req, res, next) {
        try { res.status(200).json(await DriverService.finalizarDia(req.params.token)); } catch (e) { next(e); }
    }
}

export default DriverController;
