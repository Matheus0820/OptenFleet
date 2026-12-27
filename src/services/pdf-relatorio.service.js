import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import Empresa from '../models/empresas.model.js';
import RelatorioAssinado, { TIPOS_RELATORIO } from '../models/relatorio-assinado.model.js';
import PainelService from './painel.service.js';
import { lerBufferArquivoPorUrl } from './upload.service.js';
import {
    assinarRelatorio,
    gerarCodigoVerificacao,
    mascararCnpj,
    sha256Hex,
    verificarAssinaturaRelatorio,
} from './assinatura.service.js';
import { env } from '../config/env.js';
import { arredondar } from '../utils/co2.js';
import { httpError, naoEncontrado } from '../utils/errors.js';

const TITULOS = {
    EMISSOES: 'Relatório ESG de Emissões e Custos Operacionais',
    EQUIPE: 'Relatório Gerencial de Equipe e Jornada',
    COMPLETO: 'Relatório Executivo Completo — Frota, ESG e Equipe',
};

const fmtNum = (n, dec = 1) => Number(n ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const fmtMoeda = (n) => Number(n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtDataHora = (d) => new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short', timeStyle: 'medium', timeZone: 'America/Sao_Paulo',
}).format(new Date(d));

const corHexSegura = (cor, fallback) => (typeof cor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cor) ? cor : fallback);

function desenharCartoesKpi(doc, cartoes, corPrimaria) {
    const margemEsq = 44;
    const larguraTotal = doc.page.width - margemEsq * 2;
    const gap = 10;
    const larguraCard = (larguraTotal - gap * (cartoes.length - 1)) / cartoes.length;
    const y = doc.y;

    cartoes.forEach((c, idx) => {
        const x = margemEsq + idx * (larguraCard + gap);
        doc.save();
        if (c.destaque) {
            doc.roundedRect(x, y, larguraCard, 62, 10).fill(corPrimaria);
            doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(7.5).text(c.rotulo.toUpperCase(), x + 10, y + 11, { width: larguraCard - 20 });
            doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(15).text(c.valor, x + 10, y + 27, { width: larguraCard - 20 });
            if (c.sub) doc.fillColor('#ecfdf5').font('Helvetica').fontSize(7).text(c.sub, x + 10, y + 47, { width: larguraCard - 20 });
        } else {
            doc.roundedRect(x, y, larguraCard, 62, 10).fillAndStroke('#f9fafb', '#e5e7eb');
            doc.fillColor('#6b7280').font('Helvetica-Bold').fontSize(7.5).text(c.rotulo.toUpperCase(), x + 10, y + 11, { width: larguraCard - 20 });
            doc.fillColor('#111827').font('Helvetica-Bold').fontSize(15).text(c.valor, x + 10, y + 27, { width: larguraCard - 20 });
            if (c.sub) doc.fillColor('#6b7280').font('Helvetica').fontSize(7).text(c.sub, x + 10, y + 47, { width: larguraCard - 20 });
        }
        doc.restore();
    });
    doc.y = y + 76;
}

