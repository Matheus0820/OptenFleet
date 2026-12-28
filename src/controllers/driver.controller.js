import DriverService from '../services/driver.service.js';
import RoutingProviderService from '../services/routing-provider.service.js';
import ImprevistoViaService from '../services/imprevisto-via.service.js';
import { env } from '../config/env.js';

const resolverBaseUrl = (req) => env.publicAppUrl || `${req.protocol}://${req.get('host')}`;

const pontosDoDia = (rota, dia, origemGps = null) => {
    const dep = rota.deposito;
    const pendentes = (dia.paradas ?? []).filter((p) => !['CONCLUIDA', 'NAO_ATENDIDA'].includes(p.statusExecucao));
    const paradasAlvo = pendentes.length ? pendentes : (dia.paradas ?? []);
    const inicio = origemGps ? origemGps : (dep ? { lat: dep.latitude, lng: dep.longitude } : null);
    return [
        ...(inicio ? [inicio] : []),
        ...paradasAlvo.map((p) => ({ lat: p.latitude, lng: p.longitude })),
        ...(dep ? [{ lat: dep.latitude, lng: dep.longitude }] : []),
    ];
};

class DriverController {
    static async obterRoteiro(req, res, next) {
        try { res.status(200).json(await DriverService.obterRoteiro(req.params.token)); } catch (e) { next(e); }
    }
    static async obterGeometria(req, res, next) {
        try {
            const { rota, dia } = await DriverService.validarContexto(req.params.token);
            const dep = rota.deposito;
            const pontos = [
                ...(dep ? [{ lat: dep.latitude, lng: dep.longitude }] : []),
                ...(dia.paradas ?? []).map((p) => ({ lat: p.latitude, lng: p.longitude })),
                ...(dep ? [{ lat: dep.latitude, lng: dep.longitude }] : []),
            ];
            res.status(200).json(await RoutingProviderService.obterGeometriaTrecho(pontos, { alturaMetros: dia.alturaMetros }));
        } catch (e) { next(e); }
    }
    static async listarImprevistos(req, res, next) {
        try {
            const { registro, rota, dia } = await DriverService.validarContexto(req.params.token);
            const pontos = pontosDoDia(rota, dia);
            const analise = await ImprevistoViaService.analisarTrechoComRecalculo({
                empresaId: registro.empresa,
                pontos,
                alturaMetros: dia.alturaMetros,
                duracaoPrevistaMin: dia.tempoMin,
            });
            res.status(200).json(analise);
        } catch (e) { next(e); }
    }
    static async reportarImprevisto(req, res, next) {
        try {
            const { registro, rota, dia } = await DriverService.validarContexto(req.params.token);
            const pontos = pontosDoDia(rota, dia);
            let { latitude, longitude } = req.body ?? {};
            const { tipo, descricao = '' } = req.body ?? {};

            // Se não vier GPS (ex.: motorista marcou "À frente no trajeto"), posiciona no ponto da via mais afastado das paradas/base.
            if (!Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude))) {
                const geom = await RoutingProviderService.obterGeometriaTrecho(pontos, { alturaMetros: dia.alturaMetros });
                let melhorPt = geom.coordenadas[Math.floor(geom.coordenadas.length / 2)] ?? [pontos[0]?.lat, pontos[0]?.lng];
                let maiorFolga = -1;
                for (const pt of geom.coordenadas) {
                    let menorDistWaypoint = Infinity;
                    for (const wp of pontos) {
                        const d = Math.hypot(pt[0] - wp.lat, pt[1] - wp.lng);
                        if (d < menorDistWaypoint) menorDistWaypoint = d;
                    }
                    if (menorDistWaypoint > maiorFolga) {
                        maiorFolga = menorDistWaypoint;
                        melhorPt = pt;
                    }
                }
                latitude = melhorPt[0];
                longitude = melhorPt[1];
            }

            const motorista = (dia.equipe ?? []).find((m) => m.motorista)?.nome ?? dia.equipe?.[0]?.nome ?? 'Equipe de Campo';
            const criado = await ImprevistoViaService.reportar({
                empresaId: registro.empresa,
                rotaId: rota._id,
                tipo,
                latitude: Number(latitude),
                longitude: Number(longitude),
                descricao,
                reportadoPorNome: `${motorista} (${dia.placa})`,
                origem: 'CAMPO',
            });

            const analise = await ImprevistoViaService.analisarTrechoComRecalculo({
                empresaId: registro.empresa,
                pontos,
                alturaMetros: dia.alturaMetros,
                duracaoPrevistaMin: dia.tempoMin,
                forcarBuscaAlternativas: true,
            });
            res.status(201).json({ imprevisto: criado, ...analise });
        } catch (e) { next(e); }
    }
    static async recalcularRota(req, res, next) {
        try {
            const { registro, rota, dia } = await DriverService.validarContexto(req.params.token);
            const gpsLat = Number(req.body?.gpsLat);
            const gpsLng = Number(req.body?.gpsLng);
            const origemGps = Number.isFinite(gpsLat) && Number.isFinite(gpsLng) && Math.abs(gpsLat) <= 90 && Math.abs(gpsLng) <= 180
                ? { lat: gpsLat, lng: gpsLng }
                : null;
            const pontos = pontosDoDia(rota, dia, origemGps);
            const analise = await ImprevistoViaService.analisarTrechoComRecalculo({
                empresaId: registro.empresa,
                pontos,
                alturaMetros: dia.alturaMetros,
                duracaoPrevistaMin: dia.tempoMin,
                forcarBuscaAlternativas: true,
            });
            res.status(200).json(analise);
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
    static async atualizarLocalizacao(req, res, next) {
        try { res.status(200).json(await DriverService.atualizarLocalizacao(req.params.token, req.body ?? {})); } catch (e) { next(e); }
    }
    static async estenderPrevisao(req, res, next) {
        try { res.status(200).json(await DriverService.estenderPrevisaoParada(req.params.token, req.params.paradaIdx, req.body ?? {})); } catch (e) { next(e); }
    }
    static async gerarLinkCliente(req, res, next) {
        try { res.status(201).json(await DriverService.gerarLinkCliente(req.params.token, req.params.paradaIdx, resolverBaseUrl(req))); } catch (e) { next(e); }
    }
}

export default DriverController;
