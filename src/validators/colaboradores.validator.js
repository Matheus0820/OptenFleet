import { body } from 'express-validator';
import { campo } from './helpers.js';

const regras = (patch) => [
    // Colaborador pode ser cadastrado COM ou SEM usuário de login vinculado.
    body('user_id').optional({ values: 'null' }).isMongoId().withMessage('user_id deve ser o ID de um usuário válido'),
    body('nome').optional({ values: 'falsy' }).trim().isLength({ min: 2 }).withMessage('O nome deve ter no mínimo 2 caracteres'),
    campo(patch, 'funcao', 'A função')
        .isIn(['Ajudante', 'Técnico', 'Engenheiro', 'Estagiário'])
        .withMessage('A função deve ser: Ajudante, Técnico, Engenheiro ou Estagiário'),
    campo(patch, 'horaInicioExpediente', 'A hora de início do expediente')
        .isInt({ min: 0, max: 23 }).withMessage('A hora de início deve ser um inteiro entre 0 e 23').toInt(),
    body('ativo').optional().isBoolean().withMessage('ativo deve ser booleano'),
];

export const regrasValidacaoColaborador = regras(false);
export const regrasValidacaoColaboradorPatch = regras(true);
export default regrasValidacaoColaborador;
