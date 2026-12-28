import crypto from 'crypto';
import bcrypt from 'bcrypt';
import Empresa, { LIMITES_POR_PLANO, PLANOS_EMPRESA, STATUS_EMPRESA } from '../models/empresas.model.js';
import Usuario from '../models/usuarios.model.js';
import Frota from '../models/frota.model.js';
import Rota from '../models/rotas.model.js';
import ChamadoSuporte, { STATUS_CHAMADO } from '../models/chamados.model.js';
import AuditLog from '../models/audit.model.js';
import ConfiguracaoService from '../services/configuracoes.service.js';
import SessaoService from '../services/sessoes.service.js';
import AdminFaturamentoService from '../services/admin-faturamento.service.js';
import EmailService from '../services/email.service.js';
import SenhaTokenService, { obterBaseUrlPublica } from '../services/senha-token.service.js';
import { registrarAudit } from '../services/audit.service.js';
import { UsuarioDto } from '../dtos/usuarios.dto.js';
import { env } from '../config/env.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

const inicioDoMes = () => {
    const d = new Date();
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
};

class AdminController {
    static async resumo(req, res, next) {
        try {
            const [empresas, ativas, trial, suspensas, usuarios, frota, rotasMes, chamadosAbertos, config] = await Promise.all([
                Empresa.countDocuments(),
                Empresa.countDocuments({ status: 'ATIVA' }),
                Empresa.countDocuments({ status: 'TRIAL' }),
                Empresa.countDocuments({ status: 'SUSPENSA' }),
                Usuario.countDocuments({ escopo: 'EMPRESA' }),
                Frota.countDocuments(),
                Rota.countDocuments({ createdAt: { $gte: inicioDoMes() } }),
                ChamadoSuporte.countDocuments({ status: { $ne: 'RESOLVIDO' } }),
                ConfiguracaoService.obter(),
            ]);

            res.status(200).json({
                empresas: { total: empresas, ativas, trial, suspensas },
                usuarios,
                frota,
                rotasMes,
                chamadosAbertos,
                timeoutInatividadeMin: config.seguranca.timeoutInatividadeMin,
                modoManutencao: config.comercial.modoManutencao,
            });
        } catch (error) {
            next(error);
        }
    }

    static async listarEmpresas(req, res, next) {
        try {
            const empresas = await Empresa.find().sort({ createdAt: -1 }).lean();
            const mes = inicioDoMes();
            const detalhadas = await Promise.all(empresas.map(async (e) => {
                const [usuarios, veiculos, rotasMes] = await Promise.all([
                    Usuario.countDocuments({ empresa: e._id, escopo: 'EMPRESA', ativo: { $ne: false } }),
                    Frota.countDocuments({ empresa: e._id }),
                    Rota.countDocuments({ empresa: e._id, createdAt: { $gte: mes } }),
                ]);
                return {
                    id: String(e._id),
                    razaoSocial: e.razaoSocial,
                    nomeFantasia: e.nomeFantasia,
                    cnpj: e.cnpj,
                    status: e.status,
                    plano: e.plano,
                    limites: e.limites,
                    trialAte: e.trialAte,
                    deposito: e.deposito,
                    tema: e.tema,
                    uso: { usuarios, veiculos, rotasMes },
                    createdAt: e.createdAt,
                };
            }));
            res.status(200).json(detalhadas);
        } catch (error) {
            next(error);
        }
    }

