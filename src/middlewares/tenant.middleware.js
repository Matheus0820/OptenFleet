import mongoose from 'mongoose';
import Empresa from '../models/empresas.model.js';

// Isolamento estrito Multi-Tenant: empresaId sempre vem do JWT validado (nunca de req.body).
export const tenantGuard = ({ permitirSuspensa = false } = {}) => async (req, res, next) => {
    const empresaId = req.usuario?.empresaId;
    if (!empresaId) {
        return res.status(403).json({
            message: req.usuario?.escopo === 'OPTEN_ADMIN'
                ? 'Use o Painel Opten Solution ou inicie um Acesso Assistido em uma empresa.'
                : 'Usuário sem empresa vinculada.',
        });
    }

    req.empresaId = String(empresaId);

    if (mongoose.connection.readyState === 1) {
        try {
            const empresa = await Empresa.findById(empresaId).lean();
            if (!empresa || !empresa.ativo) {
                return res.status(403).json({ message: 'Empresa inativa ou não encontrada.' });
            }
            if (!permitirSuspensa && empresa.status === 'SUSPENSA') {
                return res.status(403).json({ message: 'Conta da empresa suspensa. Abra um chamado com o suporte da Opten Solution.' });
            }
            req.empresa = empresa;
        } catch (err) {
            return next(err);
        }
    }

    return next();
};
