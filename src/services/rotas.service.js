import RotaRepository from '../repositories/rotas.repository.js';
import ClienteRepository from '../repositories/clientes.repository.js';
import FrotaRepository from '../repositories/frota.repository.js';
import ColaboradorRepository from '../repositories/colaboradores.repository.js';
import Empresa from '../models/empresas.model.js';
import Rota from '../models/rotas.model.js';
import RegistroJornada from '../models/registro-jornada.model.js';
import ConfiguracaoService from './configuracoes.service.js';
import TipoServicoService from './tipo-servico.service.js';
import JornadaService, { classificarSemaforoOcupacao } from './jornada.service.js';
import RoutingProviderService from './routing-provider.service.js';
import RotaQueueService, { estimarEtaSegundos } from './rota-queue.service.js';
import { executarSolver } from './solver.service.js';
import { DIAS_POR_HORIZONTE, diasUteis, turnoDaEquipe, montarEntrada, interpretarResultado } from './planejamento.js';
import { arredondar } from '../utils/co2.js';
import { env } from '../config/env.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

const paraDto = (rota) => {
    const o = typeof rota.toObject === 'function' ? rota.toObject() : { ...rota };
    o.id = rota.id ?? String(rota._id);
    delete o._id;
    delete o.__v;
    return o;
};

const inicioDoMes = () => {
    const d = new Date();
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
};

const dataParaIso = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));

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

const estaAusenteNaData = (ausencias, dataIso) =>
    (ausencias ?? []).some((a) => a.dataInicio && a.dataFim && dataIso >= a.dataInicio && dataIso <= a.dataFim);

async function registrarDebitosJornadaRota(rotaDoc, empresaId) {
    const registros = [];
    for (const dia of rotaDoc.dias ?? []) {
        const dataIso = dataParaIso(dia.data);
        for (const membro of dia.equipe ?? []) {
            if (!membro.colaboradorId) continue;
            registros.push({
                empresa: empresaId,
                colaborador: membro.colaboradorId,
                rota: rotaDoc._id,
                data: dataIso,
                minutosRotaPrevisto: dia.tempoMin ?? 0,
                minutosMargemPrevisto: dia.margemImprevistoMin ?? 0,
                minutosDebitados: dia.tempoDebitadoMin ?? ((dia.tempoMin ?? 0) + (dia.margemImprevistoMin ?? 0)),
                minutosRealizados: null,
                status: 'PLANEJADO',
                origem: 'ROTA',
                observacao: `${rotaDoc.nome} — Dia ${dia.dia} (${dia.placa})`,
            });
        }
    }
    if (registros.length) {
        await RegistroJornada.insertMany(registros, { ordered: false }).catch(() => {});
    }
}

class RotaService {
    static async findAll(empresaId) {
        return (await RotaRepository.findResumos({ empresa: empresaId })).map(paraDto);
    }

    static async findById(id, empresaId) {
        const rota = await RotaRepository.findByIdInEmpresa(id, empresaId);
        if (!rota) throw naoEncontrado('Rota');
        return paraDto(rota);
    }

    static async obterStatus(id, empresaId) {
        const rota = await Rota.findOne({ _id: id, empresa: empresaId })
            .select('nome horizonte status progressoPct etapaAtual etaSegundos erroMensagem fonteMatriz resumo')
            .lean();
        if (!rota) throw naoEncontrado('Rota');
        return {
            id: String(rota._id),
            nome: rota.nome,
            horizonte: rota.horizonte,
            status: rota.status ?? 'CONCLUIDA',
            progressoPct: rota.progressoPct ?? 100,
            etapaAtual: rota.etapaAtual ?? 'Concluída',
            etaSegundos: rota.etaSegundos ?? 0,
            erroMensagem: rota.erroMensagem ?? '',
            fonteMatriz: rota.fonteMatriz,
            resumo: rota.resumo,
        };
    }

    static async delete(id, empresaId) {
        const rota = await RotaRepository.deleteInEmpresa(id, empresaId);
        if (!rota) throw naoEncontrado('Rota');
        // Estorna automaticamente os débitos de banco de horas vinculados à rota removida.
        await RegistroJornada.deleteMany({ empresa: empresaId, rota: rota._id }).catch(() => {});
        return paraDto(rota);
    }

