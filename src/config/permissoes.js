// Catálogo central de permissões atômicas (RBAC) e perfis pré-prontos por empresa.
export const PERMISSOES = [
    'dashboard:ver',
    'rotas:ver',
    'rotas:gerar',
    'rotas:excluir',
    'clientes:ver',
    'clientes:gerenciar',
    'frota:ver',
    'frota:gerenciar',
    'colaboradores:ver',
    'colaboradores:gerenciar',
    'usuarios:ver',
    'usuarios:gerenciar',
    'empresa:personalizar',
    'relatorios:ver',
    'relatorios:exportar',
    'suporte:ver',
    'suporte:abrir',
];

export const PERFIS_EMPRESA = {
    ADMIN_EMPRESA: [...PERMISSOES],
    GESTOR_OPERACOES: [
        'dashboard:ver',
        'rotas:ver', 'rotas:gerar', 'rotas:excluir',
        'clientes:ver', 'clientes:gerenciar',
        'frota:ver', 'frota:gerenciar',
        'colaboradores:ver', 'colaboradores:gerenciar',
        'relatorios:ver',
        'suporte:ver', 'suporte:abrir',
    ],
    FINANCEIRO_ESG: [
        'dashboard:ver',
        'rotas:ver',
        'clientes:ver',
        'frota:ver',
        'colaboradores:ver',
        'relatorios:ver', 'relatorios:exportar',
        'suporte:ver', 'suporte:abrir',
    ],
    TECNICO_CAMPO: [
        'dashboard:ver',
        'rotas:ver',
        'clientes:ver',
        'colaboradores:ver',
        'suporte:ver', 'suporte:abrir',
    ],
};

export const NOMES_PERFIS = [...Object.keys(PERFIS_EMPRESA), 'OPTEN_ADMIN'];

export const ESCOPOS = ['EMPRESA', 'OPTEN_ADMIN'];

export function perfilPadraoParaNivel(nivelAcesso) {
    return nivelAcesso === 'Gestor' ? 'ADMIN_EMPRESA' : 'TECNICO_CAMPO';
}

export function nivelParaPerfil(perfil) {
    return perfil === 'ADMIN_EMPRESA' || perfil === 'GESTOR_OPERACOES' || perfil === 'OPTEN_ADMIN'
        ? 'Gestor'
        : 'Colaborador';
}

export function resolverPermissoes({ escopo = 'EMPRESA', perfil, nivelAcesso, permissoes }) {
    if (escopo === 'OPTEN_ADMIN' || perfil === 'OPTEN_ADMIN') {
        return ['*'];
    }
    if (Array.isArray(permissoes) && permissoes.length > 0) {
        return [...new Set(permissoes.filter((p) => PERMISSOES.includes(p)))];
    }
    const p = perfil && PERFIS_EMPRESA[perfil] ? perfil : perfilPadraoParaNivel(nivelAcesso);
    return [...PERFIS_EMPRESA[p]];
}
