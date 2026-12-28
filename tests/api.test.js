import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.JWT_SECRET = 'segredo-de-teste-0123456789-super-seguro';
const { default: app } = await import('../src/app.js');
const { validateEnv } = await import('../src/config/env.js');
const { sanitizeNoSql } = await import('../src/middlewares/security.middleware.js');

const servidor = app.listen(0);
const base = `http://127.0.0.1:${servidor.address().port}`;
test.after(() => servidor.close());

const EMPRESA_A = '64b000000000000000000010';
const token = ({ nivelAcesso = 'Gestor', escopo = 'EMPRESA', empresaId = EMPRESA_A, perfil, permissoes } = {}) =>
    jwt.sign({
        id: '64b000000000000000000001',
        nome: 'Teste',
        escopo,
        empresaId,
        nivelAcesso,
        ...(perfil && { perfil }),
        ...(permissoes && { permissoes }),
    }, process.env.JWT_SECRET);

const chamar = (caminho, { metodo = 'GET', corpo, auth, headers = {} } = {}) =>
    fetch(base + caminho, {
        method: metodo,
        headers: {
            'Content-Type': 'application/json',
            ...(auth && { Authorization: `Bearer ${typeof auth === 'string' ? auth : token(auth)}` }),
            ...headers,
        },
        body: corpo && JSON.stringify(corpo),
    });

test('rotas protegidas exigem token (incluindo POST /api/usuarios agora fechado e /api/admin)', async () => {
    for (const c of ['/api/clientes', '/api/servicos', '/api/frota', '/api/frota/catalogo/modelos', '/api/frota/catalogo/fipe/marcas', '/api/colaboradores/jornada/resumo', '/api/rotas', '/api/rotas/64b000000000000000000001/status', '/api/rotas/64b000000000000000000001/dias/0/sugestoes-equipe', '/api/rotas/64b000000000000000000001/dias/0/geometria', '/api/rotas/64b000000000000000000001/dias/0/imprevistos', '/api/rotas/64b000000000000000000001/dias/0/exportar?formato=csv', '/api/dashboard', '/api/usuarios', '/api/empresa', '/api/empresa/tarifas-regionais', '/api/empresa/lgpd/exportar', '/api/billing/assinatura', '/api/suporte/chamados', '/api/admin/resumo', '/api/admin/faturamento', '/api/admin/faturamento/pdf', '/api/admin/faturamento/planilha', '/api/admin/configuracoes', '/api/admin/catalogo', '/api/relatorios/historico']) {
        assert.equal((await chamar(c)).status, 401, c);
    }
    assert.equal((await chamar('/api/usuarios', { metodo: 'POST', corpo: { nome: 'X', email: 'x@x.com', senha: 'senha123' } })).status, 401);
    assert.equal((await chamar('/api/relatorios/pdf', { metodo: 'POST', corpo: { tipo: 'COMPLETO' } })).status, 401);
    assert.equal((await chamar('/api/relatorios/planilha', { metodo: 'POST', corpo: { tipo: 'COMPLETO' } })).status, 401);
    assert.equal((await chamar('/api/empresa/logo/dashboard', { metodo: 'POST' })).status, 401);
    assert.equal((await chamar('/api/auth/perfil/avatar', { metodo: 'POST' })).status, 401);
    const ruim = await fetch(base + '/api/clientes', { headers: { Authorization: 'Bearer lixo' } });
    assert.equal(ruim.status, 401);
});

