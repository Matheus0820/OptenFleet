import test from 'node:test';
import assert from 'node:assert/strict';
import { extrairCoordenadas } from '../src/utils/maps.js';
import { co2Kg, co2KgPorKm, arredondar } from '../src/utils/co2.js';
import ColaboradorService from '../src/services/colaboradores.service.js';
import { ColaboradorDto } from '../src/dtos/colaboradores.dto.js';
import { UsuarioDto } from '../src/dtos/usuarios.dto.js';
import { detectarTipoImagemPorMagicBytes } from '../src/services/upload.service.js';
import {
    assinarRelatorio,
    gerarCodigoVerificacao,
    mascararCnpj,
    sha256Hex,
    verificarAssinaturaRelatorio,
} from '../src/services/assinatura.service.js';
import { montarBufferPlanilha } from '../src/services/planilha-relatorio.service.js';
import { FrotaDto } from '../src/dtos/frota.dto.js';
import { inferirTipoVeiculo } from '../src/models/frota.model.js';
import { classificarSemaforoOcupacao } from '../src/services/jornada.service.js';
import { lerCatalogoBaseArquivo } from '../src/services/catalogo-veiculo.service.js';
import { detectarPropulsaoFipe, estimarFichaFipe } from '../src/services/fipe.service.js';
import { decodificarFlexiblePolyline, fatorTransitoPorHorario } from '../src/services/routing-provider.service.js';
import { estimarEtaSegundos } from '../src/services/rota-queue.service.js';
import { gerarCsvParadas, gerarGpxRota, gerarTrechosGoogleMaps, montarTextoWhatsApp, urlAppleMaps, urlWaze } from '../src/services/exportacao-rota.service.js';
import { hashDriverToken } from '../src/services/driver.service.js';
import TarifasRegionaisService from '../src/services/tarifas-regionais.service.js';
import { interpretarResultado, precoCombustivelParaVeiculo } from '../src/services/planejamento.js';
import { escolherMelhorAlternativa, filtrarImprevistosNoTrajeto } from '../src/services/imprevisto-via.service.js';
import BillingService, { calcularValorAssinatura } from '../src/services/billing.service.js';
import { agregarFaturamento } from '../src/services/admin-faturamento.service.js';
import EmailService, { montarLayoutEmail } from '../src/services/email.service.js';
import { hashTokenSenha, mascararEmail } from '../src/services/senha-token.service.js';
import {
    montarEstadoTrackingCliente,
    ofuscarCoordenadaAproximada,
} from '../src/services/cliente-tracking.service.js';

test('maps: extrai coordenadas de formatos comuns do Google Maps', () => {
    const esperado = { latitude: -5.8434, longitude: -35.1994 };
    assert.deepEqual(extrairCoordenadas('https://www.google.com/maps/place/X/@-5.8434,-35.1994,17z'), esperado);
    assert.deepEqual(extrairCoordenadas('https://www.google.com/maps/place/X/data=!3d-5.8434!4d-35.1994'), esperado);
    assert.deepEqual(extrairCoordenadas('https://maps.google.com/?q=-5.8434,-35.1994'), esperado);
    assert.equal(extrairCoordenadas('https://maps.app.goo.gl/abc123'), null);
    assert.equal(extrairCoordenadas('https://x.com/@999,999'), null);
});

test('co2: 2,3 kg por litro, igual ao demo (2,3 / consumo por km)', () => {
    assert.equal(co2Kg(100, 10), 23);
    assert.equal(arredondar(co2KgPorKm(10), 3), 0.23);
    assert.equal(co2Kg(50, 0), 0);
});

test('colaborador: jornada por função e fim do expediente', () => {
    assert.deepEqual(ColaboradorService.calcularDados({ funcao: 'Técnico', horaInicioExpediente: 8 }),
        { horasTrabalhoPorDia: 8, horaFimExpediente: 16 });
    assert.deepEqual(ColaboradorService.calcularDados({ funcao: 'Estagiário', horaInicioExpediente: 8 }),
        { horasTrabalhoPorDia: 6, horaFimExpediente: 14 });
    // 24h exato é permitido; passar da meia-noite é rejeitado (antes virava módulo 24 silenciosamente).
    assert.equal(ColaboradorService.calcularDados({ funcao: 'Ajudante', horaInicioExpediente: 16 }).horaFimExpediente, 24);
    assert.throws(() => ColaboradorService.calcularDados({ funcao: 'Ajudante', horaInicioExpediente: 17 }), { statusCode: 422 });
});

