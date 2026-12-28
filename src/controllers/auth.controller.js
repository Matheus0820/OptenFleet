import bcrypt from 'bcrypt';
import UsuarioRepository from '../repositories/usuarios.repository.js';
import Empresa, { LIMITES_POR_PLANO } from '../models/empresas.model.js';
import Usuario from '../models/usuarios.model.js';
import SessaoService, { REFRESH_COOKIE } from '../services/sessoes.service.js';
import ConfiguracaoService from '../services/configuracoes.service.js';
import { verificarTurnstile } from '../services/captcha.service.js';
import { obterDocumentosLegaisAtivos, registrarAceiteLegal } from '../services/legal.service.js';
import { registrarAudit } from '../services/audit.service.js';
import { removerArquivoPorUrl, salvarImagemProcessada } from '../services/upload.service.js';
import UsuarioService from '../services/usuarios.service.js';
import EmailService from '../services/email.service.js';
import SenhaTokenService, { obterBaseUrlPublica } from '../services/senha-token.service.js';
import { UsuarioDto } from '../dtos/usuarios.dto.js';
import { env } from '../config/env.js';
import { httpError } from '../utils/errors.js';

// Hash fictício para gastar o mesmo tempo quando o e-mail não existe (evita enumeração por timing).
const HASH_FALSO = bcrypt.hashSync('opten-fleet-timing', 10);

const formatarEmpresa = (e) => (e ? {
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
} : null);

class AuthController {
    static async login(req, res, next) {
        try {
            const { email, senha, captchaToken } = req.body ?? {};
            if (typeof email !== 'string' || typeof senha !== 'string' || !email.trim() || !senha) {
                throw httpError(400, 'Informe email e senha.');
            }

            const config = await ConfiguracaoService.obter();
            const usuario = await UsuarioRepository.findByEmailComSenha(email);

            // Modo manutenção bloqueia acessos não-admin.
            if (config.comercial.modoManutencao && usuario?.escopo !== 'OPTEN_ADMIN') {
                throw httpError(503, 'Plataforma em manutenção programada. Tente novamente em instantes.');
            }

            // CAPTCHA (Cloudflare Turnstile): sempre ou adaptativo após 2 falhas.
            const exigeCaptcha =
                config.seguranca.captchaModo === 'sempre' ||
                (config.seguranca.captchaModo === 'adaptativo' && (usuario?.tentativasFalhasLogin ?? 0) >= 2);
            await verificarTurnstile(captchaToken, req.ip, { obrigatorio: exigeCaptcha });

            // Lockout temporário após falhas consecutivas.
            if (usuario?.bloqueadoAte && usuario.bloqueadoAte > new Date()) {
                const minutos = Math.ceil((usuario.bloqueadoAte.getTime() - Date.now()) / 60_000);
                throw httpError(429, `Conta temporariamente bloqueada por tentativas inválidas. Tente novamente em ${minutos} min.`);
            }

            const senhaOk = await bcrypt.compare(senha, usuario?.senha ?? HASH_FALSO);
            if (!usuario || !senhaOk) {
                if (usuario) {
                    const tentativas = (usuario.tentativasFalhasLogin ?? 0) + 1;
                    const bloqueadoAte = tentativas >= config.seguranca.maxTentativasLogin
                        ? new Date(Date.now() + config.seguranca.lockoutMin * 60_000)
                        : null;
                    await Usuario.updateOne({ _id: usuario._id }, { $set: { tentativasFalhasLogin: tentativas, bloqueadoAte } });
                }
                throw httpError(401, 'Credenciais inválidas');
            }

            if (usuario.ativo === false) {
                throw httpError(403, 'Usuário desativado. Contate o administrador da sua empresa.');
            }

            if (usuario.tentativasFalhasLogin > 0 || usuario.bloqueadoAte) {
                await Usuario.updateOne({ _id: usuario._id }, { $set: { tentativasFalhasLogin: 0, bloqueadoAte: null } });
            }

            const empresa = usuario.empresa ? await Empresa.findById(usuario.empresa).lean() : null;
            const { accessToken, configuracaoSessao } = await SessaoService.criar({ usuario, req, res });

            await registrarAudit({
                req,
                empresaId: empresa?._id ?? null,
                ator: { id: usuario.id, nome: usuario.nome, escopo: usuario.escopo },
                acao: 'LOGIN',
                recurso: 'Sessao',
            });

            res.status(200).json({
                message: 'Login realizado com sucesso',
                token_user: accessToken,
                usuario: new UsuarioDto(usuario),
                empresa: formatarEmpresa(empresa),
                configuracaoSessao,
            });
        } catch (error) {
            next(error);
        }
    }

