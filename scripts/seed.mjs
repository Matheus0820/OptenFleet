// Popula a API Multi-Tenant com empresa demo, frota, equipe (com e sem login), clientes, chamado e rota semanal.
const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const EMAIL = process.env.SEED_EMAIL ?? 'gestor@opten.com';
const SENHA = process.env.SEED_SENHA ?? 'senha1234';
const ADMIN_EMAIL = process.env.OPTEN_ADMIN_EMAIL ?? 'admin@optensolution.com';
const ADMIN_SENHA = process.env.OPTEN_ADMIN_SENHA ?? 'Opten@2026';

const chamar = async (metodo, caminho, corpo, token) => {
    const r = await fetch(BASE + caminho, {
        method: metodo,
        headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
        body: corpo && JSON.stringify(corpo),
    });
    const dados = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`${metodo} ${caminho} → ${r.status} ${JSON.stringify(dados)}`);
    return dados;
};

// 1) Cria empresa demo via onboarding (ou faz login se já existir).
let token;
let empresaId;
try {
    const onb = await chamar('POST', '/api/onboarding/empresa', {
        nomeFantasia: 'Solar RN Energia',
        razaoSocial: 'Solar RN Energia Fotovoltaica Ltda',
        cnpj: '12.345.678/0001-99',
        nomeAdmin: 'Gestor Opt.en',
        email: EMAIL,
        senha: SENHA,
        aceiteTermos: true,
    });
    token = onb.token_user;
    empresaId = onb.empresa?.id;
} catch {
    const login = await chamar('POST', '/api/login', { email: EMAIL, senha: SENHA });
    token = login.token_user;
    empresaId = login.empresa?.id;
}

// Promove empresa demo para plano Pro usando o Painel Opten Admin (se disponível).
try {
    const adminLogin = await chamar('POST', '/api/login', { email: ADMIN_EMAIL, senha: ADMIN_SENHA });
    if (empresaId) {
        await chamar('PATCH', `/api/admin/empresas/${empresaId}`, { plano: 'Pro', status: 'ATIVA' }, adminLogin.token_user);
    }
} catch { /* sem admin bootstrap, segue com Starter */ }

const post = (c, b) => chamar('POST', c, b, token);

for (const v of [
    { marca: 'Toyota', modelo: 'Hilux', categoria: 'Insumos', anoFabricacao: 2023, placa: 'OPT2A25', capacidadeCarga: 12, capacidadeMaximaTanque: 80, quilometroPorLitro: 10 },
    { marca: 'Renault', modelo: 'Master', categoria: 'Pessoas', anoFabricacao: 2022, placa: 'ENT1A10', capacidadeCarga: 15, capacidadeMaximaTanque: 80, quilometroPorLitro: 12 },
]) await post('/api/frota', v).catch((e) => console.log('·', e.message.slice(0, 90)));

// Colaboradores com login vinculado
for (const [nome, funcao, inicio, perfil] of [
    ['Carlos Oliveira', 'Técnico', 8, 'TECNICO_CAMPO'],
    ['Ana Costa', 'Ajudante', 9, 'TECNICO_CAMPO'],
    ['Júlio Mota', 'Estagiário', 8, 'TECNICO_CAMPO'],
]) {
    try {
        const u = await post('/api/usuarios', { nome, email: `${nome.split(' ')[0].toLowerCase()}@opten.com`, senha: 'senha1234', perfil });
        await post('/api/colaboradores', { nome, user_id: u.id, funcao, horaInicioExpediente: inicio });
    } catch (e) { console.log('·', e.message.slice(0, 90)); }
}

// Colaborador SEM login (apenas equipe de campo — demonstra desacoplamento!)
await post('/api/colaboradores', { nome: 'Marcos Ajudante (Campo)', funcao: 'Ajudante', horaInicioExpediente: 8 }).catch(() => {});

// Clientes na região do depósito (Natal/RN).
const clientes = [
    ['Residência Silva', 'Instalação', -5.841485, -35.201049], ['Fazenda Solar Norte', 'Manutenção', -5.836854, -35.211671],
    ['Comércio Bom Preço', 'Instalação', -5.834968, -35.203837], ['Clínica Vida', 'Manutenção', -5.847698, -35.194750],
    ['Escola Municipal', 'Instalação', -5.842788, -35.206289], ['Padaria Central', 'Manutenção', -5.835460, -35.201172],
    ['Hotel Praia Azul', 'Instalação', -5.844917, -35.202744], ['Galpão Logística', 'Manutenção', -5.845226, -35.196394],
];
for (const [nome, tipoServico, latitude, longitude] of clientes) {
    await post('/api/clientes', { nome, tipoServico, urlMaps: `https://www.google.com/maps/@${latitude},${longitude},17z` }).catch((e) => console.log('·', e.message.slice(0, 90)));
}

// Chamado de suporte de exemplo para o Painel Opten Admin
await post('/api/suporte/chamados', {
    titulo: 'Dúvida sobre expansão de frota elétrica',
    categoria: 'Financeiro/Plano',
    prioridade: 'Média',
    mensagem: 'Olá equipe Opten! Vamos adquirir 2 vans elétricas no próximo mês e gostaríamos de saber se o plano Pro já suporta.',
}).catch(() => {});

const rota = await post('/api/rotas', { nome: 'Rota Solar A1', horizonte: 'Semanal' });
console.log(`Seed concluído. Rota "${rota.nome}": ${rota.resumo.atendidos}/${rota.resumo.destinos} clientes, ${rota.resumo.distanciaKm} km, ${rota.resumo.co2Kg} kg CO₂.`);
console.log(`Empresa Demo (Solar RN Energia): ${EMAIL} / ${SENHA}`);
console.log(`Painel Opten Solution (Admin):   ${ADMIN_EMAIL} / ${ADMIN_SENHA}`);