function desenharTabela(doc, colunas, linhas, corPrimaria) {
    const margemEsq = 44;
    const larguraTotal = doc.page.width - margemEsq * 2;
    const larguras = colunas.map((c) => larguraTotal * c.peso);

    const desenharCabecalho = () => {
        const y = doc.y;
        doc.save();
        doc.roundedRect(margemEsq, y, larguraTotal, 22, 6).fill('#f3f4f6');
        let x = margemEsq;
        colunas.forEach((c, idx) => {
            doc.fillColor('#4b5563').font('Helvetica-Bold').fontSize(7.5)
                .text(c.titulo.toUpperCase(), x + 8, y + 7, { width: larguras[idx] - 16, align: c.align ?? 'left' });
            x += larguras[idx];
        });
        doc.restore();
        doc.y = y + 26;
    };

    desenharCabecalho();

    if (!linhas.length) {
        doc.fillColor('#9ca3af').font('Helvetica').fontSize(9).text('Nenhum dado registrado neste período.', margemEsq + 8, doc.y + 4);
        doc.y += 24;
        return;
    }

    linhas.forEach((linha, rowIdx) => {
        if (doc.y > doc.page.height - 170) {
            doc.addPage();
            desenharCabecalho();
        }
        const y = doc.y;
        doc.save();
        if (rowIdx % 2 === 1) {
            doc.rect(margemEsq, y - 2, larguraTotal, 20).fill('#f9fafb');
        }
        let x = margemEsq;
        colunas.forEach((c, idx) => {
            doc.fillColor(c.destaque ? corPrimaria : '#1f2937')
                .font(c.negrito ? 'Helvetica-Bold' : 'Helvetica')
                .fontSize(8.5)
                .text(String(linha[idx] ?? '—'), x + 8, y + 3, { width: larguras[idx] - 16, align: c.align ?? 'left', ellipsis: true });
            x += larguras[idx];
        });
        doc.restore();
        doc.y = y + 20;
    });
    doc.y += 8;
}