test('RBAC: Colaborador/Técnico não escreve em clientes/frota/rotas nem lê frota ou relatórios', async () => {
    const colab = { nivelAcesso: 'Colaborador', perfil: 'TECNICO_CAMPO' };
    assert.equal((await chamar('/api/clientes', { metodo: 'POST', auth: colab, corpo: {} })).status, 403);
    assert.equal((await chamar('/api/frota', { auth: colab })).status, 403);
    assert.equal((await chamar('/api/rotas', { metodo: 'POST', auth: colab, corpo: {} })).status, 403);
    assert.equal((await chamar('/api/relatorios/emissoes', { auth: colab })).status, 403);
    assert.equal((await chamar('/api/relatorios/pdf', { metodo: 'POST', auth: colab, corpo: { tipo: 'COMPLETO' } })).status, 403);
    assert.equal((await chamar('/api/relatorios/planilha', { metodo: 'POST', auth: colab, corpo: { tipo: 'COMPLETO' } })).status, 403);
    assert.equal((await chamar('/api/empresa/logo/dashboard', { metodo: 'POST', auth: colab })).status, 403);
    assert.equal((await chamar('/api/usuarios', { auth: colab })).status, 403);
    assert.equal((await chamar('/api/servicos', { metodo: 'POST', auth: colab, corpo: { nome: 'Teste' } })).status, 403);
    assert.equal((await chamar('/api/frota/catalogo/modelos', { auth: colab })).status, 403);
    assert.equal((await chamar('/api/rotas/64b000000000000000000001/dias/0/equipe', { metodo: 'PATCH', auth: colab, corpo: { colaboradorIds: [] } })).status, 403);
    assert.equal((await chamar('/api/rotas/64b000000000000000000001/dias/0/magic-link', { metodo: 'POST', auth: colab })).status, 403);
    assert.equal((await chamar('/api/rotas/64b000000000000000000001/dias/0/paradas/0/link-cliente', { metodo: 'POST', auth: colab })).status, 403);
    assert.equal((await chamar('/api/billing/checkout', { metodo: 'POST', auth: colab, corpo: { plano: 'Pro' } })).status, 403);
    assert.equal((await chamar('/api/empresa/lgpd/exportar', { auth: colab })).status, 403);
    assert.equal((await chamar('/api/empresa/lgpd/encerramento', { metodo: 'POST', auth: colab })).status, 403);
});

test('Fase 6 Webhook Asaas: rejeita requisições sem token válido com 401', async () => {
    const r = await chamar('/api/billing/webhook/asaas', { metodo: 'POST', corpo: { event: 'PAYMENT_RECEIVED' } });
    assert.equal(r.status, 401);
});

test('Fase 7 Auth Senha por E-mail: rotas públicas validam formato de token e e-mail', async () => {
    const r1 = await chamar('/api/auth/token-senha/token-invalido');
    assert.equal(r1.status, 400);
    const r2 = await chamar('/api/auth/esqueci-senha', { metodo: 'POST', corpo: { email: 'invalido' } });
    assert.equal(r2.status, 400);
    const r3 = await chamar('/api/auth/definir-senha', { metodo: 'POST', corpo: { token: 'curto', senha: '123' } });
    assert.equal(r3.status, 400);
});

test('Fase 5 Driver API pública: /api/v1/driver/:token rejeita token inválido com 404', async () => {
    const r = await chamar('/api/v1/driver/token-invalido-123');
    assert.equal(r.status, 404);
    const t = await chamar('/api/v1/tracking/token-invalido-123');
    assert.equal(t.status, 404);
});

test('Fase 2 validação pública: /api/validar/:codigo é pública e rejeita código malformado com 404', async () => {
    const r = await chamar('/api/validar/CODIGO-FALSO');
    assert.equal(r.status, 404);
});

test('Multi-Tenant & Opten Admin: empresa não acessa /api/admin e usuário sem empresaId é barrado no tenantGuard', async () => {
    const gestorEmpresa = { nivelAcesso: 'Gestor', perfil: 'ADMIN_EMPRESA', escopo: 'EMPRESA', empresaId: EMPRESA_A };
    assert.equal((await chamar('/api/admin/resumo', { auth: gestorEmpresa })).status, 403);
    assert.equal((await chamar('/api/admin/configuracoes', { auth: gestorEmpresa })).status, 403);
    assert.equal((await chamar('/api/admin/empresas', { auth: gestorEmpresa })).status, 403);
    assert.equal((await chamar('/api/admin/catalogo', { auth: gestorEmpresa })).status, 403);
    assert.equal((await chamar('/api/admin/faturamento', { auth: gestorEmpresa })).status, 403);
    assert.equal((await chamar('/api/admin/email/status', { auth: gestorEmpresa })).status, 403);
    assert.equal((await chamar('/api/admin/email/testar', { metodo: 'POST', auth: gestorEmpresa, corpo: { para: 'x@y.com' } })).status, 403);

    const semEmpresa = { nivelAcesso: 'Gestor', escopo: 'EMPRESA', empresaId: null };
    assert.equal((await chamar('/api/clientes', { auth: semEmpresa })).status, 403);

    const optenAdmin = { nivelAcesso: 'Gestor', escopo: 'OPTEN_ADMIN', empresaId: null, perfil: 'OPTEN_ADMIN' };
    // Opten Admin sem Acesso Assistido não entra diretamente nas rotas de tenant.
    assert.equal((await chamar('/api/clientes', { auth: optenAdmin })).status, 403);
});

