/**
 * FloraSIG — Processamento e Carimbo Automático de Coordenadas em Fotos (photo-stamp.js)
 * Redimensiona a foto mantendo excelente nitidez (máx. 1600px) e grava rodapé legível com:
 * Projeto, Código da Árvore, Espécie, Data/Hora, UTM, Lat/Long e Status Dentro/Fora do Perímetro.
 */
(function (global) {
  'use strict';

  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err || new Error('Não foi possível ler a imagem.'));
      };
      img.src = url;
    });
  }

  function formatDateBR(isoOrDate) {
    const d = isoOrDate ? new Date(isoOrDate) : new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  /**
   * Aplica carimbo de coordenadas e retorna { blob, width, height, dataUrl }.
   */
  async function stampPhoto(file, meta) {
    const img = await loadImageFromFile(file);
    const maxDim = 1600;
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;

    if (w > maxDim || h > maxDim) {
      const ratio = Math.min(maxDim / w, maxDim / h);
      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);

    if (meta && meta.applyStamp !== false) {
      const baseSize = Math.max(14, Math.round(w * 0.021));
      const padX = Math.round(baseSize * 0.9);
      const padY = Math.round(baseSize * 0.65);
      const lineHeight = Math.round(baseSize * 1.38);

      const utm = meta.utm || (meta.lat != null && meta.lon != null ? FloraGeo.latLonToUTM(meta.lat, meta.lon) : null);
      const statusText = meta.perimeterStatus === 'inside'
        ? 'DENTRO DO PERÍMETRO'
        : (meta.perimeterStatus === 'outside' ? 'FORA DO PERÍMETRO' : 'SEM PERÍMETRO KML');
      const statusColor = meta.perimeterStatus === 'inside'
        ? '#4ADE80'
        : (meta.perimeterStatus === 'outside' ? '#F87171' : '#93C5FD');

      const lines = [
        `${meta.projectName || 'FloraSIG'}  •  ${meta.code || 'ARV'}  •  ${meta.commonName || 'Espécie n/i'}${meta.scientificName ? ' (' + meta.scientificName + ')' : ''}`,
        utm
          ? `UTM (${meta.datum || 'SIRGAS 2000'}): ${utm.zoneShort}  E ${utm.easting.toFixed(2)} m  |  N ${utm.northing.toFixed(2)} m`
          : 'UTM: Coordenada não capturada',
        meta.lat != null && meta.lon != null
          ? `GEO: ${meta.lat.toFixed(6)}, ${meta.lon.toFixed(6)}${meta.accuracyM ? '  (±' + Math.round(meta.accuracyM) + 'm)' : ''}   |   Data: ${formatDateBR(meta.timestamp)}`
          : `Data: ${formatDateBR(meta.timestamp)}`
      ];

      const extraLine = meta.capSummary
        ? `CAP: ${meta.capSummary}  |  Alt: ${meta.heightM != null ? meta.heightM + 'm' : '-'}  |  Fitossanidade: ${meta.health || '-'}`
        : null;
      if (extraLine) lines.push(extraLine);

      const barHeight = padY * 2 + lineHeight * lines.length + Math.round(baseSize * 0.35);
      const barY = h - barHeight;

      // Fundo semitransparente de alto contraste
      ctx.fillStyle = 'rgba(10, 20, 15, 0.80)';
      ctx.fillRect(0, barY, w, barHeight);

      // Faixa lateral de cor indicando status no perímetro
      ctx.fillStyle = statusColor;
      ctx.fillRect(0, barY, Math.max(8, Math.round(w * 0.01)), barHeight);

      // Badge no canto superior direito da barra
      ctx.font = `700 ${Math.round(baseSize * 0.92)}px system-ui, -apple-system, Arial, sans-serif`;
      const badgeMetrics = ctx.measureText(statusText);
      const badgeW = badgeMetrics.width + baseSize * 1.2;
      const badgeH = Math.round(baseSize * 1.55);
      const badgeX = w - badgeW - padX;
      const badgeY = barY + padY * 0.7;

      ctx.fillStyle = meta.perimeterStatus === 'inside'
        ? 'rgba(22, 163, 74, 0.92)'
        : (meta.perimeterStatus === 'outside' ? 'rgba(220, 38, 38, 0.92)' : 'rgba(37, 99, 235, 0.92)');
      ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(statusText, badgeX + baseSize * 0.6, badgeY + badgeH / 2);

      // Textos do carimbo
      ctx.textBaseline = 'top';
      let curY = barY + padY;
      lines.forEach((line, idx) => {
        ctx.font = idx === 0
          ? `700 ${baseSize}px system-ui, -apple-system, Arial, sans-serif`
          : `500 ${Math.round(baseSize * 0.92)}px Consolas, Menlo, monospace`;
        ctx.fillStyle = idx === 0 ? '#FFFFFF' : '#E2F3E8';
        const maxWidth = idx === 0 ? (badgeX - padX * 2) : (w - padX * 2.2);
        ctx.fillText(line, padX * 1.4, curY, Math.max(100, maxWidth));
        curY += lineHeight;
      });
    }

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    const dataUrl = canvas.toDataURL('image/jpeg', 0.55);
    return { blob, width: w, height: h, dataUrl };
  }

  global.FloraPhotoStamp = {
    stampPhoto,
    formatDateBR
  };
})(window);
