import { Router } from 'express';
import AdminController from '../controllers/admin.controller.js';
import AdminCatalogoController, { uploadCatalogo } from '../controllers/admin-catalogo.controller.js';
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

router.get('/faturamento', AdminController.faturamento);
router.get('/faturamento/pdf', AdminController.faturamentoPdf);
router.get('/faturamento/planilha', AdminController.faturamentoPlanilha);

router.get('/email/status', AdminController.emailStatus);
router.post('/email/testar', AdminController.emailTestar);

router.get('/catalogo', AdminCatalogoController.listar);
router.post('/catalogo', AdminCatalogoController.criar);
router.post('/catalogo/importar', uploadCatalogo.single('arquivo'), AdminCatalogoController.importar);
router.patch('/catalogo/:id', AdminCatalogoController.atualizar);
router.delete('/catalogo/:id', AdminCatalogoController.remover);

export default router;