test('validação: veículo, cliente, rota e usuário inválidos retornam 400 com detalhes', async () => {
    const gestor = { nivelAcesso: 'Gestor', perfil: 'ADMIN_EMPRESA' };
    const veic = await chamar('/api/frota', { metodo: 'POST', auth: gestor, corpo: { marca: 'F', placa: 'x', categoria: 'Carga' } });
    assert.equal(veic.status, 400);
    const campos = (await veic.json()).erros.map((e) => e.path);
    for (const c of ['modelo', 'categoria', 'placa', 'capacidadeCarga', 'quilometroPorLitro']) assert.ok(campos.includes(c), c);

    const cli = await chamar('/api/clientes', { metodo: 'POST', auth: gestor, corpo: { nome: 'A', tipoServico: 'Outro', urlMaps: 'não é url' } });
    assert.equal(cli.status, 400);

    const rota = await chamar('/api/rotas', { metodo: 'POST', auth: gestor, corpo: { nome: 'R', horizonte: 'Anual' } });
    assert.equal(rota.status, 400);

    const user = await chamar('/api/usuarios', { metodo: 'POST', auth: gestor, corpo: { nome: 'Ana', email: 'x', senha: 'abcdef' } });
    assert.equal(user.status, 400);

    const userComColabInvalido = await chamar('/api/usuarios', {
        metodo: 'POST', auth: gestor,
        corpo: { nome: 'Ana', email: 'ana@opten.com', senha: 'senha123', criarColaborador: { funcao: 'Invalida', horaInicioExpediente: 25 } },
    });
    assert.equal(userComColabInvalido.status, 400);

    const colabComUserInvalido = await chamar('/api/colaboradores', {
        metodo: 'POST', auth: gestor,
        corpo: { nome: 'Marcos', funcao: 'Técnico', horaInicioExpediente: 8, criarUsuario: { email: 'invalido', senha: 'abc' } },
    });
    assert.equal(colabComUserInvalido.status, 400);

    // Fase 3: EV sem autonomiaBaseKm é rejeitado; TipoServico com cor/prioridade inválidos é rejeitado
    const evSemAutonomia = await chamar('/api/frota', {
        metodo: 'POST', auth: gestor,
        corpo: { marca: 'BYD', modelo: 'Dolphin', propulsao: 'ELETRICO', categoria: 'Pessoas', anoFabricacao: 2025, placa: 'ELV1B23', capacidadeCarga: 5 },
    });
    assert.equal(evSemAutonomia.status, 400);
    const errosEv = (await evSemAutonomia.json()).erros.map((e) => e.path);
    assert.ok(errosEv.includes('autonomiaBaseKm'));

    const servInvalido = await chamar('/api/servicos', {
        metodo: 'POST', auth: gestor,
        corpo: { nome: 'X', cor: 'verde', veiculoPrioritario: 'AVIAO' },
    });
    assert.equal(servInvalido.status, 400);
});

test('onboarding exige aceite dos Termos de Uso e retorna documentos legais públicos', async () => {
    const docs = await chamar('/api/legal/documentos-ativos');
    assert.equal(docs.status, 200);
    const body = await docs.json();
    assert.ok(body.termosUso.hashDocumento && body.politicaPrivacidade.hashDocumento && body.dpa.hashDocumento && body.dpoEmail);

    const semAceite = await chamar('/api/onboarding/empresa', {
        metodo: 'POST',
        corpo: { nomeFantasia: 'Teste', nomeAdmin: 'Ana', email: 'ana@teste.com', senha: 'senha1234', aceiteTermos: false },
    });
    assert.equal(semAceite.status, 400);
});