async function montarBufferPdf({ empresa, titulo, emitidoPorNome, emitidoEm, codigo, urlValidacao, hashSha256, fingerprint, dadosEmissoes, dadosEquipe }) {
    const corPrimaria = corHexSegura(empresa.tema?.corPrimaria, '#10b981');
    const corSecundaria = corHexSegura(empresa.tema?.corSecundaria, '#059669');
    const precoCombustivel = Number(empresa.tarifas?.combustivelPorLitro ?? 6.19);

    const [logoBuf, qrBuf] = await Promise.all([
        lerBufferArquivoPorUrl(empresa.tema?.logoRelatorioUrl || empresa.tema?.logoDashboardUrl),
        QRCode.toBuffer(urlValidacao, { type: 'png', width: 150, margin: 1, color: { dark: '#111827', light: '#ffffff' } }),
    ]);

    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({
            size: 'A4',
            margin: 44,
            info: {
                Title: `${titulo} — ${empresa.nomeFantasia}`,
                Author: `${empresa.nomeFantasia} via Opt.en Fleet`,
                Subject: `Código de verificação: ${codigo}`,
            },
        });
        const chunks = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        const margemEsq = 44;
        const larguraUtil = doc.page.width - margemEsq * 2;

        // Cabeçalho White-Label com cor primária/secundária e logo da empresa
        doc.save();
        doc.rect(0, 0, doc.page.width, 98).fill(corPrimaria);
        doc.rect(0, 92, doc.page.width, 6).fill(corSecundaria);

        let inicioTextoX = margemEsq;
        if (logoBuf) {
            try {
                doc.roundedRect(margemEsq, 18, 108, 60, 10).fill('#ffffff');
                doc.image(logoBuf, margemEsq + 8, 24, { fit: [92, 48], align: 'center', valign: 'center' });
                inicioTextoX = margemEsq + 122;
            } catch {
                inicioTextoX = margemEsq;
            }
        }

        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(17)
            .text(empresa.nomeFantasia, inicioTextoX, 22, { width: doc.page.width - inicioTextoX - margemEsq });
        doc.fillColor('#f0fdf4').font('Helvetica').fontSize(9.5)
            .text(titulo, inicioTextoX, 45, { width: doc.page.width - inicioTextoX - margemEsq });
        doc.fillColor('#dcfce7').font('Helvetica').fontSize(8)
            .text(
                `Razão Social: ${empresa.razaoSocial}${empresa.cnpj ? ` · CNPJ: ${empresa.cnpj}` : ''} · Emitido em ${fmtDataHora(emitidoEm)} por ${emitidoPorNome}`,
                inicioTextoX,
                64,
                { width: doc.page.width - inicioTextoX - margemEsq },
            );
        doc.restore();

        doc.y = 116;

        // Seção Emissões & Custos
        if (dadosEmissoes) {
            doc.fillColor('#111827').font('Helvetica-Bold').fontSize(11).text('Indicadores ESG, Emissões e Combustível', margemEsq, doc.y);
            doc.y += 8;

            const totalLitros = arredondar(dadosEmissoes.meses.reduce((t, m) => t + (m.litros ?? 0), 0), 1);
            const custoCombustivel = arredondar(totalLitros * precoCombustivel, 2);

            desenharCartoesKpi(doc, [
                { rotulo: 'CO₂ Emitido', valor: `${fmtNum(dadosEmissoes.totais.co2Kg)} kg`, sub: 'Total acumulado' },
                { rotulo: 'CO₂ Evitado', valor: `${fmtNum(dadosEmissoes.totais.reducaoCo2Kg)} kg`, sub: 'Ganho de otimização', destaque: true },
                { rotulo: 'Distância Total', valor: `${fmtNum(dadosEmissoes.totais.distanciaKm)} km`, sub: `${fmtNum(totalLitros)} L consumidos` },
                { rotulo: 'Custo Combustível', valor: fmtMoeda(custoCombustivel), sub: `Ref.: ${fmtMoeda(precoCombustivel)}/L` },
            ], corPrimaria);

            desenharTabela(
                doc,
                [
                    { titulo: 'Período', peso: 0.16, negrito: true },
                    { titulo: 'Rotas', peso: 0.11, align: 'right' },
                    { titulo: 'Distância', peso: 0.18, align: 'right' },
                    { titulo: 'Litros', peso: 0.14, align: 'right' },
                    { titulo: 'CO₂ Emitido', peso: 0.21, align: 'right', destaque: true, negrito: true },
                    { titulo: 'CO₂ Evitado', peso: 0.20, align: 'right' },
                ],
                dadosEmissoes.meses.map((m) => [
                    m.periodo,
                    m.rotas,
                    `${fmtNum(m.distanciaKm)} km`,
                    `${fmtNum(m.litros)} L`,
                    `${fmtNum(m.co2Kg)} kg`,
                    `${fmtNum(m.reducaoCo2Kg)} kg`,
                ]),
                corPrimaria,
            );
        }

        // Seção Equipe & Jornada
        if (dadosEquipe) {
            if (doc.y > doc.page.height - 220) doc.addPage();
            doc.fillColor('#111827').font('Helvetica-Bold').fontSize(11).text('Equipe Operacional e Capacidade de Jornada', margemEsq, doc.y);
            doc.y += 8;

            desenharCartoesKpi(doc, [
                { rotulo: 'Colaboradores', valor: String(dadosEquipe.colaboradores), sub: 'Equipe ativa cadastrada' },
                { rotulo: 'Horas Semanais', valor: `${fmtNum(dadosEquipe.horasSemanaisContratadas, 0)} h`, sub: 'Capacidade contratada' },
                { rotulo: 'Horas em Rota (Mês)', valor: `${fmtNum(dadosEquipe.horasEmRotaNoMes)} h`, sub: 'Tempo produtivo em rotas', destaque: true },
            ], corPrimaria);

            desenharTabela(
                doc,
                [
                    { titulo: 'Colaborador', peso: 0.34, negrito: true },
                    { titulo: 'Função', peso: 0.20 },
                    { titulo: 'Acesso', peso: 0.16 },
                    { titulo: 'Expediente', peso: 0.18 },
                    { titulo: 'Semanal', peso: 0.12, align: 'right' },
                ],
                dadosEquipe.detalhe.map((d) => [
                    d.nome,
                    d.funcao,
                    d.temLogin ? 'Com login' : 'Sem login',
                    d.jornada,
                    `${d.cargaSemanalHoras} h`,
                ]),
                corPrimaria,
            );
        }

        // Bloco de Assinatura Digital + QR Code no rodapé
        if (doc.y > doc.page.height - 155) doc.addPage();
        const yRodape = Math.max(doc.y + 12, doc.page.height - 148);
        doc.save();
        doc.roundedRect(margemEsq, yRodape, larguraUtil, 102, 12).fillAndStroke('#f8fafc', '#cbd5e1');
        doc.rect(margemEsq, yRodape, 5, 102).fill(corPrimaria);

        doc.image(qrBuf, margemEsq + 14, yRodape + 11, { width: 80, height: 80 });

        const tx = margemEsq + 106;
        const tw = larguraUtil - 120;
        doc.fillColor(corSecundaria).font('Helvetica-Bold').fontSize(9.5)
            .text('ASSINATURA DIGITAL VERIFICÁVEL — OPT.EN FLEET', tx, yRodape + 12, { width: tw });
        doc.fillColor('#111827').font('Helvetica-Bold').fontSize(9)
            .text(`Código de Verificação: ${codigo}`, tx, yRodape + 28, { width: tw });
        doc.fillColor('#475569').font('Helvetica').fontSize(7.5)
            .text(`SHA-256 do Relatório: ${hashSha256}`, tx, yRodape + 44, { width: tw });
        doc.fillColor('#475569').font('Helvetica').fontSize(7.5)
            .text(`Assinatura Ed25519 · Fingerprint da Chave Pública: ${fingerprint}`, tx, yRodape + 57, { width: tw });
        doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(7.5)
            .text(`Valide online escaneando o QR Code ou acesse: ${urlValidacao}`, tx, yRodape + 73, { width: tw });
        doc.restore();

        doc.end();
    });
}

