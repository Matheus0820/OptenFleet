import { body } from 'express-validator';
import { campo } from './helpers.js';
import { PROPULSOES_VEICULO } from '../models/frota.model.js';

const ehEletrico = (req) => req.body?.propulsao === 'ELETRICO';

const regras = (patch) => [
    body('catalogoId').optional({ values: 'falsy' }).isMongoId().withMessage('catalogoId inválido'),
    campo(patch, 'marca', 'A marca do veículo').trim().isLength({ min: 2 }).withMessage('A marca deve ter no mínimo 2 caracteres'),
    campo(patch, 'modelo', 'O modelo do veículo').trim().isLength({ min: 1 }).withMessage('Informe o modelo'),
    body('versao').optional().trim().isLength({ max: 120 }).withMessage('Versão muito longa'),
    body('propulsao').optional().isIn(PROPULSOES_VEICULO).withMessage('Propulsão inválida'),
    campo(patch, 'categoria', 'A categoria').isIn(['Insumos', 'Pessoas']).withMessage('A categoria deve ser: Insumos ou Pessoas'),
    campo(patch, 'anoFabricacao', 'O ano de fabricação')
        .isInt({ min: 1900, max: new Date().getFullYear() + 2 }).withMessage('Informe um ano de fabricação válido').toInt(),
    campo(patch, 'placa', 'A placa').trim().toUpperCase()
        .matches(/^[A-Z]{3}-?\d[A-Z0-9]\d{2}$/).withMessage('Placa inválida (use ABC1D23 ou ABC-1234)'),
    campo(patch, 'capacidadeCarga', 'A capacidade de carga').isInt({ min: 1 }).withMessage('A capacidade de carga deve ser um inteiro maior que 0').toInt(),
    body('capacidadeCargaKg').optional({ values: 'null' }).isFloat({ min: 0 }).withMessage('Capacidade em kg inválida').toFloat(),
    body('capacidadePessoas').optional({ values: 'null' }).isInt({ min: 1, max: 60 }).withMessage('Capacidade de pessoas inválida').toInt(),
    body('alturaMetros').optional({ values: 'null' }).isFloat({ min: 0.8, max: 4.5 }).withMessage('Altura deve estar entre 0.8 e 4.5 metros').toFloat(),

    // Veículos a combustão/híbridos exigem tanque e km/L; elétricos exigem bateria/autonomia.
    ...(patch ? [
        body('capacidadeMaximaTanque').optional({ values: 'null' }).isFloat({ min: 0 }).toFloat(),
        body('quilometroPorLitro').optional({ values: 'null' }).isFloat({ min: 0 }).toFloat(),
        body('autonomiaBaseKm').optional({ values: 'null' }).isFloat({ min: 10 }).toFloat(),
        body('capacidadeBateriaKwh').optional({ values: 'null' }).isFloat({ min: 0 }).toFloat(),
        body('consumoKwhPorKm').optional({ values: 'null' }).isFloat({ min: 0 }).toFloat(),
    ] : [
        body('capacidadeMaximaTanque').if((_v, { req }) => !ehEletrico(req))
            .notEmpty().withMessage('A capacidade do tanque é obrigatório')
            .isFloat({ min: 1 }).withMessage('A capacidade do tanque deve ser maior que 0').toFloat(),
        body('quilometroPorLitro').if((_v, { req }) => !ehEletrico(req))
            .notEmpty().withMessage('O consumo (km por litro) é obrigatório')
            .isFloat({ min: 0.1 }).withMessage('O consumo deve ser maior que 0').toFloat(),
        body('autonomiaBaseKm').if((_v, { req }) => ehEletrico(req))
            .notEmpty().withMessage('Informe a autonomia base (km) do veículo elétrico')
            .isFloat({ min: 20 }).withMessage('A autonomia do veículo elétrico deve ser de no mínimo 20 km').toFloat(),
        body('capacidadeBateriaKwh').optional({ values: 'null' }).isFloat({ min: 0 }).toFloat(),
        body('consumoKwhPorKm').optional({ values: 'null' }).isFloat({ min: 0 }).toFloat(),
    ]),

    body('emissoes.co2GPorKm').optional({ values: 'null' }).isFloat({ min: 0 }).toFloat(),
    body('emissoes.noxGPorKm').optional({ values: 'null' }).isFloat({ min: 0 }).toFloat(),
    body('emissoes.coGPorKm').optional({ values: 'null' }).isFloat({ min: 0 }).toFloat(),
    body('emissoes.mpGPorKm').optional({ values: 'null' }).isFloat({ min: 0 }).toFloat(),
];

export const regrasValidacaoFrota = regras(false);
export const regrasValidacaoFrotaPatch = regras(true);
export default regrasValidacaoFrota;
