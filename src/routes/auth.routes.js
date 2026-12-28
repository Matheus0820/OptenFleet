import { Router } from 'express';
import AuthController from '../controllers/auth.controller.js';
import AdminController from '../controllers/admin.controller.js';
import { authenticator } from '../middlewares/auth.middleware.js';
import { loginRateLimit } from '../middlewares/security.middleware.js';
import { receberUploadImagem } from '../services/upload.service.js';

const router = Router();

// Fluxos públicos controlados (protegidos por rate limit + Turnstile CAPTCHA)
router.post('/login', loginRateLimit, AuthController.login);
router.post('/onboarding/empresa', loginRateLimit, AuthController.onboardingEmpresa);
router.post('/auth/aceitar-convite', loginRateLimit, AuthController.aceitarConvite);
router.post('/auth/esqueci-senha', loginRateLimit, AuthController.esqueciSenha);
router.get('/auth/token-senha/:token', AuthController.validarTokenSenha);
router.post('/auth/definir-senha', loginRateLimit, AuthController.definirSenha);
router.post('/auth/refresh', AuthController.refresh);
router.get('/legal/documentos-ativos', AuthController.documentosLegais);

// Fluxos autenticados de sessão, perfil e atividade (Idle Session Timeout)
router.get('/auth/me', authenticator, AuthController.me);
router.patch('/auth/perfil', authenticator, AuthController.atualizarPerfil);
router.post('/auth/perfil/avatar', authenticator, receberUploadImagem('arquivo'), AuthController.uploadAvatar);
router.delete('/auth/perfil/avatar', authenticator, AuthController.removerAvatar);
router.post('/auth/ping', authenticator, AuthController.ping);
router.post('/auth/logout', authenticator, AuthController.logout);
router.post('/auth/encerrar-acesso-assistido', authenticator, AdminController.encerrarAcessoAssistido);

export default router;