test('dtos: nunca expõem senha; colaborador traz nome do usuário populado e carga semanal', () => {
    const u = new UsuarioDto(
        { id: '1', nome: 'A', email: 'a@a.com', nivelAcesso: 'Gestor', senha: 'hash' },
        { _id: 'c1', funcao: 'Técnico', horaInicioExpediente: 8, horaFimExpediente: 16 },
    );
    assert.equal('senha' in u, false);
    assert.deepEqual(u.colaborador, { id: 'c1', funcao: 'Técnico', horaInicioExpediente: 8, horaFimExpediente: 16 });

    const c = new ColaboradorDto({
        id: 'c1', user_id: { _id: 'u1', nome: 'Carlos', email: 'c@c.com', perfil: 'TECNICO_CAMPO' },
        funcao: 'Técnico', horaInicioExpediente: 8, horaFimExpediente: 16, horasTrabalhoPorDia: 8,
    });
    assert.equal(c.nome, 'Carlos');
    assert.equal(c.user_id, 'u1');
    assert.equal(c.perfil, 'TECNICO_CAMPO');
    assert.equal(c.temLogin, true);
    assert.equal(c.cargaSemanalHoras, 40);

    const semLogin = new ColaboradorDto({
        id: 'c2', nome: 'Marcos Campo', user_id: null,
        funcao: 'Ajudante', horaInicioExpediente: 8, horaFimExpediente: 16, horasTrabalhoPorDia: 8,
    });
    assert.equal(semLogin.nome, 'Marcos Campo');
    assert.equal(semLogin.user_id, null);
    assert.equal(semLogin.temLogin, false);
});

test('Fase 2 upload: valida magic bytes reais e rejeita arquivos forjados/SVG', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP')]);
    const svgMalicioso = Buffer.from('<svg onload="alert(1)"></svg>');

    assert.equal(detectarTipoImagemPorMagicBytes(png), 'png');
    assert.equal(detectarTipoImagemPorMagicBytes(jpg), 'jpeg');
    assert.equal(detectarTipoImagemPorMagicBytes(webp), 'webp');
    assert.equal(detectarTipoImagemPorMagicBytes(svgMalicioso), null);
    assert.equal(detectarTipoImagemPorMagicBytes(Buffer.from('curto')), null);
});

test('Fase 2 assinatura digital: assina e verifica manifesto Ed25519 + SHA-256 e mascara CNPJ', () => {
    const codigo = gerarCodigoVerificacao();
    assert.match(codigo, /^OPT-\d{4}-[A-F0-9]{8}$/);

    const emitidoEm = new Date('2026-12-27T18:00:00.000Z');
    const hashSha256 = sha256Hex({ codigo, co2Kg: 120.5 });
    const { assinaturaEd25519, chavePublicaFingerprint } = assinarRelatorio({
        codigo, empresaId: '64b000000000000000000010', tipo: 'COMPLETO', hashSha256, emitidoEm,
    });

    assert.ok(assinaturaEd25519.length > 40);
    assert.equal(chavePublicaFingerprint.length, 16);

    assert.equal(verificarAssinaturaRelatorio({
        codigo, empresaId: '64b000000000000000000010', tipo: 'COMPLETO', hashSha256, emitidoEm, assinaturaEd25519,
    }), true);

    // Qualquer adulteração no hash ou código invalida a assinatura criptográfica.
    assert.equal(verificarAssinaturaRelatorio({
        codigo, empresaId: '64b000000000000000000010', tipo: 'COMPLETO', hashSha256: sha256Hex('adulterado'), emitidoEm, assinaturaEd25519,
    }), false);

    assert.equal(mascararCnpj('12.345.678/0001-90'), '12.***.***/0001-90');
    assert.equal(mascararCnpj('invalido'), null);
});

test('Fase 2 planilha Excel (.xlsx): gera workbook válido com abas de resumo, emissões e equipe', async () => {
    const buf = await montarBufferPlanilha({
        empresa: {
            nomeFantasia: 'Solar RN', razaoSocial: 'Solar RN Ltda', cnpj: '12.345.678/0001-99',
            tema: { corPrimaria: '#10b981' }, tarifas: { combustivelPorLitro: 6.19, energiaKwh: 0.89 },
        },
        titulo: 'Relatório Executivo Completo',
        emitidoEm: new Date('2026-12-27T18:00:00.000Z'),
        emitidoPorNome: 'Gestor Teste',
        codigo: 'OPT-2026-AABBCCDD',
        urlValidacao: 'http://localhost:3000/validar/OPT-2026-AABBCCDD',
        hashSha256: sha256Hex('teste'),
        chavePublicaFingerprint: 'ABCDEF0123456789',
        dadosEmissoes: {
            meses: [{ periodo: '2026-12', rotas: 2, distanciaKm: 100, litros: 10, co2Kg: 23, reducaoCo2Kg: 8 }],
            totais: { co2Kg: 23, reducaoCo2Kg: 8, distanciaKm: 100 },
        },
        dadosEquipe: {
            colaboradores: 1, horasSemanaisContratadas: 40, horasEmRotaNoMes: 12,
            detalhe: [{ nome: 'Carlos', funcao: 'Técnico', temLogin: true, jornada: '08:00 - 16:00', cargaSemanalHoras: 40 }],
        },
    });
    assert.ok(Buffer.isBuffer(buf) && buf.length > 2000);
    // Assinatura ZIP/OOXML ("PK\x03\x04")
    assert.equal(buf[0], 0x50);
    assert.equal(buf[1], 0x4b);
});

