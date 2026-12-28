import Empresa from '../models/empresas.model.js';
import Frota from '../models/frota.model.js';
import Usuario from '../models/usuarios.model.js';
import Rota from '../models/rotas.model.js';
import { extrairCoordenadas, coordenadaValida } from '../utils/maps.js';
import { registrarAudit } from '../services/audit.service.js';
import { removerArquivoPorUrl, salvarImagemProcessada } from '../services/upload.service.js';
import TarifasRegionaisService, { UFS_BRASIL } from '../services/tarifas-regionais.service.js';
import { cancelarEncerramentoLgpd, exportarDadosEmpresaLgpd, solicitarEncerramentoLgpd } from '../services/legal.service.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

const inicioDoMes = () => {
    const d = new Date();
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
};

const formatar = (e, uso = null) => ({
    id: String(e._id ?? e.id),
    razaoSocial: e.razaoSocial,
    nomeFantasia: e.nomeFantasia,
    cnpj: e.cnpj,
    status: e.status,
    plano: e.plano,
    limites: e.limites,
    trialAte: e.trialAte,
    deposito: {
        nome: e.deposito?.nome ?? 'Depósito Principal',
        uf: e.deposito?.uf ?? 'RN',
        latitude: e.deposito?.latitude ?? -5.843444,
        longitude: e.deposito?.longitude ?? -35.199407,
    },
    tema: {
        corPrimaria: e.tema?.corPrimaria ?? '#10b981',
        corSecundaria: e.tema?.corSecundaria ?? '#059669',
        modoPadrao: e.tema?.modoPadrao ?? 'claro',
        logoDashboardUrl: e.tema?.logoDashboardUrl ?? null,
        logoRelatorioUrl: e.tema?.logoRelatorioUrl ?? null,
    },
    tarifas: {
        combustivelPorLitro: e.tarifas?.gasolinaPorLitro ?? e.tarifas?.combustivelPorLitro ?? 6.29,
        gasolinaPorLitro: e.tarifas?.gasolinaPorLitro ?? e.tarifas?.combustivelPorLitro ?? 6.29,
        etanolPorLitro: e.tarifas?.etanolPorLitro ?? 4.59,
        dieselPorLitro: e.tarifas?.dieselPorLitro ?? e.tarifas?.combustivelPorLitro ?? 6.09,
        energiaKwh: e.tarifas?.energiaKwh ?? 0.89,
        moeda: e.tarifas?.moeda ?? 'BRL',
    },
    parametrosOperacao: {
        margemImprevistoPct: e.parametrosOperacao?.margemImprevistoPct ?? null,
        margemMinPorParada: e.parametrosOperacao?.margemMinPorParada ?? null,
        pesoCo2ReaisKg: e.parametrosOperacao?.pesoCo2ReaisKg ?? null,
    },
    billing: e.billing ?? null,
    lgpd: {
        encerramentoSolicitadoEm: e.lgpd?.encerramentoSolicitadoEm ?? null,
        encerramentoAgendadoPara: e.lgpd?.encerramentoAgendadoPara ?? null,
        motivoEncerramento: e.lgpd?.motivoEncerramento ?? '',
    },
    ...(uso && { uso }),
});

class EmpresaController {
    static async obter(req, res, next) {
        try {
            const empresaId = req.empresaId;
            const [empresa, veiculos, usuarios, rotasMes] = await Promise.all([
                Empresa.findById(empresaId).lean(),
                Frota.countDocuments({ empresa: empresaId }),
                Usuario.countDocuments({ empresa: empresaId, escopo: 'EMPRESA', ativo: { $ne: false } }),
                Rota.countDocuments({ empresa: empresaId, createdAt: { $gte: inicioDoMes() } }),
            ]);
            if (!empresa) throw naoEncontrado('Empresa');
            res.status(200).json(formatar(empresa, { veiculos, usuarios, rotasMes }));
        } catch (error) {
            next(error);
        }
    }

    static async tarifasRegionais(req, res, next) {
        try {
            let uf = req.query.uf;
            if (!uf) {
                const emp = await Empresa.findById(req.empresaId).select('deposito.uf').lean();
                uf = emp?.deposito?.uf ?? 'RN';
            }
            res.status(200).json(await TarifasRegionaisService.obterSugestaoPorUf(uf));
        } catch (error) {
            next(error);
        }
    }

