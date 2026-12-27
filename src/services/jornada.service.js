import Colaborador, { TIPOS_AUSENCIA } from '../models/colaboradores.model.js';
import RegistroJornada from '../models/registro-jornada.model.js';
import { arredondar } from '../utils/co2.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const diasUteisNoPeriodo = (ano, mes1a12) => {
    const ultimoDia = new Date(Date.UTC(ano, mes1a12, 0)).getUTCDate();
    let uteis = 0;
    for (let d = 1; d <= ultimoDia; d++) {
        const dow = new Date(Date.UTC(ano, mes1a12 - 1, d)).getUTCDay();
        if (dow !== 0 && dow !== 6) uteis++;
    }
    return { uteis, inicio: `${ano}-${String(mes1a12).padStart(2, '0')}-01`, fim: `${ano}-${String(mes1a12).padStart(2, '0')}-${String(ultimoDia).padStart(2, '0')}` };
};

const contarDiasUteisAusenciaNoMes = (ausencias, inicioMes, fimMes) => {
    const dias = new Set();
    for (const a of ausencias ?? []) {
        const ini = a.dataInicio > inicioMes ? a.dataInicio : inicioMes;
        const fim = a.dataFim < fimMes ? a.dataFim : fimMes;
        if (ini > fim) continue;
        const cursor = new Date(`${ini}T00:00:00Z`);
        const limite = new Date(`${fim}T00:00:00Z`);
        while (cursor <= limite) {
            const dow = cursor.getUTCDay();
            if (dow !== 0 && dow !== 6) dias.add(cursor.toISOString().slice(0, 10));
            cursor.setUTCDate(cursor.getUTCDate() + 1);
        }
    }
    return dias.size;
};

export function classificarSemaforoOcupacao(taxaPct) {
    if (taxaPct > 100) return 'HORA_EXTRA';
    if (taxaPct > 85) return 'ATENCAO';
    if (taxaPct >= 50) return 'SAUDAVEL';
    return 'OCIOSO';
}

class JornadaService {
    static async resumoMensal(empresaId, periodoBruto) {
        const hoje = new Date();
        const padrao = `${hoje.getUTCFullYear()}-${String(hoje.getUTCMonth() + 1).padStart(2, '0')}`;
        const periodo = /^\d{4}-\d{2}$/.test(String(periodoBruto ?? '')) ? String(periodoBruto) : padrao;
        const [ano, mes] = periodo.split('-').map(Number);
        const { uteis, inicio, fim } = diasUteisNoPeriodo(ano, mes);

        const [colaboradores, registros] = await Promise.all([
            Colaborador.find({ empresa: empresaId, ativo: { $ne: false } }).populate('user_id', 'nome').sort({ nome: 1 }).lean(),
            RegistroJornada.find({
                empresa: empresaId,
                data: { $gte: inicio, $lte: fim },
                status: { $ne: 'ESTORNADO' },
            }).sort({ data: -1, createdAt: -1 }).lean(),
        ]);

        const porColab = new Map();
        for (const r of registros) {
            const cid = String(r.colaborador);
            const arr = porColab.get(cid) ?? [];
            arr.push(r);
            porColab.set(cid, arr);
        }

        const resumoColaboradores = colaboradores.map((c) => {
            const cid = String(c._id);
            const regs = porColab.get(cid) ?? [];
            const diasAusente = contarDiasUteisAusenciaNoMes(c.ausencias, inicio, fim);
            const diasDisponiveis = Math.max(0, uteis - diasAusente);
            const horasContratadasMes = arredondar(diasDisponiveis * c.horasTrabalhoPorDia, 1);

            const minPrevisto = regs.reduce((t, r) => t + (r.minutosRotaPrevisto ?? 0), 0);
            const minMargem = regs.reduce((t, r) => t + (r.minutosMargemPrevisto ?? 0), 0);
            const minDebitado = regs.reduce((t, r) => t + (r.minutosDebitados ?? 0), 0);
            const minRealizado = regs.reduce((t, r) => t + (r.minutosRealizados ?? 0), 0);

            const horasPrevistas = arredondar(minPrevisto / 60, 1);
            const horasMargem = arredondar(minMargem / 60, 1);
            const horasAlocadas = arredondar(minDebitado / 60, 1);
            const horasRealizadas = arredondar(minRealizado / 60, 1);
            const saldoDisponivel = arredondar(Math.max(0, horasContratadasMes - horasAlocadas), 1);
            const taxaOcupacaoPct = horasContratadasMes > 0
                ? arredondar((horasAlocadas / horasContratadasMes) * 100, 1)
                : 0;

            return {
                colaboradorId: cid,
                nome: c.nome ?? c.user_id?.nome ?? '—',
                funcao: c.funcao,
                podeDirigir: Boolean(c.podeDirigir),
                categoriaCnh: c.categoriaCnh ?? '',
                habilidades: c.habilidades ?? [],
                custoHora: c.custoHora ?? 0,
                metaUtilizacaoPct: c.metaUtilizacaoPct ?? 80,
                diasUteisMes: uteis,
                diasAusente,
                horasContratadasMes,
                horasPrevistas,
                horasMargem,
                horasAlocadas,
                horasRealizadas,
                saldoDisponivel,
                taxaOcupacaoPct,
                semaforo: classificarSemaforoOcupacao(taxaOcupacaoPct),
                registros: regs.slice(0, 10).map((r) => ({
                    id: String(r._id),
                    data: r.data,
                    minutosRotaPrevisto: r.minutosRotaPrevisto,
                    minutosMargemPrevisto: r.minutosMargemPrevisto,
                    minutosDebitados: r.minutosDebitados,
                    minutosRealizados: r.minutosRealizados,
                    status: r.status,
                    origem: r.origem,
                    observacao: r.observacao,
                })),
            };
        });

        const totalContratado = arredondar(resumoColaboradores.reduce((t, c) => t + c.horasContratadasMes, 0), 1);
        const totalAlocado = arredondar(resumoColaboradores.reduce((t, c) => t + c.horasAlocadas, 0), 1);
        const totalRealizado = arredondar(resumoColaboradores.reduce((t, c) => t + c.horasRealizadas, 0), 1);

        return {
            periodo,
            diasUteisMes: uteis,
            totais: {
                horasContratadasMes: totalContratado,
                horasAlocadas: totalAlocado,
                horasRealizadas: totalRealizado,
                ocupacaoMediaPct: totalContratado > 0 ? arredondar((totalAlocado / totalContratado) * 100, 1) : 0,
            },
            colaboradores: resumoColaboradores,
        };
    }