    static async criarEmpresa(req, res, next) {
        try {
            const {
                nomeFantasia, razaoSocial, cnpj,
                plano = 'Starter', status = 'ATIVA',
                limites,
                adminNome, adminEmail, adminSenha, adminEnviarEmail,
            } = req.body ?? {};

            if (!nomeFantasia?.trim()) throw httpError(400, 'Informe o nome fantasia da empresa.');
            if (!PLANOS_EMPRESA.includes(plano)) throw httpError(400, 'Plano inválido.');
            if (!STATUS_EMPRESA.includes(status)) throw httpError(400, 'Status inválido.');

            const limitesFinais = {
                ...LIMITES_POR_PLANO[plano],
                ...(limites && {
                    ...(limites.maxVeiculos && { maxVeiculos: Number(limites.maxVeiculos) }),
                    ...(limites.maxUsuarios && { maxUsuarios: Number(limites.maxUsuarios) }),
                    ...(limites.maxRotasMes && { maxRotasMes: Number(limites.maxRotasMes) }),
                }),
            };

            const config = await ConfiguracaoService.obter();
            const trialAte = status === 'TRIAL'
                ? new Date(Date.now() + config.comercial.diasTrialPadrao * 24 * 60 * 60 * 1000)
                : null;

            const empresa = await Empresa.create({
                nomeFantasia: nomeFantasia.trim(),
                razaoSocial: (razaoSocial || nomeFantasia).trim(),
                cnpj: cnpj?.trim() || null,
                plano,
                status,
                limites: limitesFinais,
                trialAte,
                deposito: {
                    nome: `Depósito ${nomeFantasia.trim()}`,
                    latitude: env.deposito.lat,
                    longitude: env.deposito.lng,
                },
            });

            let adminCriado = null;
            if (adminEmail?.trim() && (adminSenha || adminEnviarEmail)) {
                const usarLinkEmail = Boolean(adminEnviarEmail) || !adminSenha;
                if (!usarLinkEmail && String(adminSenha).length < 6) {
                    throw httpError(400, 'A senha do administrador deve ter ao menos 6 caracteres.');
                }
                const senhaFinal = usarLinkEmail ? crypto.randomBytes(32).toString('hex') : String(adminSenha);
                const u = await Usuario.create({
                    nome: (adminNome || `Admin ${nomeFantasia}`).trim(),
                    email: adminEmail.trim().toLowerCase(),
                    escopo: 'EMPRESA',
                    empresa: empresa._id,
                    nivelAcesso: 'Gestor',
                    perfil: 'ADMIN_EMPRESA',
                    permissoes: [],
                    ativo: true,
                    senha: await bcrypt.hash(senhaFinal, env.bcryptRounds),
                });
                adminCriado = new UsuarioDto(u);

                if (usarLinkEmail) {
                    const tok = await SenhaTokenService.gerarToken({
                        usuarioId: u._id,
                        tipo: 'DEFINIR',
                        criadoPorId: req.usuario?.id ?? null,
                        ip: req.ip,
                    });
                    EmailService.enviarDefinicaoSenha({
                        nome: u.nome,
                        email: u.email,
                        empresaNome: empresa.nomeFantasia,
                        link: `${obterBaseUrlPublica(req)}/definir-senha/${tok.token}`,
                        expiraHoras: tok.expiraHoras,
                        empresaId: empresa._id,
                    });
                } else {
                    EmailService.enviarBoasVindasEmpresa({
                        nome: u.nome,
                        email: u.email,
                        empresaNome: empresa.nomeFantasia,
                        plano: empresa.plano,
                        linkLogin: `${obterBaseUrlPublica(req)}/login`,
                        empresaId: empresa._id,
                    });
                }
            }

            await registrarAudit({
                req,
                empresaId: empresa._id,
                acao: 'ADMIN_CRIAR_EMPRESA',
                recurso: 'Empresa',
                recursoId: empresa._id,
                detalhes: { nomeFantasia: empresa.nomeFantasia, plano, status },
            });

            res.status(201).json({
                id: String(empresa._id),
                nomeFantasia: empresa.nomeFantasia,
                razaoSocial: empresa.razaoSocial,
                cnpj: empresa.cnpj,
                plano: empresa.plano,
                status: empresa.status,
                limites: empresa.limites,
                admin: adminCriado,
            });
        } catch (error) {
            next(error);
        }
    }

