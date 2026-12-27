import { body } from 'express-validator';
import { campo } from './helpers.js';
import { PERFIS_EMPRESA, PERMISSOES } from '../config/permissoes.js';

const regras = (patch) => [
    campo(patch, 'nome', 'O nome do usuário').trim().isLength({ min: 2 }).withMessage('O nome deve ter no mínimo 2 caracteres'),
    campo(patch, 'email', 'O e-mail').trim().isEmail().withMessage('Informe um e-mail válido'),
    body('nivelAcesso').optional().isIn(['Colaborador', 'Gestor']).withMessage('O nível de acesso deve ser: Colaborador ou Gestor'),
    body('perfil').optional().isIn(Object.keys(PERFIS_EMPRESA)).withMessage('Perfil de acesso inválido'),
    body('permissoes').optional().isArray().withMessage('permissoes deve ser uma lista')
        .custom((arr) => arr.every((p) => PERMISSOES.includes(p))).withMessage('Contém permissão inválida'),
    body('ativo').optional().isBoolean().withMessage('ativo deve ser booleano'),
    campo(patch, 'senha', 'A senha')
        .isLength({ min: 6 }).withMessage('A senha deve ter no mínimo 6 caracteres')
        .matches(/\d/).withMessage('A senha deve conter pelo menos um número'),
];

export const regrasValidacaoUsuario = regras(false);
export const regrasValidacaoUsuarioPatch = regras(true);
export default regrasValidacaoUsuario;
