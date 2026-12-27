import { body } from 'express-validator';
import { campo } from './helpers.js';
import { ICONES_SERVICO, VEICULO_PRIORITARIO } from '../models/tipo-servico.model.js';
import { FUNCOES } from '../models/colaboradores.model.js';

const regras = (patch) => [
    campo(patch, 'nome', 'O nome do tipo de serviço').trim().isLength({ min: 2, max: 60 }).withMessage('O nome deve ter entre 2 e 60 caracteres'),
    body('descricao').optional().trim().isLength({ max: 240 }).withMessage('A descrição deve ter no máximo 240 caracteres'),
    body('cor').optional().matches(/^#[0-9a-fA-F]{6}$/).withMessage('Cor deve estar no formato hexadecimal (#RRGGBB)'),
    body('icone').optional().isIn(ICONES_SERVICO).withMessage('Ícone inválido'),
    body('duracaoPadraoMin').optional().isInt({ min: 5, max: 600 }).withMessage('Duração padrão deve estar entre 5 e 600 minutos').toInt(),
    body('demandaCargaPadrao').optional().isInt({ min: 1, max: 100 }).withMessage('Demanda padrão deve estar entre 1 e 100').toInt(),
    body('veiculoPrioritario').optional().isIn(VEICULO_PRIORITARIO).withMessage('Veículo prioritário inválido'),
    body('equipeMinima.quantidade').optional().isInt({ min: 1, max: 15 }).withMessage('Quantidade mínima de equipe inválida').toInt(),
    body('equipeMinima.funcoesObrigatorias').optional().isArray()
        .custom((arr) => arr.every((f) => FUNCOES.includes(f))).withMessage('Função obrigatória inválida'),
    body('equipeMinima.habilidadesObrigatorias').optional().isArray().withMessage('habilidadesObrigatorias deve ser uma lista'),
    body('ativo').optional().isBoolean().withMessage('ativo deve ser booleano'),
];

export const regrasValidacaoTipoServico = regras(false);
export const regrasValidacaoTipoServicoPatch = regras(true);
export default regrasValidacaoTipoServico;