class PdfRelatorioService {
    static async gerarRelatorioAssinado({ empresaId, tipo = 'COMPLETO', usuario, baseUrl }) {
        const tipoNorm = String(tipo).toUpperCase();
        if (!TIPOS_RELATORIO.includes(tipoNorm)) {
            throw httpError(400, 'Tipo de relatório inválido. Use EMISSOES, EQUIPE ou COMPLETO.');
        }

        const empresa = await Empresa.findById(empresaId).lean();
        if (!empresa) throw naoEncontrado('Empresa');

        const [dadosEmissoes, dadosEquipe] = await Promise.all([
            tipoNorm === 'EMISSOES' || tipoNorm === 'COMPLETO' ? PainelService.emissoes(empresaId) : Promise.resolve(null),
            tipoNorm === 'EQUIPE' || tipoNorm === 'COMPLETO' ? PainelService.equipe(empresaId) : Promise.resolve(null),
        ]);

        const emitidoEm = new Date();
        const codigo = gerarCodigoVerificacao();
        const titulo = TITULOS[tipoNorm];
        const origem = env.publicAppUrl || baseUrl || `http://localhost:${env.port}`;
        const urlValidacao = `${origem}/validar/${codigo}`;

        const resumoPublico = {
            ...(dadosEmissoes && {
                rotasTotal: dadosEmissoes.meses.reduce((t, m) => t + m.rotas, 0),
                distanciaKm: dadosEmissoes.totais.distanciaKm,
                co2Kg: dadosEmissoes.totais.co2Kg,
                reducaoCo2Kg: dadosEmissoes.totais.reducaoCo2Kg,
            }),
            ...(dadosEquipe && {
                colaboradores: dadosEquipe.colaboradores,
                horasSemanaisContratadas: dadosEquipe.horasSemanaisContratadas,
                horasEmRotaNoMes: dadosEquipe.horasEmRotaNoMes,
            }),
        };

        // Hash canônico dos dados estruturados + assinatura criptográfica Ed25519.
        const hashSha256 = sha256Hex({
            codigo,
            empresaId: String(empresa._id),
            empresaNome: empresa.nomeFantasia,
            tipo: tipoNorm,
            emitidoEm: emitidoEm.toISOString(),
            resumoPublico,
        });

        const { assinaturaEd25519, chavePublicaFingerprint } = assinarRelatorio({
            codigo,
            empresaId: empresa._id,
            tipo: tipoNorm,
            hashSha256,
            emitidoEm,
        });

        const pdfBuffer = await montarBufferPdf({
            empresa,
            tipo: tipoNorm,
            titulo,
            emitidoPorNome: usuario?.nome ?? 'Sistema',
            emitidoEm,
            codigo,
            urlValidacao,
            hashSha256,
            fingerprint: chavePublicaFingerprint,
            dadosEmissoes,
            dadosEquipe,
        });

        const registro = await RelatorioAssinado.create({
            codigo,
            empresa: empresa._id,
            empresaNome: empresa.nomeFantasia,
            empresaCnpj: empresa.cnpj ?? null,
            tipo: tipoNorm,
            titulo,
            emitidoPor: usuario?.id ?? null,
            emitidoPorNome: usuario?.nome ?? 'Sistema',
            hashSha256,
            assinaturaEd25519,
            chavePublicaFingerprint,
            resumoPublico,
            emitidoEm,
        });

        return {
            pdfBuffer,
            nomeArquivo: `opten-relatorio-${tipoNorm.toLowerCase()}-${codigo.toLowerCase()}.pdf`,
            registro: {
                id: String(registro._id),
                codigo: registro.codigo,
                tipo: registro.tipo,
                titulo: registro.titulo,
                emitidoPorNome: registro.emitidoPorNome,
                hashSha256: registro.hashSha256,
                chavePublicaFingerprint: registro.chavePublicaFingerprint,
                emitidoEm: registro.emitidoEm,
                urlValidacao: `/validar/${registro.codigo}`,
            },
        };
    }

