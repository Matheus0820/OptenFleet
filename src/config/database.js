import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

const connectDB = async () => {
    await mongoose.connect(env.mongoUrl, { dbName: 'optenfleet' });
    logger.info('MongoDB conectado com sucesso!');
};

export default connectDB;
