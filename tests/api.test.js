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

const token = (nivelAcesso) => jwt.sign({ id: '64b000000000000000000001', nivelAcesso }, process.env.JWT_SECRET);
const chamar = (caminho, { metodo = 'GET', corpo, nivel, headers = {} } = {}) =>
    fetch(base + caminho, {
        method: metodo,
        headers: {
            'Content-Type': 'application/json',
            ...(nivel && { Authorization: `Bearer ${token(nivel)}` }),
            ...headers,
        },
        body: corpo && JSON.stringify(corpo),
    });

test('rotas protegidas exigem token', async () => {
    for (const c of ['/api/clientes', '/api/frota', '/api/rotas', '/api/dashboard', '/api/usuarios']) {
        assert.equal((await chamar(c)).status, 401, c);
    }
    const ruim = await fetch(base + '/api/clientes', { headers: { Authorization: 'Bearer lixo' } });
    assert.equal(ruim.status, 401);
});

test('Colaborador não escreve em clientes/frota/rotas nem lê frota', async () => {
    assert.equal((await chamar('/api/clientes', { metodo: 'POST', nivel: 'Colaborador', corpo: {} })).status, 403);
    assert.equal((await chamar('/api/frota', { nivel: 'Colaborador' })).status, 403);
    assert.equal((await chamar('/api/rotas', { metodo: 'POST', nivel: 'Colaborador', corpo: {} })).status, 403);
    assert.equal((await chamar('/api/relatorios/emissoes', { nivel: 'Colaborador' })).status, 403);
});

test('validação: veículo, cliente, rota e usuário inválidos retornam 400 com detalhes', async () => {
    const veic = await chamar('/api/frota', { metodo: 'POST', nivel: 'Gestor', corpo: { marca: 'F', placa: 'x', categoria: 'Carga' } });
    assert.equal(veic.status, 400);
    const campos = (await veic.json()).erros.map((e) => e.path);
    for (const c of ['modelo', 'categoria', 'placa', 'capacidadeCarga', 'quilometroPorLitro']) assert.ok(campos.includes(c), c);

    const cli = await chamar('/api/clientes', { metodo: 'POST', nivel: 'Gestor', corpo: { nome: 'A', tipoServico: 'Outro', urlMaps: 'não é url' } });
    assert.equal(cli.status, 400);

    const rota = await chamar('/api/rotas', { metodo: 'POST', nivel: 'Gestor', corpo: { nome: 'R', horizonte: 'Anual' } });
    assert.equal(rota.status, 400);

    const user = await chamar('/api/usuarios', { metodo: 'POST', corpo: { nome: 'Ana', email: 'x', senha: 'abcdef' } });
    assert.equal(user.status, 400);
});

test('login sem corpo válido é 400 e rota /api desconhecida é 404 JSON', async () => {
    assert.equal((await chamar('/api/login', { metodo: 'POST', corpo: {} })).status, 400);
    const r = await chamar('/api/nao-existe');
    assert.equal(r.status, 404);
    assert.equal((await r.json()).message, 'Rota não encontrada.');
});

test('PATCH aceita corpo parcial: não devolve erro de campo obrigatório', async () => {
    // Sem MongoDB nos testes, o que importa é não ser barrado pela validação (erros[]).
    const r = await chamar('/api/frota/ID_INVALIDO', { metodo: 'PATCH', nivel: 'Gestor', corpo: { marca: 'Fiat' } });
    assert.equal((await r.json()).erros, undefined);
});

test('hardening Fase 0: /api/saude reporta 503 quando MongoDB não está conectado e aplica CSP/Request-Id', async () => {
    const r = await chamar('/api/saude');
    assert.equal(r.status, 503);
    assert.deepEqual(await r.json(), { status: 'degraded', database: 'disconnected' });
    assert.ok(r.headers.get('content-security-policy')?.includes("default-src 'self'"));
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
    process.env.NODE_ENV = 'production';
    try {
        const r = await fetch(base + '/api-docs/');
        assert.equal(r.status, 404);
    } finally {
        process.env.NODE_ENV = anterior;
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
