import Empresa from '../models/empresas.model.js';
import Frota from '../models/frota.model.js';
import Usuario from '../models/usuarios.model.js';
import Rota from '../models/rotas.model.js';
import { extrairCoordenadas, coordenadaValida } from '../utils/maps.js';
import { registrarAudit } from '../services/audit.service.js';
import { removerArquivoPorUrl, salvarImagemProcessada } from '../services/upload.service.js';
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
    deposito: e.deposito,
    tema: {
        corPrimaria: e.tema?.corPrimaria ?? '#10b981',
        corSecundaria: e.tema?.corSecundaria ?? '#059669',
        modoPadrao: e.tema?.modoPadrao ?? 'claro',
        logoDashboardUrl: e.tema?.logoDashboardUrl ?? null,
        logoRelatorioUrl: e.tema?.logoRelatorioUrl ?? null,
    },
    tarifas: {
        combustivelPorLitro: e.tarifas?.combustivelPorLitro ?? 6.19,
        energiaKwh: e.tarifas?.energiaKwh ?? 0.89,
        moeda: e.tarifas?.moeda ?? 'BRL',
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

    static async atualizar(req, res, next) {
        try {
            const empresa = await Empresa.findById(req.empresaId);
            if (!empresa) throw naoEncontrado('Empresa');

            const { nomeFantasia, razaoSocial, cnpj, deposito, tema, tarifas } = req.body ?? {};
            if (nomeFantasia?.trim()) empresa.nomeFantasia = nomeFantasia.trim();
            if (razaoSocial?.trim()) empresa.razaoSocial = razaoSocial.trim();
            if (cnpj !== undefined) empresa.cnpj = cnpj?.trim() || null;

            if (deposito && typeof deposito === 'object') {
                if (deposito.nome?.trim()) empresa.deposito.nome = deposito.nome.trim();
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
                if (tarifas.combustivelPorLitro !== undefined) {
                    const v = Number(tarifas.combustivelPorLitro);
                    if (Number.isNaN(v) || v < 0 || v > 100) throw httpError(400, 'Preço de combustível inválido.');
                    empresa.tarifas.combustivelPorLitro = v;
                }
                if (tarifas.energiaKwh !== undefined) {
                    const v = Number(tarifas.energiaKwh);
                    if (Number.isNaN(v) || v < 0 || v > 50) throw httpError(400, 'Tarifa de energia elétrica (kWh) inválida.');
                    empresa.tarifas.energiaKwh = v;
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
}

export default EmpresaController;
