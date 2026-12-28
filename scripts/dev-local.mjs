// Sobe a aplicação localmente para demonstração/testes com MongoDB em memória + seed Multi-Tenant automático.
// Uso: npm run dev:demo (estritamente fora de produção).
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

if (process.env.NODE_ENV === 'production') {
    console.error('dev-local.mjs não deve ser usado em produção.');
    process.exit(1);
}

const mongod = await MongoMemoryServer.create({
    binary: { version: process.env.MONGOMS_VERSION || '7.0.14' },
    instance: { launchTimeout: 60_000 },
});
process.env.MONGODB_URL = mongod.getUri();
process.env.JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
process.env.PORT = process.env.PORT || '3000';
process.env.OSRM_URL = process.env.OSRM_URL ?? 'https://routing.openstreetmap.de/routed-car';
process.env.SWAGGER_ENABLED = 'true';
process.env.BCRYPT_ROUNDS = '10';
process.env.OPTEN_ADMIN_EMAIL = process.env.OPTEN_ADMIN_EMAIL || 'admin@optensolution.com';
process.env.OPTEN_ADMIN_SENHA = process.env.OPTEN_ADMIN_SENHA || 'Opten@2026';

const { default: app } = await import('../src/app.js');
const { default: connectDB } = await import('../src/config/database.js');
const { env } = await import('../src/config/env.js');
const { default: Usuario } = await import('../src/models/usuarios.model.js');

await connectDB();

// Cria Super Admin da Opten Solution no modo demo.
if (!(await Usuario.exists({ escopo: 'OPTEN_ADMIN' }))) {
    await Usuario.create({
        nome: 'Admin Opten Solution',
        email: env.optenAdminEmail.toLowerCase(),
        escopo: 'OPTEN_ADMIN',
        empresa: null,
        nivelAcesso: 'Gestor',
        perfil: 'OPTEN_ADMIN',
        permissoes: [],
        ativo: true,
        senha: await bcrypt.hash(env.optenAdminSenha, env.bcryptRounds),
    });
}

const server = app.listen(env.port, async () => {
    const baseUrl = `http://localhost:${env.port}`;
    console.log(`\n🚀 Opten Fleet (Modo Demo Multi-Tenant) rodando em ${baseUrl}`);
    console.log(`🛡️  Painel Opten Admin: ${env.optenAdminEmail} / ${env.optenAdminSenha}`);
    console.log(`📚 Swagger UI: ${baseUrl}/api-docs`);
    console.log(`🩺 Healthcheck: ${baseUrl}/api/saude`);

    if (process.env.SKIP_SEED !== 'true') {
        try {
            process.env.BASE_URL = baseUrl;
            await import('./seed.mjs');

            // Popula histórico realista de faturas (6 meses) para o relatório financeiro do Painel Opten Admin
            const { default: Empresa } = await import('../src/models/empresas.model.js');
            const { default: Fatura } = await import('../src/models/fatura.model.js');
            if ((await Fatura.countDocuments()) === 0) {
                const empresas = await Empresa.find().lean();
                const empBase = empresas[0];
                if (empBase) {
                    const agora = new Date();
                    const dtMes = (offsetMeses, dia = 12) => new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() - offsetMeses, dia, 14, 0, 0));
                    const amostras = [
                        { off: 5, plano: 'Starter', ciclo: 'MENSAL', forma: 'PIX', valor: 149, status: 'PAGA' },
                        { off: 5, plano: 'Pro', ciclo: 'MENSAL', forma: 'BOLETO', valor: 349, status: 'PAGA' },
                        { off: 4, plano: 'Starter', ciclo: 'MENSAL', forma: 'PIX', valor: 149, status: 'PAGA' },
                        { off: 4, plano: 'Pro', ciclo: 'MENSAL', forma: 'CARTAO', valor: 349, status: 'PAGA' },
                        { off: 4, plano: 'Starter', ciclo: 'ANUAL', forma: 'PIX', valor: 1524, status: 'PAGA' },
                        { off: 3, plano: 'Pro', ciclo: 'MENSAL', forma: 'PIX', valor: 349, status: 'PAGA' },
                        { off: 3, plano: 'Pro', ciclo: 'MENSAL', forma: 'BOLETO', valor: 349, status: 'PAGA' },
                        { off: 3, plano: 'Enterprise', ciclo: 'MENSAL', forma: 'CARTAO', valor: 899, status: 'PAGA' },
                        { off: 2, plano: 'Starter', ciclo: 'MENSAL', forma: 'PIX', valor: 149, status: 'PAGA' },
                        { off: 2, plano: 'Pro', ciclo: 'ANUAL', forma: 'PIX', valor: 3348, status: 'PAGA' },
                        { off: 2, plano: 'Enterprise', ciclo: 'MENSAL', forma: 'BOLETO', valor: 899, status: 'PAGA' },
                        { off: 1, plano: 'Starter', ciclo: 'MENSAL', forma: 'PIX', valor: 149, status: 'PAGA' },
                        { off: 1, plano: 'Pro', ciclo: 'MENSAL', forma: 'CARTAO', valor: 349, status: 'PAGA' },
                        { off: 1, plano: 'Pro', ciclo: 'ANUAL', forma: 'PIX', valor: 3348, status: 'PAGA' },
                        { off: 1, plano: 'Enterprise', ciclo: 'MENSAL', forma: 'BOLETO', valor: 899, status: 'PAGA' },
                        { off: 0, plano: 'Starter', ciclo: 'MENSAL', forma: 'PIX', valor: 149, status: 'PAGA' },
                        { off: 0, plano: 'Starter', ciclo: 'ANUAL', forma: 'PIX', valor: 1524, status: 'PAGA' },
                        { off: 0, plano: 'Pro', ciclo: 'MENSAL', forma: 'CARTAO', valor: 349, status: 'PAGA' },
                        { off: 0, plano: 'Pro', ciclo: 'ANUAL', forma: 'PIX', valor: 3348, status: 'PAGA' },
                        { off: 0, plano: 'Enterprise', ciclo: 'MENSAL', forma: 'BOLETO', valor: 899, status: 'PAGA' },
                        { off: 0, plano: 'Enterprise', ciclo: 'ANUAL', forma: 'PIX', valor: 8088, status: 'PAGA' },
                        { off: 0, plano: 'Pro', ciclo: 'MENSAL', forma: 'BOLETO', valor: 349, status: 'PENDENTE' },
                    ];
                    await Fatura.insertMany(amostras.map((a, idx) => {
                        const d = dtMes(a.off, Math.min(25, 5 + (idx % 18)));
                        return {
                            empresa: empBase._id,
                            provedor: 'SIMULADO',
                            idExterno: `seed_fat_${idx + 1}`,
                            plano: a.plano,
                            ciclo: a.ciclo,
                            formaPagamento: a.forma,
                            valorReais: a.valor,
                            status: a.status,
                            vencimentoEm: d,
                            pagaEm: a.status === 'PAGA' ? d : null,
                            createdAt: d,
                            updatedAt: d,
                        };
                    }));
                }
            }
        } catch (err) {
            console.error('Aviso ao rodar seed:', err.message);
        }
    }
});

const encerrar = async () => {
    server.close();
    await mongoose.disconnect().catch(() => {});
    await mongod.stop().catch(() => {});
    process.exit(0);
};

process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);
