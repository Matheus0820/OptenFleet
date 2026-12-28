import crypto from 'crypto';
import AceiteLegal from '../models/legal.model.js';
import Empresa from '../models/empresas.model.js';
import Usuario from '../models/usuarios.model.js';
import Colaborador from '../models/colaboradores.model.js';
import Frota from '../models/frota.model.js';
import Cliente from '../models/clientes.model.js';
import TipoServico from '../models/tipo-servico.model.js';
import Rota from '../models/rotas.model.js';
import Fatura from '../models/fatura.model.js';
import ConfiguracaoService from './configuracoes.service.js';
import { naoEncontrado } from '../utils/errors.js';

const DIAS_RETENCAO_ENCERRAMENTO = 30;

const TEXTOS = {
    TERMOS_USO: `Termos de Uso — Opten Fleet (Opten Solution)

1. Objeto da Licença SaaS
A Opten Solution concede à empresa contratante licença de uso não exclusiva, intransferível e por prazo determinado do software Opten Fleet para gestão de frotas, equipes de campo, clientes, relatórios ESG e roteirização operacional.

2. Responsabilidade Viária e Operacional
As rotas, estimativas de distância, janelas de atendimento, alertas de imprevistos, tarifas regionais e restrições de altura fornecidos pela plataforma têm caráter auxiliar (best-effort). O condutor e a empresa contratante permanecem integralmente responsáveis por respeitar a sinalização real, limites de carga/altura e o Código de Trânsito Brasileiro.

3. Planos, Assinaturas e Cotas
O uso da plataforma respeita as cotas mensais do plano contratado (Starter, Pro ou Enterprise). Após o período de teste gratuito (trial), a continuidade do serviço depende de assinatura ativa; inadimplências contam com período de tolerância (grace period) antes de qualquer limitação de novas rotas.

4. Segurança da Conta e Sessões
As credenciais são pessoais e intransferíveis. Por segurança, sessões sem interação são encerradas automaticamente conforme o tempo de inatividade configurado, e links de Modo Campo (Magic Link) possuem validade temporária e revogação imediata pelo gestor.

5. Propriedade Intelectual e Suporte
O código-fonte, algoritmos de otimização e identidade Opten Fleet pertencem à Opten Solution. Os dados operacionais cadastrados pertencem exclusivamente à empresa contratante.`,

    POLITICA_PRIVACIDADE: `Política de Privacidade (LGPD — Lei nº 13.709/2018) — Opten Fleet

1. Papéis no Tratamento de Dados
A empresa contratante atua como Controladora dos dados de seus clientes, motoristas e colaboradores. A Opten Solution atua como Operadora, tratando os dados estritamente conforme as finalidades do serviço contratado.

2. Categorias de Dados Tratados
- Dados cadastrais da empresa (razão social, CNPJ, endereço de depósito e personalização visual);
- Dados de usuários e colaboradores (nome, e-mail, perfil de acesso, função, jornada, certificações e registros de horas);
- Dados operacionais de atendimento (nome do cliente atendido, coordenadas geográficas, tipo de serviço e histórico de execução em campo);
- Dados de localização no Modo Campo (coletados somente com autorização do navegador durante a execução da rota);
- Registros de segurança e auditoria (IP, User-Agent, carimbos de acesso e aceites legais).

3. Finalidades e Bases Legais
Execução de contrato (art. 7º, V), cumprimento de obrigação legal/regulatória (art. 7º, II) e legítimo interesse para prevenção a fraudes e segurança da informação (art. 7º, IX).

4. Suboperadores e Compartilhamento
Para entrega dos recursos contratados, dados mínimos estritamente necessários podem trafegar por provedores de infraestrutura em nuvem, motores de mapas/roteirização (OSRM/HERE) e gateway de pagamentos (Asaas). Não comercializamos dados pessoais.

5. Direitos dos Titulares e Encarregado (DPO)
O administrador da empresa pode exportar todos os dados em formato estruturado (Portabilidade) ou solicitar o encerramento e anonimização segura diretamente no painel "Minha Empresa → Privacidade & LGPD", ou pelo canal do Encarregado (DPO): privacidade@optensolution.com.br.`,

    DPA: `Acordo de Processamento de Dados (DPA — Anexo LGPD) — Opten Solution

1. Escopo e Instruções Documentadas
A Opten Solution (Operadora) compromete-se a processar os dados pessoais inseridos pela Contratante (Controladora) exclusivamente para prestação dos serviços Opten Fleet, vedado o uso para finalidades próprias incompatíveis.

2. Medidas Técnicas e Organizacionais de Segurança
- Isolamento lógico multi-tenant por empresa (tenantGuard) em todas as consultas e gravações;
- Senhas protegidas com hash criptográfico forte (bcrypt cost >= 12) e tokens de sessão com rotação segura em cookies HttpOnly/SameSite=Strict;
- Proteção contra ataques OWASP (CSP restritivo, rate limiting em camadas, sanitização anti-NoSQL injection, validação de magic bytes e remoção automática de metadados EXIF em uploads);
- Trilha de auditoria imutável (AuditLog) incluindo registros explícitos de qualquer Acesso Assistido de suporte;
- Assinatura criptográfica Ed25519 + SHA-256 nos relatórios ESG emitidos.

3. Retenção, Portabilidade e Eliminação
A Controladora dispõe de ferramenta de autoatendimento para exportação integral em JSON. Ao solicitar o encerramento da conta, aplica-se janela de retenção de 30 dias (para recuperação acidental), seguida de eliminação ou anonimização irreversível dos dados pessoais, preservados apenas registros fiscais/legais obrigatórios.

4. Notificação de Incidentes
Em caso de incidente de segurança relevante envolvendo dados pessoais da Controladora, a Opten Solution notificará o administrador da empresa em prazo razoável com detalhes técnicos e medidas de mitigação adotadas.`,
};

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export async function obterDocumentosLegaisAtivos() {
    const config = await ConfiguracaoService.obter();
    const versaoTermos = config.comercial.versaoTermos;
    const versaoPrivacidade = config.comercial.versaoPrivacidade;

    return {
        dpoEmail: 'privacidade@optensolution.com.br',
        termosUso: {
            tipoDocumento: 'TERMOS_USO',
            titulo: 'Termos de Uso',
            versao: versaoTermos,
            hashDocumento: sha256(`${versaoTermos}:${TEXTOS.TERMOS_USO}`),
            conteudo: TEXTOS.TERMOS_USO,
        },
        politicaPrivacidade: {
            tipoDocumento: 'POLITICA_PRIVACIDADE',
            titulo: 'Política de Privacidade (LGPD)',
            versao: versaoPrivacidade,
            hashDocumento: sha256(`${versaoPrivacidade}:${TEXTOS.POLITICA_PRIVACIDADE}`),
            conteudo: TEXTOS.POLITICA_PRIVACIDADE,
        },
        dpa: {
            tipoDocumento: 'DPA',
            titulo: 'Acordo de Processamento de Dados (DPA)',
            versao: versaoPrivacidade,
            hashDocumento: sha256(`${versaoPrivacidade}:${TEXTOS.DPA}`),
            conteudo: TEXTOS.DPA,
        },
    };
}

