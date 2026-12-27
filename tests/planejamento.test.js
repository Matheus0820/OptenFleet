import test from 'node:test';
import assert from 'node:assert/strict';
import { executarSolver } from '../src/services/solver.service.js';
import { montarEntrada, interpretarResultado, diasUteis, turnoDaEquipe, hhmm } from '../src/services/planejamento.js';

const deposito = { nome: 'Depósito', latitude: -5.843444, longitude: -35.199407 };
const cliente = (id, lat, lng, extra = {}) => ({
    id, nome: `Cliente ${id}`, tipoServico: 'Manutenção', urlMaps: 'https://maps.google.com', latitude: lat, longitude: lng,
    demanda: 1, tempoServicoMin: 60, janelaInicio: 8, janelaFim: 17, ...extra,
});
const veiculo = (id, cap, extra = {}) => ({
    id, placa: `AAA${id}A00`, modelo: 'Hilux', capacidadeCarga: cap, capacidadeMaximaTanque: 80, quilometroPorLitro: 10, ...extra,
});

test('dias úteis pulam fim de semana', () => {
    const d = diasUteis(new Date('2026-10-16T12:00:00Z'), 3); // sexta
    assert.deepEqual(d.map((x) => x.toISOString().slice(0, 10)), ['2026-10-16', '2026-10-19', '2026-10-20']);
});

test('turno da equipe é a interseção dos expedientes', () => {
    assert.deepEqual(turnoDaEquipe([{ horaInicioExpediente: 8, horaFimExpediente: 16 }, { horaInicioExpediente: 9, horaFimExpediente: 15 }]), { inicioH: 9, fimH: 15 });
    assert.deepEqual(turnoDaEquipe([]), { inicioH: 8, fimH: 17 });
    assert.equal(hhmm(545), '09:05');
});

test('solver real: respeita capacidade, janela e autonomia; reporta não atendidos', async () => {
    const clientes = [
        cliente('1', -5.8415, -35.2010),
        cliente('2', -5.8369, -35.2117),
        cliente('3', -5.8477, -35.1948, { demanda: 2 }),
        cliente('longe', -5.0, -36.5),                                   // inalcançável no turno
        cliente('tarde', -5.8450, -35.2000, { janelaInicio: 23, janelaFim: 24 }), // fora do turno 8–17
    ];
    const veiculos = [veiculo('v1', 3)];
    const entrada = montarEntrada({ deposito, clientes, veiculos, horizonte: 'Semanal', turno: { inicioH: 8, fimH: 17 }, osrmUrl: '', timeLimit: 3 });
    assert.equal(entrada.dias, 5);

    const resultado = await executarSolver(entrada);
    assert.equal(resultado.status, 'OK');
    assert.equal(resultado.fonteMatriz, 'haversine');

    const plano = interpretarResultado({ resultado, deposito, clientes, veiculos, datas: diasUteis(new Date('2026-10-19T12:00:00Z'), 5) });

    // Demanda total 4 > capacidade 3 => precisa de 2 dias.
    assert.ok(plano.dias.length >= 2);
    for (const d of plano.dias) {
        const demanda = d.paradas.reduce((t, p) => t + clientes.find((c) => c.id === p.cliente).demanda, 0);
        assert.ok(demanda <= 3, `capacidade excedida no dia ${d.dia}`);
        assert.ok(d.paradas.every((p) => p.chegada >= '08:00' && p.saida <= '17:00'));
        assert.ok(d.mapsUrl.startsWith('https://www.google.com/maps/dir/'));
        assert.ok(d.co2Kg > 0 && d.litros > 0);
    }
    assert.equal(plano.resumo.atendidos, 3);
    assert.deepEqual(plano.naoAtendidos.map((n) => n.cliente).sort(), ['longe', 'tarde']);
    assert.ok(plano.resumo.reducaoCo2Kg >= 0);
});

