import { body } from 'express-validator';
import { campo } from './helpers.js';
import { PERFIS_EMPRESA, PERMISSOES } from '../config/permissoes.js';
import { FUNCOES } from '../models/colaboradores.model.js';

const regras = (patch) => [
    campo(patch, 'nome', 'O nome do usuário').trim().isLength({ min: 2 }).withMessage('O nome deve ter no mínimo 2 caracteres'),
    campo(patch, 'email', 'O e-mail').trim().isEmail().withMessage('Informe um e-mail válido'),
    body('nivelAcesso').optional().isIn(['Colaborador', 'Gestor']).withMessage('O nível de acesso deve ser: Colaborador ou Gestor'),
    body('perfil').optional().isIn(Object.keys(PERFIS_EMPRESA)).withMessage('Perfil de acesso inválido'),
    body('permissoes').optional().isArray().withMessage('permissoes deve ser uma lista')
        .custom((arr) => arr.every((p) => PERMISSOES.includes(p))).withMessage('Contém permissão inválida'),
    body('ativo').optional().isBoolean().withMessage('ativo deve ser booleano'),
    body('colaboradorId').optional({ values: 'falsy' }).isMongoId().withMessage('colaboradorId inválido'),
    body('criarColaborador').optional({ values: 'null' }).isObject().withMessage('criarColaborador deve ser um objeto'),
    body('criarColaborador.funcao').if(body('criarColaborador').exists({ values: 'null' }))
        .isIn(FUNCOES).withMessage('Função do colaborador inválida'),
    body('criarColaborador.horaInicioExpediente').if(body('criarColaborador').exists({ values: 'null' }))
        .isInt({ min: 0, max: 23 }).withMessage('Hora de início deve ser entre 0 e 23').toInt(),
    body('enviarLinkSenha').optional().isBoolean().withMessage('enviarLinkSenha deve ser booleano'),
    ...(patch
        ? [
            body('senha').optional()
                .isLength({ min: 6 }).withMessage('A senha deve ter no mínimo 6 caracteres')
                .matches(/\d/).withMessage('A senha deve conter pelo menos um número'),
        ]
        : [
            body('senha')
                .if((_v, { req }) => !req.body?.enviarLinkSenha)
                .notEmpty().withMessage('A senha é obrigatória')
                .isLength({ min: 6 }).withMessage('A senha deve ter no mínimo 6 caracteres')
                .matches(/\d/).withMessage('A senha deve conter pelo menos um número'),
        ]),
];

export const regrasValidacaoUsuario = regras(false);
export const regrasValidacaoUsuarioPatch = regras(true);
export default regrasValidacaoUsuario;