    static async listarHistorico(empresaId) {
        const lista = await RelatorioAssinado.find({ empresa: empresaId })
            .sort({ emitidoEm: -1 })
            .limit(50)
            .lean();
        return lista.map((r) => ({
            id: String(r._id),
            codigo: r.codigo,
            tipo: r.tipo,
            titulo: r.titulo,
            emitidoPorNome: r.emitidoPorNome,
            hashSha256: r.hashSha256,
            chavePublicaFingerprint: r.chavePublicaFingerprint,
            emitidoEm: r.emitidoEm,
            urlValidacao: `/validar/${r.codigo}`,
        }));
    }

    // Validação pública: exposição mínima de dados (zero PII de colaboradores ou clientes).
    static async validarPorCodigo(codigoBruto) {
        const codigo = String(codigoBruto ?? '').trim().toUpperCase();
        if (!/^OPT-\d{4}-[A-F0-9]{8}$/.test(codigo)) {
            throw httpError(404, 'Código de verificação inválido ou relatório não encontrado.');
        }

        const doc = await RelatorioAssinado.findOne({ codigo }).lean();
        if (!doc) {
            throw httpError(404, 'Relatório não encontrado. Verifique se o código foi digitado corretamente.');
        }

        const integridadeCriptografica = verificarAssinaturaRelatorio({
            codigo: doc.codigo,
            empresaId: doc.empresa,
            tipo: doc.tipo,
            hashSha256: doc.hashSha256,
            emitidoEm: doc.emitidoEm,
            assinaturaEd25519: doc.assinaturaEd25519,
        });

        return {
            valido: integridadeCriptografica,
            integridadeCriptografica,
            algoritmo: 'Ed25519 + SHA-256',
            codigo: doc.codigo,
            tipo: doc.tipo,
            titulo: doc.titulo,
            empresa: {
                nomeFantasia: doc.empresaNome,
                cnpjMascarado: mascararCnpj(doc.empresaCnpj),
            },
            emitidoEm: doc.emitidoEm,
            hashSha256: doc.hashSha256,
            chavePublicaFingerprint: doc.chavePublicaFingerprint,
            resumoPublico: doc.resumoPublico ?? {},
        };
    }
}

export default PdfRelatorioService;