    static async refresh(req, res, next) {
        try {
            const rawToken = req.cookies?.[REFRESH_COOKIE];
            const r = await SessaoService.refresh(rawToken, req, res);
            res.status(200).json({
                token_user: r.accessToken,
                usuario: new UsuarioDto(r.usuario),
                empresa: formatarEmpresa(r.empresa),
                configuracaoSessao: r.configuracaoSessao,
                impersonando: Boolean(r.payload.impersonadoPor),
            });
        } catch (error) {
            next(error);
        }
    }

    static async logout(req, res, next) {
        try {
            const sid = req.usuario?.sid;
            const motivo = req.body?.motivo === 'INATIVIDADE' ? 'INATIVIDADE' : 'LOGOUT';
            await SessaoService.revogar(sid, res, motivo);
            await registrarAudit({ req, acao: motivo === 'INATIVIDADE' ? 'LOGOUT_INATIVIDADE' : 'LOGOUT', recurso: 'Sessao' });
            res.status(200).json({ message: 'Sessão encerrada com sucesso.' });
        } catch (error) {
            next(error);
        }
    }

    static async ping(req, res, next) {
        try {
            const info = await SessaoService.validarAtividade(req.usuario.sid, { forcarAtualizacao: true });
            const config = await ConfiguracaoService.obter();
            res.status(200).json({
                status: 'ativa',
                ultimaAtividadeEm: info?.ultimaAtividadeEm ?? new Date(),
                configuracaoSessao: {
                    timeoutInatividadeMin: config.seguranca.timeoutInatividadeMin,
                    avisoInatividadeSeg: config.seguranca.avisoInatividadeSeg,
                },
            });
        } catch (error) {
            next(error);
        }
    }

    static async me(req, res, next) {
        try {
            const [usuario, config] = await Promise.all([
                Usuario.findById(req.usuario.id),
                ConfiguracaoService.obter(),
            ]);
            if (!usuario || usuario.ativo === false) throw httpError(401, 'Usuário inválido ou inativo.');

            const empresaId = req.usuario.empresaId;
            const empresa = empresaId ? await Empresa.findById(empresaId).lean() : null;
            const dto = new UsuarioDto(usuario);
            // Em modo Acesso Assistido (impersonation), mantém escopo/empresa da sessão ativa.
            if (req.usuario.impersonadoPor && empresaId) {
                dto.escopo = 'EMPRESA';
                dto.empresaId = empresaId;
                dto.perfil = 'ADMIN_EMPRESA';
                dto.nivelAcesso = 'Gestor';
                dto.permissoes = req.usuario.permissoes;
            }

            res.status(200).json({
                usuario: dto,
                empresa: formatarEmpresa(empresa),
                impersonando: Boolean(req.usuario.impersonadoPor),
                configuracaoSessao: {
                    timeoutInatividadeMin: config.seguranca.timeoutInatividadeMin,
                    avisoInatividadeSeg: config.seguranca.avisoInatividadeSeg,
                },
            });
        } catch (error) {
            next(error);
        }
    }