test('solver real: autonomia curta limita a distância por dia', async () => {
    const clientes = [cliente('a', -5.8415, -35.2010), cliente('b', -5.8369, -35.2117)];
    const veiculos = [veiculo('v1', 10, { capacidadeMaximaTanque: 0.5, quilometroPorLitro: 5 })]; // 2,5 km de alcance
    const entrada = montarEntrada({ deposito, clientes, veiculos, horizonte: 'Diário', turno: { inicioH: 8, fimH: 17 }, osrmUrl: '', timeLimit: 3 });
    const resultado = await executarSolver(entrada);
    const plano = interpretarResultado({ resultado, deposito, clientes, veiculos, datas: diasUteis(new Date('2026-10-19T12:00:00Z'), 1) });
    assert.ok(plano.dias.every((d) => d.distanciaKm <= 2.5));
});

test('solver real: antecipa atendimentos (usa os primeiros dias do horizonte)', async () => {
    const clientes = [cliente('a', -5.8415, -35.2010), cliente('b', -5.8369, -35.2117)];
    const veiculos = [veiculo('v1', 10), veiculo('v2', 10)];
    const entrada = montarEntrada({ deposito, clientes, veiculos, horizonte: 'Semanal', turno: { inicioH: 8, fimH: 17 }, osrmUrl: '', timeLimit: 3 });
    const resultado = await executarSolver(entrada);
    assert.ok(resultado.rotas.length > 0 && resultado.rotas.every((r) => r.dia === 1), `dias usados: ${resultado.rotas.map((r) => r.dia)}`);
});

test('solver real: respeita o prazo do cliente (prazoDias)', async () => {
    const clientes = [cliente('a', -5.8415, -35.2010, { prazoDias: 2 })];
    const veiculos = [veiculo('v1', 10)];
    const entrada = montarEntrada({ deposito, clientes, veiculos, horizonte: 'Semanal', turno: { inicioH: 8, fimH: 17 }, osrmUrl: '', timeLimit: 3 });
    assert.equal(entrada.clientes[0].prazoDia, 2);
    const resultado = await executarSolver(entrada);
    assert.ok(resultado.rotas.length === 1 && resultado.rotas[0].dia <= 2);
});

test('Fase 4 solver: prioriza veículo elétrico por menor custo e emissão zero, respeitando altura máxima', async () => {
    const clientes = [
        cliente('c1', -5.8415, -35.2010, { alturaMaxM: 2.0 }),
        cliente('c2', -5.8369, -35.2117),
    ];
    const veiculos = [
        veiculo('diesel', 10, { placa: 'DSL1A00', modelo: 'Master', propulsao: 'DIESEL', alturaMetros: 2.5, capacidadeMaximaTanque: 80, quilometroPorLitro: 10 }),
        veiculo('ev', 10, {
            placa: 'ELV1E00', modelo: 'Kangoo E-Tech', propulsao: 'ELETRICO', alturaMetros: 1.86,
            autonomiaBaseKm: 210, capacidadeBateriaKwh: 45, consumoKwhPorKm: 0.21, capacidadeMaximaTanque: 0, quilometroPorLitro: 0,
        }),
    ];
    const datas = diasUteis(new Date('2026-10-19T12:00:00Z'), 1);
    const entrada = montarEntrada({
        deposito, clientes, veiculos, horizonte: 'Diário', turno: { inicioH: 8, fimH: 17 },
        osrmUrl: '', timeLimit: 3, tarifas: { combustivelPorLitro: 6.19, energiaKwh: 0.89 },
        datasIso: datas.map((d) => d.toISOString().slice(0, 10)),
    });
    const resultado = await executarSolver(entrada);
    assert.equal(resultado.status, 'OK');
    assert.equal(resultado.rotas.length, 1);
    assert.equal(resultado.rotas[0].veiculoId, 'ev');

    const plano = interpretarResultado({ resultado, deposito, clientes, veiculos, datas, tarifas: { combustivelPorLitro: 6.19, energiaKwh: 0.89 } });
    assert.equal(plano.resumo.co2Kg, 0);
    assert.ok(plano.resumo.kwhTotal > 0);
    assert.ok(plano.resumo.economiaEvReais > 0);
});