test('Fase 3 FrotaDto: veículo elétrico tem emissão zero e usa autonomiaBaseKm; combustão preserva multigás', () => {
    const ev = new FrotaDto({
        id: 'ev1', marca: 'Renault', modelo: 'Kangoo E-Tech', propulsao: 'ELETRICO',
        categoria: 'Insumos', anoFabricacao: 2025, placa: 'ELV1A23', capacidadeCarga: 8,
        capacidadeBateriaKwh: 45, consumoKwhPorKm: 0.214, autonomiaBaseKm: 210, alturaMetros: 1.86,
        emissoes: { co2GPorKm: 120, noxGPorKm: 0.5, coGPorKm: 0.5, mpGPorKm: 0.01 },
    });
    assert.equal(ev.emissaoCo2KgPorKm, 0);
    assert.deepEqual(ev.emissoes, { co2GPorKm: 0, noxGPorKm: 0, coGPorKm: 0, mpGPorKm: 0 });
    assert.equal(ev.autonomiaKm, 210);
    assert.equal(ev.alturaMetros, 1.86);

    const diesel = new FrotaDto({
        id: 'd1', marca: 'Toyota', modelo: 'Hilux', propulsao: 'DIESEL',
        categoria: 'Insumos', anoFabricacao: 2024, placa: 'OPT2A25', capacidadeCarga: 12,
        capacidadeMaximaTanque: 80, quilometroPorLitro: 10, alturaMetros: 1.82,
        emissoes: { co2GPorKm: 238, noxGPorKm: 0.08, coGPorKm: 0.22, mpGPorKm: 0.005 },
    });
    assert.equal(diesel.emissaoCo2KgPorKm, 0.238);
    assert.equal(diesel.autonomiaKm, 800);
    assert.equal(diesel.emissoes.noxGPorKm, 0.08);
    assert.equal(ev.tipoVeiculo, 'VAN');
    assert.equal(inferirTipoVeiculo({ marca: 'Honda', modelo: 'CG 160 Cargo', alturaMetros: 1.15 }), 'MOTO');
    assert.equal(inferirTipoVeiculo({ marca: 'Mercedes-Benz', modelo: 'Accelo 815', alturaMetros: 2.9 }), 'CAMINHAO');
    assert.equal(inferirTipoVeiculo({ marca: 'BYD', modelo: 'Dolphin Mini', alturaMetros: 1.54 }), 'CARRO');
});

test('Fase 3 Catálogo PBEV & Semáforo de Ocupação: integridade da base e classificação de faixas', () => {
    const catalogo = lerCatalogoBaseArquivo();
    assert.ok(Array.isArray(catalogo) && catalogo.length >= 1000);
    const eletricos = catalogo.filter((v) => v.propulsao === 'ELETRICO');
    assert.ok(eletricos.length >= 150);
    for (const ev of eletricos) {
        assert.equal(ev.emissoes.co2GPorKm, 0, ev.modelo);
        assert.ok(ev.autonomiaBaseKm >= 60, ev.modelo);
    }

    assert.equal(classificarSemaforoOcupacao(30), 'OCIOSO');
    assert.equal(classificarSemaforoOcupacao(50), 'SAUDAVEL');
    assert.equal(classificarSemaforoOcupacao(85), 'SAUDAVEL');
    assert.equal(classificarSemaforoOcupacao(92), 'ATENCAO');
    assert.equal(classificarSemaforoOcupacao(105), 'HORA_EXTRA');
});

