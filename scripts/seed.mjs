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
    {
        marca: 'Toyota', modelo: 'Hilux', versao: '2.8 Turbo Diesel 4x4 Cabine Dupla', propulsao: 'DIESEL',
        categoria: 'Insumos', anoFabricacao: 2023, placa: 'OPT2A25', capacidadeCarga: 12, capacidadeCargaKg: 1000,
        capacidadePessoas: 5, capacidadeMaximaTanque: 80, quilometroPorLitro: 10, autonomiaBaseKm: 800, alturaMetros: 1.82,
        emissoes: { co2GPorKm: 238, noxGPorKm: 0.08, coGPorKm: 0.22, mpGPorKm: 0.005 },
    },
    {
        marca: 'Renault', modelo: 'Master', versao: 'Furgão L2H2 2.3 dCi Diesel', propulsao: 'DIESEL',
        categoria: 'Pessoas', anoFabricacao: 2022, placa: 'ENT1A10', capacidadeCarga: 15, capacidadeCargaKg: 1500,
        capacidadePessoas: 15, capacidadeMaximaTanque: 80, quilometroPorLitro: 10.2, autonomiaBaseKm: 816, alturaMetros: 2.5,
        emissoes: { co2GPorKm: 245, noxGPorKm: 0.09, coGPorKm: 0.24, mpGPorKm: 0.006 },
    },
    {
        marca: 'Renault', modelo: 'Kangoo E-Tech', versao: 'Furgão 100% Elétrico 45 kWh', propulsao: 'ELETRICO',
        categoria: 'Insumos', anoFabricacao: 2025, placa: 'ELV3E26', capacidadeCarga: 8, capacidadeCargaKg: 800,
        capacidadePessoas: 2, capacidadeBateriaKwh: 45, consumoKwhPorKm: 0.214, autonomiaBaseKm: 210, alturaMetros: 1.86,
        emissoes: { co2GPorKm: 0, noxGPorKm: 0, coGPorKm: 0, mpGPorKm: 0 },
    },
]) await post('/api/frota', v).catch((e) => console.log('·', e.message.slice(0, 90)));

// Tipo de serviço personalizado (além dos padrões Instalação e Manutenção)
await post('/api/servicos', {
    nome: 'Vistoria Técnica',
    descricao: 'Levantamento de telhado, medição elétrica e viabilidade para sistema solar.',
    cor: '#f59e0b',
    icone: 'clipboard',
    duracaoPadraoMin: 45,
    demandaCargaPadrao: 1,
    veiculoPrioritario: 'ELETRICO',
    equipeMinima: { quantidade: 1, funcoesObrigatorias: ['Técnico'], habilidadesObrigatorias: ['Vistoria', 'NR-35'] },
}).catch(() => {});

// Colaboradores com login vinculado (com qualificações, CNH e custo/hora)
const colabsCriados = [];
for (const c of [
    { nome: 'Carlos Oliveira', funcao: 'Técnico', inicio: 8, perfil: 'TECNICO_CAMPO', podeDirigir: true, categoriaCnh: 'B', custoHora: 48, metaUtilizacaoPct: 80, habilidades: ['NR-10', 'NR-35', 'Inversor', 'Vistoria'] },
    { nome: 'Ana Costa', funcao: 'Ajudante', inicio: 9, perfil: 'TECNICO_CAMPO', podeDirigir: true, categoriaCnh: 'B', custoHora: 32, metaUtilizacaoPct: 80, habilidades: ['NR-35', 'Telhado'] },
    { nome: 'Júlio Mota', funcao: 'Estagiário', inicio: 8, perfil: 'TECNICO_CAMPO', podeDirigir: false, categoriaCnh: '', custoHora: 22, metaUtilizacaoPct: 75, habilidades: ['Vistoria'] },
]) {
    try {
        const u = await post('/api/usuarios', { nome: c.nome, email: `${c.nome.split(' ')[0].toLowerCase()}@opten.com`, senha: 'senha1234', perfil: c.perfil });
        const col = await post('/api/colaboradores', {
            nome: c.nome, user_id: u.id, funcao: c.funcao, horaInicioExpediente: c.inicio,
            podeDirigir: c.podeDirigir, categoriaCnh: c.categoriaCnh, custoHora: c.custoHora,
            metaUtilizacaoPct: c.metaUtilizacaoPct, habilidades: c.habilidades,
        });
        colabsCriados.push(col);
    } catch (e) { console.log('·', e.message.slice(0, 90)); }
}

// Colaborador SEM login (apenas equipe de campo — demonstra desacoplamento!)
const marcos = await post('/api/colaboradores', {
    nome: 'Marcos Ajudante (Campo)', funcao: 'Ajudante', horaInicioExpediente: 8,
    podeDirigir: true, categoriaCnh: 'D', custoHora: 34, metaUtilizacaoPct: 80, habilidades: ['NR-35', 'Telhado'],
}).catch(() => null);
if (marcos) colabsCriados.push(marcos);

// Apontamentos de jornada no mês atual para popular o Banco de Horas
const hojeIso = new Date().toISOString().slice(0, 10);
if (colabsCriados[0]?.id) {
    await post(`/api/colaboradores/${colabsCriados[0].id}/jornada`, {
        data: hojeIso, minutosRotaPrevisto: 360, minutosMargemPrevisto: 54, minutosRealizados: 390,
        observacao: 'Atendimento Rota Solar A1 — Zona Sul',
    }).catch(() => {});
}
if (colabsCriados[1]?.id) {
    await post(`/api/colaboradores/${colabsCriados[1].id}/jornada`, {
        data: hojeIso, minutosRotaPrevisto: 300, minutosMargemPrevisto: 45, minutosRealizados: 320,
        observacao: 'Apoio instalação Residência Silva',
    }).catch(() => {});
}

// Clientes na região do depósito (Natal/RN).
const clientes = [
    ['Residência Silva', 'Instalação', -5.841485, -35.201049], ['Fazenda Solar Norte', 'Manutenção', -5.836854, -35.211671],
    ['Comércio Bom Preço', 'Instalação', -5.834968, -35.203837], ['Clínica Vida', 'Vistoria Técnica', -5.847698, -35.194750],
    ['Escola Municipal', 'Instalação', -5.842788, -35.206289], ['Padaria Central', 'Manutenção', -5.835460, -35.201172],
    ['Hotel Praia Azul', 'Instalação', -5.844917, -35.202744], ['Galpão Logística', 'Vistoria Técnica', -5.845226, -35.196394],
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
