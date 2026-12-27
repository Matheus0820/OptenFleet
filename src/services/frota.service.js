import FrotaRepository from '../repositories/frota.repository.js';
import Empresa from '../models/empresas.model.js';
import { FrotaDto } from '../dtos/frota.dto.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

const CAMPOS = ['marca', 'modelo', 'categoria', 'anoFabricacao', 'placa', 'capacidadeCarga', 'capacidadeMaximaTanque', 'quilometroPorLitro'];
const apenasCampos = (dados) => Object.fromEntries(CAMPOS.filter((c) => dados[c] !== undefined).map((c) => [c, dados[c]]));

class FrotaService {
    static async findAll(empresaId) {
        return (await FrotaRepository.findAll({ empresa: empresaId })).map((v) => new FrotaDto(v));
    }

    static async findById(id, empresaId) {
        const veiculo = await FrotaRepository.findByIdInEmpresa(id, empresaId);
        if (!veiculo) throw naoEncontrado('Veículo');
        return new FrotaDto(veiculo);
    }

    static async create(dados, empresaId) {
        const empresa = await Empresa.findById(empresaId).lean();
        const limite = empresa?.limites?.maxVeiculos;
        if (limite) {
            const atual = await FrotaRepository.count({ empresa: empresaId });
            if (atual >= limite) {
                throw httpError(403, `Limite de veículos do plano ${empresa.plano} atingido (${limite}). Faça upgrade ou solicite expansão no suporte.`);
            }
        }
        return new FrotaDto(await FrotaRepository.create({ ...apenasCampos(dados), empresa: empresaId }));
    }

    static async atualizar(dados, id, empresaId) {
        if (!(await FrotaRepository.findByIdInEmpresa(id, empresaId))) throw naoEncontrado('Veículo');
        return new FrotaDto(await FrotaRepository.updateInEmpresa(apenasCampos(dados), id, empresaId));
    }

    static put(dados, id, empresaId) { return this.atualizar(dados, id, empresaId); }
    static patch(dados, id, empresaId) { return this.atualizar(dados, id, empresaId); }

    static async delete(id, empresaId) {
        const salvo = await FrotaRepository.findByIdInEmpresa(id, empresaId);
        if (!salvo) throw naoEncontrado('Veículo');
        await FrotaRepository.deleteInEmpresa(id, empresaId);
        return new FrotaDto(salvo);
    }
}

export default FrotaService;