test('Fase 3 FIPE Híbrido: detecta propulsão e estima ficha para caminhão diesel e carro elétrico', () => {
    assert.equal(detectarPropulsaoFipe('Diesel', 'Sprinter 416 Furgão'), 'DIESEL');
    assert.equal(detectarPropulsaoFipe('Elétrico', 'BYD Dolphin EV'), 'ELETRICO');
    assert.equal(detectarPropulsaoFipe('Gasolina', 'Corolla Altis Hybrid'), 'HIBRIDO');

    const caminhao = estimarFichaFipe({ brand: 'Mercedes-Benz', model: 'Accelo 815', modelYear: 2021, fuel: 'Diesel', codeFipe: '509220-1' }, 'trucks');
    assert.equal(caminhao.propulsao, 'DIESEL');
    assert.equal(caminhao.categoriaSugerida, 'Insumos');
    assert.equal(caminhao.origemDados, 'FIPE_ESTIMADO');
    assert.ok(caminhao.alturaMetros >= 2.8 && caminhao.autonomiaBaseKm > 500);

    const ev = estimarFichaFipe({ brand: 'BYD', model: 'Dolphin Mini EV', modelYear: 2025, fuel: 'Elétrico', codeFipe: '095012-1' }, 'cars');
    assert.equal(ev.propulsao, 'ELETRICO');
    assert.equal(ev.emissoes.co2GPorKm, 0);

    const moto = estimarFichaFipe({ brand: 'Honda', model: 'CG 160 Cargo', modelYear: 2025, fuel: 'Flex', codeFipe: '811132-0' }, 'motorcycles');
    assert.equal(moto.propulsao, 'FLEX');
    assert.equal(moto.categoriaSugerida, 'Insumos');
    assert.equal(moto.alturaMetros, 1.15);
    assert.ok(moto.consumoKmPorL >= 35 && moto.autonomiaBaseKm >= 400);

    const motoEv = estimarFichaFipe({ brand: 'Voltz', model: 'EVS Work', modelYear: 2024, fuel: 'Elétrico', codeFipe: '899001-0' }, 'motorcycles');
    assert.equal(motoEv.propulsao, 'ELETRICO');
    assert.equal(motoEv.emissoes.co2GPorKm, 0);
});

test('Fase 4 trânsito por horário e estimativa de ETA na fila de rotas', () => {
    assert.equal(fatorTransitoPorHorario(8), 1.22);
    assert.equal(fatorTransitoPorHorario(18), 1.22);
    assert.equal(fatorTransitoPorHorario(12), 1.1);
    assert.equal(fatorTransitoPorHorario(15), 1.02);

    const etaPequeno = estimarEtaSegundos({ numClientes: 5, numDias: 1, timeLimit: 10 });
    const etaGrande = estimarEtaSegundos({ numClientes: 40, numDias: 22, timeLimit: 20 });
    assert.ok(etaPequeno >= 3 && etaGrande > etaPequeno);

    // Decodificação da Flexible Polyline oficial do HERE Routing v8 (exemplo oficial HERE)
    const ptsHere = decodificarFlexiblePolyline('BFoz5xJ67i1B1B7PzIhaxL7Y');
    assert.equal(ptsHere.length, 4);
    assert.ok(Math.abs(ptsHere[0][0] - 50.10228) < 0.0001 && Math.abs(ptsHere[0][1] - 8.69821) < 0.0001);
});

test('Fase 5 exportação multi-plataforma: Google Maps em trechos (>9 paradas), Waze/Apple, CSV, GPX e hash Magic Link', () => {
    const dep = { nome: 'Base Solar', latitude: -5.84, longitude: -35.20 };
    const paradas12 = Array.from({ length: 12 }, (_, i) => ({
        nome: `Cliente ${i + 1}`, tipoServico: 'Instalação', latitude: -5.84 - i * 0.002, longitude: -35.20 - i * 0.002,
        chegada: '09:00', saida: '10:00', statusExecucao: 'PENDENTE',
    }));

    const trechos = gerarTrechosGoogleMaps(dep, paradas12);
    assert.equal(trechos.length, 2);
    assert.match(trechos[0].rotulo, /1–9/);
    assert.match(trechos[1].rotulo, /10–12/);
    assert.ok(urlWaze(-5.84, -35.2).includes('waze.com/ul'));
    assert.ok(urlAppleMaps(-5.84, -35.2).includes('maps.apple.com'));

    const rotaMock = { nome: 'Rota A1', deposito: dep, dias: [{ dia: 1, data: '2026-12-28', modelo: 'Kangoo', placa: 'ELV1E26', distanciaKm: 12, equipe: [], paradas: paradas12.slice(0, 2) }] };
    const csv = gerarCsvParadas(rotaMock, 0);
    assert.ok(csv.startsWith('\uFEFFordem,nome,tipo_servico'));
    assert.ok(csv.includes('Cliente 1') && csv.includes('waze.com'));

    const gpx = gerarGpxRota(rotaMock, 0, [[-5.84, -35.2], [-5.842, -35.202]]);
    assert.ok(gpx.includes('<gpx version="1.1"') && gpx.includes('<wpt ') && gpx.includes('<trkpt '));

    const wpp = montarTextoWhatsApp({ empresaNome: 'Solar RN', rota: rotaMock, dia: rotaMock.dias[0], magicLinkUrl: 'https://app.opten.com/campo/abc' });
    assert.ok(wpp.includes('Solar RN') && wpp.includes('https://app.opten.com/campo/abc'));

    const hash = hashDriverToken('a'.repeat(64));
    assert.equal(hash.length, 64);
});