    static async atualizarEmpresa(req, res, next) {
        try {
            const empresa = await Empresa.findById(req.params.id);
            if (!empresa) throw naoEncontrado('Empresa');

            const { nomeFantasia, razaoSocial, cnpj, status, plano, limites, aplicarLimitesDoPlano } = req.body ?? {};
            if (nomeFantasia?.trim()) empresa.nomeFantasia = nomeFantasia.trim();
            if (razaoSocial?.trim()) empresa.razaoSocial = razaoSocial.trim();
            if (cnpj !== undefined) empresa.cnpj = cnpj?.trim() || null;

            if (status !== undefined) {
                if (!STATUS_EMPRESA.includes(status)) throw httpError(400, 'Status inválido.');
                empresa.status = status;
            }
            if (plano !== undefined) {
                if (!PLANOS_EMPRESA.includes(plano)) throw httpError(400, 'Plano inválido.');
                empresa.plano = plano;
                if (aplicarLimitesDoPlano !== false && !limites) {
                    empresa.limites = { ...LIMITES_POR_PLANO[plano] };
                }
            }
            if (limites && typeof limites === 'object') {
                if (limites.maxVeiculos) empresa.limites.maxVeiculos = Number(limites.maxVeiculos);
                if (limites.maxUsuarios) empresa.limites.maxUsuarios = Number(limites.maxUsuarios);
                if (limites.maxRotasMes) empresa.limites.maxRotasMes = Number(limites.maxRotasMes);
            }

            await empresa.save();
            await registrarAudit({
                req,
                empresaId: empresa._id,
                acao: 'ADMIN_ATUALIZAR_EMPRESA',
                recurso: 'Empresa',
                recursoId: empresa._id,
                detalhes: { status: empresa.status, plano: empresa.plano, limites: empresa.limites },
            });

            res.status(200).json({
                id: String(empresa._id),
                nomeFantasia: empresa.nomeFantasia,
                razaoSocial: empresa.razaoSocial,
                cnpj: empresa.cnpj,
                status: empresa.status,
                plano: empresa.plano,
                limites: empresa.limites,
            });
        } catch (error) {
            next(error);
        }
    }

    // Acesso Assistido (Impersonation auditado): equipe Opten entra no contexto de uma empresa para suporte.
    static async acessoAssistido(req, res, next) {
        try {
            const empresa = await Empresa.findById(req.params.id).lean();
            if (!empresa) throw naoEncontrado('Empresa');

            const admin = await Usuario.findById(req.usuario.id);
            if (!admin) throw naoEncontrado('Usuário');

            const motivo = String(req.body?.motivo || 'Suporte técnico solicitado').trim().slice(0, 200);
            const { accessToken, configuracaoSessao } = await SessaoService.criar({
                usuario: admin,
                req,
                res,
                impersonadoPor: admin._id,
                empresaOverride: String(empresa._id),
            });

            await registrarAudit({
                req,
                empresaId: empresa._id,
                acao: 'ACESSO_ASSISTIDO_INICIADO',
                recurso: 'Empresa',
                recursoId: empresa._id,
                detalhes: { motivo },
            });

            const dto = new UsuarioDto(admin);
            dto.escopo = 'EMPRESA';
            dto.empresaId = String(empresa._id);
            dto.perfil = 'ADMIN_EMPRESA';
            dto.nivelAcesso = 'Gestor';

            res.status(200).json({
                message: `Acesso assistido iniciado em ${empresa.nomeFantasia}.`,
                token_user: accessToken,
                usuario: dto,
                empresa: {
                    id: String(empresa._id),
                    razaoSocial: empresa.razaoSocial,
                    nomeFantasia: empresa.nomeFantasia,
                    status: empresa.status,
                    plano: empresa.plano,
                    limites: empresa.limites,
                    deposito: empresa.deposito,
                    tema: empresa.tema,
                    tarifas: empresa.tarifas,
                },
                impersonando: true,
                configuracaoSessao,
            });
        } catch (error) {
            next(error);
        }
    }