    static async atualizar(req, res, next) {
        try {
            const empresa = await Empresa.findById(req.empresaId);
            if (!empresa) throw naoEncontrado('Empresa');

            const { nomeFantasia, razaoSocial, cnpj, deposito, tema, tarifas, parametrosOperacao } = req.body ?? {};
            if (nomeFantasia?.trim()) empresa.nomeFantasia = nomeFantasia.trim();
            if (razaoSocial?.trim()) empresa.razaoSocial = razaoSocial.trim();
            if (cnpj !== undefined) empresa.cnpj = cnpj?.trim() || null;

            if (deposito && typeof deposito === 'object') {
                if (deposito.nome?.trim()) empresa.deposito.nome = deposito.nome.trim();
                if (deposito.uf !== undefined) {
                    const ufNorm = String(deposito.uf).trim().toUpperCase();
                    if (!UFS_BRASIL.includes(ufNorm)) throw httpError(400, 'UF do depósito inválida.');
                    empresa.deposito.uf = ufNorm;
                }
                if (deposito.urlMaps) {
                    const extraidas = extrairCoordenadas(deposito.urlMaps);
                    if (!extraidas) throw httpError(422, 'Não foi possível extrair coordenadas da URL do Maps informada para o depósito.');
                    empresa.deposito.latitude = extraidas.latitude;
                    empresa.deposito.longitude = extraidas.longitude;
                } else if (deposito.latitude !== undefined && deposito.longitude !== undefined) {
                    const lat = Number(deposito.latitude);
                    const lng = Number(deposito.longitude);
                    if (!coordenadaValida(lat, lng)) throw httpError(422, 'Coordenadas do depósito inválidas.');
                    empresa.deposito.latitude = lat;
                    empresa.deposito.longitude = lng;
                }
            }

            if (tema && typeof tema === 'object') {
                if (typeof tema.corPrimaria === 'string' && /^#[0-9a-fA-F]{6}$/.test(tema.corPrimaria)) {
                    empresa.tema.corPrimaria = tema.corPrimaria;
                }
                if (typeof tema.corSecundaria === 'string' && /^#[0-9a-fA-F]{6}$/.test(tema.corSecundaria)) {
                    empresa.tema.corSecundaria = tema.corSecundaria;
                }
                if (['claro', 'escuro'].includes(tema.modoPadrao)) {
                    empresa.tema.modoPadrao = tema.modoPadrao;
                }
            }

            if (tarifas && typeof tarifas === 'object') {
                const validarTarifa = (val, max, nome) => {
                    const n = Number(val);
                    if (Number.isNaN(n) || n < 0 || n > max) throw httpError(400, `${nome} inválido.`);
                    return n;
                };
                if (tarifas.combustivelPorLitro !== undefined) {
                    const v = validarTarifa(tarifas.combustivelPorLitro, 100, 'Preço de combustível');
                    empresa.tarifas.combustivelPorLitro = v;
                    if (tarifas.gasolinaPorLitro === undefined) empresa.tarifas.gasolinaPorLitro = v;
                }
                if (tarifas.gasolinaPorLitro !== undefined) {
                    const v = validarTarifa(tarifas.gasolinaPorLitro, 100, 'Preço da gasolina');
                    empresa.tarifas.gasolinaPorLitro = v;
                    empresa.tarifas.combustivelPorLitro = v;
                }
                if (tarifas.etanolPorLitro !== undefined) {
                    empresa.tarifas.etanolPorLitro = validarTarifa(tarifas.etanolPorLitro, 100, 'Preço do etanol');
                }
                if (tarifas.dieselPorLitro !== undefined) {
                    empresa.tarifas.dieselPorLitro = validarTarifa(tarifas.dieselPorLitro, 100, 'Preço do diesel');
                }
                if (tarifas.energiaKwh !== undefined) {
                    empresa.tarifas.energiaKwh = validarTarifa(tarifas.energiaKwh, 50, 'Tarifa de energia elétrica (kWh)');
                }
            }

            if (parametrosOperacao && typeof parametrosOperacao === 'object') {
                empresa.parametrosOperacao = empresa.parametrosOperacao ?? {};
                const parseOpcional = (val, max, nome) => {
                    if (val === null || val === '') return null;
                    const n = Number(val);
                    if (Number.isNaN(n) || n < 0 || n > max) throw httpError(400, `${nome} inválido.`);
                    return n;
                };
                if (parametrosOperacao.margemImprevistoPct !== undefined) {
                    empresa.parametrosOperacao.margemImprevistoPct = parseOpcional(parametrosOperacao.margemImprevistoPct, 50, 'Margem de imprevistos (%)');
                }
                if (parametrosOperacao.margemMinPorParada !== undefined) {
                    empresa.parametrosOperacao.margemMinPorParada = parseOpcional(parametrosOperacao.margemMinPorParada, 60, 'Margem por parada (min)');
                }
                if (parametrosOperacao.pesoCo2ReaisKg !== undefined) {
                    empresa.parametrosOperacao.pesoCo2ReaisKg = parseOpcional(parametrosOperacao.pesoCo2ReaisKg, 10, 'Peso ambiental (R$/kg CO2)');
                }
            }

            await empresa.save();
            await registrarAudit({ req, acao: 'ATUALIZAR_EMPRESA', recurso: 'Empresa', recursoId: empresa._id });
            res.status(200).json(formatar(empresa));
        } catch (error) {
            next(error);
        }
    }

