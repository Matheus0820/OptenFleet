import RotaRepository from '../repositories/rotas.repository.js';
import ClienteRepository from '../repositories/clientes.repository.js';
import FrotaRepository from '../repositories/frota.repository.js';
import ColaboradorRepository from '../repositories/colaboradores.repository.js';
import Empresa from '../models/empresas.model.js';
import ConfiguracaoService from './configuracoes.service.js';
import { executarSolver } from './solver.service.js';
import { DIAS_POR_HORIZONTE, diasUteis, turnoDaEquipe, montarEntrada, interpretarResultado } from './planejamento.js';
import { env } from '../config/env.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

const paraDto = (rota) => {
    const o = rota.toObject();
    o.id = rota.id;
    delete o._id;
    delete o.__v;
    return o;
};

const inicioDoMes = () => {
    const d = new Date();
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
};

// Busca todos da empresa (ou só os IDs informados) e acusa IDs inexistentes.
const carregar = async (repo, empresaId, ids, rotulo) => {
    const filtro = ids ? { empresa: empresaId, _id: { $in: ids } } : { empresa: empresaId };
    const itens = await repo.findAll(filtro);
    if (ids) {
        const achados = new Set(itens.map((i) => i.id));
        const faltando = ids.filter((id) => !achados.has(String(id)));
        if (faltando.length) throw httpError(404, `${rotulo} não encontrado(s): ${faltando.join(', ')}`);
    }
    return itens;
};

class RotaService {
    static async findAll(empresaId) {
        return (await RotaRepository.findResumos({ empresa: empresaId })).map(paraDto);
    }

    static async findById(id, empresaId) {
        const rota = await RotaRepository.findByIdInEmpresa(id, empresaId);
        if (!rota) throw naoEncontrado('Rota');
        return paraDto(rota);
    }

    static async delete(id, empresaId) {
        const rota = await RotaRepository.deleteInEmpresa(id, empresaId);
        if (!rota) throw naoEncontrado('Rota');
        return paraDto(rota);
    }

    // Gera a roteirização (VRPTW + CVRP) para o horizonte da empresa e persiste o resultado.
    static async gerar(dados, usuario, empresaId) {
        const [empresa, config] = await Promise.all([
            Empresa.findById(empresaId).lean(),
            ConfiguracaoService.obter(),
        ]);

        const limiteRotas = empresa?.limites?.maxRotasMes;
        if (limiteRotas) {
            const geradasNoMes = await RotaRepository.count({ empresa: empresaId, createdAt: { $gte: inicioDoMes() } });
            if (geradasNoMes >= limiteRotas) {
                throw httpError(403, `Cota mensal de rotas do plano ${empresa.plano} atingida (${limiteRotas}/mês).`);
            }
        }

        const clientes = await carregar(ClienteRepository, empresaId, dados.clienteIds, 'Cliente');
        const veiculos = await carregar(FrotaRepository, empresaId, dados.veiculoIds, 'Veículo');
        const colaboradores = await carregar(ColaboradorRepository, empresaId, dados.colaboradorIds, 'Colaborador');

        if (!clientes.length) throw httpError(422, 'Cadastre ao menos um cliente para roteirizar.');
        if (!veiculos.length) throw httpError(422, 'Cadastre ao menos um veículo para roteirizar.');

        const ativos = colaboradores.filter((c) => c.ativo !== false);
        const turno = turnoDaEquipe(ativos);
        if (turno.inicioH >= turno.fimH) {
            throw httpError(422, 'Os expedientes dos colaboradores não possuem horário em comum.');
        }

        const dataInicio = dados.dataInicio ? new Date(dados.dataInicio) : new Date();
        const datas = diasUteis(dataInicio, DIAS_POR_HORIZONTE[dados.horizonte]);
        const d = empresa?.deposito?.latitude !== undefined && empresa?.deposito?.latitude !== null
            ? empresa.deposito
            : { nome: env.deposito.nome, latitude: env.deposito.lat, longitude: env.deposito.lng };
        const deposito = { nome: d.nome, latitude: d.latitude, longitude: d.longitude };

        const timeLimit = config?.operacao?.solverTimeLimitSeg ?? env.solverTimeLimit;
        const resultado = await executarSolver(montarEntrada({
            deposito, clientes, veiculos, horizonte: dados.horizonte, turno,
            osrmUrl: env.osrmUrl, timeLimit,
        }));
        if (resultado.status !== 'OK') throw httpError(422, 'Não foi encontrada solução viável para os dados informados.');

        const planejado = interpretarResultado({ resultado, deposito, clientes, veiculos, datas });
        const salva = await RotaRepository.create({
            empresa: empresaId,
            nome: dados.nome,
            horizonte: dados.horizonte,
            dataInicio: datas[0],
            deposito,
            fonteMatriz: resultado.fonteMatriz,
            criadaPor: usuario?.id,
            ...planejado,
        });
        return paraDto(salva);
    }
}

export default RotaService;