    static async onboardingEmpresa(req, res, next) {
        try {
            const {
                nomeFantasia, razaoSocial, cnpj,
                nomeAdmin, email, senha, aceiteTermos, captchaToken,
            } = req.body ?? {};

            const config = await ConfiguracaoService.obter();
            if (config.comercial.modoManutencao || !config.comercial.novosCadastrosAbertos) {
                throw httpError(503, 'Novos cadastros de empresa estão temporariamente pausados.');
            }
            if (!aceiteTermos) {
                throw httpError(400, 'É obrigatório aceitar os Termos de Uso e a Política de Privacidade.');
            }
            if (!nomeFantasia?.trim() || !nomeAdmin?.trim() || !email?.trim() || !senha) {
                throw httpError(400, 'Informe nome da empresa, nome do administrador, e-mail e senha.');
            }
            if (String(senha).length < 8 || !/\d/.test(String(senha))) {
                throw httpError(400, 'A senha deve ter no mínimo 8 caracteres e conter pelo menos um número.');
            }

            await verificarTurnstile(captchaToken, req.ip, { obrigatorio: config.seguranca.captchaModo !== 'desativado' });

            const emailNorm = String(email).trim().toLowerCase();
            if (await UsuarioRepository.findByEmail(emailNorm)) {
                throw httpError(409, 'Já existe uma conta cadastrada com este e-mail.');
            }

            const trialAte = new Date(Date.now() + config.comercial.diasTrialPadrao * 24 * 60 * 60 * 1000);
            const empresa = await Empresa.create({
                nomeFantasia: nomeFantasia.trim(),
                razaoSocial: (razaoSocial || nomeFantasia).trim(),
                cnpj: cnpj?.trim() || null,
                status: 'TRIAL',
                plano: 'Starter',
                limites: { ...LIMITES_POR_PLANO.Starter },
                trialAte,
                deposito: {
                    nome: `Depósito ${nomeFantasia.trim()}`,
                    latitude: env.deposito.lat,
                    longitude: env.deposito.lng,
                },
            });

            const usuario = await UsuarioRepository.create({
                nome: nomeAdmin.trim(),
                email: emailNorm,
                escopo: 'EMPRESA',
                empresa: empresa._id,
                nivelAcesso: 'Gestor',
                perfil: 'ADMIN_EMPRESA',
                permissoes: [],
                ativo: true,
                senha: await bcrypt.hash(senha, env.bcryptRounds),
            });

            await registrarAceiteLegal({ usuarioId: usuario._id, empresaId: empresa._id, req });
            const { accessToken, configuracaoSessao } = await SessaoService.criar({ usuario, req, res });

            await registrarAudit({
                req,
                empresaId: empresa._id,
                ator: { id: usuario.id, nome: usuario.nome, escopo: 'EMPRESA' },
                acao: 'ONBOARDING_EMPRESA',
                recurso: 'Empresa',
                recursoId: empresa._id,
                detalhes: { plano: empresa.plano, status: empresa.status },
            });

            EmailService.enviarBoasVindasEmpresa({
                nome: usuario.nome,
                email: usuario.email,
                empresaNome: empresa.nomeFantasia,
                plano: empresa.plano,
                linkLogin: `${obterBaseUrlPublica(req)}/login`,
                empresaId: empresa._id,
            });

            res.status(201).json({
                message: 'Empresa cadastrada com sucesso!',
                token_user: accessToken,
                usuario: new UsuarioDto(usuario),
                empresa: formatarEmpresa(empresa),
                configuracaoSessao,
            });
        } catch (error) {
            next(error);
        }
    }

    static async aceitarConvite(req, res, next) {
        try {
            const { token, senha, aceiteTermos, captchaToken } = req.body ?? {};
            if (!token || !senha || String(senha).length < 6 || !/\d/.test(String(senha))) {
                throw httpError(400, 'Informe o token do convite e uma senha válida (mín. 6 caracteres com número).');
            }
            const config = await ConfiguracaoService.obter();
            await verificarTurnstile(captchaToken, req.ip, { obrigatorio: config.seguranca.captchaModo !== 'desativado' });

            const usuario = await UsuarioService.aceitarConvite({ token, senha, aceiteTermos, req });
            res.status(201).json({ message: 'Convite aceito! Faça login para continuar.', usuario });
        } catch (error) {
            next(error);
        }
    }

    static async documentosLegais(req, res, next) {
        try {
            const [docs, config] = await Promise.all([
                obterDocumentosLegaisAtivos(),
                ConfiguracaoService.obter(),
            ]);
            res.status(200).json({
                ...docs,
                turnstileSiteKey: env.turnstileSiteKey || null,
                captchaModo: config.seguranca.captchaModo,
                captchaAtivo: Boolean(env.turnstileSiteKey && env.turnstileSecret && config.seguranca.captchaModo !== 'desativado'),
                novosCadastrosAbertos: config.comercial.novosCadastrosAbertos,
                diasTrialPadrao: config.comercial.diasTrialPadrao,
            });
        } catch (error) {
            next(error);
        }
    }