test('Fase 5 tarifas regionais (ANP + ANEEL) e custo diferenciado Diesel vs Gasolina vs Elétrico', async () => {
    const ufs = TarifasRegionaisService.listarUfs();
    assert.equal(ufs.length, 27);

    const rn = await TarifasRegionaisService.obterSugestaoPorUf('rn');
    assert.equal(rn.uf, 'RN');
    assert.ok(rn.gasolinaPorLitro > 4 && rn.dieselPorLitro > 4 && rn.etanolPorLitro > 2 && rn.energiaKwh > 0.4);
    assert.ok(rn.distribuidora.length > 0);

    const sp = await TarifasRegionaisService.obterSugestaoPorUf('SP');
    assert.equal(sp.uf, 'SP');
    assert.notEqual(sp.distribuidora, rn.distribuidora);

    await assert.rejects(() => TarifasRegionaisService.obterSugestaoPorUf('XX'), { statusCode: 400 });

    const tarifas = { gasolinaPorLitro: 6.50, etanolPorLitro: 4.10, dieselPorLitro: 5.90, energiaKwh: 0.85 };
    assert.equal(precoCombustivelParaVeiculo({ propulsao: 'DIESEL' }, tarifas), 5.90);
    assert.equal(precoCombustivelParaVeiculo({ propulsao: 'FLEX' }, tarifas), 6.50);
    assert.equal(precoCombustivelParaVeiculo({ propulsao: 'GASOLINA' }, tarifas), 6.50);

    const planejado = interpretarResultado({
        resultado: {
            baselineDistanciaM: 200000,
            naoAtendidos: [],
            rotas: [
                { dia: 1, veiculoId: 'v-diesel', distanciaM: 100000, tempoMin: 120, paradas: [{ clienteId: 'c1', chegadaMin: 500, saidaMin: 560 }] },
                { dia: 1, veiculoId: 'v-flex', distanciaM: 100000, tempoMin: 120, paradas: [{ clienteId: 'c2', chegadaMin: 500, saidaMin: 560 }] },
                { dia: 1, veiculoId: 'v-ev', distanciaM: 100000, tempoMin: 120, paradas: [{ clienteId: 'c3', chegadaMin: 500, saidaMin: 560 }] },
            ],
        },
        deposito: { nome: 'Base', latitude: -5.84, longitude: -35.20 },
        clientes: [
            { id: 'c1', nome: 'C1', tipoServico: 'Instalação', latitude: -5.85, longitude: -35.21, urlMaps: '' },
            { id: 'c2', nome: 'C2', tipoServico: 'Instalação', latitude: -5.86, longitude: -35.22, urlMaps: '' },
            { id: 'c3', nome: 'C3', tipoServico: 'Instalação', latitude: -5.87, longitude: -35.23, urlMaps: '' },
        ],
        veiculos: [
            { id: 'v-diesel', placa: 'DIE1A01', modelo: 'Hilux', propulsao: 'DIESEL', quilometroPorLitro: 10 },
            { id: 'v-flex', placa: 'FLX1A02', modelo: 'Strada', propulsao: 'FLEX', quilometroPorLitro: 10 },
            { id: 'v-ev', placa: 'ELV1A03', modelo: 'Kangoo EV', propulsao: 'ELETRICO', quilometroPorLitro: 0, consumoKwhPorKm: 0.2 },
        ],
        datas: [new Date('2026-12-28T00:00:00Z')],
        tarifas,
    });

    const dDiesel = planejado.dias.find((d) => d.placa === 'DIE1A01');
    const dFlex = planejado.dias.find((d) => d.placa === 'FLX1A02');
    const dEv = planejado.dias.find((d) => d.placa === 'ELV1A03');
    assert.equal(dDiesel.custoCombustivelReais, 59.0);
    assert.equal(dFlex.custoCombustivelReais, 65.0);
    assert.equal(dEv.custoCombustivelReais, 0);
    assert.equal(dEv.custoEnergiaReais, 17.0);
});

