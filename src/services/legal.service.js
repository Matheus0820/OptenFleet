import crypto from 'crypto';
import AceiteLegal from '../models/legal.model.js';
import ConfiguracaoService from './configuracoes.service.js';

const TEXTOS = {
    TERMOS_USO: `Termos de Uso — Opten Fleet (Opten Solution)
1. Objeto: Licença de uso SaaS para gestão de frotas, equipes, clientes e roteirização operacional.
2. Responsabilidade viária: As estimativas de rota, distância, tempo e restrições viárias são auxiliares; o condutor deve sempre respeitar a sinalização local e o Código de Trânsito Brasileiro.
3. Planos e limites: O uso de veículos, usuários com login e rotas mensais respeita as cotas da assinatura contratada.
4. Segurança: As credenciais são pessoais e intransferíveis; sessões ociosas são encerradas automaticamente por inatividade.`,
    POLITICA_PRIVACIDADE: `Política de Privacidade e DPA (LGPD — Lei 13.709/2018) — Opten Fleet
1. Papéis: A empresa contratante atua como Controladora dos dados de seus clientes e colaboradores; a Opten Solution atua como Operadora.
2. Dados tratados: Nome, e-mail, função, jornada, endereços/coordenadas de atendimento e registros de auditoria/sessão.
3. Finalidade e retenção: Exclusivamente para operação da plataforma, segurança e cumprimento legal.
4. Direitos do titular e DPO: Solicitações de acesso, correção, portabilidade ou exclusão podem ser encaminhadas pelo painel administrativo ou canal privacidade@optensolution.com.br.`,
};

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export async function obterDocumentosLegaisAtivos() {
    const config = await ConfiguracaoService.obter();
    const versaoTermos = config.comercial.versaoTermos;
    const versaoPrivacidade = config.comercial.versaoPrivacidade;

    return {
        termosUso: {
            tipoDocumento: 'TERMOS_USO',
            versao: versaoTermos,
            hashDocumento: sha256(`${versaoTermos}:${TEXTOS.TERMOS_USO}`),
            conteudo: TEXTOS.TERMOS_USO,
        },
        politicaPrivacidade: {
            tipoDocumento: 'POLITICA_PRIVACIDADE',
            versao: versaoPrivacidade,
            hashDocumento: sha256(`${versaoPrivacidade}:${TEXTOS.POLITICA_PRIVACIDADE}`),
            conteudo: TEXTOS.POLITICA_PRIVACIDADE,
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
