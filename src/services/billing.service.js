import crypto from 'crypto';
import Empresa, { LIMITES_POR_PLANO, PLANOS_EMPRESA } from '../models/empresas.model.js';
import Fatura, { CICLOS_COBRANCA, FORMAS_PAGAMENTO } from '../models/fatura.model.js';
import ConfiguracaoService from './configuracoes.service.js';
import { env } from '../config/env.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

export const DESCONTO_ANUAL_PCT = 25;

export const CATALOGO_PLANOS = [
    {
        id: 'Starter',
        nome: 'Starter',
        tagline: 'Para pequenas operações saindo das planilhas com economia imediata.',
        destaque: false,
        descontoAnualPct: 15,
        precoMensal: 197,
        precoAnualMensal: 167,
        precoAnualTotal: 2004,
        economiaAnualReais: 360,
        limites: LIMITES_POR_PLANO.Starter,
        recursos: [
            'Até 3 veículos ativos e 2 usuários com login',
            'Até 30 rotas otimizadas/mês (Diário e Semanal)',
            'Roteirização em ruas reais (OSRM) + tarifas regionais ANP/ANEEL',
            'Envio de roteiros no WhatsApp com links Google Maps e Waze',
            'Relatórios PDF e Excel com a logo da sua empresa',
            'Suporte via chamados (SLA 48h)',
        ],
    },
    {
        id: 'Pro',
        nome: 'Pro',
        tagline: 'Para integradores e frotas em crescimento com equipes em campo.',
        destaque: true,
        descontoAnualPct: 20,
        precoMensal: 449,
        precoAnualMensal: 359,
        precoAnualTotal: 4308,
        economiaAnualReais: 1080,
        limites: LIMITES_POR_PLANO.Pro,
        recursos: [
            'Até 15 veículos ativos e 10 usuários com login',
            'Até 150 rotas otimizadas/mês (Diário, Semanal e Mensal)',
            'Tudo do Starter + Modo Campo 3D, GPS e Auto Check-in',
            'Alocação inteligente de equipe (CP-SAT), Banco de Horas e desvios',
            'White-Label completo + Relatório ESG assinado com QR Code',
            'Trânsito/altura HERE Routing + Suporte prioritário (SLA 12h)',
        ],
    },
    {
        id: 'Enterprise',
        nome: 'Enterprise',
        tagline: 'Operações multi-equipe com alto volume, governança e SLA dedicado.',
        destaque: false,
        descontoAnualPct: 25,
        precoMensal: 1190,
        precoAnualMensal: 892,
        precoAnualTotal: 10704,
        economiaAnualReais: 3576,
        limites: LIMITES_POR_PLANO.Enterprise,
        recursos: [
            'Até 100 veículos ativos e 50 usuários com login (RBAC avançado)',
            'Até 1.000 rotas otimizadas/mês com processamento prioritário',
            'Tudo do Pro + gestão completa de frota elétrica e emissão multigás',
            'Auditoria completa, Acesso Assistido e compliance LGPD',
            'Onboarding guiado, gerente dedicado e integrações sob medida',
        ],
    },
];

export function calcularValorAssinatura(planoId, ciclo = 'MENSAL') {
    const plano = CATALOGO_PLANOS.find((p) => p.id === planoId);
    if (!plano) throw httpError(400, `Plano inválido. Use: ${PLANOS_EMPRESA.join(', ')}.`);
    if (!CICLOS_COBRANCA.includes(ciclo)) throw httpError(400, 'Ciclo inválido. Use MENSAL ou ANUAL.');
    return ciclo === 'ANUAL' ? plano.precoAnualTotal : plano.precoMensal;
}

const formatarFatura = (f) => ({
    id: String(f._id ?? f.id),
    provedor: f.provedor,
    idExterno: f.idExterno ?? null,
    plano: f.plano,
    ciclo: f.ciclo,
    formaPagamento: f.formaPagamento,
    valorReais: f.valorReais,
    status: f.status,
    vencimentoEm: f.vencimentoEm,
    pagaEm: f.pagaEm ?? null,
    pixCopiaECola: f.pixCopiaECola ?? '',
    linhaDigitavel: f.linhaDigitavel ?? '',
    urlFatura: f.urlFatura ?? '',
    criadaPorNome: f.criadaPorNome ?? 'Gestor',
    createdAt: f.createdAt,
});

const billingTypeAsaas = (forma) => {
    if (forma === 'BOLETO') return 'BOLETO';
    if (forma === 'CARTAO') return 'CREDIT_CARD';
    return 'PIX';
};