    static async registrarApontamento(colaboradorId, empresaId, dados) {
        const colab = await Colaborador.findOne({ _id: colaboradorId, empresa: empresaId }).lean();
        if (!colab) throw naoEncontrado('Colaborador');

        const data = String(dados.data ?? '').trim();
        if (!ISO_DATE_RE.test(data)) throw httpError(400, 'Informe uma data válida no formato YYYY-MM-DD.');

        const minutosRotaPrevisto = Number(dados.minutosRotaPrevisto ?? 0);
        const minutosMargemPrevisto = Number(dados.minutosMargemPrevisto ?? Math.round(minutosRotaPrevisto * 0.15));
        const minutosRealizados = dados.minutosRealizados !== undefined && dados.minutosRealizados !== '' && dados.minutosRealizados !== null
            ? Number(dados.minutosRealizados)
            : null;

        if (Number.isNaN(minutosRotaPrevisto) || minutosRotaPrevisto < 0) {
            throw httpError(400, 'minutosRotaPrevisto inválido.');
        }
        if (Number.isNaN(minutosMargemPrevisto) || minutosMargemPrevisto < 0) {
            throw httpError(400, 'minutosMargemPrevisto inválido.');
        }
        if (minutosRealizados !== null && (Number.isNaN(minutosRealizados) || minutosRealizados < 0)) {
            throw httpError(400, 'minutosRealizados inválido.');
        }

        const minutosDebitados = minutosRotaPrevisto + minutosMargemPrevisto;
        const status = minutosRealizados !== null ? 'CONCLUIDO' : 'PLANEJADO';

        const criado = await RegistroJornada.create({
            empresa: empresaId,
            colaborador: colab._id,
            rota: dados.rotaId || null,
            data,
            minutosRotaPrevisto,
            minutosMargemPrevisto,
            minutosDebitados,
            minutosRealizados,
            status,
            origem: dados.origem || 'MANUAL',
            observacao: String(dados.observacao ?? '').trim().slice(0, 240),
        });

        return {
            id: String(criado._id),
            colaboradorId: String(colab._id),
            data: criado.data,
            minutosRotaPrevisto: criado.minutosRotaPrevisto,
            minutosMargemPrevisto: criado.minutosMargemPrevisto,
            minutosDebitados: criado.minutosDebitados,
            minutosRealizados: criado.minutosRealizados,
            status: criado.status,
            origem: criado.origem,
            observacao: criado.observacao,
        };
    }

    static async removerApontamento(registroId, empresaId) {
        const rem = await RegistroJornada.findOneAndDelete({ _id: registroId, empresa: empresaId }).lean();
        if (!rem) throw naoEncontrado('Registro de jornada');
        return { id: String(rem._id) };
    }

    static async adicionarAusencia(colaboradorId, empresaId, { tipo, dataInicio, dataFim, motivo = '' }) {
        if (!TIPOS_AUSENCIA.includes(tipo)) throw httpError(400, 'Tipo de ausência inválido.');
        if (!ISO_DATE_RE.test(String(dataInicio ?? '')) || !ISO_DATE_RE.test(String(dataFim ?? ''))) {
            throw httpError(400, 'Informe dataInicio e dataFim válidas (YYYY-MM-DD).');
        }
        if (dataInicio > dataFim) throw httpError(422, 'A data de início não pode ser posterior à data final.');

        const colab = await Colaborador.findOne({ _id: colaboradorId, empresa: empresaId });
        if (!colab) throw naoEncontrado('Colaborador');

        colab.ausencias.push({
            tipo,
            dataInicio,
            dataFim,
            motivo: String(motivo).trim().slice(0, 200),
        });
        await colab.save();

        return colab.ausencias.map((a) => ({
            id: String(a._id),
            tipo: a.tipo,
            dataInicio: a.dataInicio,
            dataFim: a.dataFim,
            motivo: a.motivo,
        }));
    }

    static async removerAusencia(colaboradorId, ausenciaId, empresaId) {
        const colab = await Colaborador.findOne({ _id: colaboradorId, empresa: empresaId });
        if (!colab) throw naoEncontrado('Colaborador');

        const antes = colab.ausencias.length;
        colab.ausencias = colab.ausencias.filter((a) => String(a._id) !== String(ausenciaId));
        if (colab.ausencias.length === antes) throw naoEncontrado('Ausência');
        await colab.save();

        return colab.ausencias.map((a) => ({
            id: String(a._id),
            tipo: a.tipo,
            dataInicio: a.dataInicio,
            dataFim: a.dataFim,
            motivo: a.motivo,
        }));
    }
}

export default JornadaService;