    static async encerrarAcessoAssistido(req, res, next) {
        try {
            const admin = await Usuario.findById(req.usuario.impersonadoPor ?? req.usuario.id);
            if (!admin || admin.escopo !== 'OPTEN_ADMIN') {
                throw httpError(403, 'Sessão não pertence a um administrador da Opten Solution.');
            }
            await SessaoService.revogar(req.usuario.sid, res, 'FIM_ACESSO_ASSISTIDO');
            const { accessToken, configuracaoSessao } = await SessaoService.criar({ usuario: admin, req, res });

            await registrarAudit({
                req,
                empresaId: req.usuario.empresaId ?? null,
                ator: { id: admin.id, nome: admin.nome, escopo: 'OPTEN_ADMIN' },
                acao: 'ACESSO_ASSISTIDO_ENCERRADO',
                recurso: 'Empresa',
                recursoId: req.usuario.empresaId ?? null,
            });

            res.status(200).json({
                token_user: accessToken,
                usuario: new UsuarioDto(admin),
                empresa: null,
                impersonando: false,
                configuracaoSessao,
            });
        } catch (error) {
            next(error);
        }
    }

    static async obterConfiguracoes(req, res, next) {
        try {
            res.status(200).json(await ConfiguracaoService.obter());
        } catch (error) {
            next(error);
        }
    }

    static async atualizarConfiguracoes(req, res, next) {
        try {
            const atualizada = await ConfiguracaoService.atualizar(req.body ?? {}, req.usuario);
            await registrarAudit({
                req,
                acao: 'ATUALIZAR_CONFIGURACOES_GLOBAIS',
                recurso: 'ConfiguracaoSistema',
                detalhes: req.body ?? {},
            });
            res.status(200).json(atualizada);
        } catch (error) {
            next(error);
        }
    }

    static async listarChamados(req, res, next) {
        try {
            const filtro = req.query.status ? { status: req.query.status } : {};
            const chamados = await ChamadoSuporte.find(filtro)
                .populate('empresa', 'nomeFantasia plano status')
                .sort({ updatedAt: -1 })
                .lean();
            res.status(200).json(chamados.map((c) => ({
                id: String(c._id),
                empresaId: c.empresa ? String(c.empresa._id) : null,
                empresaNome: c.empresa?.nomeFantasia ?? '—',
                empresaPlano: c.empresa?.plano ?? '—',
                titulo: c.titulo,
                categoria: c.categoria,
                prioridade: c.prioridade,
                status: c.status,
                abertoPorNome: c.abertoPorNome,
                mensagens: c.mensagens || [],
                createdAt: c.createdAt,
                updatedAt: c.updatedAt,
            })));
        } catch (error) {
            next(error);
        }
    }

    static async atualizarChamado(req, res, next) {
        try {
            const { status } = req.body ?? {};
            if (!STATUS_CHAMADO.includes(status)) throw httpError(400, 'Status de chamado inválido.');
            const chamado = await ChamadoSuporte.findByIdAndUpdate(req.params.id, { status }, { new: true });
            if (!chamado) throw naoEncontrado('Chamado');
            await registrarAudit({ req, empresaId: chamado.empresa, acao: 'ADMIN_ATUALIZAR_CHAMADO', recurso: 'ChamadoSuporte', recursoId: chamado._id, detalhes: { status } });
            res.status(200).json({ id: String(chamado._id), status: chamado.status });
        } catch (error) {
            next(error);
        }
    }