    static async atualizarPerfil(req, res, next) {
        try {
            const usuario = await Usuario.findById(req.usuario.id);
            if (!usuario || usuario.ativo === false) throw httpError(401, 'Usuário inválido ou inativo.');

            const nome = String(req.body?.nome ?? '').trim();
            if (nome.length < 2) throw httpError(400, 'O nome deve ter no mínimo 2 caracteres.');

            usuario.nome = nome;
            await usuario.save();
            res.status(200).json({ usuario: new UsuarioDto(usuario) });
        } catch (error) {
            next(error);
        }
    }

    static async uploadAvatar(req, res, next) {
        try {
            if (!req.file?.buffer) {
                throw httpError(400, 'Envie uma imagem PNG, JPEG ou WebP no campo "arquivo".');
            }
            const usuario = await Usuario.findById(req.usuario.id);
            if (!usuario || usuario.ativo === false) throw httpError(401, 'Usuário inválido ou inativo.');

            const antigo = usuario.avatarUrl ?? null;
            const salvo = await salvarImagemProcessada({
                buffer: req.file.buffer,
                categoria: 'avatar',
                donoId: usuario._id,
            });
            usuario.avatarUrl = salvo.url;
            await usuario.save();
            if (antigo) await removerArquivoPorUrl(antigo);

            res.status(200).json({ usuario: new UsuarioDto(usuario) });
        } catch (error) {
            next(error);
        }
    }

    static async removerAvatar(req, res, next) {
        try {
            const usuario = await Usuario.findById(req.usuario.id);
            if (!usuario || usuario.ativo === false) throw httpError(401, 'Usuário inválido ou inativo.');

            const antigo = usuario.avatarUrl ?? null;
            usuario.avatarUrl = null;
            await usuario.save();
            if (antigo) await removerArquivoPorUrl(antigo);

            res.status(200).json({ usuario: new UsuarioDto(usuario) });
        } catch (error) {
            next(error);
        }
    }
    static async esqueciSenha(req, res, next) {
        try {
            const emailNorm = String(req.body?.email || '').trim().toLowerCase();
            if (!emailNorm || !emailNorm.includes('@')) {
                throw httpError(400, 'Informe um e-mail válido.');
            }

            const usuario = await UsuarioRepository.findByEmail(emailNorm);
            if (usuario && usuario.ativo !== false) {
                const { token, expiraMinutos } = await SenhaTokenService.gerarToken({
                    usuarioId: usuario._id,
                    tipo: 'REDEFINIR',
                    ip: req.ip,
                });
                const link = `${obterBaseUrlPublica(req)}/redefinir-senha/${token}`;
                await EmailService.enviarRedefinicaoSenha({
                    nome: usuario.nome,
                    email: usuario.email,
                    link,
                    expiraMinutos,
                    empresaId: usuario.empresa ?? null,
                });
                await registrarAudit({
                    req,
                    empresaId: usuario.empresa ?? null,
                    ator: { id: usuario.id, nome: usuario.nome, escopo: usuario.escopo },
                    acao: 'SOLICITAR_REDEFINICAO_SENHA',
                    recurso: 'Usuario',
                    recursoId: usuario._id,
                });
            }

            // Resposta genérica anti-enumeração de contas
            res.status(200).json({
                message: 'Se o e-mail informado estiver cadastrado, enviaremos um link para redefinir sua senha em instantes.',
            });
        } catch (error) {
            next(error);
        }
    }

    static async validarTokenSenha(req, res, next) {
        try {
            const info = await SenhaTokenService.validarToken(req.params.token);
            res.status(200).json(info);
        } catch (error) {
            next(error);
        }
    }

    static async definirSenha(req, res, next) {
        try {
            const { token, senha } = req.body ?? {};
            const resultado = await SenhaTokenService.consumirEDefinirSenha({
                tokenBruto: token,
                novaSenha: senha,
                ip: req.ip,
            });
            await registrarAudit({
                req,
                empresaId: resultado.empresaId,
                acao: resultado.tipo === 'DEFINIR' ? 'DEFINIR_SENHA_INICIAL' : 'REDEFINIR_SENHA',
                recurso: 'Usuario',
                recursoId: resultado.usuarioId,
            });
            res.status(200).json({ message: resultado.message });
        } catch (error) {
            next(error);
        }
    }
}

export default AuthController;