    static async _prepararContexto(dados, empresaId) {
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

        const [clientes, veiculos, colaboradores, tiposServico] = await Promise.all([
            carregar(ClienteRepository, empresaId, dados.clienteIds, 'Cliente'),
            carregar(FrotaRepository, empresaId, dados.veiculoIds, 'Veículo'),
            carregar(ColaboradorRepository, empresaId, dados.colaboradorIds, 'Colaborador'),
            TipoServicoService.findAll(empresaId),
        ]);

        if (!clientes.length) throw httpError(422, 'Cadastre ao menos um cliente para roteirizar.');
        if (!veiculos.length) throw httpError(422, 'Cadastre ao menos um veículo para roteirizar.');

        const ativos = colaboradores.filter((c) => c.ativo !== false);
        const turno = turnoDaEquipe(ativos);
        if (turno.inicioH >= turno.fimH) {
            throw httpError(422, 'Os expedientes dos colaboradores não possuem horário em comum.');
        }

        const dataInicio = dados.dataInicio ? new Date(dados.dataInicio) : new Date();
        const datas = diasUteis(dataInicio, DIAS_POR_HORIZONTE[dados.horizonte]);
        const datasIso = datas.map(dataParaIso);
        const periodo = datasIso[0].slice(0, 7);

        const resumoJornada = await JornadaService.resumoMensal(empresaId, periodo);
        const saldoHorasPorColab = new Map(resumoJornada.colaboradores.map((c) => [c.colaboradorId, c]));

        const d = empresa?.deposito?.latitude !== undefined && empresa?.deposito?.latitude !== null
            ? empresa.deposito
            : { nome: env.deposito.nome, latitude: env.deposito.lat, longitude: env.deposito.lng };
        const deposito = { nome: d.nome, latitude: d.latitude, longitude: d.longitude };

        const tiposServicoPorId = new Map(tiposServico.map((s) => [s.id, s]));
        const tiposServicoPorNome = new Map(tiposServico.map((s) => [s.nome.toLowerCase(), s]));

        return {
            empresa,
            config,
            clientes,
            veiculos,
            ativos,
            turno,
            datas,
            datasIso,
            deposito,
            tiposServicoPorId,
            tiposServicoPorNome,
            saldoHorasPorColab,
        };
    }

