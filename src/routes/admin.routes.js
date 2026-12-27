import { Router } from 'express';
import AdminController from '../controllers/admin.controller.js';
import { authenticator } from '../middlewares/auth.middleware.js';
import { requireOptenAdmin } from '../middlewares/authorization.middleware.js';

const router = Router();

// Todas as rotas abaixo são exclusivas do Painel Administrativo da Opten Solution.
router.use(authenticator, requireOptenAdmin);

router.get('/resumo', AdminController.resumo);
router.get('/empresas', AdminController.listarEmpresas);
router.post('/empresas', AdminController.criarEmpresa);
router.patch('/empresas/:id', AdminController.atualizarEmpresa);
router.post('/empresas/:id/acesso-assistido', AdminController.acessoAssistido);

router.get('/configuracoes', AdminController.obterConfiguracoes);
router.patch('/configuracoes', AdminController.atualizarConfiguracoes);

router.get('/chamados', AdminController.listarChamados);
router.patch('/chamados/:id', AdminController.atualizarChamado);
router.post('/chamados/:id/mensagens', AdminController.responderChamado);

router.get('/auditoria', AdminController.listarAuditoria);

export default router;