export async function registrarAceiteLegal({ usuarioId, empresaId = null, req }) {
    const docs = await obterDocumentosLegaisAtivos();
    const ip = req?.ip ?? '';
    const userAgent = String(req?.headers?.['user-agent'] ?? '').slice(0, 250);
    await AceiteLegal.insertMany([
        {
            usuario: usuarioId,
            empresa: empresaId,
            tipoDocumento: docs.termosUso.tipoDocumento,
            versao: docs.termosUso.versao,
            hashDocumento: docs.termosUso.hashDocumento,
            ip,
            userAgent,
        },
        {
            usuario: usuarioId,
            empresa: empresaId,
            tipoDocumento: docs.politicaPrivacidade.tipoDocumento,
            versao: docs.politicaPrivacidade.versao,
            hashDocumento: docs.politicaPrivacidade.hashDocumento,
            ip,
            userAgent,
        },
    ]);
}

export async function exportarDadosEmpresaLgpd(empresaId) {
    const [empresa, usuarios, colaboradores, frota, clientes, servicos, rotas, faturas, aceites] = await Promise.all([
        Empresa.findById(empresaId).lean(),
        Usuario.find({ empresa: empresaId, escopo: 'EMPRESA' }).select('-senha').lean(),
        Colaborador.find({ empresa: empresaId }).lean(),
        Frota.find({ empresa: empresaId }).lean(),
        Cliente.find({ empresa: empresaId }).lean(),
        TipoServico.find({ empresa: empresaId }).lean(),
        Rota.find({ empresa: empresaId }).sort({ createdAt: -1 }).lean(),
        Fatura.find({ empresa: empresaId }).sort({ createdAt: -1 }).lean(),
        AceiteLegal.find({ empresa: empresaId }).sort({ createdAt: -1 }).lean(),
    ]);
    if (!empresa) throw naoEncontrado('Empresa');

    return {
        formato: 'OPTEN_FLEET_LGPD_PORTABILIDADE_V1',
        baseLegal: 'Lei nº 13.709/2018 (LGPD — Art. 18, V — Portabilidade de Dados)',
        exportadoEm: new Date().toISOString(),
        dpoContato: 'privacidade@optensolution.com.br',
        empresa,
        resumoQuantitativo: {
            usuarios: usuarios.length,
            colaboradores: colaboradores.length,
            frota: frota.length,
            clientes: clientes.length,
            tiposServico: servicos.length,
            rotas: rotas.length,
            faturas: faturas.length,
            aceitesLegais: aceites.length,
        },
        dados: { usuarios, colaboradores, frota, clientes, tiposServico: servicos, rotas, faturas, aceitesLegais: aceites },
    };
}

export async function solicitarEncerramentoLgpd({ empresaId, motivo = '' }) {
    const empresa = await Empresa.findById(empresaId);
    if (!empresa) throw naoEncontrado('Empresa');

    const agora = new Date();
    const agendadoPara = new Date(agora.getTime() + DIAS_RETENCAO_ENCERRAMENTO * 24 * 60 * 60 * 1000);
    empresa.lgpd = {
        encerramentoSolicitadoEm: agora,
        encerramentoAgendadoPara: agendadoPara,
        motivoEncerramento: String(motivo ?? '').trim().slice(0, 300),
    };
    await empresa.save();
    return {
        encerramentoSolicitadoEm: agora.toISOString(),
        encerramentoAgendadoPara: agendadoPara.toISOString(),
        motivoEncerramento: empresa.lgpd.motivoEncerramento,
        diasRetencao: DIAS_RETENCAO_ENCERRAMENTO,
    };
}

export async function cancelarEncerramentoLgpd(empresaId) {
    const empresa = await Empresa.findById(empresaId);
    if (!empresa) throw naoEncontrado('Empresa');

    empresa.lgpd = {
        encerramentoSolicitadoEm: null,
        encerramentoAgendadoPara: null,
        motivoEncerramento: '',
    };
    await empresa.save();
    return { cancelado: true };
}