    static async _executarPipeline({ ctx, dados, rotaId, empresaId, reportar }) {
        const {
            empresa, config, clientes, veiculos, ativos, turno, datas, datasIso, deposito,
            tiposServicoPorId, tiposServicoPorNome, saldoHorasPorColab,
        } = ctx;

        const timeLimit = config?.operacao?.solverTimeLimitSeg ?? env.solverTimeLimit;
        const etaTotal = estimarEtaSegundos({ numClientes: clientes.length, numDias: datas.length, timeLimit });

        if (reportar) {
            await reportar({
                status: 'PROCESSANDO',
                progressoPct: 25,
                etapaAtual: 'Calculando matriz viária, trânsito por horário e restrições de altura…',
                etaSegundos: Math.max(2, Math.round(etaTotal * 0.75)),
            });
        }

        const coords = [{ lat: deposito.latitude, lng: deposito.longitude }, ...clientes.map((c) => ({ lat: c.latitude, lng: c.longitude }))];
        const alturaMaxMetros = Math.max(...veiculos.map((v) => Number(v.alturaMetros ?? 1.85)));

        const matriz = await RoutingProviderService.obterMatriz({
            coords,
            provedorPreferido: config?.operacao?.provedorRotasPadrao ?? 'osrm',
            planoEmpresa: empresa?.plano ?? 'Starter',
            horaSaida: turno.inicioH,
            alturaMaxMetros,
            dataInicio: datas[0],
        });

        if (reportar) {
            await reportar({
                status: 'PROCESSANDO',
                progressoPct: 55,
                etapaAtual: 'Otimizando rotas (custo, prioridade elétrica) e alocação CP-SAT de equipes…',
                etaSegundos: Math.max(2, Math.round(etaTotal * 0.45)),
            });
        }

        const opGlobal = config?.operacao ?? {};
        const opEmpresa = empresa?.parametrosOperacao ?? {};
        const configOperacao = {
            ...opGlobal,
            ...(opEmpresa.margemImprevistoPct !== null && opEmpresa.margemImprevistoPct !== undefined
                ? { margemImprevistoPct: opEmpresa.margemImprevistoPct } : {}),
            ...(opEmpresa.margemMinPorParada !== null && opEmpresa.margemMinPorParada !== undefined
                ? { margemMinPorParada: opEmpresa.margemMinPorParada } : {}),
            ...(opEmpresa.pesoCo2ReaisKg !== null && opEmpresa.pesoCo2ReaisKg !== undefined
                ? { pesoCo2ReaisKg: opEmpresa.pesoCo2ReaisKg } : {}),
        };

        const entrada = montarEntrada({
            deposito,
            clientes,
            veiculos,
            colaboradores: ativos,
            tiposServicoPorId,
            tiposServicoPorNome,
            saldoHorasPorColab,
            datasIso,
            tarifas: empresa?.tarifas ?? {},
            configOperacao,
            horizonte: dados.horizonte,
            turno,
            osrmUrl: env.osrmUrl,
            timeLimit,
            matrizPrecalculada: { distM: matriz.distM, tempoS: matriz.tempoS, fonte: matriz.fonte },
            fatorTransito: matriz.fatorTransito,
        });

        const resultado = await executarSolver(entrada);
        if (resultado.status !== 'OK') {
            throw httpError(422, 'Não foi encontrada solução viável para os dados informados.');
        }

        if (reportar) {
            await reportar({
                status: 'PROCESSANDO',
                progressoPct: 88,
                etapaAtual: 'Consolidando custos, emissões multigás e debitando banco de horas…',
                etaSegundos: 1,
            });
        }

        const planejado = interpretarResultado({
            resultado,
            deposito,
            clientes,
            veiculos,
            datas,
            tarifas: empresa?.tarifas ?? {},
            tiposServicoPorId,
            tiposServicoPorNome,
        });

        const camposFinais = {
            status: 'CONCLUIDA',
            progressoPct: 100,
            etapaAtual: 'Concluída',
            etaSegundos: 0,
            erroMensagem: '',
            fonteMatriz: resultado.fonteMatriz,
            fatorTransito: matriz.fatorTransito,
            alertasVia: matriz.alertasVia,
            ...planejado,
        };

        let salva;
        if (rotaId) {
            salva = await Rota.findByIdAndUpdate(rotaId, { $set: camposFinais }, { new: true });
        } else {
            salva = await RotaRepository.create({
                empresa: empresaId,
                nome: dados.nome,
                horizonte: dados.horizonte,
                dataInicio: datas[0],
                deposito,
                criadaPor: dados.criadaPor,
                ...camposFinais,
            });
        }

        await registrarDebitosJornadaRota(salva, empresaId);

        if (reportar) {
            RotaQueueService.emitir(salva._id, {
                rotaId: String(salva._id),
                status: 'CONCLUIDA',
                progressoPct: 100,
                etapaAtual: 'Concluída',
                etaSegundos: 0,
            });
        }

        return paraDto(salva);
    }

    // Gera a roteirização (síncrona ou em background com progresso/ETA via SSE quando `assincrono: true`).
    static async gerar(dados, usuario, empresaId) {
        const ctx = await this._prepararContexto(dados, empresaId);

        if (dados.assincrono) {
            const timeLimit = ctx.config?.operacao?.solverTimeLimitSeg ?? env.solverTimeLimit;
            const etaInicial = estimarEtaSegundos({ numClientes: ctx.clientes.length, numDias: ctx.datas.length, timeLimit });

            const pendente = await RotaRepository.create({
                empresa: empresaId,
                nome: dados.nome,
                horizonte: dados.horizonte,
                dataInicio: ctx.datas[0],
                deposito: ctx.deposito,
                criadaPor: usuario?.id,
                status: 'NA_FILA',
                progressoPct: 10,
                etapaAtual: 'Na fila de otimização…',
                etaSegundos: etaInicial,
                resumo: { destinos: ctx.clientes.length },
                dias: [],
                naoAtendidos: [],
            });

            RotaQueueService.enfileirar(pendente._id, async () => {
                await this._executarPipeline({
                    ctx,
                    dados: { ...dados, criadaPor: usuario?.id },
                    rotaId: pendente._id,
                    empresaId,
                    reportar: (ev) => RotaQueueService.atualizarProgresso(pendente._id, ev),
                });
            });

            return paraDto(pendente);
        }

        return this._executarPipeline({
            ctx,
            dados: { ...dados, criadaPor: usuario?.id },
            rotaId: null,
            empresaId,
            reportar: null,
        });
    }