test('Fase 5 imprevistos viários e recálculo inteligente: só sugere desvio quando reduz tempo ou evita bloqueio crítico', () => {
    const viaAtual = [[-5.8400, -35.2000], [-5.8450, -35.2000], [-5.8500, -35.2000]];
    const viaDesvio = [[-5.8400, -35.2000], [-5.8450, -35.2080], [-5.8500, -35.2000]];
    const obraNoCaminho = { id: 'imp1', tipo: 'OBRA', severidade: 'ALTA', latitude: -5.8450, longitude: -35.2002, raioMetros: 180, atrasoEstimadoMin: 14 };
    const acidenteLonge = { id: 'imp2', tipo: 'ACIDENTE', severidade: 'ALTA', latitude: -5.8800, longitude: -35.2500, raioMetros: 180, atrasoEstimadoMin: 18 };

    const hits = filtrarImprevistosNoTrajeto(viaAtual, [obraNoCaminho, acidenteLonge]);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].id, 'imp1');

    // Caso 1: desvio economiza tempo real (atual 10 + 14 = 24 min vs desvio 15 min -> economiza 9 min)
    const comVantagem = escolherMelhorAlternativa({
        duracaoBaseAtualMin: 10,
        imprevistosNoCaminho: hits,
        todosImprevistos: [obraNoCaminho],
        alternativas: [{ fonte: 'osrm', coordenadas: viaDesvio, distanciaRealKm: 4.2, duracaoRealMin: 15 }],
    });
    assert.ok(comVantagem.sugestao?.maisVantajosa);
    assert.equal(comVantagem.sugestao.economiaMin, 9);

    // Caso 2: alternativa mais lenta (25 min vs 24 min) NÃO é sugerida
    const semVantagem = escolherMelhorAlternativa({
        duracaoBaseAtualMin: 10,
        imprevistosNoCaminho: hits,
        todosImprevistos: [obraNoCaminho],
        alternativas: [{ fonte: 'osrm', coordenadas: viaDesvio, distanciaRealKm: 9.0, duracaoRealMin: 25 }],
    });
    assert.equal(semVantagem.sugestao, null);
});

test('Fase 6 Billing (Asaas + Modo Simulado): cálculo de planos mensal/anual e validação segura de token webhook', () => {
    assert.equal(calcularValorAssinatura('Starter', 'MENSAL'), 197);
    assert.equal(calcularValorAssinatura('Starter', 'ANUAL'), 2004);
    assert.equal(calcularValorAssinatura('Pro', 'MENSAL'), 449);
    assert.equal(calcularValorAssinatura('Pro', 'ANUAL'), 4308);
    assert.equal(calcularValorAssinatura('Enterprise', 'MENSAL'), 1190);
    assert.equal(calcularValorAssinatura('Enterprise', 'ANUAL'), 10704);
    assert.throws(() => calcularValorAssinatura('Gratuito', 'MENSAL'), { statusCode: 400 });
    assert.throws(() => calcularValorAssinatura('Inexistente', 'MENSAL'), { statusCode: 400 });
    assert.throws(() => calcularValorAssinatura('Pro', 'TRIMESTRAL'), { statusCode: 400 });

    const anterior = process.env.ASAAS_WEBHOOK_TOKEN;
    try {
        process.env.ASAAS_WEBHOOK_TOKEN = 'whsec_teste_opten_2026';
        assert.equal(BillingService.validarTokenWebhookAsaas('whsec_teste_opten_2026'), true);
        assert.equal(BillingService.validarTokenWebhookAsaas('token_errado'), false);
        assert.equal(BillingService.validarTokenWebhookAsaas(''), false);
    } finally {
        if (anterior === undefined) delete process.env.ASAAS_WEBHOOK_TOKEN;
        else process.env.ASAAS_WEBHOOK_TOKEN = anterior;
    }
});

