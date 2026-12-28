import nodemailer from 'nodemailer';
import mongoose from 'mongoose';
import EmailLog from '../models/email-log.model.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

let transportCache = null;
let transportChave = '';

function escaparHtml(str = '') {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function obterTransporter() {
    const cfg = env.smtp;
    if (!cfg.configurado) return null;
    const chave = `${cfg.host}:${cfg.port}:${cfg.secure}:${cfg.user}:${cfg.pass.length}`;
    if (transportCache && transportChave === chave) return transportCache;

    transportCache = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        auth: { user: cfg.user, pass: cfg.pass },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
    });
    transportChave = chave;
    return transportCache;
}

/**
 * Layout HTML editorial responsivo (compatível com Gmail, Outlook e Apple Mail).
 */
export function montarLayoutEmail({ titulo, preheader, saudacao, paragrafos = [], destaque = null, ctaTexto = '', ctaLink = '', notaRodape = '' }) {
    const blocosParagrafos = paragrafos
        .map((p) => `<p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">${p}</p>`)
        .join('');

    const blocoDestaque = destaque
        ? `<div style="margin:18px 0;padding:14px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-left:3px solid #047857;border-radius:8px;font-size:13px;line-height:1.55;color:#0f172a;">${destaque}</div>`
        : '';

    const blocoCta = ctaTexto && ctaLink
        ? `
          <div style="margin:24px 0 18px;">
            <a href="${escaparHtml(ctaLink)}" target="_blank" rel="noopener noreferrer"
               style="display:inline-block;padding:12px 24px;background:#047857;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;border-radius:10px;">
              ${escaparHtml(ctaTexto)}
            </a>
          </div>
          <p style="margin:0 0 14px;font-size:11px;line-height:1.5;color:#64748b;word-break:break-all;">
            Se o botão não funcionar, copie e cole este link no navegador:<br />
            <a href="${escaparHtml(ctaLink)}" style="color:#047857;text-decoration:underline;">${escaparHtml(ctaLink)}</a>
          </p>`
        : '';

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escaparHtml(preheader || titulo)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f1f5f9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr><td style="height:4px;background:#047857;font-size:0;line-height:0;">&nbsp;</td></tr>
          <tr>
            <td style="padding:26px 32px 18px;border-bottom:1px solid #e2e8f0;">
              <div style="font-size:11px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:#047857;">Opt.en Solution</div>
              <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;font-weight:800;color:#0f172a;">${escaparHtml(titulo)}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 32px 26px;">
              ${saudacao ? `<p style="margin:0 0 14px;font-size:14px;font-weight:700;color:#0f172a;">${escaparHtml(saudacao)}</p>` : ''}
              ${blocosParagrafos}
              ${blocoDestaque}
              ${blocoCta}
              ${notaRodape ? `<p style="margin:18px 0 0;padding-top:14px;border-top:1px solid #f1f5f9;font-size:12px;line-height:1.5;color:#64748b;">${notaRodape}</p>` : ''}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
              <strong>Opt.en Solution</strong> · Plataforma Opt.en Fleet · Mensagem automática de segurança e operação.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function registrarLog(dados) {
    if (mongoose.connection.readyState !== 1) return null;
    try {
        return await EmailLog.create(dados);
    } catch (err) {
        logger.warn({ err }, 'Falha ao gravar EmailLog');
        return null;
    }
}

class EmailService {
    static statusSmtp() {
        const cfg = env.smtp;
        const provedor = !cfg.configurado
            ? 'SIMULADO'
            : (cfg.host.includes('gmail') ? 'Gmail SMTP' : cfg.host);
        return {
            configurado: cfg.configurado,
            modo: cfg.configurado ? 'SMTP' : 'SIMULADO',
            provedor,
            host: cfg.host || null,
            port: cfg.configurado ? cfg.port : null,
            secure: cfg.configurado ? cfg.secure : null,
            fromName: cfg.fromName,
            fromEmail: cfg.fromEmail,
            replyTo: cfg.replyTo,
        };
    }

    static async listarLogs(limite = 30) {
        const n = Math.min(100, Math.max(1, Number(limite) || 30));
        const lista = await EmailLog.find().sort({ createdAt: -1 }).limit(n).lean();
        return lista.map((l) => ({
            id: String(l._id),
            para: l.para,
            assunto: l.assunto,
            template: l.template,
            status: l.status,
            provedor: l.provedor,
            messageId: l.messageId,
            erro: l.erro,
            previewLink: l.previewLink,
            createdAt: l.createdAt,
        }));
    }

    static async enviar({ para, assunto, html, texto, template, empresaId = null, previewLink = null }) {
        const destino = String(para || '').trim().toLowerCase();
        if (!destino) return { ok: false, status: 'ERRO', erro: 'Destinatário vazio' };

        const cfg = env.smtp;
        const transporter = obterTransporter();

        if (!transporter) {
            logger.info({ para: destino, assunto, template, previewLink }, '[EMAIL SIMULADO] SMTP não configurado no .env');
            await registrarLog({
                para: destino,
                assunto,
                template,
                status: 'SIMULADO',
                provedor: 'SIMULADO',
                previewLink: previewLink || null,
                empresa: empresaId,
            });
            return { ok: true, status: 'SIMULADO', previewLink };
        }

        try {
            const info = await transporter.sendMail({
                from: `"${cfg.fromName}" <${cfg.fromEmail}>`,
                to: destino,
                replyTo: cfg.replyTo,
                subject: assunto,
                text: texto || assunto,
                html,
            });
            await registrarLog({
                para: destino,
                assunto,
                template,
                status: 'ENVIADO',
                provedor: cfg.host.includes('gmail') ? 'Gmail SMTP' : cfg.host,
                messageId: info.messageId ?? null,
                previewLink: null, // Nunca persiste links com token em produção
                empresa: empresaId,
            });
            return { ok: true, status: 'ENVIADO', messageId: info.messageId };
        } catch (err) {
            const msg = err?.message || 'Erro desconhecido ao enviar e-mail SMTP';
            logger.error({ err, para: destino, template }, 'Erro ao enviar e-mail SMTP');
            await registrarLog({
                para: destino,
                assunto,
                template,
                status: 'ERRO',
                provedor: cfg.host.includes('gmail') ? 'Gmail SMTP' : cfg.host,
                erro: msg.slice(0, 300),
                empresa: empresaId,
            });
            return { ok: false, status: 'ERRO', erro: msg };
        }
    }

    static enviarSeguro(payload) {
        return this.enviar(payload).catch((err) => {
            logger.warn({ err, template: payload?.template }, 'Falha silenciosa no disparo de e-mail');
            return { ok: false, status: 'ERRO', erro: err?.message };
        });
    }

    // ==================== TEMPLATES TRANSACIONAIS ====================

    static enviarDefinicaoSenha({ nome, email, empresaNome, link, expiraHoras = 48, empresaId = null }) {
        const assunto = `Defina sua senha de acesso — ${empresaNome || 'Opt.en Fleet'}`;
        const html = montarLayoutEmail({
            titulo: 'Bem-vindo ao Opt.en Fleet',
            preheader: 'Seu acesso foi criado. Clique para definir sua senha pessoal.',
            saudacao: `Olá, ${nome || 'usuário'}!`,
            paragrafos: [
                `Sua conta na plataforma <strong>Opt.en Fleet</strong> foi criada${empresaNome ? ` para a empresa <strong>${escaparHtml(empresaNome)}</strong>` : ''}.`,
                'Para sua segurança, não enviamos senhas provisórias por e-mail. Clique no botão abaixo para criar sua senha pessoal e acessar o sistema:',
            ],
            ctaTexto: 'Definir minha senha',
            ctaLink: link,
            notaRodape: `Este link é de uso único e expira em <strong>${expiraHoras} horas</strong>. Se você não esperava este convite, pode ignorar este e-mail com segurança.`,
        });
        const texto = `Olá, ${nome || 'usuário'}!\n\nSua conta no Opt.en Fleet${empresaNome ? ` (${empresaNome})` : ''} foi criada.\nDefina sua senha acessando: ${link}\n\nEste link é de uso único e expira em ${expiraHoras} horas.`;
        return this.enviarSeguro({ para: email, assunto, html, texto, template: 'DEFINIR_SENHA', empresaId, previewLink: link });
    }

    static enviarRedefinicaoSenha({ nome, email, link, expiraMinutos = 60, empresaId = null }) {
        const assunto = 'Redefinição de senha — Opt.en Fleet';
        const html = montarLayoutEmail({
            titulo: 'Solicitação de redefinição de senha',
            preheader: 'Recebemos um pedido para redefinir sua senha no Opt.en Fleet.',
            saudacao: `Olá, ${nome || 'usuário'}!`,
            paragrafos: [
                'Recebemos uma solicitação para redefinir a senha da sua conta no <strong>Opt.en Fleet</strong>.',
                'Clique no botão abaixo para cadastrar uma nova senha. Por segurança, todas as sessões ativas em outros dispositivos serão encerradas após a troca.',
            ],
            ctaTexto: 'Redefinir minha senha',
            ctaLink: link,
            notaRodape: `Este link é de uso único e expira em <strong>${expiraMinutos} minutos</strong>. Se você não fez esta solicitação, ignore este e-mail — sua senha atual continua segura.`,
        });
        const texto = `Olá, ${nome || 'usuário'}!\n\nPara redefinir sua senha no Opt.en Fleet, acesse: ${link}\n\nO link expira em ${expiraMinutos} minutos.`;
        return this.enviarSeguro({ para: email, assunto, html, texto, template: 'REDEFINIR_SENHA', empresaId, previewLink: link });
    }

    static enviarAlertaSenhaAlterada({ nome, email, ip = null, empresaId = null }) {
        const assunto = 'Alerta de segurança: sua senha foi alterada — Opt.en Fleet';
        const agora = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
        const html = montarLayoutEmail({
            titulo: 'Sua senha foi atualizada',
            preheader: 'Confirmação de alteração de senha na sua conta Opt.en Fleet.',
            saudacao: `Olá, ${nome || 'usuário'},`,
            paragrafos: [
                'Confirmamos que a senha da sua conta no <strong>Opt.en Fleet</strong> foi alterada com sucesso e todas as sessões anteriores foram encerradas.',
            ],
            destaque: `<strong>Data/hora:</strong> ${escaparHtml(agora)}${ip ? `<br /><strong>IP de origem:</strong> ${escaparHtml(ip)}` : ''}`,
            notaRodape: 'Se você não reconhece esta alteração, entre em contato imediatamente com o suporte da Opt.en Solution.',
        });
        const texto = `Olá, ${nome || 'usuário'},\n\nSua senha no Opt.en Fleet foi alterada em ${agora}. Se não foi você, contate o suporte imediatamente.`;
        return this.enviarSeguro({ para: email, assunto, html, texto, template: 'SENHA_ALTERADA', empresaId });
    }

    static enviarBoasVindasEmpresa({ nome, email, empresaNome, plano, linkLogin, empresaId = null }) {
        const assunto = `Bem-vinda ao Opt.en Fleet, ${empresaNome}!`;
        const html = montarLayoutEmail({
            titulo: `Conta ativada — ${empresaNome}`,
            preheader: `Sua empresa já está pronta para otimizar rotas e frota no plano ${plano}.`,
            saudacao: `Olá, ${nome || 'gestor'}!`,
            paragrafos: [
                `A conta da <strong>${escaparHtml(empresaNome)}</strong> está ativa no <strong>Opt.en Fleet</strong>.`,
                'Você já pode cadastrar sua frota (combustão ou elétrica), configurar suas tarifas regionais de combustível/energia e gerar rotas otimizadas com relatório ESG assinado.',
            ],
            destaque: `<strong>Empresa:</strong> ${escaparHtml(empresaNome)}<br /><strong>Plano atual:</strong> ${escaparHtml(plano || 'Gratuito')}`,
            ctaTexto: 'Acessar painel Opt.en Fleet',
            ctaLink: linkLogin,
        });
        const texto = `Olá, ${nome || 'gestor'}!\n\nA conta da ${empresaNome} está ativa no Opt.en Fleet (Plano ${plano}). Acesse em: ${linkLogin}`;
        return this.enviarSeguro({ para: email, assunto, html, texto, template: 'BOAS_VINDAS_EMPRESA', empresaId });
    }

    static enviarAvisoFatura({ email, empresaNome, plano, ciclo, valorReais, status, linkAssinatura, empresaId = null }) {
        const valorFmt = `R$ ${Number(valorReais || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        const paga = status === 'PAGA';
        const assunto = paga
            ? `Pagamento confirmado (${valorFmt}) — Opt.en Fleet`
            : `Nova cobrança disponível (${valorFmt}) — Opt.en Fleet`;
        const html = montarLayoutEmail({
            titulo: paga ? 'Pagamento confirmado' : 'Nova cobrança gerada',
            preheader: `${empresaNome} · Plano ${plano} · ${valorFmt}`,
            saudacao: `Olá, equipe ${empresaNome}!`,
            paragrafos: [
                paga
                    ? 'Recebemos a confirmação do seu pagamento. As cotas e recursos do seu plano já estão liberados.'
                    : 'Uma nova fatura da sua assinatura no Opt.en Fleet foi emitida e está disponível no painel.',
            ],
            destaque: `<strong>Plano:</strong> ${escaparHtml(plano)} (${ciclo === 'ANUAL' ? 'Anual' : 'Mensal'})<br /><strong>Valor:</strong> ${escaparHtml(valorFmt)}<br /><strong>Status:</strong> ${escaparHtml(status)}`,
            ctaTexto: 'Ver assinatura e faturas',
            ctaLink: linkAssinatura,
        });
        const texto = `Olá, equipe ${empresaNome}!\n\n${paga ? 'Pagamento confirmado' : 'Nova cobrança gerada'}: Plano ${plano} (${ciclo}) — ${valorFmt} (${status}).\nAcesse: ${linkAssinatura}`;
        return this.enviarSeguro({ para: email, assunto, html, texto, template: paga ? 'FATURA_PAGA' : 'FATURA_GERADA', empresaId });
    }

    static enviarAvisoChamado({ email, titulo, protocolo, status, mensagem, linkSuporte, empresaId = null }) {
        const assunto = `[Suporte ${protocolo}] ${titulo}`;
        const html = montarLayoutEmail({
            titulo: `Atualização de chamado ${protocolo}`,
            preheader: `${titulo} — Status: ${status}`,
            paragrafos: [
                `O chamado <strong>${escaparHtml(titulo)}</strong> recebeu uma atualização.`,
            ],
            destaque: `<strong>Protocolo:</strong> ${escaparHtml(protocolo)}<br /><strong>Status:</strong> ${escaparHtml(status)}${mensagem ? `<br /><strong>Mensagem:</strong> ${escaparHtml(mensagem)}` : ''}`,
            ctaTexto: 'Abrir central de suporte',
            ctaLink: linkSuporte,
        });
        const texto = `Chamado ${protocolo} (${titulo}) — Status: ${status}.\n${mensagem || ''}\nAcesse: ${linkSuporte}`;
        return this.enviarSeguro({ para: email, assunto, html, texto, template: 'CHAMADO_SUPORTE', empresaId });
    }

    static enviarAvisoLgpd({ email, empresaNome, acao, dataAgendada = null, empresaId = null }) {
        const agendado = acao === 'AGENDAR';
        const dataFmt = dataAgendada ? new Date(dataAgendada).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '';
        const assunto = agendado
            ? `Solicitação de encerramento LGPD registrada — ${empresaNome}`
            : `Solicitação de encerramento LGPD cancelada — ${empresaNome}`;
        const html = montarLayoutEmail({
            titulo: agendado ? 'Encerramento de conta agendado (LGPD)' : 'Encerramento de conta cancelado',
            preheader: `${empresaNome} — Aviso de privacidade e proteção de dados`,
            paragrafos: [
                agendado
                    ? `Registramos a solicitação de encerramento e anonimização da conta <strong>${escaparHtml(empresaNome)}</strong> conforme a LGPD (Lei 13.709/2018).`
                    : `A solicitação de encerramento da conta <strong>${escaparHtml(empresaNome)}</strong> foi cancelada. Sua operação segue ativa normalmente.`,
            ],
            destaque: agendado
                ? `<strong>Execução prevista:</strong> ${escaparHtml(dataFmt)} (janela de arrependimento de 30 dias). Você pode cancelar a qualquer momento em <em>Minha Empresa → LGPD</em>.`
                : '<strong>Status:</strong> Conta mantida ativa e preservada.',
        });
        const texto = agendado
            ? `Encerramento LGPD da empresa ${empresaNome} agendado para ${dataFmt}. Você pode cancelar em até 30 dias no painel.`
            : `Solicitação de encerramento LGPD da empresa ${empresaNome} cancelada.`;
        return this.enviarSeguro({ para: email, assunto, html, texto, template: 'AVISO_LGPD', empresaId });
    }

    static enviarTeste({ para, solicitadoPor = 'Admin Opten Solution' }) {
        const status = this.statusSmtp();
        const assunto = 'Teste de envio SMTP — Opt.en Solution';
        const agora = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
        const html = montarLayoutEmail({
            titulo: 'Conexão SMTP validada com sucesso',
            preheader: 'E-mail de teste disparado a partir do painel administrativo Opt.en Solution.',
            paragrafos: [
                'Este é um e-mail de teste disparado pelo painel administrativo da <strong>Opt.en Solution</strong> para confirmar que o servidor SMTP está operacional.',
            ],
            destaque: `<strong>Provedor:</strong> ${escaparHtml(status.provedor)}<br /><strong>Remetente:</strong> ${escaparHtml(status.fromName)} &lt;${escaparHtml(status.fromEmail)}&gt;<br /><strong>Solicitado por:</strong> ${escaparHtml(solicitadoPor)}<br /><strong>Data/hora:</strong> ${escaparHtml(agora)}`,
        });
        const texto = `Teste SMTP Opt.en Solution concluído em ${agora} (Provedor: ${status.provedor}).`;
        return this.enviar({ para, assunto, html, texto, template: 'TESTE_SMTP' });
    }
}

export default EmailService;
