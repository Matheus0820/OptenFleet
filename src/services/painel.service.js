import Rota from '../models/rotas.model.js';
import Frota from '../models/frota.model.js';
import Cliente from '../models/clientes.model.js';
import Colaborador from '../models/colaboradores.model.js';
import Usuario from '../models/usuarios.model.js';
import Empresa from '../models/empresas.model.js';
import { arredondar } from '../utils/co2.js';

const inicioDoMes = () => {
    const d = new Date();
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
};

const CAMPOS = ['distanciaKm', 'tempoMin', 'litros', 'co2Kg', 'reducaoCo2Kg'];

const somar = (rotas) =>
    Object.fromEntries(CAMPOS.map((c) => [c, rotas.reduce((t, r) => t + (r.resumo?.[c] ?? 0), 0)]));

const resumos = (filtro = {}) => Rota.find(filtro).select('createdAt resumo').lean();

class PainelService {
    static async dashboard(empresaId) {
        const [rotas, colaboradores, frota, clientes, usuariosAtivos, empresa, doMes, recentesCampo] = await Promise.all([
            Rota.countDocuments({ empresa: empresaId }),
            Colaborador.countDocuments({ empresa: empresaId }),
            Frota.countDocuments({ empresa: empresaId }),
            Cliente.countDocuments({ empresa: empresaId }),
            Usuario.countDocuments({ empresa: empresaId, escopo: 'EMPRESA', ativo: { $ne: false } }),
            Empresa.findById(empresaId).lean(),
            resumos({ empresa: empresaId, createdAt: { $gte: inicioDoMes() } }),
            Rota.find({ empresa: empresaId, status: 'CONCLUIDA' })
                .sort({ createdAt: -1 })
                .limit(5)
                .select('nome horizonte createdAt dias.dia dias.data dias.placa dias.modelo dias.statusExecucao dias.paradas.nome dias.paradas.tipoServico dias.paradas.statusExecucao dias.paradas.checkoutEm dias.paradas.motivoNaoAtendimento')
                .lean(),
        ]);
        const mes = somar(doMes);
        const precoGasolina = Number(empresa?.tarifas?.gasolinaPorLitro ?? empresa?.tarifas?.combustivelPorLitro ?? 6.29);
        const economiaEvReais = arredondar(doMes.reduce((t, r) => t + (r.resumo?.economiaEvReais ?? 0), 0), 2);
        // Cada 2,3 kg de CO2 evitado equivale a ~1 litro de combustível economizado pela otimização de rotas.
        const litrosEvitadosOtimizacao = (mes.reducaoCo2Kg ?? 0) / 2.3;
        const economiaCombustivelReais = arredondar(litrosEvitadosOtimizacao * precoGasolina, 2);
        const economiaTotalReais = arredondar(economiaCombustivelReais + economiaEvReais, 2);

        const agora = Date.now();
        const trialAteMs = empresa?.trialAte ? new Date(empresa.trialAte).getTime() : null;
        const diasRestantesTrial = empresa?.status === 'TRIAL' && trialAteMs
            ? Math.max(0, Math.ceil((trialAteMs - agora) / (24 * 60 * 60 * 1000)))
            : 0;

        // Onboarding guiado (4 passos essenciais para operação comercial)
        const passosOnboarding = [
            {
                id: 'deposito',
                titulo: 'Configurar base operacional e tarifas regionais',
                concluido: Boolean(empresa?.deposito?.nome && empresa?.deposito?.uf),
                rota: '/empresa',
            },
            {
                id: 'frota',
                titulo: 'Cadastrar o primeiro veículo da frota',
                concluido: frota > 0,
                rota: '/veiculos',
            },
            {
                id: 'equipe_clientes',
                titulo: 'Cadastrar colaboradores e clientes de atendimento',
                concluido: colaboradores > 0 && clientes > 0,
                rota: clientes === 0 ? '/clientes' : '/colaboradores',
            },
            {
                id: 'primeira_rota',
                titulo: 'Gerar a primeira rota otimizada',
                concluido: rotas > 0,
                rota: '/rotas',
            },
        ];
        const concluidosOnb = passosOnboarding.filter((p) => p.concluido).length;

        // Painel ao vivo de execução em campo (agregado das rotas mais recentes)
        let paradasTotal = 0;
        let paradasConcluidas = 0;
        let paradasEmAtendimento = 0;
        let paradasNaoAtendidas = 0;
        let diasEmAndamento = 0;
        const ultimasExecucoes = [];

        for (const rt of recentesCampo) {
            for (const d of rt.dias ?? []) {
                if (d.statusExecucao === 'EM_ANDAMENTO') diasEmAndamento++;
                for (const p of d.paradas ?? []) {
                    paradasTotal++;
                    if (p.statusExecucao === 'CONCLUIDA') paradasConcluidas++;
                    else if (p.statusExecucao === 'EM_ATENDIMENTO') paradasEmAtendimento++;
                    else if (p.statusExecucao === 'NAO_ATENDIDA') paradasNaoAtendidas++;

                    if (p.statusExecucao && p.statusExecucao !== 'PENDENTE') {
                        ultimasExecucoes.push({
                            rotaId: String(rt._id),
                            rotaNome: rt.nome,
                            dia: d.dia,
                            placa: d.placa,
                            modelo: d.modelo,
                            clienteNome: p.nome,
                            tipoServico: p.tipoServico,
                            status: p.statusExecucao,
                            motivoNaoAtendimento: p.motivoNaoAtendimento || '',
                            atualizadoEm: p.checkoutEm ?? d.data,
                        });
                    }
                }
            }
        }
        const finalizadas = paradasConcluidas + paradasNaoAtendidas;

        return {
            rotas, colaboradores, frota, clientes,
            reducaoMensalCo2Kg: arredondar(mes.reducaoCo2Kg, 1),
            emissaoMensalCo2Kg: arredondar(mes.co2Kg, 1),
            roi: {
                economiaCombustivelReais,
                economiaEvReais,
                economiaTotalReais,
                reducaoCo2Kg: arredondar(mes.reducaoCo2Kg, 1),
                distanciaOtimizadaKm: arredondar(mes.distanciaKm, 1),
            },
            onboarding: {
                concluido: concluidosOnb === passosOnboarding.length,
                progressoPct: Math.round((concluidosOnb / passosOnboarding.length) * 100),
                passos: passosOnboarding,
            },
            campoAoVivo: {
                diasEmAndamento,
                paradasTotal,
                paradasConcluidas,
                paradasEmAtendimento,
                paradasNaoAtendidas,
                taxaConclusaoPct: paradasTotal > 0 ? Math.round((finalizadas / paradasTotal) * 100) : 0,
                ultimasExecucoes: ultimasExecucoes.slice(0, 6),
            },
            assinatura: empresa ? {
                plano: empresa.plano,
                status: empresa.status,
                trialAte: empresa.trialAte,
                diasRestantesTrial,
                limites: empresa.limites,
                uso: {
                    veiculos: frota,
                    usuarios: usuariosAtivos,
                    rotasMes: doMes.length,
                },
            } : null,
        };
    }