test('Fase 6 Relatório Administrativo de Faturamento: agrega por plano, fidelidade e evolução de 6 meses', () => {
    const rel = agregarFaturamento({
        mes: '2026-12',
        empresas: [
            { plano: 'Pro', status: 'ATIVA', billing: { ciclo: 'MENSAL' } },
            { plano: 'Enterprise', status: 'ATIVA', billing: { ciclo: 'ANUAL' } },
            { plano: 'Starter', status: 'TRIAL', billing: { ciclo: 'MENSAL' } },
        ],
        faturas: [
            { id: '1', plano: 'Starter', ciclo: 'MENSAL', formaPagamento: 'PIX', provedor: 'SIMULADO', valorReais: 197, status: 'PAGA', pagaEm: '2026-11-10T10:00:00Z', createdAt: '2026-11-10T10:00:00Z' },
            { id: '2', plano: 'Pro', ciclo: 'MENSAL', formaPagamento: 'PIX', provedor: 'SIMULADO', valorReais: 449, status: 'PAGA', pagaEm: '2026-12-05T10:00:00Z', createdAt: '2026-12-05T10:00:00Z' },
            { id: '3', plano: 'Enterprise', ciclo: 'ANUAL', formaPagamento: 'PIX', provedor: 'SIMULADO', valorReais: 10704, status: 'PAGA', pagaEm: '2026-12-12T10:00:00Z', createdAt: '2026-12-12T10:00:00Z' },
            { id: '4', plano: 'Starter', ciclo: 'MENSAL', formaPagamento: 'BOLETO', provedor: 'SIMULADO', valorReais: 197, status: 'PENDENTE', createdAt: '2026-12-20T10:00:00Z' },
        ],
    });
    assert.equal(rel.kpis.faturamentoMesReais, 11153);
    assert.equal(rel.kpis.faturasPagas, 2);
    assert.equal(rel.kpis.faturasPendentes, 1);
    assert.equal(rel.kpis.valorPendenteReais, 197);
    assert.equal(rel.kpis.empresasPagantes, 2);
    assert.equal(rel.kpis.empresasGratuitas, 1);
    assert.equal(rel.evolucaoMensal.length, 6);
    assert.equal(rel.porPlano.find((p) => p.plano === 'Enterprise').valorReais, 10704);
    assert.equal(rel.porFidelidade.find((c) => c.ciclo === 'ANUAL').valorReais, 10704);
    assert.equal(rel.porFidelidade.find((c) => c.ciclo === 'MENSAL').valorReais, 449);
});

test('Fase 7 SMTP & Tokens de Senha: modo simulado, templates HTML seguros e mascaramento de e-mail', async () => {
    const prevUser = process.env.SMTP_USER;
    const prevPass = process.env.SMTP_PASS;
    try {
        delete process.env.SMTP_USER;
        delete process.env.SMTP_PASS;
        const st = EmailService.statusSmtp();
        assert.equal(st.configurado, false);
        assert.equal(st.modo, 'SIMULADO');

        const html = montarLayoutEmail({
            titulo: 'Defina sua senha',
            saudacao: 'Olá, <script>alert(1)</script>',
            paragrafos: ['Bem-vindo ao sistema.'],
            ctaTexto: 'Definir senha',
            ctaLink: 'http://localhost:3000/definir-senha/abc',
        });
        assert.ok(html.includes('Opt.en Solution'));
        assert.ok(html.includes('&lt;script&gt;'));
        assert.ok(!html.includes('<script>'));

        const envio = await EmailService.enviarDefinicaoSenha({
            nome: 'Maria',
            email: 'maria@opten.com',
            empresaNome: 'Solar RN',
            link: 'http://localhost:3000/definir-senha/1234',
        });
        assert.equal(envio.ok, true);
        assert.equal(envio.status, 'SIMULADO');
    } finally {
        if (prevUser !== undefined) process.env.SMTP_USER = prevUser;
        if (prevPass !== undefined) process.env.SMTP_PASS = prevPass;
    }

    assert.equal(mascararEmail('joao.silva@opten.com'), 'jo***@opten.com');
    assert.equal(mascararEmail('a@b.com'), 'a***@b.com');
    const h1 = hashTokenSenha('tok-teste-1');
    const h2 = hashTokenSenha('tok-teste-1');
    assert.equal(h1.length, 64);
    assert.equal(h1, h2);
    assert.notEqual(h1, hashTokenSenha('tok-teste-2'));
});