    static async responderChamado(req, res, next) {
        try {
            const { texto, interna = false, status } = req.body ?? {};
            if (!texto?.trim()) throw httpError(400, 'Informe o texto da resposta.');
            const chamado = await ChamadoSuporte.findById(req.params.id);
            if (!chamado) throw naoEncontrado('Chamado');

            chamado.mensagens.push({
                autor: req.usuario.id,
                autorNome: req.usuario.nome,
                escopoAutor: 'OPTEN_ADMIN',
                texto: texto.trim(),
                interna: Boolean(interna),
            });
            if (status && STATUS_CHAMADO.includes(status)) {
                chamado.status = status;
            } else if (!interna && chamado.status === 'ABERTO') {
                chamado.status = 'EM_ATENDIMENTO';
            }
            await chamado.save();
            if (!interna && chamado.empresa) {
                const adminEmp = await Usuario.findOne({ empresa: chamado.empresa, escopo: 'EMPRESA', ativo: { $ne: false } })
                    .sort({ perfil: 1 })
                    .select('email')
                    .lean();
                if (adminEmp?.email) {
                    EmailService.enviarAvisoChamado({
                        email: adminEmp.email,
                        titulo: chamado.titulo,
                        protocolo: chamado.protocolo || String(chamado._id).slice(-6).toUpperCase(),
                        status: chamado.status,
                        mensagem: texto.trim().slice(0, 220),
                        linkSuporte: `${obterBaseUrlPublica(req)}/suporte`,
                        empresaId: chamado.empresa,
                    });
                }
            }
            res.status(200).json({ id: String(chamado._id), status: chamado.status, mensagens: chamado.mensagens });
        } catch (error) {
            next(error);
        }
    }

    static async listarAuditoria(req, res, next) {
        try {
            const limite = Math.min(200, Math.max(10, Number(req.query.limite) || 100));
            const filtro = {};

            const q = String(req.query.q ?? '').trim();
            const acao = String(req.query.acao ?? '').trim();
            const recurso = String(req.query.recurso ?? '').trim();
            const escopo = String(req.query.escopo ?? '').trim();
            const impersonando = String(req.query.impersonando ?? '').trim();
            const de = String(req.query.de ?? '').trim();
            const ate = String(req.query.ate ?? '').trim();

            const condicoesAnd = [];
            if (acao) filtro.acao = acao;
            if (recurso) filtro.recurso = recurso;
            if (['EMPRESA', 'OPTEN_ADMIN', 'SISTEMA'].includes(escopo)) filtro.escopoAtor = escopo;
            if (impersonando === 'true') {
                condicoesAnd.push({ $or: [{ impersonando: true }, { acao: /^ACESSO_ASSISTIDO_/ }] });
            }

            if (de || ate) {
                filtro.createdAt = {};
                if (de) {
                    const dataDe = new Date(`${de}T00:00:00.000Z`);
                    if (!Number.isNaN(dataDe.getTime())) filtro.createdAt.$gte = dataDe;
                }
                if (ate) {
                    const dataAte = new Date(`${ate}T23:59:59.999Z`);
                    if (!Number.isNaN(dataAte.getTime())) filtro.createdAt.$lte = dataAte;
                }
                if (!Object.keys(filtro.createdAt).length) delete filtro.createdAt;
            }

            if (q) {
                const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const rx = new RegExp(escaped, 'i');
                const empresasMatch = await Empresa.find({ nomeFantasia: rx }).select('_id').lean();
                const empIds = empresasMatch.map((e) => e._id);
                condicoesAnd.push({
                    $or: [
                        { acao: rx },
                        { recurso: rx },
                        { atorNome: rx },
                        { recursoId: rx },
                        { ip: rx },
                        ...(empIds.length ? [{ empresa: { $in: empIds } }] : []),
                    ],
                });
            }

            if (condicoesAnd.length) filtro.$and = condicoesAnd;

            const [logs, total, acoesDisponiveis, recursosDisponiveis] = await Promise.all([
                AuditLog.find(filtro)
                    .populate('empresa', 'nomeFantasia')
                    .populate('ator', 'nome email')
                    .sort({ createdAt: -1 })
                    .limit(limite)
                    .lean(),
                AuditLog.countDocuments(filtro),
                AuditLog.distinct('acao'),
                AuditLog.distinct('recurso'),
            ]);

            res.status(200).json({
                total,
                acoesDisponiveis: acoesDisponiveis.sort(),
                recursosDisponiveis: recursosDisponiveis.sort(),
                itens: logs.map((l) => ({
                    id: String(l._id),
                    empresaId: l.empresa ? String(l.empresa._id) : null,
                    empresaNome: l.empresa?.nomeFantasia ?? 'Opten Solution',
                    atorId: l.ator ? String(l.ator._id) : null,
                    atorNome: l.atorNome || l.ator?.nome || 'Sistema',
                    atorEmail: l.ator?.email ?? null,
                    escopoAtor: l.escopoAtor,
                    acao: l.acao,
                    recurso: l.recurso,
                    recursoId: l.recursoId,
                    impersonando: Boolean(l.impersonando),
                    ip: l.ip || '',
                    userAgent: l.userAgent || '',
                    detalhes: l.detalhes ?? {},
                    createdAt: l.createdAt,
                })),
            });
        } catch (error) {
            next(error);
        }
    }