    static async emissoes(empresaId) {
        const todas = await resumos({ empresa: empresaId });
        const porMes = new Map();
        for (const r of todas) {
            const periodo = r.createdAt.toISOString().slice(0, 7);
            porMes.set(periodo, [...(porMes.get(periodo) ?? []), r]);
        }
        const meses = [...porMes.entries()]
            .sort(([a], [b]) => b.localeCompare(a))
            .map(([periodo, rs]) => {
                const s = somar(rs);
                return {
                    periodo, rotas: rs.length,
                    distanciaKm: arredondar(s.distanciaKm), litros: arredondar(s.litros),
                    co2Kg: arredondar(s.co2Kg), reducaoCo2Kg: arredondar(s.reducaoCo2Kg),
                };
            });
        const total = (k) => arredondar(meses.reduce((t, m) => t + m[k], 0));
        return { meses, totais: { co2Kg: total('co2Kg'), reducaoCo2Kg: total('reducaoCo2Kg'), distanciaKm: total('distanciaKm') } };
    }

    static async equipe(empresaId) {
        const [colaboradores, doMes] = await Promise.all([
            Colaborador.find({ empresa: empresaId }).populate('user_id', 'nome'),
            resumos({ empresa: empresaId, createdAt: { $gte: inicioDoMes() } }),
        ]);

        const porFuncao = {};
        for (const c of colaboradores) {
            const f = (porFuncao[c.funcao] ??= { colaboradores: 0, horasSemanais: 0 });
            f.colaboradores++;
            f.horasSemanais += c.horasTrabalhoPorDia * 5;
        }
        const pad = (h) => String(h).padStart(2, '0');
        return {
            colaboradores: colaboradores.length,
            horasSemanaisContratadas: Object.values(porFuncao).reduce((t, f) => t + f.horasSemanais, 0),
            horasEmRotaNoMes: arredondar(somar(doMes).tempoMin / 60, 1),
            porFuncao,
            detalhe: colaboradores.map((c) => ({
                nome: c.nome ?? c.user_id?.nome ?? '—',
                temLogin: Boolean(c.user_id),
                funcao: c.funcao,
                jornada: `${pad(c.horaInicioExpediente)}:00 - ${pad(c.horaFimExpediente)}:00`,
                cargaSemanalHoras: c.horasTrabalhoPorDia * 5,
            })),
        };
    }
}

export default PainelService;
