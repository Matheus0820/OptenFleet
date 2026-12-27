import mongoose from 'mongoose';
import ConfiguracaoSistema from '../models/configuracoes.model.js';

const PADRAO = {
    seguranca: {
        timeoutInatividadeMin: 30,
        avisoInatividadeSeg: 60,
        maxTentativasLogin: 5,
        lockoutMin: 15,
        captchaModo: 'adaptativo',
        exigir2faAdmin: false,
    },
    operacao: {
        solverTimeLimitSeg: 10,
        provedorRotasPadrao: 'osrm',
        margemImprevistoPct: 15,
        margemMinPorParada: 10,
        utilizacaoAlvoMinPct: 50,
        utilizacaoAlvoMaxPct: 85,
    },
    comercial: {
        diasTrialPadrao: 14,
        gracePeriodDias: 5,
        novosCadastrosAbertos: true,
        modoManutencao: false,
        versaoTermos: '1.0',
        versaoPrivacidade: '1.0',
    },
};

let cache = null;
let cacheExpiraEm = 0;

const paraObjeto = (doc) => ({
    seguranca: { ...PADRAO.seguranca, ...(doc?.seguranca?.toObject?.() ?? doc?.seguranca ?? {}) },
    operacao: { ...PADRAO.operacao, ...(doc?.operacao?.toObject?.() ?? doc?.operacao ?? {}) },
    comercial: { ...PADRAO.comercial, ...(doc?.comercial?.toObject?.() ?? doc?.comercial ?? {}) },
    updatedAt: doc?.updatedAt ?? null,
});

class ConfiguracaoService {
    static invalidarCache() {
        cache = null;
        cacheExpiraEm = 0;
    }

    static async obter() {
        if (mongoose.connection.readyState !== 1) return paraObjeto(null);
        if (cache && Date.now() < cacheExpiraEm) return cache;

        let doc = await ConfiguracaoSistema.findOne({ chave: 'global' });
        if (!doc) {
            doc = await ConfiguracaoSistema.create({ chave: 'global' });
        }
        cache = paraObjeto(doc);
        cacheExpiraEm = Date.now() + 15_000;
        return cache;
    }

    static async atualizar(dados, ator) {
        let doc = await ConfiguracaoSistema.findOne({ chave: 'global' });
        if (!doc) doc = new ConfiguracaoSistema({ chave: 'global' });

        for (const secao of ['seguranca', 'operacao', 'comercial']) {
            if (dados[secao] && typeof dados[secao] === 'object') {
                for (const [k, v] of Object.entries(dados[secao])) {
                    if (v !== undefined && Object.hasOwn(PADRAO[secao], k)) {
                        doc[secao][k] = v;
                    }
                }
            }
        }
        // Garante que o aviso antecipado seja sempre menor que o tempo total de inatividade.
        if (doc.seguranca.avisoInatividadeSeg >= doc.seguranca.timeoutInatividadeMin * 60) {
            doc.seguranca.avisoInatividadeSeg = Math.max(15, doc.seguranca.timeoutInatividadeMin * 60 - 30);
        }

        doc.atualizadoPor = ator?.id ?? null;
        await doc.save();
        this.invalidarCache();
        return paraObjeto(doc);
    }
}

export default ConfiguracaoService;