test('login sem corpo válido é 400 e rota /api desconhecida é 404 JSON', async () => {
    assert.equal((await chamar('/api/login', { metodo: 'POST', corpo: {} })).status, 400);
    const r = await chamar('/api/nao-existe');
    assert.equal(r.status, 404);
    assert.equal((await r.json()).message, 'Rota não encontrada.');
});

test('PATCH aceita corpo parcial: não devolve erro de campo obrigatório', async () => {
    const gestor = { nivelAcesso: 'Gestor', perfil: 'ADMIN_EMPRESA' };
    const r = await chamar('/api/frota/ID_INVALIDO', { metodo: 'PATCH', auth: gestor, corpo: { marca: 'Fiat' } });
    assert.equal((await r.json()).erros, undefined);
});

test('hardening Fase 0: /api/saude reporta 503 quando MongoDB não está conectado e aplica CSP/Request-Id', async () => {
    const r = await chamar('/api/saude');
    assert.equal(r.status, 503);
    assert.deepEqual(await r.json(), { status: 'degraded', database: 'disconnected' });
    assert.ok(r.headers.get('content-security-policy')?.includes("default-src 'self'"));
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.ok(r.headers.get('x-request-id'));
});

test('hardening Fase 0: sanitizeNoSql remove operadores $ e chaves com ponto', () => {
    const req = {
        body: { email: { $ne: '' }, 'a.b': 1, ok: 'valor', aninhado: [{ $gt: 0, nome: 'x' }] },
        query: { $where: '1==1', filtro: 'ativo' },
        params: { id: '123' },
    };
    sanitizeNoSql(req, {}, () => {});
    assert.deepEqual(req.body, { email: {}, ok: 'valor', aninhado: [{ nome: 'x' }] });
    assert.deepEqual(req.query, { filtro: 'ativo' });
});

test('hardening Fase 0: CORS bloqueia origem externa fora da allowlist e aceita origem permitida', async () => {
    const bloqueada = await chamar('/api/saude', { headers: { Origin: 'https://malicioso.example' } });
    assert.equal(bloqueada.status, 403);

    process.env.CORS_ORIGINS = 'https://app.opten.com.br';
    try {
        const permitida = await chamar('/api/saude', { headers: { Origin: 'https://app.opten.com.br' } });
        assert.equal(permitida.headers.get('access-control-allow-origin'), 'https://app.opten.com.br');
    } finally {
        delete process.env.CORS_ORIGINS;
    }
});

test('hardening Fase 0: Swagger fica oculto em produção por padrão', async () => {
    const anterior = process.env.NODE_ENV;
    const swaggerAnterior = process.env.SWAGGER_ENABLED;
    process.env.NODE_ENV = 'production';
    delete process.env.SWAGGER_ENABLED;
    try {
        const r = await fetch(base + '/api-docs/');
        assert.equal(r.status, 404);
    } finally {
        process.env.NODE_ENV = anterior;
        if (swaggerAnterior === undefined) delete process.env.SWAGGER_ENABLED;
        else process.env.SWAGGER_ENABLED = swaggerAnterior;
    }
});

test('hardening Fase 0: validateEnv exige JWT_SECRET >= 32 chars e não trivial em produção', () => {
    const envBackup = { NODE_ENV: process.env.NODE_ENV, JWT_SECRET: process.env.JWT_SECRET, MONGODB_URL: process.env.MONGODB_URL };
    try {
        process.env.NODE_ENV = 'production';
        process.env.MONGODB_URL = 'mongodb://localhost:27017';
        process.env.JWT_SECRET = 'curto-16-chars!!';
        assert.throws(() => validateEnv(), /32 caracteres/);

        process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef';
        assert.doesNotThrow(() => validateEnv());
    } finally {
        Object.assign(process.env, envBackup);
    }
});