    static async uploadLogo(req, res, next) {
        try {
            const tipo = req.params.tipo;
            if (!['dashboard', 'relatorio'].includes(tipo)) {
                throw httpError(400, 'Tipo de logo inválido. Use "dashboard" ou "relatorio".');
            }
            if (!req.file?.buffer) {
                throw httpError(400, 'Envie uma imagem PNG, JPEG ou WebP no campo "arquivo".');
            }

            const empresa = await Empresa.findById(req.empresaId);
            if (!empresa) throw naoEncontrado('Empresa');

            const categoria = tipo === 'dashboard' ? 'logo-dashboard' : 'logo-relatorio';
            const campo = tipo === 'dashboard' ? 'logoDashboardUrl' : 'logoRelatorioUrl';
            const antigaUrl = empresa.tema?.[campo] ?? null;

            const salva = await salvarImagemProcessada({
                buffer: req.file.buffer,
                categoria,
                donoId: empresa._id,
            });

            empresa.tema[campo] = salva.url;
            await empresa.save();
            if (antigaUrl) await removerArquivoPorUrl(antigaUrl);

            await registrarAudit({
                req,
                acao: 'ATUALIZAR_LOGO_EMPRESA',
                recurso: 'Empresa',
                recursoId: empresa._id,
                detalhes: { tipo, bytes: salva.bytes },
            });

            res.status(200).json(formatar(empresa));
        } catch (error) {
            next(error);
        }
    }

    static async removerLogo(req, res, next) {
        try {
            const tipo = req.params.tipo;
            if (!['dashboard', 'relatorio'].includes(tipo)) {
                throw httpError(400, 'Tipo de logo inválido. Use "dashboard" ou "relatorio".');
            }
            const empresa = await Empresa.findById(req.empresaId);
            if (!empresa) throw naoEncontrado('Empresa');

            const campo = tipo === 'dashboard' ? 'logoDashboardUrl' : 'logoRelatorioUrl';
            const antigaUrl = empresa.tema?.[campo] ?? null;
            empresa.tema[campo] = null;
            await empresa.save();
            if (antigaUrl) await removerArquivoPorUrl(antigaUrl);

            await registrarAudit({
                req,
                acao: 'ATUALIZAR_LOGO_EMPRESA',
                recurso: 'Empresa',
                recursoId: empresa._id,
                detalhes: { tipo, removida: true },
            });

            res.status(200).json(formatar(empresa));
        } catch (error) {
            next(error);
        }
    }

    static async exportarLgpd(req, res, next) {
        try {
            const pacote = await exportarDadosEmpresaLgpd(req.empresaId);
            await registrarAudit({
                req,
                acao: 'EXPORTAR_DADOS_LGPD',
                recurso: 'Empresa',
                recursoId: req.empresaId,
                detalhes: pacote.resumoQuantitativo,
            });
            const slug = String(pacote.empresa?.nomeFantasia ?? 'empresa').replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase();
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename="opten-fleet-lgpd-${slug}.json"`);
            res.status(200).send(JSON.stringify(pacote, null, 2));
        } catch (error) {
            next(error);
        }
    }

    static async solicitarEncerramento(req, res, next) {
        try {
            const resultado = await solicitarEncerramentoLgpd({
                empresaId: req.empresaId,
                motivo: req.body?.motivo ?? '',
            });
            await registrarAudit({
                req,
                acao: 'SOLICITAR_ENCERRAMENTO_LGPD',
                recurso: 'Empresa',
                recursoId: req.empresaId,
                detalhes: resultado,
            });
            res.status(200).json(resultado);
        } catch (error) {
            next(error);
        }
    }

    static async cancelarEncerramento(req, res, next) {
        try {
            const resultado = await cancelarEncerramentoLgpd(req.empresaId);
            await registrarAudit({
                req,
                acao: 'CANCELAR_ENCERRAMENTO_LGPD',
                recurso: 'Empresa',
                recursoId: req.empresaId,
            });
            res.status(200).json(resultado);
        } catch (error) {
            next(error);
        }
    }
}

export default EmpresaController;
