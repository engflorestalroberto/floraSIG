/**
 * FloraSIG Desktop — Renderizador Cartográfico HD para Relatório Word (map-snapshot.js)
 * Gera imagem PNG (1400x900) com mapa base (se online/CORS OK) ou grade cartográfica limpa,
 * polígono KML, pontos numerados (Verde=Dentro, Vermelho=Fora), grade UTM, Norte, escala e legenda.
 */
(function (global) {
  'use strict';

  const DEG2RAD = Math.PI / 180;

  function lonToWorldX(lon, zoom) {
    return ((lon + 180) / 360) * 256 * Math.pow(2, zoom);
  }

  function latToWorldY(lat, zoom) {
    const sinLat = Math.sin(lat * DEG2RAD);
    const y = 0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI);
    return y * 256 * Math.pow(2, zoom);
  }

  function worldXToLon(wx, zoom) {
    return (wx / (256 * Math.pow(2, zoom))) * 360 - 180;
  }

  function worldYToLat(wy, zoom) {
    const n = Math.PI - (2 * Math.PI * wy) / (256 * Math.pow(2, zoom));
    return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  }

  function loadTileImage(url, timeoutMs) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      let settled = false;
      const done = (val) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };
      const timer = setTimeout(() => done(null), timeoutMs || 3500);
      img.onload = () => { clearTimeout(timer); done(img); };
      img.onerror = () => { clearTimeout(timer); done(null); };
      img.src = url;
    });
  }

  async function renderMapPng(project, trees) {
    const W = 1400;
    const H = 880;
    const mapPadLeft = 82;
    const mapPadTop = 58;
    const mapPadRight = 32;
    const mapPadBottom = 68;
    const plotW = W - mapPadLeft - mapPadRight;
    const plotH = H - mapPadTop - mapPadBottom;

    // Coleta todos os pontos para calcular o enquadramento
    const allPts = [];
    if (project.perimeter && project.perimeter.polygons) {
      project.perimeter.polygons.forEach((p) => {
        p.outer.forEach((pt) => allPts.push(pt));
      });
    }
    (trees || []).forEach((t) => {
      if (!isNaN(t.lat) && !isNaN(t.lon)) allPts.push([t.lat, t.lon]);
    });

    if (allPts.length === 0) return null;

    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    allPts.forEach(([lat, lon]) => {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
    });

    // Garante extensão mínima visível
    const spanLat = Math.max(maxLat - minLat, 0.0008);
    const spanLon = Math.max(maxLon - minLon, 0.0008);
    minLat -= spanLat * 0.22;
    maxLat += spanLat * 0.22;
    minLon -= spanLon * 0.22;
    maxLon += spanLon * 0.22;

    // Escolhe zoom ideal para preencher plotW x plotH
    let zoom = 18;
    for (let z = 19; z >= 10; z--) {
      const dx = lonToWorldX(maxLon, z) - lonToWorldX(minLon, z);
      const dy = latToWorldY(minLat, z) - latToWorldY(maxLat, z);
      if (dx <= plotW * 0.94 && dy <= plotH * 0.94) {
        zoom = z;
        break;
      }
    }

    const centerLat = (minLat + maxLat) / 2;
    const centerLon = (minLon + maxLon) / 2;
    const centerWX = lonToWorldX(centerLon, zoom);
    const centerWY = latToWorldY(centerLat, zoom);

    const originWX = centerWX - plotW / 2;
    const originWY = centerWY - plotH / 2;

    const toCanvasXY = (lat, lon) => [
      mapPadLeft + (lonToWorldX(lon, zoom) - originWX),
      mapPadTop + (latToWorldY(lat, zoom) - originWY)
    ];

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Fundo da prancha cartográfica
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);

    // Título superior
    ctx.fillStyle = '#0F3D14';
    ctx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
    ctx.fillText(`MAPA DE LOCALIZAÇÃO — ${(project.name || 'LEVANTAMENTO FLORÍSTICO').toUpperCase()}`, mapPadLeft, 34);

    // Recorte da área do mapa
    ctx.save();
    ctx.beginPath();
    ctx.rect(mapPadLeft, mapPadTop, plotW, plotH);
    ctx.clip();

    // Fundo base (caso tiles não carreguem offline)
    ctx.fillStyle = '#EDF3EE';
    ctx.fillRect(mapPadLeft, mapPadTop, plotW, plotH);

    // Tenta carregar tiles Satélite Esri (suporta CORS) para o fundo real
    const txMin = Math.floor(originWX / 256);
    const txMax = Math.floor((originWX + plotW) / 256);
    const tyMin = Math.floor(originWY / 256);
    const tyMax = Math.floor((originWY + plotH) / 256);
    const maxTiles = (txMax - txMin + 1) * (tyMax - tyMin + 1);
    let tilesLoaded = 0;

    if (navigator.onLine && maxTiles <= 48) {
      const tasks = [];
      for (let tx = txMin; tx <= txMax; tx++) {
        for (let ty = tyMin; ty <= tyMax; ty++) {
          const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${ty}/${tx}`;
          tasks.push(loadTileImage(url, 3200).then((img) => ({ img, tx, ty })));
        }
      }
      const results = await Promise.all(tasks);
      results.forEach(({ img, tx, ty }) => {
        if (img) {
          const dx = mapPadLeft + tx * 256 - originWX;
          const dy = mapPadTop + ty * 256 - originWY;
          ctx.drawImage(img, dx, dy, 256, 256);
          tilesLoaded++;
        }
      });
    }

    // Grade cartográfica sutil sobre o mapa
    const gridStepsX = 4;
    const gridStepsY = 4;
    ctx.strokeStyle = tilesLoaded > 0 ? 'rgba(255,255,255,0.28)' : 'rgba(27,94,32,0.16)';
    ctx.lineWidth = 1;
    for (let i = 1; i < gridStepsX; i++) {
      const gx = mapPadLeft + (plotW / gridStepsX) * i;
      ctx.beginPath(); ctx.moveTo(gx, mapPadTop); ctx.lineTo(gx, mapPadTop + plotH); ctx.stroke();
    }
    for (let j = 1; j < gridStepsY; j++) {
      const gy = mapPadTop + (plotH / gridStepsY) * j;
      ctx.beginPath(); ctx.moveTo(mapPadLeft, gy); ctx.lineTo(mapPadLeft + plotW, gy); ctx.stroke();
    }

    // Polígono do Perímetro KML
    if (project.perimeter && project.perimeter.polygons) {
      project.perimeter.polygons.forEach((poly) => {
        ctx.beginPath();
        poly.outer.forEach((pt, idx) => {
          const [x, y] = toCanvasXY(pt[0], pt[1]);
          if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = tilesLoaded > 0 ? 'rgba(34, 197, 94, 0.22)' : 'rgba(34, 197, 94, 0.18)';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#FACC15';
        ctx.setLineDash([12, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
      });
    }

    // Pontos das Árvores
    (trees || []).forEach((t) => {
      if (isNaN(t.lat) || isNaN(t.lon)) return;
      const [x, y] = toCanvasXY(t.lat, t.lon);
      const fill = t.perimeterStatus === 'inside'
        ? '#16A34A'
        : (t.perimeterStatus === 'outside' ? '#DC2626' : '#2563EB');

      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 12px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(t.seq || ''), x, y + 0.5);
    });

    // Seta Norte (canto superior direito do mapa)
    const nx = mapPadLeft + plotW - 44;
    const ny = mapPadTop + 44;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(nx, ny, 24, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0F3D14'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#0F3D14';
    ctx.beginPath();
    ctx.moveTo(nx, ny - 15);
    ctx.lineTo(nx + 8, ny + 8);
    ctx.lineTo(nx, ny + 3);
    ctx.lineTo(nx - 8, ny + 8);
    ctx.closePath();
    ctx.fill();
    ctx.font = 'bold 12px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('N', nx, ny + 18);

    // Barra de Escala (canto inferior esquerdo)
    const metersPerPx = (156543.03392 * Math.cos(centerLat * DEG2RAD)) / Math.pow(2, zoom);
    const niceSteps = [5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000];
    let scaleM = 50;
    for (let i = 0; i < niceSteps.length; i++) {
      const px = niceSteps[i] / metersPerPx;
      if (px >= 90 && px <= 220) { scaleM = niceSteps[i]; break; }
    }
    const scalePx = Math.min(220, Math.max(60, scaleM / metersPerPx));
    const sx = mapPadLeft + 20;
    const sy = mapPadTop + plotH - 36;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillRect(sx - 10, sy - 22, scalePx + 42, 42);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx, sy, scalePx, 8);
    ctx.fillStyle = '#111827';
    ctx.fillRect(sx, sy, scalePx / 2, 8);
    ctx.font = 'bold 12px Arial';
    ctx.textAlign = 'left';
    ctx.fillText('0', sx - 2, sy - 8);
    ctx.textAlign = 'right';
    ctx.fillText(`${scaleM} m`, sx + scalePx + 18, sy - 8);

    // Caixa de Legenda (canto inferior direito)
    const legW = 248, legH = 122;
    const lx = mapPadLeft + plotW - legW - 14;
    const ly = mapPadTop + plotH - legH - 14;
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.fillRect(lx, ly, legW, legH);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(lx, ly, legW, legH);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0F3D14';
    ctx.font = 'bold 13px "Segoe UI", Arial';
    ctx.fillText('LEGENDA', lx + 12, ly + 18);

    // Item 1: Perímetro
    ctx.fillStyle = 'rgba(34,197,94,0.28)';
    ctx.fillRect(lx + 12, ly + 33, 22, 14);
    ctx.strokeStyle = '#CA8A04';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(lx + 12, ly + 33, 22, 14);
    ctx.fillStyle = '#1F2937';
    ctx.font = '12px "Segoe UI", Arial';
    ctx.fillText('Perímetro do Projeto (KML)', lx + 42, ly + 40);

    // Item 2: Dentro
    ctx.beginPath(); ctx.arc(lx + 23, ly + 64, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#16A34A'; ctx.fill();
    ctx.fillStyle = '#1F2937';
    ctx.fillText('Indivíduo DENTRO do perímetro', lx + 42, ly + 64);

    // Item 3: Fora
    ctx.beginPath(); ctx.arc(lx + 23, ly + 86, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#DC2626'; ctx.fill();
    ctx.fillStyle = '#1F2937';
    ctx.fillText('Indivíduo FORA do perímetro', lx + 42, ly + 86);

    // Datum
    const centerUtm = FloraGeo.latLonToUTM(centerLat, centerLon);
    ctx.fillStyle = '#4B5563';
    ctx.font = '11px Consolas, monospace';
    ctx.fillText(`SIRGAS 2000 / UTM Zona ${centerUtm ? centerUtm.zoneShort : ''}`, lx + 12, ly + 108);

    ctx.restore(); // encerra clip da área do mapa

    // Moldura externa da área do mapa
    ctx.strokeStyle = '#0F3D14';
    ctx.lineWidth = 2;
    ctx.strokeRect(mapPadLeft, mapPadTop, plotW, plotH);

    // Rótulos de coordenadas UTM nas bordas (Eixo X = Este, Eixo Y = Norte)
    ctx.fillStyle = '#374151';
    ctx.font = '11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = 1; i < gridStepsX; i++) {
      const gx = mapPadLeft + (plotW / gridStepsX) * i;
      const lon = worldXToLon(originWX + (plotW / gridStepsX) * i, zoom);
      const u = FloraGeo.latLonToUTM(centerLat, lon);
      if (u) ctx.fillText(`E ${Math.round(u.easting)} m`, gx, mapPadTop + plotH + 8);
    }

    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let j = 1; j < gridStepsY; j++) {
      const gy = mapPadTop + (plotH / gridStepsY) * j;
      const lat = worldYToLat(originWY + (plotH / gridStepsY) * j, zoom);
      const u = FloraGeo.latLonToUTM(lat, centerLon);
      if (u) ctx.fillText(`N ${Math.round(u.northing)}`, mapPadLeft - 8, gy);
    }

    // Rodapé da prancha
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#4B5563';
    ctx.font = '11.5px "Segoe UI", Arial';
    const areaNote = project.perimeter
      ? `Área do Perímetro: ${project.perimeter.areaHa.toFixed(4)} ha (${Math.round(project.perimeter.areaM2).toLocaleString('pt-BR')} m²) | Perímetro: ${Math.round(project.perimeter.perimeterM).toLocaleString('pt-BR')} m`
      : 'Sem perímetro KML delimitado';
    ctx.fillText(`${areaNote}   •   Fonte base: ${tilesLoaded > 0 ? 'Esri World Imagery' : 'Grade Cartográfica UTM'}`, mapPadLeft, H - 14);

    // Exporta PNG
    try {
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
      const buf = await blob.arrayBuffer();
      return new Uint8Array(buf);
    } catch (err) {
      // Fallback caso algum tile cause SecurityError no canvas
      return null;
    }
  }

  global.FloraMapSnapshot = { renderMapPng };
})(window);