    static async faturamento(req, res, next) {
        try {
            res.status(200).json(await AdminFaturamentoService.obterRelatorio(req.query.mes));
        } catch (error) {
            next(error);
        }
    }

    static async faturamentoPdf(req, res, next) {
        try {
            const baseUrl = `${req.protocol}://${req.get('host')}`;
            const { pdfBuffer, nomeArquivo, relatorio, codigo } = await AdminFaturamentoService.gerarPdf(
                req.query.mes,
                req.usuario,
                baseUrl,
            );
            await registrarAudit({
                req,
                acao: 'ADMIN_EXPORTAR_FATURAMENTO_PDF',
                recurso: 'Faturamento',
                detalhes: { mes: relatorio.mes, faturamentoMesReais: relatorio.kpis.faturamentoMesReais, codigo },
            });
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="${nomeArquivo}"`);
            res.status(200).send(pdfBuffer);
        } catch (error) {
            next(error);
        }
    }

    static async faturamentoPlanilha(req, res, next) {
        try {
            const { xlsxBuffer, nomeArquivo, relatorio } = await AdminFaturamentoService.gerarPlanilha(req.query.mes, req.usuario?.nome);
            await registrarAudit({
                req,
                acao: 'ADMIN_EXPORTAR_FATURAMENTO_XLSX',
                recurso: 'Faturamento',
                detalhes: { mes: relatorio.mes, faturamentoMesReais: relatorio.kpis.faturamentoMesReais },
            });
            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename="${nomeArquivo}"`);
            res.status(200).send(xlsxBuffer);
        } catch (error) {
            next(error);
        }
    }

    static async emailStatus(req, res, next) {
        try {
            const [status, logs] = await Promise.all([
                Promise.resolve(EmailService.statusSmtp()),
                EmailService.listarLogs(req.query.limite ?? 30),
            ]);
            res.status(200).json({ status, logs });
        } catch (error) {
            next(error);
        }
    }

    static async emailTestar(req, res, next) {
        try {
            const para = String(req.body?.para || req.usuario?.email || '').trim().toLowerCase();
            if (!para || !para.includes('@')) {
                throw httpError(400, 'Informe um e-mail de destino válido para o teste.');
            }
            const resultado = await EmailService.enviarTeste({
                para,
                solicitadoPor: req.usuario?.nome ?? 'Admin Opten Solution',
            });
            await registrarAudit({
                req,
                acao: 'ADMIN_TESTAR_SMTP',
                recurso: 'Email',
                detalhes: { para, status: resultado.status },
            });
            if (!resultado.ok) {
                throw httpError(502, `Falha ao enviar e-mail de teste: ${resultado.erro}`);
            }
            res.status(200).json({
                message: resultado.status === 'SIMULADO'
                    ? `E-mail de teste registrado em Modo Simulado para ${para}. Configure SMTP_USER e SMTP_PASS no .env para disparo real via Gmail.`
                    : `E-mail de teste enviado com sucesso para ${para}!`,
                ...resultado,
            });
        } catch (error) {
            next(error);
        }
    }
}

export default AdminController;
