import ClienteRepository from '../repositories/clientes.repository.js';
import TipoServico from '../models/tipo-servico.model.js';
import TipoServicoService from './tipo-servico.service.js';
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
        await TipoServicoService.garantirPadroes(empresaId);
        const [clientes, servicos] = await Promise.all([
            ClienteRepository.findAll({ empresa: empresaId }),
            TipoServico.find({ empresa: empresaId }).lean(),
        ]);
        const porId = new Map(servicos.map((s) => [String(s._id), s]));
        const porNome = new Map(servicos.map((s) => [s.nome.toLowerCase(), s]));
        return clientes.map((c) => {
            const ts = (c.tipoServicoId && porId.get(String(c.tipoServicoId)))
                ?? porNome.get(String(c.tipoServico ?? '').toLowerCase())
                ?? null;
            return new ClienteDto(c, ts);
        });
    }

    static async findById(id, empresaId) {
        const cliente = await ClienteRepository.findByIdInEmpresa(id, empresaId);
        if (!cliente) throw naoEncontrado('Cliente');
        const ts = await TipoServicoService.resolverParaCliente(cliente, empresaId);
        return new ClienteDto(cliente, ts);
    }

    static async create(dados, empresaId) {
        const ts = await TipoServicoService.resolverParaCliente(dados, empresaId);
        const nomeServico = ts?.nome ?? dados.tipoServico;
        const completo = {
            ...dados,
            empresa: empresaId,
            tipoServicoId: ts?._id ?? null,
            tipoServico: nomeServico,
            ...resolverCoordenadas(dados),
            demanda: dados.demanda ?? ts?.demandaCargaPadrao ?? 1,
            tempoServicoMin: dados.tempoServicoMin ?? ts?.duracaoPadraoMin ?? TEMPO_SERVICO_PADRAO_MIN[nomeServico] ?? 60,
        };
        janelaConsistente({ janelaInicio: completo.janelaInicio ?? 8, janelaFim: completo.janelaFim ?? 17 });
        return new ClienteDto(await ClienteRepository.create(completo), ts);
    }

    static async put(dados, id, empresaId) {
        const salvo = await ClienteRepository.findByIdInEmpresa(id, empresaId);
        if (!salvo) throw naoEncontrado('Cliente');

        const ts = await TipoServicoService.resolverParaCliente(dados, empresaId);
        const nomeServico = ts?.nome ?? dados.tipoServico;
        const completo = {
            nome: dados.nome,
            tipoServicoId: ts?._id ?? null,
            tipoServico: nomeServico,
            urlMaps: dados.urlMaps,
            ...resolverCoordenadas(dados),
            demanda: dados.demanda ?? ts?.demandaCargaPadrao ?? 1,
            tempoServicoMin: dados.tempoServicoMin ?? ts?.duracaoPadraoMin ?? TEMPO_SERVICO_PADRAO_MIN[nomeServico] ?? 60,
            prazoDias: dados.prazoDias ?? null,
            janelaInicio: dados.janelaInicio ?? 8,
            janelaFim: dados.janelaFim ?? 17,
        };
        janelaConsistente(completo);
        return new ClienteDto(await ClienteRepository.updateInEmpresa(completo, id, empresaId), ts);
    }

    static async patch(dados, id, empresaId) {
        const salvo = await ClienteRepository.findByIdInEmpresa(id, empresaId);
        if (!salvo) throw naoEncontrado('Cliente');

        const update = { ...dados };
        delete update.empresa;
        let ts = null;
        if (dados.tipoServicoId !== undefined || dados.tipoServico !== undefined) {
            ts = await TipoServicoService.resolverParaCliente(dados, empresaId);
            if (ts) {
                update.tipoServicoId = ts._id;
                update.tipoServico = ts.nome;
            }
        }
        if (dados.urlMaps !== undefined || dados.latitude !== undefined || dados.longitude !== undefined) {
            Object.assign(update, resolverCoordenadas({ ...dados, urlMaps: dados.urlMaps ?? salvo.urlMaps }));
        }
        janelaConsistente({
            janelaInicio: dados.janelaInicio ?? salvo.janelaInicio,
            janelaFim: dados.janelaFim ?? salvo.janelaFim,
        });
        const att = await ClienteRepository.updateInEmpresa(update, id, empresaId);
        const tsFinal = ts ?? await TipoServicoService.resolverParaCliente(att, empresaId);
        return new ClienteDto(att, tsFinal);
    }

    static async delete(id, empresaId) {
        const salvo = await ClienteRepository.findByIdInEmpresa(id, empresaId);
        if (!salvo) throw naoEncontrado('Cliente');
        await ClienteRepository.deleteInEmpresa(id, empresaId);
        return new ClienteDto(salvo);
    }
}

export default ClienteService;
