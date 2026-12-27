export class ClienteDto {
    constructor(cliente, tipoServicoDoc = null) {
        const ts = tipoServicoDoc ?? (cliente.tipoServicoId?.nome ? cliente.tipoServicoId : null);
        this.id = cliente.id ?? String(cliente._id);
        this.nome = cliente.nome;
        this.tipoServicoId = ts ? String(ts._id ?? ts.id) : (cliente.tipoServicoId ? String(cliente.tipoServicoId) : null);
        this.tipoServico = ts?.nome ?? cliente.tipoServico;
        this.corServico = ts?.cor ?? null;
        this.veiculoPrioritario = ts?.veiculoPrioritario ?? 'INDIFERENTE';
        this.urlMaps = cliente.urlMaps;
        this.latitude = cliente.latitude;
        this.longitude = cliente.longitude;
        this.demanda = cliente.demanda;
        this.tempoServicoMin = cliente.tempoServicoMin;
        this.prazoDias = cliente.prazoDias ?? null;
        this.janelaInicio = cliente.janelaInicio;
        this.janelaFim = cliente.janelaFim;
    }
}

export default ClienteDto;
