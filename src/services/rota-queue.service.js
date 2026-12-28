import { EventEmitter } from 'events';
import { waitUntil } from '@vercel/functions';
import Rota from '../models/rotas.model.js';
import { logger } from '../utils/logger.js';

const bus = new EventEmitter();
bus.setMaxListeners(100);

export function estimarEtaSegundos({ numClientes = 8, numDias = 5, timeLimit = 10 } = {}) {
    const base = Math.round(numClientes * 0.45 + numDias * 0.8 + 2.5);
    return Math.max(3, Math.min(timeLimit + 10, base));
}

class RotaQueueService {
    static emitir(rotaId, payload) {
        bus.emit(`rota:${rotaId}`, payload);
    }

    static assinar(rotaId, ouvinte) {
        const canal = `rota:${rotaId}`;
        bus.on(canal, ouvinte);
        return () => bus.off(canal, ouvinte);
    }

    static async atualizarProgresso(rotaId, { status, progressoPct, etapaAtual, etaSegundos, erroMensagem }) {
        const campos = {};
        if (status !== undefined) campos.status = status;
        if (progressoPct !== undefined) campos.progressoPct = progressoPct;
        if (etapaAtual !== undefined) campos.etapaAtual = etapaAtual;
        if (etaSegundos !== undefined) campos.etaSegundos = Math.max(0, Math.round(etaSegundos));
        if (erroMensagem !== undefined) campos.erroMensagem = erroMensagem;

        await Rota.findByIdAndUpdate(rotaId, { $set: campos }).catch(() => {});
        this.emitir(rotaId, { rotaId: String(rotaId), ...campos });
    }

    static enfileirar(rotaId, executorAsync) {
        const tarefa = new Promise((resolve) => {
            setImmediate(async () => {
                try {
                    await executorAsync();
                } catch (err) {
                    const msg = err?.message || 'Erro inesperado durante a geração da rota.';
                    logger.error({ err, rotaId: String(rotaId) }, 'Falha no job assíncrono de rota');
                    await this.atualizarProgresso(rotaId, {
                        status: 'ERRO',
                        progressoPct: 100,
                        etapaAtual: 'Falha na geração',
                        etaSegundos: 0,
                        erroMensagem: msg,
                    });
                } finally {
                    resolve();
                }
            });
        });

        try {
            waitUntil(tarefa);
        } catch {
            // Fora do runtime da Vercel (execução local/Docker), o processo já permanece ativo.
        }
    }
}

export default RotaQueueService;
