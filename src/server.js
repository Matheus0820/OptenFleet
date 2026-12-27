import mongoose from 'mongoose';
import app from './app.js';
import connectDB from './config/database.js';
import { env, validateEnv } from './config/env.js';
import { logger } from './utils/logger.js';

let server;

const encerrar = async (sinal) => {
    logger.info({ sinal }, 'Encerrando servidor com segurança...');
    const timeout = setTimeout(() => {
        logger.error('Tempo limite de encerramento excedido; forçando saída.');
        process.exit(1);
    }, 10_000);
    timeout.unref();

    try {
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
        if (mongoose.connection.readyState !== 0) {
            await mongoose.disconnect();
        }
        logger.info('Servidor e banco desconectados com sucesso.');
        process.exit(0);
    } catch (error) {
        logger.error({ err: error }, 'Erro ao encerrar servidor');
        process.exit(1);
    }
};

process.on('SIGTERM', () => encerrar('SIGTERM'));
process.on('SIGINT', () => encerrar('SIGINT'));

try {
    validateEnv();
    await connectDB();
    server = app.listen(env.port, () => {
        logger.info(
            { port: env.port, env: env.nodeEnv, swagger: env.swaggerEnabled },
            `Servidor iniciado — API: http://localhost:${env.port}/api${env.swaggerEnabled ? ` | Docs: http://localhost:${env.port}/api-docs` : ''}`,
        );
    });
} catch (error) {
    logger.error({ err: error }, `Falha ao iniciar: ${error.message}`);
    process.exit(1);
}
