import { body } from 'express-validator';
import { campo } from './helpers.js';
import { PERFIS_EMPRESA, PERMISSOES } from '../config/permissoes.js';
import { CATEGORIAS_CNH } from '../models/colaboradores.model.js';

const regras = (patch) => [
    // Colaborador pode ser cadastrado COM usuário existente, CRIANDO um novo acesso ou SEM login.
    body('user_id').optional({ values: 'falsy' }).isMongoId().withMessage('user_id deve ser o ID de um usuário válido'),
    body('nome').optional({ values: 'falsy' }).trim().isLength({ min: 2 }).withMessage('O nome deve ter no mínimo 2 caracteres'),
    campo(patch, 'funcao', 'A função')
        .isIn(['Ajudante', 'Técnico', 'Engenheiro', 'Estagiário'])
        .withMessage('A função deve ser: Ajudante, Técnico, Engenheiro ou Estagiário'),
    campo(patch, 'horaInicioExpediente', 'A hora de início do expediente')
        .isInt({ min: 0, max: 23 }).withMessage('A hora de início deve ser um inteiro entre 0 e 23').toInt(),
    body('ativo').optional().isBoolean().withMessage('ativo deve ser booleano'),
    // Qualificações, CNH e parâmetros de jornada (Fase 3)
    body('habilidades').optional().isArray().withMessage('habilidades deve ser uma lista'),
    body('podeDirigir').optional().isBoolean().withMessage('podeDirigir deve ser booleano'),
    body('categoriaCnh').optional().isIn(CATEGORIAS_CNH).withMessage('Categoria de CNH inválida'),
    body('custoHora').optional({ values: 'null' }).isFloat({ min: 0 }).withMessage('Custo por hora inválido').toFloat(),
    body('metaUtilizacaoPct').optional({ values: 'null' }).isInt({ min: 30, max: 100 }).withMessage('Meta de utilização deve ser entre 30% e 100%').toInt(),
    // Criação integrada de conta de acesso ao criar/editar colaborador.
    body('criarUsuario').optional({ values: 'null' }).isObject().withMessage('criarUsuario deve ser um objeto'),
    body('criarUsuario.email').if(body('criarUsuario').exists({ values: 'null' }))
        .trim().isEmail().withMessage('Informe um e-mail válido para o acesso'),
    body('criarUsuario.senha').if(body('criarUsuario').exists({ values: 'null' }))
        .isLength({ min: 6 }).withMessage('A senha do acesso deve ter no mínimo 6 caracteres')
        .matches(/\d/).withMessage('A senha do acesso deve conter pelo menos um número'),
    body('criarUsuario.perfil').optional().isIn(Object.keys(PERFIS_EMPRESA)).withMessage('Perfil de acesso inválido'),
    body('criarUsuario.permissoes').optional().isArray().withMessage('permissoes deve ser uma lista')
        .custom((arr) => arr.every((p) => PERMISSOES.includes(p))).withMessage('Contém permissão inválida'),
];

export const regrasValidacaoColaborador = regras(false);
export const regrasValidacaoColaboradorPatch = regras(true);
export default regrasValidacaoColaborador;
