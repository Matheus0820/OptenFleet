import RotaService from '../services/rotas.service.js';
import RotaQueueService from '../services/rota-queue.service.js';
import DriverService from '../services/driver.service.js';
import ClienteTrackingService from '../services/cliente-tracking.service.js';
import RoutingProviderService from '../services/routing-provider.service.js';
import ImprevistoViaService from '../services/imprevisto-via.service.js';
import {
    gerarCsvParadas,
    gerarGpxRota,
    gerarTrechosGoogleMaps,
    montarTextoWhatsApp,
    urlAppleMaps,
    urlGoogleMapsParada,
    urlWaze,
    urlWhatsApp,
} from '../services/exportacao-rota.service.js';
import { registrarAudit } from '../services/audit.service.js';
import { env } from '../config/env.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

const resolverBaseUrl = (req) => env.publicAppUrl || `${req.protocol}://${req.get('host')}`;

class RotaController {
    static async findAll(req, res, next) {
        try { res.status(200).json(await RotaService.findAll(req.empresaId)); } catch (e) { next(e); }
    }
    static async findById(req, res, next) {
        try { res.status(200).json(await RotaService.findById(req.params.id, req.empresaId)); } catch (e) { next(e); }
    }
    static async status(req, res, next) {
        try { res.status(200).json(await RotaService.obterStatus(req.params.id, req.empresaId)); } catch (e) { next(e); }
    }
    static async eventos(req, res, next) {
        try {
            const atual = await RotaService.obterStatus(req.params.id, req.empresaId);
            res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-transform');
            res.setHeader('Connection', 'keep-alive');
            res.flushHeaders?.();

            let encerrado = false;
            let ultimoHash = '';
            const enviar = (dados) => {
                if (encerrado) return;
                const hash = JSON.stringify({
                    status: dados.status,
                    progressoPct: dados.progressoPct,
                    etapaAtual: dados.etapaAtual,
                    etaSegundos: dados.etaSegundos,
                    erroMensagem: dados.erroMensagem,
                });
                if (hash === ultimoHash) return;
                ultimoHash = hash;
                res.write(`data: ${JSON.stringify(dados)}\n\n`);
            };

            enviar(atual);

            if (atual.status === 'CONCLUIDA' || atual.status === 'ERRO') {
                encerrado = true;
                return res.end();
            }

            let cancelar = () => {};
            const timers = [];
            const finalizar = () => {
                if (encerrado) return;
                encerrado = true;
                timers.forEach(clearInterval);
                cancelar();
                res.end();
            };

            cancelar = RotaQueueService.assinar(atual.id, (ev) => {
                enviar(ev);
                if (ev.status === 'CONCLUIDA' || ev.status === 'ERRO') {
                    finalizar();
                }
            });

            // Fallback multi-instância (serverless/Vercel): acompanha progresso persistido no MongoDB.
            timers.push(setInterval(async () => {
                try {
                    const estado = await RotaService.obterStatus(atual.id, req.empresaId);
                    enviar(estado);
                    if (estado.status === 'CONCLUIDA' || estado.status === 'ERRO') {
                        finalizar();
                    }
                } catch { /* ignora erro transitório de polling */ }
            }, 1_500));

            timers.push(setInterval(() => {
                if (!encerrado) res.write(': ping\n\n');
            }, 15_000));
            req.on('close', finalizar);
        } catch (e) { next(e); }
    }
    static async gerar(req, res, next) {
        try {
            const rota = await RotaService.gerar(req.body, req.usuario, req.empresaId);
            await registrarAudit({
                req,
                acao: 'GERAR_ROTA',
                recurso: 'Rota',
                recursoId: rota.id,
                detalhes: { horizonte: rota.horizonte, assincrono: Boolean(req.body.assincrono) },
            });
            res.status(req.body.assincrono ? 202 : 201).json(rota);
        } catch (e) { next(e); }
    }
    static async sugestoesEquipe(req, res, next) {
        try {
            res.status(200).json(await RotaService.sugerirSubstitutosEquipe(req.params.id, req.params.diaIdx, req.empresaId));
        } catch (e) { next(e); }
    }
    static async realocarEquipe(req, res, next) {
        try {
            const resultado = await RotaService.realocarEquipeDia(req.params.id, req.params.diaIdx, req.body, req.empresaId);
            await registrarAudit({
                req,
                acao: 'REALOCAR_EQUIPE_ROTA',
                recurso: 'Rota',
                recursoId: req.params.id,
                detalhes: {
                    diaIdx: Number(req.params.diaIdx),
                    motivo: req.body.motivo ?? '',
                    estornados: resultado.estornados,
                    debitados: resultado.debitados,
                },
            });
            res.status(200).json(resultado);
        } catch (e) { next(e); }
    }
    static async geometriaDia(req, res, next) {
        try {
            const rota = await RotaService.findById(req.params.id, req.empresaId);
            const diaIdx = Number(req.params.diaIdx);
            const dia = rota.dias?.[diaIdx];
            if (!Number.isInteger(diaIdx) || !dia) throw naoEncontrado('Dia/veículo da rota');
            const dep = rota.deposito;
            const pontos = [
                ...(dep ? [{ lat: dep.latitude, lng: dep.longitude }] : []),
                ...(dia.paradas ?? []).map((p) => ({ lat: p.latitude, lng: p.longitude })),
                ...(dep ? [{ lat: dep.latitude, lng: dep.longitude }] : []),
            ];
            res.status(200).json(await RoutingProviderService.obterGeometriaTrecho(pontos, { alturaMetros: dia.alturaMetros }));
        } catch (e) { next(e); }
    }
    static async imprevistosDia(req, res, next) {
        try {
            const rota = await RotaService.findById(req.params.id, req.empresaId);
            const diaIdx = Number(req.params.diaIdx);
            const dia = rota.dias?.[diaIdx];
            if (!Number.isInteger(diaIdx) || !dia) throw naoEncontrado('Dia/veículo da rota');
            const dep = rota.deposito;
            const pontos = [
                ...(dep ? [{ lat: dep.latitude, lng: dep.longitude }] : []),
                ...(dia.paradas ?? []).map((p) => ({ lat: p.latitude, lng: p.longitude })),
                ...(dep ? [{ lat: dep.latitude, lng: dep.longitude }] : []),
            ];
            res.status(200).json(await ImprevistoViaService.analisarTrechoComRecalculo({
                empresaId: req.empresaId,
                pontos,
                alturaMetros: dia.alturaMetros,
                duracaoPrevistaMin: dia.tempoMin,
            }));
        } catch (e) { next(e); }
    }
    static async resolverImprevisto(req, res, next) {
        try {
            const resolvido = await ImprevistoViaService.resolver(req.params.imprevistoId, req.empresaId);
            res.status(200).json(resolvido);
        } catch (e) { next(e); }
    }
    static async exportarDia(req, res, next) {
        try {
            const rota = await RotaService.findById(req.params.id, req.empresaId);
            const diaIdx = Number(req.params.diaIdx);
            const dia = rota.dias?.[diaIdx];
            if (!Number.isInteger(diaIdx) || !dia) throw naoEncontrado('Dia/veículo da rota');

            const formato = String(req.query.formato ?? 'links').toLowerCase();
            const slug = `${rota.nome}-dia-${dia.dia}-${dia.placa}`.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase();

            if (formato === 'csv') {
                const csv = gerarCsvParadas(rota, diaIdx);
                res.setHeader('Content-Type', 'text/csv; charset=utf-8');
                res.setHeader('Content-Disposition', `attachment; filename="${slug}.csv"`);
                return res.status(200).send(csv);
            }
            if (formato === 'gpx') {
                const dep = rota.deposito;
                const pontos = [
                    ...(dep ? [{ lat: dep.latitude, lng: dep.longitude }] : []),
                    ...(dia.paradas ?? []).map((p) => ({ lat: p.latitude, lng: p.longitude })),
                    ...(dep ? [{ lat: dep.latitude, lng: dep.longitude }] : []),
                ];
                const geom = await RoutingProviderService.obterGeometriaTrecho(pontos, { alturaMetros: dia.alturaMetros });
                const gpx = gerarGpxRota(rota, diaIdx, geom.coordenadas);
                res.setHeader('Content-Type', 'application/gpx+xml; charset=utf-8');
                res.setHeader('Content-Disposition', `attachment; filename="${slug}.gpx"`);
                return res.status(200).send(gpx);
            }
            if (formato === 'links') {
                const textoWpp = montarTextoWhatsApp({ rota, dia });
                return res.status(200).json({
                    trechosGoogleMaps: gerarTrechosGoogleMaps(rota.deposito, dia.paradas),
                    urlWhatsApp: urlWhatsApp(textoWpp),
                    textoWhatsApp: textoWpp,
                    paradas: (dia.paradas ?? []).map((p, idx) => ({
                        ordem: idx + 1,
                        nome: p.nome,
                        waze: urlWaze(p.latitude, p.longitude),
                        googleMaps: urlGoogleMapsParada(p.latitude, p.longitude),
                        appleMaps: urlAppleMaps(p.latitude, p.longitude),
                    })),
                });
            }
            throw httpError(400, 'Formato inválido. Use csv, gpx ou links.');
        } catch (e) { next(e); }
    }
    static async gerarMagicLink(req, res, next) {
        try {
            const resultado = await DriverService.gerarMagicLink({
                rotaId: req.params.id,
                diaIdxBruto: req.params.diaIdx,
                empresaId: req.empresaId,
                usuario: req.usuario,
                baseUrl: resolverBaseUrl(req),
            });
            await registrarAudit({
                req,
                acao: 'GERAR_MAGIC_LINK_CAMPO',
                recurso: 'Rota',
                recursoId: req.params.id,
                detalhes: { diaIdx: Number(req.params.diaIdx), expiraEm: resultado.expiraEm },
            });
            res.status(201).json(resultado);
        } catch (e) { next(e); }
    }
    static async revogarMagicLink(req, res, next) {
        try {
            const resRev = await DriverService.revogarMagicLinks({
                rotaId: req.params.id,
                diaIdxBruto: req.params.diaIdx,
                empresaId: req.empresaId,
            });
            await registrarAudit({
                req,
                acao: 'REVOGAR_MAGIC_LINK_CAMPO',
                recurso: 'Rota',
                recursoId: req.params.id,
                detalhes: { diaIdx: Number(req.params.diaIdx), revogados: resRev.revogados },
            });
            res.status(200).json(resRev);
        } catch (e) { next(e); }
    }
    static async gerarLinkCliente(req, res, next) {
        try {
            const resultado = await ClienteTrackingService.gerarLinkCliente({
                rotaId: req.params.id,
                diaIdxBruto: req.params.diaIdx,
                paradaIdxBruto: req.params.paradaIdx,
                empresaId: req.empresaId,
                usuario: req.usuario,
                baseUrl: resolverBaseUrl(req),
            });
            await registrarAudit({
                req,
                acao: 'GERAR_LINK_TRACKING_CLIENTE',
                recurso: 'Rota',
                recursoId: req.params.id,
                detalhes: { diaIdx: Number(req.params.diaIdx), paradaIdx: Number(req.params.paradaIdx) },
            });
            res.status(201).json(resultado);
        } catch (e) { next(e); }
    }
    static async delete(req, res, next) {
        try {
            const rem = await RotaService.delete(req.params.id, req.empresaId);
            await registrarAudit({ req, acao: 'REMOVER_ROTA', recurso: 'Rota', recursoId: rem.id });
            res.status(200).json(rem);
        } catch (e) { next(e); }
    }
}

export default RotaController;