    // Realocação Instantânea (Sem Recalcular o Solver): ranqueia substitutos elegíveis simulando ocupação antes -> depois.
    static async sugerirSubstitutosEquipe(rotaId, diaIdxBruto, empresaId) {
        const rota = await Rota.findOne({ _id: rotaId, empresa: empresaId }).lean();
        if (!rota) throw naoEncontrado('Rota');

        const diaIdx = Number(diaIdxBruto);
        const diaAlvo = rota.dias?.[diaIdx];
        if (!Number.isInteger(diaIdx) || !diaAlvo) throw naoEncontrado('Dia/veículo da rota');

        const dataIso = dataParaIso(diaAlvo.data);
        const periodo = dataIso.slice(0, 7);
        const tempoDebitadoHoras = (diaAlvo.tempoDebitadoMin ?? diaAlvo.tempoMin ?? 0) / 60;

        const [colaboradores, resumoJornada, veiculo, tiposServico] = await Promise.all([
            ColaboradorRepository.findAll({ empresa: empresaId, ativo: { $ne: false } }),
            JornadaService.resumoMensal(empresaId, periodo),
            diaAlvo.veiculo ? FrotaRepository.findById(diaAlvo.veiculo) : Promise.resolve(null),
            TipoServicoService.findAll(empresaId),
        ]);

        const saldoPorId = new Map(resumoJornada.colaboradores.map((c) => [c.colaboradorId, c]));
        const servPorNome = new Map(tiposServico.map((s) => [s.nome.toLowerCase(), s]));

        // Requisitos consolidados das paradas deste dia
        const funcoesReq = new Set();
        const skillsReq = new Set();
        let equipeMinima = 1;
        for (const p of diaAlvo.paradas ?? []) {
            const srv = servPorNome.get(String(p.tipoServico ?? '').toLowerCase());
            if (srv?.equipeMinima) {
                equipeMinima = Math.max(equipeMinima, srv.equipeMinima.quantidade ?? 1);
                for (const f of srv.equipeMinima.funcoesObrigatorias ?? []) funcoesReq.add(f);
                for (const s of srv.equipeMinima.habilidadesObrigatorias ?? []) skillsReq.add(s);
            }
        }

        const atuaisIds = new Set((diaAlvo.equipe ?? []).map((m) => String(m.colaboradorId)));
        // Conflitos em outros veículos no mesmo dia nesta mesma rota
        const ocupadosOutroSlotNoDia = new Set();
        (rota.dias ?? []).forEach((d, idx) => {
            if (idx !== diaIdx && dataParaIso(d.data) === dataIso) {
                for (const m of d.equipe ?? []) ocupadosOutroSlotNoDia.add(String(m.colaboradorId));
            }
        });

        const candidatos = colaboradores.map((c) => {
            const cid = String(c.id ?? c._id);
            const saldo = saldoPorId.get(cid);
            const contratado = saldo?.horasContratadasMes ?? (c.horasTrabalhoPorDia ?? 8) * 22;
            const alocadoAtual = saldo?.horasAlocadas ?? 0;
            const jaNaRota = atuaisIds.has(cid);
            const ausente = estaAusenteNaData(c.ausencias, dataIso);
            const conflitoDia = ocupadosOutroSlotNoDia.has(cid);

            const ocupacaoAtualPct = contratado > 0 ? arredondar((alocadoAtual / contratado) * 100, 1) : 0;
            const alocadoProjetado = jaNaRota ? alocadoAtual : alocadoAtual + tempoDebitadoHoras;
            const ocupacaoProjetadaPct = contratado > 0 ? arredondar((alocadoProjetado / contratado) * 100, 1) : 0;

            const skillsCol = new Set((c.habilidades ?? []).map((h) => h.toLowerCase()));
            const skillsAtendidas = [...skillsReq].filter((s) => skillsCol.has(s.toLowerCase()));
            const atendeFuncao = funcoesReq.size === 0 || funcoesReq.has(c.funcao);

            // Score: prioriza disponíveis, sem conflito, menor ocupação projetada, CNH e skills cobertas
            let score = 100 - ocupacaoProjetadaPct;
            if (c.podeDirigir) score += 15;
            if (atendeFuncao) score += 10;
            score += skillsAtendidas.length * 12;
            if (ocupacaoProjetadaPct > (c.metaUtilizacaoPct ?? 85)) score -= 25;
            if (ocupacaoProjetadaPct > 100) score -= 50;
            if (ausente || conflitoDia) score -= 200;

            return {
                colaboradorId: cid,
                nome: c.nome ?? c.user_id?.nome ?? '—',
                funcao: c.funcao,
                podeDirigir: Boolean(c.podeDirigir),
                categoriaCnh: c.categoriaCnh ?? '',
                habilidades: c.habilidades ?? [],
                custoHora: Number(c.custoHora ?? 0),
                metaUtilizacaoPct: Number(c.metaUtilizacaoPct ?? 80),
                jaAlocadoAqui: jaNaRota,
                ausenteNaData: ausente,
                conflitoNoDia: conflitoDia,
                elegivel: !ausente && !conflitoDia,
                ocupacaoAtualPct,
                ocupacaoProjetadaPct,
                semaforoAtual: classificarSemaforoOcupacao(ocupacaoAtualPct),
                semaforoProjetado: classificarSemaforoOcupacao(ocupacaoProjetadaPct),
                skillsAtendidas,
                score: arredondar(score, 1),
            };
        }).sort((a, b) => Number(b.elegivel) - Number(a.elegivel) || b.score - a.score);

        return {
            rotaId: String(rota._id),
            diaIdx,
            dia: diaAlvo.dia,
            data: dataIso,
            placa: diaAlvo.placa,
            modelo: diaAlvo.modelo,
            assentosMaximo: veiculo?.capacidadePessoas ?? 5,
            tempoMin: diaAlvo.tempoMin,
            margemImprevistoMin: diaAlvo.margemImprevistoMin ?? 0,
            tempoDebitadoMin: diaAlvo.tempoDebitadoMin ?? diaAlvo.tempoMin,
            requisitos: {
                equipeMinima,
                funcoesObrigatorias: [...funcoesReq],
                habilidadesObrigatorias: [...skillsReq],
            },
            equipeAtual: diaAlvo.equipe ?? [],
            candidatos,
        };
    }

