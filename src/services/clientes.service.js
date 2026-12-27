import ClienteRepository from '../repositories/clientes.repository.js';
import { ClienteDto } from '../dtos/clientes.dto.js';
import { TEMPO_SERVICO_PADRAO_MIN } from '../models/clientes.model.js';
import { extrairCoordenadas, coordenadaValida } from '../utils/maps.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

// Coordenadas: as informadas manualmente têm prioridade; senão saem da urlMaps.
const resolverCoordenadas = ({ latitude, longitude, urlMaps }) => {
    if (latitude !== undefined && longitude !== undefined) {
        if (!coordenadaValida(Number(latitude), Number(longitude))) throw httpError(422, 'Latitude/longitude inválidas.');
        return { latitude: Number(latitude), longitude: Number(longitude) };
    }
    const extraidas = extrairCoordenadas(urlMaps);
    if (!extraidas) {
        throw httpError(422, 'Não foi possível obter as coordenadas da URL do Maps (links curtos não trazem coordenadas). Use o link completo ou informe latitude e longitude.');
    }
    return extraidas;
};

const janelaConsistente = ({ janelaInicio, janelaFim }) => {
    if (janelaInicio >= janelaFim) throw httpError(422, 'janelaInicio deve ser menor que janelaFim.');
};

class ClienteService {
    static async findAll(empresaId) {
        return (await ClienteRepository.findAll({ empresa: empresaId })).map((c) => new ClienteDto(c));
    }

    static async findById(id, empresaId) {
        const cliente = await ClienteRepository.findByIdInEmpresa(id, empresaId);
        if (!cliente) throw naoEncontrado('Cliente');
        return new ClienteDto(cliente);
    }

    static async create(dados, empresaId) {
        const completo = {
            ...dados,
            empresa: empresaId,
            ...resolverCoordenadas(dados),
            tempoServicoMin: dados.tempoServicoMin ?? TEMPO_SERVICO_PADRAO_MIN[dados.tipoServico],
        };
        janelaConsistente({ janelaInicio: completo.janelaInicio ?? 8, janelaFim: completo.janelaFim ?? 17 });
        return new ClienteDto(await ClienteRepository.create(completo));
    }

    static async put(dados, id, empresaId) {
        const salvo = await ClienteRepository.findByIdInEmpresa(id, empresaId);
        if (!salvo) throw naoEncontrado('Cliente');

        const completo = {
            nome: dados.nome,
            tipoServico: dados.tipoServico,
            urlMaps: dados.urlMaps,
            ...resolverCoordenadas(dados),
            demanda: dados.demanda ?? 1,
            tempoServicoMin: dados.tempoServicoMin ?? TEMPO_SERVICO_PADRAO_MIN[dados.tipoServico],
            prazoDias: dados.prazoDias ?? null,
            janelaInicio: dados.janelaInicio ?? 8,
            janelaFim: dados.janelaFim ?? 17,
        };
        janelaConsistente(completo);
        return new ClienteDto(await ClienteRepository.updateInEmpresa(completo, id, empresaId));
    }

    static async patch(dados, id, empresaId) {
        const salvo = await ClienteRepository.findByIdInEmpresa(id, empresaId);
        if (!salvo) throw naoEncontrado('Cliente');

        const update = { ...dados };
        delete update.empresa;
        if (dados.urlMaps !== undefined || dados.latitude !== undefined || dados.longitude !== undefined) {
            Object.assign(update, resolverCoordenadas({ ...dados, urlMaps: dados.urlMaps ?? salvo.urlMaps }));
        }
        janelaConsistente({
            janelaInicio: dados.janelaInicio ?? salvo.janelaInicio,
            janelaFim: dados.janelaFim ?? salvo.janelaFim,
        });
        return new ClienteDto(await ClienteRepository.updateInEmpresa(update, id, empresaId));
    }

    static async delete(id, empresaId) {
        const salvo = await ClienteRepository.findByIdInEmpresa(id, empresaId);
        if (!salvo) throw naoEncontrado('Cliente');
        await ClienteRepository.deleteInEmpresa(id, empresaId);
        return new ClienteDto(salvo);
    }
}

export default ClienteService;
