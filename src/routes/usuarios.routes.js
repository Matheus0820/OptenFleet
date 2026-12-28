import { Router } from 'express';
import UsuarioController from '../controllers/usuarios.controller.js';
import validatorUsuarios, { regrasValidacaoUsuarioPatch } from '../validators/usuarios.validator.js';
import verificarErros from '../middlewares/validator.middleware.js';
import { authenticator } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenant.middleware.js';
import { requirePermission } from '../middlewares/authorization.middleware.js';

const router = Router();

// Cadastro público de usuários fechado: apenas gestores autenticados da empresa gerenciam usuários e convites.
router.use(authenticator, tenantGuard());

router.get('/permissoes/catalogo', requirePermission('usuarios:ver'), UsuarioController.catalogoPermissoes);
router.get('/convites', requirePermission('usuarios:ver'), UsuarioController.listarConvites);
router.post('/convites', requirePermission('usuarios:gerenciar'), UsuarioController.criarConvite);
router.delete('/convites/:id', requirePermission('usuarios:gerenciar'), UsuarioController.cancelarConvite);

router.get('/', requirePermission('usuarios:ver'), UsuarioController.findAll);
router.post('/', requirePermission('usuarios:gerenciar'), validatorUsuarios, verificarErros, UsuarioController.create);
router.post('/:id/reenviar-link-senha', requirePermission('usuarios:gerenciar'), UsuarioController.reenviarLinkSenha);
router.get('/:id', requirePermission('usuarios:ver'), UsuarioController.findById);
router.put('/:id', requirePermission('usuarios:gerenciar'), regrasValidacaoUsuarioPatch, verificarErros, UsuarioController.put);
router.patch('/:id', requirePermission('usuarios:gerenciar'), regrasValidacaoUsuarioPatch, verificarErros, UsuarioController.patch);
router.delete('/:id', requirePermission('usuarios:gerenciar'), UsuarioController.delete);

export default router;