async function asaasRequest(caminho, { method = 'GET', body } = {}) {
    const resp = await fetch(`${env.asaasBaseUrl}${caminho}`, {
        method,
        headers: {
            'Content-Type': 'application/json',
            access_token: env.asaasApiKey,
            'User-Agent': 'OptenFleet/1.0',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(12_000),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
        const detalhe = json?.errors?.[0]?.description || `Asaas HTTP ${resp.status}`;
        throw httpError(502, `Falha no gateway Asaas: ${detalhe}`);
    }
    return json;
}

const gerarPixSimulado = (codigo, valor) =>
    `00020126580014BR.GOV.BCB.PIX0136opten-sandbox-${codigo.slice(0, 12)}5204000053039865406${valor.toFixed(2)}5802BR5914OPTEN SOLUTION6005NATAL62070503***6304ABCD`;

const gerarLinhaDigitavelSimulada = () =>
    `46191.11009 00000.000123 45678.901012 8 ${Math.floor(10000000000000 + Math.random() * 89999999999999)}`;

class BillingService {
    static modoGateway() {
        return env.asaasApiKey ? 'ASAAS' : 'SIMULADO';
    }

    static async obterResumoAssinatura(empresaId) {
        const [empresa, faturas] = await Promise.all([
            Empresa.findById(empresaId).lean(),
            Fatura.find({ empresa: empresaId }).sort({ createdAt: -1 }).limit(20).lean(),
        ]);
        if (!empresa) throw naoEncontrado('Empresa');

        const agora = Date.now();
        const trialAteMs = empresa.trialAte ? new Date(empresa.trialAte).getTime() : null;
        const diasRestantesTrial = empresa.status === 'TRIAL' && trialAteMs
            ? Math.max(0, Math.ceil((trialAteMs - agora) / (24 * 60 * 60 * 1000)))
            : 0;

        return {
            modoGateway: this.modoGateway(),
            descontoAnualPct: DESCONTO_ANUAL_PCT,
            empresa: {
                id: String(empresa._id),
                nomeFantasia: empresa.nomeFantasia,
                plano: empresa.plano,
                status: empresa.status,
                limites: empresa.limites,
                trialAte: empresa.trialAte,
                diasRestantesTrial,
                billing: empresa.billing ?? { provedor: this.modoGateway(), ciclo: 'MENSAL', formaPagamento: 'PIX' },
            },
            planos: CATALOGO_PLANOS,
            faturas: faturas.map(formatarFatura),
        };
    }

    static async criarCheckout({ empresaId, plano, ciclo = 'MENSAL', formaPagamento = 'PIX', usuario }) {
        if (!PLANOS_EMPRESA.includes(plano)) throw httpError(400, 'Plano inválido.');
        if (!CICLOS_COBRANCA.includes(ciclo)) throw httpError(400, 'Ciclo de cobrança inválido.');
        if (!FORMAS_PAGAMENTO.includes(formaPagamento)) throw httpError(400, 'Forma de pagamento inválida.');

        const empresa = await Empresa.findById(empresaId);
        if (!empresa) throw naoEncontrado('Empresa');

        const valorReais = calcularValorAssinatura(plano, ciclo);
        const vencimento = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
        const modo = this.modoGateway();

        let dadosExternos = {
            idExterno: `sim_${crypto.randomBytes(6).toString('hex')}`,
            assinaturaExternaId: `sub_sim_${crypto.randomBytes(5).toString('hex')}`,
            pixCopiaECola: formaPagamento === 'PIX' ? gerarPixSimulado(String(empresa._id), valorReais) : '',
            linhaDigitavel: formaPagamento === 'BOLETO' ? gerarLinhaDigitavelSimulada() : '',
            urlFatura: '',
        };

        if (modo === 'ASAAS') {
            let clienteId = empresa.billing?.clienteExternoId;
            if (!clienteId) {
                const cnpjLimpo = String(empresa.cnpj ?? '').replace(/\D/g, '');
                const cli = await asaasRequest('/customers', {
                    method: 'POST',
                    body: {
                        name: empresa.razaoSocial || empresa.nomeFantasia,
                        email: usuario?.email || 'financeiro@optenfleet.com.br',
                        ...(cnpjLimpo.length >= 11 ? { cpfCnpj: cnpjLimpo } : {}),
                        externalReference: String(empresa._id),
                    },
                });
                clienteId = cli.id;
                empresa.billing = { ...(empresa.billing ?? {}), provedor: 'ASAAS', clienteExternoId: clienteId };
            }

            const sub = await asaasRequest('/subscriptions', {
                method: 'POST',
                body: {
                    customer: clienteId,
                    billingType: billingTypeAsaas(formaPagamento),
                    value: valorReais,
                    nextDueDate: vencimento.toISOString().slice(0, 10),
                    cycle: ciclo === 'ANUAL' ? 'YEARLY' : 'MONTHLY',
                    description: `Opt.en Fleet — Plano ${plano} (${ciclo})`,
                    externalReference: String(empresa._id),
                },
            });

            const pags = await asaasRequest(`/subscriptions/${sub.id}/payments`);
            const primeira = pags?.data?.[0];
            let pixPayload = '';
            if (formaPagamento === 'PIX' && primeira?.id) {
                const qr = await asaasRequest(`/payments/${primeira.id}/pixQrCode`).catch(() => null);
                pixPayload = qr?.payload ?? '';
            }

            dadosExternos = {
                idExterno: primeira?.id ?? sub.id,
                assinaturaExternaId: sub.id,
                pixCopiaECola: pixPayload,
                linhaDigitavel: primeira?.identificationField ?? '',
                urlFatura: primeira?.invoiceUrl ?? primeira?.bankSlipUrl ?? '',
            };
            empresa.billing = {
                ...(empresa.billing ?? {}),
                provedor: 'ASAAS',
                clienteExternoId: clienteId,
                assinaturaExternaId: sub.id,
                ciclo,
                formaPagamento,
            };
            await empresa.save();
        }

        const fatura = await Fatura.create({
            empresa: empresa._id,
            provedor: modo,
            ...dadosExternos,
            plano,
            ciclo,
            formaPagamento,
            valorReais,
            status: 'PENDENTE',
            vencimentoEm: vencimento,
            criadaPorNome: usuario?.nome ?? 'Gestor',
        });

        return {
            modoGateway: modo,
            fatura: formatarFatura(fatura),
        };
    }

    static async confirmarPagamentoFatura(fatura) {
        if (fatura.status === 'PAGA') return fatura;
        fatura.status = 'PAGA';
        fatura.pagaEm = new Date();
        await fatura.save();

        const empresa = await Empresa.findById(fatura.empresa);
        if (empresa) {
            const diasCiclo = fatura.ciclo === 'ANUAL' ? 365 : 30;
            empresa.plano = fatura.plano;
            empresa.limites = { ...LIMITES_POR_PLANO[fatura.plano] };
            empresa.status = 'ATIVA';
            empresa.trialAte = null;
            empresa.billing = {
                ...(empresa.billing ?? {}),
                provedor: fatura.provedor,
                assinaturaExternaId: fatura.assinaturaExternaId ?? empresa.billing?.assinaturaExternaId ?? null,
                ciclo: fatura.ciclo,
                formaPagamento: fatura.formaPagamento,
                proximaCobrancaEm: new Date(Date.now() + diasCiclo * 24 * 60 * 60 * 1000),
                gracePeriodAte: null,
            };
            await empresa.save();
        }
        return fatura;
    }

    static async simularPagamentoSandbox({ faturaId, empresaId }) {
        const fatura = await Fatura.findOne({ _id: faturaId, empresa: empresaId });
        if (!fatura) throw naoEncontrado('Fatura');
        if (fatura.provedor !== 'SIMULADO') {
            throw httpError(403, 'Simulação disponível apenas para faturas geradas no Modo Simulado.');
        }
        const paga = await this.confirmarPagamentoFatura(fatura);
        const resumo = await this.obterResumoAssinatura(empresaId);
        return { fatura: formatarFatura(paga), resumo };
    }

    static validarTokenWebhookAsaas(tokenRecebido) {
        const esperado = env.asaasWebhookToken;
        if (!esperado || !tokenRecebido) return false;
        const a = Buffer.from(String(tokenRecebido));
        const b = Buffer.from(esperado);
        if (a.length !== b.length) return false;
        return crypto.timingSafeEqual(a, b);
    }

    static async processarWebhookAsaas({ tokenRecebido, payload }) {
        if (!this.validarTokenWebhookAsaas(tokenRecebido)) {
            throw httpError(401, 'Token de webhook Asaas inválido.');
        }
        const evento = String(payload?.event ?? '');
        const pag = payload?.payment ?? {};
        if (!pag.id && !pag.subscription) return { ignorado: true, evento };

        const fatura = await Fatura.findOne({
            $or: [
                ...(pag.id ? [{ idExterno: pag.id }] : []),
                ...(pag.subscription ? [{ assinaturaExternaId: pag.subscription }] : []),
            ],
        }).sort({ createdAt: -1 });

        if (!fatura) return { ignorado: true, evento, motivo: 'Fatura não localizada' };

        if (evento === 'PAYMENT_RECEIVED' || evento === 'PAYMENT_CONFIRMED') {
            await this.confirmarPagamentoFatura(fatura);
            return { processado: true, evento, status: 'PAGA' };
        }

        if (evento === 'PAYMENT_OVERDUE') {
            fatura.status = 'VENCIDA';
            await fatura.save();
            const cfg = await ConfiguracaoService.obter();
            const graceDias = cfg?.comercial?.gracePeriodDias ?? 5;
            const empresa = await Empresa.findById(fatura.empresa);
            if (empresa) {
                const agora = new Date();
                const graceAtual = empresa.billing?.gracePeriodAte ? new Date(empresa.billing.gracePeriodAte) : null;
                if (!graceAtual) {
                    empresa.billing = {
                        ...(empresa.billing ?? {}),
                        gracePeriodAte: new Date(agora.getTime() + graceDias * 24 * 60 * 60 * 1000),
                    };
                } else if (agora > graceAtual) {
                    empresa.status = 'SUSPENSA';
                }
                await empresa.save();
            }
            return { processado: true, evento, status: 'VENCIDA' };
        }

        return { ignorado: true, evento };
    }
}

export default BillingService;
