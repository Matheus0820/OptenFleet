export class ColaboradorDto {
    constructor(colaborador) {
        const usuario = colaborador.user_id?.nome ? colaborador.user_id : null; // populado
        this.id = colaborador.id ?? String(colaborador._id);
        this.user_id = colaborador.user_id ? String(usuario?._id ?? colaborador.user_id) : null;
        this.temLogin = Boolean(this.user_id);
        this.nome = colaborador.nome ?? usuario?.nome ?? null;
        this.email = usuario?.email ?? null;
        this.perfil = usuario?.perfil ?? null;
        this.funcao = colaborador.funcao;
        this.horaInicioExpediente = colaborador.horaInicioExpediente;
        this.horaFimExpediente = colaborador.horaFimExpediente;
        this.horasTrabalhoPorDia = colaborador.horasTrabalhoPorDia;
        this.cargaSemanalHoras = colaborador.horasTrabalhoPorDia * 5; // 5 dias úteis
        this.habilidades = Array.isArray(colaborador.habilidades) ? colaborador.habilidades : [];
        this.podeDirigir = Boolean(colaborador.podeDirigir);
        this.categoriaCnh = colaborador.categoriaCnh ?? '';
        this.custoHora = colaborador.custoHora ?? 0;
        this.metaUtilizacaoPct = colaborador.metaUtilizacaoPct ?? 80;
        this.ausencias = Array.isArray(colaborador.ausencias)
            ? colaborador.ausencias.map((a) => ({
                id: String(a._id ?? a.id),
                tipo: a.tipo,
                dataInicio: a.dataInicio,
                dataFim: a.dataFim,
                motivo: a.motivo ?? '',
            }))
            : [];
        this.ativo = colaborador.ativo ?? true;
    }
}

export default ColaboradorDto;
