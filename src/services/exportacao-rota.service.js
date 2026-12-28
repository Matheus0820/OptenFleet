const MAX_WAYPOINTS_GOOGLE_MAPS = 9;

export const urlWaze = (lat, lng) =>
    `https://waze.com/ul?ll=${encodeURIComponent(`${lat},${lng}`)}&navigate=yes`;

export const urlAppleMaps = (lat, lng) =>
    `https://maps.apple.com/?daddr=${encodeURIComponent(`${lat},${lng}`)}&dirflg=d`;

export const urlGoogleMapsParada = (lat, lng) =>
    `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}&travelmode=driving`;

// Quebra rotas com mais de 9 paradas em trechos compatíveis com o limite oficial do Google Maps.
export function gerarTrechosGoogleMaps(deposito, paradas = []) {
    if (!paradas.length) return [];
    const trechos = [];
    let inicio = 0;
    let indiceTrecho = 1;

    while (inicio < paradas.length) {
        const lote = paradas.slice(inicio, inicio + MAX_WAYPOINTS_GOOGLE_MAPS);
        const ehPrimeiro = inicio === 0;
        const ehUltimo = inicio + MAX_WAYPOINTS_GOOGLE_MAPS >= paradas.length;
        const origem = ehPrimeiro ? deposito : paradas[inicio - 1];
        const destino = ehUltimo ? deposito : lote[lote.length - 1];
        const intermediarios = ehUltimo ? lote : lote.slice(0, -1);

        const params = new URLSearchParams({
            api: '1',
            origin: `${origem.latitude},${origem.longitude}`,
            destination: `${destino.latitude},${destino.longitude}`,
            travelmode: 'driving',
        });
        if (intermediarios.length) {
            params.set('waypoints', intermediarios.map((p) => `${p.latitude},${p.longitude}`).join('|'));
        }

        trechos.push({
            trecho: indiceTrecho,
            rotulo: paradas.length <= MAX_WAYPOINTS_GOOGLE_MAPS
                ? 'Rota completa (Google Maps)'
                : `Trecho ${indiceTrecho} (paradas ${inicio + 1}–${inicio + lote.length})`,
            url: `https://www.google.com/maps/dir/?${params.toString()}`,
        });

        inicio += MAX_WAYPOINTS_GOOGLE_MAPS;
        indiceTrecho++;
    }
    return trechos;
}

export function montarTextoWhatsApp({ empresaNome = 'Opt.en Fleet', rota, dia, magicLinkUrl = '' }) {
    const dataBr = dia.data instanceof Date
        ? dia.data.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
        : String(dia.data ?? '').slice(0, 10).split('-').reverse().join('/');
    const equipeNomes = (dia.equipe ?? []).map((m) => `${m.nome}${m.motorista ? ' (Motorista)' : ''}`).join(', ') || 'A definir';
    const linhas = [
        `*${empresaNome} — Roteiro de Campo*`,
        `Rota: *${rota.nome}* · Dia ${dia.dia} (${dataBr})`,
        `Veículo: ${dia.modelo} (${dia.placa}) · ${dia.distanciaKm} km`,
        `Equipe: ${equipeNomes}`,
        '',
        '*Ordem das paradas:*',
        ...(dia.paradas ?? []).map((p, idx) => `${idx + 1}. ${p.chegada}-${p.saida} · ${p.nome} (${p.tipoServico})`),
    ];
    if (magicLinkUrl) {
        linhas.push('', '*Abra o Roteiro Guiado (GPS + Check-in) no celular:*', magicLinkUrl);
    } else if (dia.mapsUrl) {
        linhas.push('', '*Link Google Maps:*', dia.mapsUrl);
    }
    return linhas.join('\n');
}

export const urlWhatsApp = (texto) => `https://wa.me/?text=${encodeURIComponent(texto)}`;

const escaparCsv = (v) => {
    const s = String(v ?? '');
    return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// CSV padronizado compatível com apps externos de entrega (Circuit/Spoke, Route4Me, Zeo) e Excel.
export function gerarCsvParadas(rota, diaIdx) {
    const dia = rota.dias?.[diaIdx];
    if (!dia) return '';
    const cabecalho = [
        'ordem', 'nome', 'tipo_servico', 'latitude', 'longitude',
        'chegada_prevista', 'saida_prevista', 'status', 'url_google_maps', 'url_waze', 'url_apple_maps',
    ];
    const linhas = [cabecalho.join(',')];
    (dia.paradas ?? []).forEach((p, idx) => {
        linhas.push([
            idx + 1,
            p.nome,
            p.tipoServico,
            p.latitude,
            p.longitude,
            p.chegada,
            p.saida,
            p.statusExecucao ?? 'PENDENTE',
            urlGoogleMapsParada(p.latitude, p.longitude),
            urlWaze(p.latitude, p.longitude),
            urlAppleMaps(p.latitude, p.longitude),
        ].map(escaparCsv).join(','));
    });
    return `\uFEFF${linhas.join('\r\n')}\r\n`;
}

const escaparXml = (s) =>
    String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

// GPX 1.1 válido com waypoints numerados + rota (compatível com navegadores GPS dedicados e OsmAnd/Garmin).
export function gerarGpxRota(rota, diaIdx, trilhaCoords = []) {
    const dia = rota.dias?.[diaIdx];
    if (!dia) return '';
    const dep = rota.deposito;
    const pontosRota = [
        ...(dep ? [{ nome: dep.nome || 'Depósito', lat: dep.latitude, lng: dep.longitude, desc: 'Saída / Retorno' }] : []),
        ...(dia.paradas ?? []).map((p, idx) => ({
            nome: `${idx + 1}. ${p.nome}`,
            lat: p.latitude,
            lng: p.longitude,
            desc: `${p.tipoServico} (${p.chegada}-${p.saida})`,
        })),
    ];

    const wpts = pontosRota
        .map((pt) => `  <wpt lat="${pt.lat}" lon="${pt.lng}"><name>${escaparXml(pt.nome)}</name><desc>${escaparXml(pt.desc)}</desc></wpt>`)
        .join('\n');

    const rtepts = [
        ...pontosRota,
        ...(dep ? [{ nome: dep.nome || 'Depósito (Retorno)', lat: dep.latitude, lng: dep.longitude }] : []),
    ].map((pt) => `    <rtept lat="${pt.lat}" lon="${pt.lng}"><name>${escaparXml(pt.nome)}</name></rtept>`).join('\n');

    const trk = trilhaCoords.length
        ? `\n  <trk>\n    <name>${escaparXml(`${rota.nome} - Dia ${dia.dia}`)}</name>\n    <trkseg>\n${trilhaCoords.map(([lat, lng]) => `      <trkpt lat="${lat}" lon="${lng}"/>`).join('\n')}\n    </trkseg>\n  </trk>`
        : '';

    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Opt.en Fleet" xmlns="http://www.topografix.com/GPX/1/1">\n  <metadata><name>${escaparXml(`${rota.nome} - Dia ${dia.dia} (${dia.placa})`)}</name></metadata>\n${wpts}\n  <rte>\n    <name>${escaparXml(`${rota.nome} - Dia ${dia.dia}`)}</name>\n${rtepts}\n  </rte>${trk}\n</gpx>\n`;
}