test('Portal de Acompanhamento do Cliente: máquina de estados, privacidade em fila e encerramento de rota', () => {
    const empresa = { nomeFantasia: 'Solar RN', tema: { corPrimaria: '#10b981', corSecundaria: '#059669' } };
    const rota = { _id: 'r1', nome: 'Rota A', deposito: { nome: 'Base', latitude: -5.84, longitude: -35.20 } };
    const agora = new Date('2026-12-28T14:00:00Z');

    const paradasBase = [
        { nome: 'Cliente 1', tipoServico: 'Instalação', latitude: -5.81234, longitude: -35.21234, chegada: '09:00', saida: '10:00', statusExecucao: 'EM_ATENDIMENTO', checkinEm: new Date('2026-12-28T13:30:00Z') },
        { nome: 'Cliente 2', tipoServico: 'Manutenção', latitude: -5.82500, longitude: -35.22500, chegada: '10:30', saida: '11:30', statusExecucao: 'PENDENTE' },
        { nome: 'Cliente 3', tipoServico: 'Vistoria', latitude: -5.85000, longitude: -35.24000, chegada: '12:00', saida: '13:00', statusExecucao: 'PENDENTE' },
    ];

    // 1) AGENDADO (rota ainda não iniciada)
    const agendado = montarEstadoTrackingCliente({
        empresa, rota, diaIdx: 0, paradaIdx: 2, expiraEm: agora, agora,
        dia: { statusExecucao: 'PLANEJADA', modelo: 'Hilux', equipe: [{ nome: 'Carlos Silva', funcao: 'Técnico' }], paradas: paradasBase },
    });
    assert.equal(agendado.estado, 'AGENDADO');
    assert.equal(agendado.equipePosicao, null);
    assert.equal(agendado.trajeto, null);

    // 2) EM_FILA (2 clientes antes): mostra localização aproximada (ofuscada) + ETA, sem trajeto e sem lat/lng exata do Cliente 1
    const emFila = montarEstadoTrackingCliente({
        empresa, rota, diaIdx: 0, paradaIdx: 2, expiraEm: agora, agora,
        dia: {
            statusExecucao: 'EM_ANDAMENTO',
            modelo: 'Hilux',
            ultimaPosicao: { lat: -5.81234, lng: -35.21234, atualizadaEm: agora },
            equipe: [{ nome: 'Carlos Silva', funcao: 'Técnico' }],
            paradas: paradasBase,
        },
    });
    assert.equal(emFila.estado, 'EM_FILA');
    assert.equal(emFila.fila.paradasAntes, 2);
    assert.ok(emFila.fila.etaMinutos > 0);
    assert.ok(emFila.fila.horaPrevistaChegada);
    assert.equal(emFila.equipePosicao.aproximada, true);
    assert.equal(emFila.equipePosicao.emAtendimentoOutroLocal, true);
    assert.equal(emFila.equipePosicao.raioMetros, 900);
    assert.notEqual(emFila.equipePosicao.lat, -5.81234);
    assert.equal(emFila.trajeto, null);

    // 3) A_CAMINHO (anteriores concluídas): posição real + trajeto até o cliente
    const paradasACaminho = paradasBase.map((p, i) => (i < 2 ? { ...p, statusExecucao: 'CONCLUIDA' } : { ...p }));
    const aCaminho = montarEstadoTrackingCliente({
        empresa, rota, diaIdx: 0, paradaIdx: 2, expiraEm: agora, agora,
        dia: { statusExecucao: 'EM_ANDAMENTO', modelo: 'Hilux', ultimaPosicao: { lat: -5.845, lng: -35.235, atualizadaEm: agora }, paradas: paradasACaminho },
    });
    assert.equal(aCaminho.estado, 'A_CAMINHO');
    assert.equal(aCaminho.equipePosicao.aproximada, false);
    assert.ok(aCaminho.trajeto.coordenadas.length >= 2);

    // 4) NO_LOCAL (equipe chegou): oculta rota/GPS e exibe previsão de término
    const paradasNoLocal = paradasACaminho.map((p, i) => (i === 2 ? { ...p, statusExecucao: 'EM_ATENDIMENTO', checkinEm: new Date('2026-12-28T13:50:00Z') } : p));
    const noLocal = montarEstadoTrackingCliente({
        empresa, rota, diaIdx: 0, paradaIdx: 2, expiraEm: agora, agora,
        dia: { statusExecucao: 'EM_ANDAMENTO', modelo: 'Hilux', ultimaPosicao: { lat: -5.85, lng: -35.24, atualizadaEm: agora }, paradas: paradasNoLocal },
    });
    assert.equal(noLocal.estado, 'NO_LOCAL');
    assert.equal(noLocal.equipePosicao, null);
    assert.equal(noLocal.trajeto, null);
    assert.ok(noLocal.atendimento.horaPrevistaTermino);
    assert.equal(noLocal.atendimento.minutosRestantes, 50);

    // 5) CONCLUIDO: oculta rota/GPS e exibe resumo de conclusão
    const paradasConcluidas = paradasNoLocal.map((p, i) => (i === 2 ? { ...p, statusExecucao: 'CONCLUIDA', checkoutEm: new Date('2026-12-28T14:35:00Z') } : p));
    const concluido = montarEstadoTrackingCliente({
        empresa, rota, diaIdx: 0, paradaIdx: 2, expiraEm: agora, agora,
        dia: { statusExecucao: 'EM_ANDAMENTO', modelo: 'Hilux', ultimaPosicao: { lat: -5.86, lng: -35.25, atualizadaEm: agora }, paradas: paradasConcluidas },
    });
    assert.equal(concluido.estado, 'CONCLUIDO');
    assert.equal(concluido.equipePosicao, null);
    assert.equal(concluido.trajeto, null);
    assert.equal(concluido.conclusao.duracaoRealMin, 45);

    const aprox = ofuscarCoordenadaAproximada(-5.81234, -35.21234, 900);
    assert.equal(aprox.aproximada, true);
    assert.equal(aprox.raioMetros, 900);
});
