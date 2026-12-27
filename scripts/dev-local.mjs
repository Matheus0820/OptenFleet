// Sobe a aplicação localmente para demonstração/testes com MongoDB em memória + seed automático.
// Uso: npm run dev:demo (estritamente fora de produção).
import crypto from 'crypto';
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
process.env.OSRM_URL = process.env.OSRM_URL ?? '';
process.env.SWAGGER_ENABLED = 'true';
process.env.BCRYPT_ROUNDS = '10';

const { default: app } = await import('../src/app.js');
const { default: connectDB } = await import('../src/config/database.js');
const { env } = await import('../src/config/env.js');

await connectDB();

const server = app.listen(env.port, async () => {
    const baseUrl = `http://localhost:${env.port}`;
    console.log(`\n🚀 Opten Fleet (Modo Demo Local) rodando em ${baseUrl}`);
    console.log(`📚 Swagger UI: ${baseUrl}/api-docs`);
    console.log(`🩺 Healthcheck: ${baseUrl}/api/saude`);

    if (process.env.SKIP_SEED !== 'true') {
        try {
            process.env.BASE_URL = baseUrl;
            await import('./seed.mjs');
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