    static async realocarEquipeDia(rotaId, diaIdxBruto, { colaboradorIds, motivo = '' }, empresaId) {
        if (!Array.isArray(colaboradorIds) || !colaboradorIds.length) {
            throw httpError(400, 'Selecione ao menos um colaborador para compor a equipe.');
        }

        const rota = await Rota.findOne({ _id: rotaId, empresa: empresaId });
        if (!rota) throw naoEncontrado('Rota');

        const diaIdx = Number(diaIdxBruto);
        const diaAlvo = rota.dias?.[diaIdx];
        if (!Number.isInteger(diaIdx) || !diaAlvo) throw naoEncontrado('Dia/veículo da rota');

        const idsUnicos = [...new Set(colaboradorIds.map(String))];
        const veiculo = diaAlvo.veiculo ? await FrotaRepository.findById(diaAlvo.veiculo) : null;
        const maxAssentos = veiculo?.capacidadePessoas ?? 5;
        if (idsUnicos.length > maxAssentos) {
            throw httpError(422, `O veículo ${diaAlvo.modelo} comporta no máximo ${maxAssentos} pessoa(s).`);
        }

        const colaboradores = await carregar(ColaboradorRepository, empresaId, idsUnicos, 'Colaborador');
        const dataIso = dataParaIso(diaAlvo.data);

        // Valida ausências e conflitos no mesmo dia
        const ocupadosOutroSlot = new Set();
        rota.dias.forEach((d, idx) => {
            if (idx !== diaIdx && dataParaIso(d.data) === dataIso) {
                for (const m of d.equipe ?? []) ocupadosOutroSlot.add(String(m.colaboradorId));
            }
        });

        for (const c of colaboradores) {
            const cid = String(c.id ?? c._id);
            if (estaAusenteNaData(c.ausencias, dataIso)) {
                throw httpError(422, `${c.nome ?? 'Colaborador'} possui ausência registrada em ${dataIso}.`);
            }
            if (ocupadosOutroSlot.has(cid)) {
                throw httpError(422, `${c.nome ?? 'Colaborador'} já está alocado em outro veículo no dia ${diaAlvo.dia}.`);
            }
        }

        const antigosIds = new Set((diaAlvo.equipe ?? []).map((m) => String(m.colaboradorId)));
        const novosIds = new Set(idsUnicos);
        const removidos = [...antigosIds].filter((id) => !novosIds.has(id));
        const adicionados = [...novosIds].filter((id) => !antigosIds.has(id));

        // 1) Estorna atomicamente débitos dos substituídos para esta rota + data
        if (removidos.length) {
            await RegistroJornada.updateMany(
                { empresa: empresaId, rota: rota._id, data: dataIso, colaborador: { $in: removidos }, status: { $ne: 'ESTORNADO' } },
                { $set: { status: 'ESTORNADO', observacao: `Estornado por realocação (${motivo || 'imprevisto operacional'})` } },
            );
        }

        // 2) Debita tempoDebitadoMin nos substitutos adicionados
        const tempoMin = diaAlvo.tempoMin ?? 0;
        const margemMin = diaAlvo.margemImprevistoMin ?? 0;
        const debitadoMin = diaAlvo.tempoDebitadoMin ?? (tempoMin + margemMin);
        if (adicionados.length) {
            await RegistroJornada.insertMany(
                adicionados.map((cid) => ({
                    empresa: empresaId,
                    colaborador: cid,
                    rota: rota._id,
                    data: dataIso,
                    minutosRotaPrevisto: tempoMin,
                    minutosMargemPrevisto: margemMin,
                    minutosDebitados: debitadoMin,
                    minutosRealizados: null,
                    status: 'PLANEJADO',
                    origem: 'REALOCACAO',
                    observacao: `Realocado em ${rota.nome} — Dia ${diaAlvo.dia} (${diaAlvo.placa})${motivo ? `: ${motivo}` : ''}`,
                })),
                { ordered: false },
            ).catch(() => {});
        }

        // 3) Atualiza equipe e recalcula custo de mão de obra daquele dia e do resumo geral (sem re-executar solver!)
        const motoristaId = colaboradores.find((c) => c.podeDirigir)?.id ?? null;
        diaAlvo.equipe = colaboradores.map((c) => ({
            colaboradorId: c._id ?? c.id,
            nome: c.nome ?? c.user_id?.nome ?? '—',
            funcao: c.funcao,
            motorista: String(c.id ?? c._id) === String(motoristaId),
            habilidades: c.habilidades ?? [],
            custoHora: Number(c.custoHora ?? 0),
        }));
        diaAlvo.avisosEquipe = motoristaId ? [] : ['Equipe realocada sem motorista habilitado (CNH).'];
        diaAlvo.custoMaoDeObraReais = arredondar(
            diaAlvo.equipe.reduce((t, m) => t + ((debitadoMin / 60) * (Number(m.custoHora) || 0)), 0),
            2,
        );
        diaAlvo.custoTotalReais = arredondar(
            (diaAlvo.custoCombustivelReais ?? 0) + (diaAlvo.custoEnergiaReais ?? 0) + diaAlvo.custoMaoDeObraReais,
            2,
        );

        rota.resumo.custoMaoDeObraReais = arredondar(
            rota.dias.reduce((t, d) => t + (d.custoMaoDeObraReais ?? 0), 0),
            2,
        );
        rota.resumo.custoTotalReais = arredondar(
            rota.dias.reduce((t, d) => t + (d.custoTotalReais ?? 0), 0),
            2,
        );
        rota.resumo.horasDebitadasEquipe = arredondar(
            rota.dias.reduce((t, d) => t + (((d.tempoDebitadoMin ?? d.tempoMin ?? 0) / 60) * Math.max(1, d.equipe?.length ?? 1)), 0),
            1,
        );

        await rota.save();
        return {
            rota: paraDto(rota),
            estornados: removidos.length,
            debitados: adicionados.length,
        };
    }
}

export default RotaService;