test('Fase 4 CP-SAT: aloca equipe respeitando ausência, CNH, habilidades, rotatividade e margem de imprevisto', async () => {
    const clientes = [cliente('c1', -5.8415, -35.2010, { tipoServico: 'Instalação' })];
    const veiculos = [veiculo('v1', 10, { capacidadePessoas: 3 })];
    const datas = diasUteis(new Date('2026-10-19T12:00:00Z'), 1);
    const dataIso = datas[0].toISOString().slice(0, 10);

    const tiposServicoPorNome = new Map([
        ['instalação', {
            nome: 'Instalação', cor: '#10b981', duracaoPadraoMin: 90, veiculoPrioritario: 'CARGA',
            equipeMinima: { quantidade: 2, funcoesObrigatorias: ['Técnico'], habilidadesObrigatorias: ['NR-10', 'NR-35'] },
        }],
    ]);
    const colaboradores = [
        { id: 'ausente', nome: 'Ausente', funcao: 'Técnico', podeDirigir: true, habilidades: ['NR-10', 'NR-35'], custoHora: 40, metaUtilizacaoPct: 80, horasTrabalhoPorDia: 8, ausencias: [{ dataInicio: dataIso, dataFim: dataIso }] },
        { id: 'tecnico_livre', nome: 'Carlos', funcao: 'Técnico', podeDirigir: true, habilidades: ['NR-10', 'NR-35'], custoHora: 45, metaUtilizacaoPct: 80, horasTrabalhoPorDia: 8, ausencias: [] },
        { id: 'ajudante_livre', nome: 'Ana', funcao: 'Ajudante', podeDirigir: false, habilidades: ['NR-35'], custoHora: 30, metaUtilizacaoPct: 80, horasTrabalhoPorDia: 8, ausencias: [] },
        { id: 'sobrecarregado', nome: 'Pedro', funcao: 'Ajudante', podeDirigir: false, habilidades: [], custoHora: 30, metaUtilizacaoPct: 80, horasTrabalhoPorDia: 8, ausencias: [] },
    ];
    const saldoHorasPorColab = new Map([
        ['tecnico_livre', { horasContratadasMes: 160, horasAlocadas: 20 }],
        ['ajudante_livre', { horasContratadasMes: 160, horasAlocadas: 15 }],
        ['sobrecarregado', { horasContratadasMes: 160, horasAlocadas: 155 }], // quase 100%
    ]);

    const entrada = montarEntrada({
        deposito, clientes, veiculos, colaboradores, tiposServicoPorNome, saldoHorasPorColab,
        datasIso: [dataIso], horizonte: 'Diário', turno: { inicioH: 8, fimH: 17 }, osrmUrl: '', timeLimit: 3,
        configOperacao: { margemImprevistoPct: 15, margemMinPorParada: 10, utilizacaoAlvoMaxPct: 85 },
    });
    const resultado = await executarSolver(entrada);
    assert.equal(resultado.status, 'OK');
    assert.equal(resultado.rotas.length, 1);

    const r0 = resultado.rotas[0];
    assert.ok(r0.margemImprevistoMin >= 15);
    assert.equal(r0.tempoDebitadoMin, r0.tempoMin + r0.margemImprevistoMin);
    const idsAlocados = r0.equipe.map((m) => m.colaboradorId);
    assert.equal(idsAlocados.includes('ausente'), false, 'Colaborador ausente não deve ser alocado');
    assert.equal(idsAlocados.includes('sobrecarregado'), false, 'Colaborador quase em hora extra deve ser preservado');
    assert.ok(idsAlocados.includes('tecnico_livre'), 'Técnico motorista com NR-10/NR-35 deve ser alocado');
    assert.ok(idsAlocados.includes('ajudante_livre'), 'Ajudante livre deve compor a equipe mínima de 2');
    assert.equal(r0.equipe.some((m) => m.motorista), true);

    const plano = interpretarResultado({ resultado, deposito, clientes, veiculos, datas, tiposServicoPorNome });
    assert.ok(plano.resumo.custoMaoDeObraReais > 0);
    assert.ok(plano.resumo.horasDebitadasEquipe > 0);
});
