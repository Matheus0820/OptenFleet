export const authorization = (...roles) => {
    return (req, res, next) => {
        if (req.usuario?.escopo === 'OPTEN_ADMIN') return next();
        const userRole = req.usuario?.nivelAcesso;
        if (!roles.includes(userRole)) {
            return res.status(403).json({ message: 'Usuário não autorizado!' });
        }
        return next();
    };
};

// Autorização granular por permissão atômica (RBAC).
export const requirePermission = (...permissoesNecessarias) => {
    return (req, res, next) => {
        const u = req.usuario;
        if (!u) return res.status(401).json({ message: 'Não autenticado.' });
        if (u.escopo === 'OPTEN_ADMIN' || u.permissoes?.includes('*')) return next();

        const ok = permissoesNecessarias.every((p) => u.permissoes?.includes(p));
        if (!ok) {
            return res.status(403).json({ message: 'Permissão insuficiente para esta ação.' });
        }
        return next();
    };
};

// Exclusivo para o painel administrativo da Opten Solution.
export const requireOptenAdmin = (req, res, next) => {
    if (req.usuario?.escopo !== 'OPTEN_ADMIN') {
        return res.status(403).json({ message: 'Acesso restrito à administração da Opten Solution.' });
    }
    return next();
};
