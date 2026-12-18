/**
 * FloraSIG — Carimbo Automático + Gravação de Metadados EXIF (GPS, Data e Hora) em Fotos
 * - Aceita File/Blob ou DataURL (do @capacitor/camera)
 * - Grava rodapé visual legível com Data/Hora, UTM, Lat/Long, Código, Espécie, CAP e Dentro/Fora
 * - Grava tags EXIF padrão (DateTimeOriginal, GPSLatitude, GPSLongitude, GPSDateStamp) no arquivo JPG
 */
(function (global) {
  'use strict';

  function loadImage(source) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      let objectUrl = null;
      img.onload = () => {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        resolve(img);
      };
      img.onerror = (err) => {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        reject(err || new Error('Não foi possível ler a imagem.'));
      };
      if (typeof source === 'string') {
        img.src = source;
      } else {
        objectUrl = URL.createObjectURL(source);
        img.src = objectUrl;
      }
    });
  }

  function formatDateBR(isoOrDate) {
    const d = isoOrDate ? new Date(isoOrDate) : new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function formatExifDate(d) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}:${pad(d.getMonth() + 1)}:${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function formatGpsDateUTC(d) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}:${pad(d.getUTCMonth() + 1)}:${pad(d.getUTCDate())}`;
  }

  function toAsciiBytes(str) {
    const clean = String(str || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E]/g, ' ');
    const out = new Uint8Array(clean.length + 1);
    for (let i = 0; i < clean.length; i++) out[i] = clean.charCodeAt(i);
    out[clean.length] = 0;
    return out;
  }

  function degToDmsRationals(degVal) {
    const abs = Math.abs(degVal);
    const deg = Math.floor(abs);
    const minFloat = (abs - deg) * 60;
    const min = Math.floor(minFloat);
    const secScaled = Math.round((minFloat - min) * 60 * 10000);
    return [
      [deg, 1],
      [min, 1],
      [secScaled, 10000]
    ];
  }

  function encodeRationals(pairs) {
    const buf = new ArrayBuffer(pairs.length * 8);
    const dv = new DataView(buf);
    pairs.forEach(([num, den], i) => {
      dv.setUint32(i * 8, num >>> 0, false);
      dv.setUint32(i * 8 + 4, den >>> 0, false);
    });
    return new Uint8Array(buf);
  }

  /**
   * Constrói um segmento APP1 EXIF válido (Big-Endian TIFF) com Data/Hora e GPS.
   */
  function buildExifSegment(meta) {
    const d = meta && meta.timestamp ? new Date(meta.timestamp) : new Date();
    const exifDateBytes = toAsciiBytes(formatExifDate(d));
    const softwareBytes = toAsciiBytes('FloraSIG Android');
    const descStr = `${meta.code || 'ARV'} - ${meta.commonName || ''} | ${meta.projectName || 'FloraSIG'}`;
    const descBytes = toAsciiBytes(descStr);

    const hasGps = meta && typeof meta.lat === 'number' && typeof meta.lon === 'number' && !isNaN(meta.lat) && !isNaN(meta.lon);

    function serializeIfd(entries, startOffset) {
      // Ordena tags em ordem crescente (exigido pelo padrão TIFF/EXIF)
      entries.sort((a, b) => a.tag - b.tag);
      const headerSize = 2 + entries.length * 12 + 4;
      let dataCursor = startOffset + headerSize;
      const extraChunks = [];

      const ifdBuf = new ArrayBuffer(headerSize);
      const dv = new DataView(ifdBuf);
      const u8 = new Uint8Array(ifdBuf);
      dv.setUint16(0, entries.length, false);

      entries.forEach((e, idx) => {
        const off = 2 + idx * 12;
        dv.setUint16(off, e.tag, false);
        dv.setUint16(off + 2, e.type, false);
        dv.setUint32(off + 4, e.count, false);

        if (e.inlineUint32 !== undefined) {
          dv.setUint32(off + 8, e.inlineUint32 >>> 0, false);
        } else if (e.bytes.length <= 4) {
          for (let b = 0; b < e.bytes.length; b++) u8[off + 8 + b] = e.bytes[b];
        } else {
          dv.setUint32(off + 8, dataCursor, false);
          extraChunks.push(e.bytes);
          dataCursor += e.bytes.length;
          if (e.bytes.length % 2 === 1) {
            extraChunks.push(new Uint8Array([0]));
            dataCursor += 1;
          }
        }
      });

      dv.setUint32(headerSize - 4, 0, false); // next IFD = 0

      const totalLen = dataCursor - startOffset;
      const out = new Uint8Array(totalLen);
      out.set(u8, 0);
      let pos = headerSize;
      extraChunks.forEach((chunk) => {
        out.set(chunk, pos);
        pos += chunk.length;
      });
      return out;
    }

    // 1. Calcula tamanho do IFD0 (com placeholders para offsets de ExifIFD e GPSIFD)
    const ifd0EntriesBase = [
      { tag: 0x010E, type: 2, count: descBytes.length, bytes: descBytes },        // ImageDescription
      { tag: 0x0131, type: 2, count: softwareBytes.length, bytes: softwareBytes },// Software
      { tag: 0x0132, type: 2, count: exifDateBytes.length, bytes: exifDateBytes },// DateTime
      { tag: 0x8769, type: 4, count: 1, inlineUint32: 0 }                         // ExifIFDPointer
    ];
    if (hasGps) {
      ifd0EntriesBase.push({ tag: 0x8825, type: 4, count: 1, inlineUint32: 0 });  // GPSInfoIFDPointer
    }

    const ifd0Offset = 8;
    const ifd0Dry = serializeIfd(ifd0EntriesBase.slice(), ifd0Offset);
    const exifIfdOffset = ifd0Offset + ifd0Dry.length;

    const exifEntries = [
      { tag: 0x9003, type: 2, count: exifDateBytes.length, bytes: exifDateBytes }, // DateTimeOriginal
      { tag: 0x9004, type: 2, count: exifDateBytes.length, bytes: exifDateBytes }  // DateTimeDigitized
    ];
    const exifIfdBytes = serializeIfd(exifEntries, exifIfdOffset);

    let gpsIfdOffset = 0;
    let gpsIfdBytes = new Uint8Array(0);
    if (hasGps) {
      gpsIfdOffset = exifIfdOffset + exifIfdBytes.length;
      const latRef = toAsciiBytes(meta.lat >= 0 ? 'N' : 'S');
      const lonRef = toAsciiBytes(meta.lon >= 0 ? 'E' : 'W');
      const latRat = encodeRationals(degToDmsRationals(meta.lat));
      const lonRat = encodeRationals(degToDmsRationals(meta.lon));
      const timeRat = encodeRationals([[d.getUTCHours(), 1], [d.getUTCMinutes(), 1], [d.getUTCSeconds(), 1]]);
      const dateStamp = toAsciiBytes(formatGpsDateUTC(d));

      const gpsEntries = [
        { tag: 0x0000, type: 1, count: 4, bytes: new Uint8Array([2, 2, 0, 0]) }, // GPSVersionID
        { tag: 0x0001, type: 2, count: 2, bytes: latRef },                       // GPSLatitudeRef
        { tag: 0x0002, type: 5, count: 3, bytes: latRat },                       // GPSLatitude
        { tag: 0x0003, type: 2, count: 2, bytes: lonRef },                       // GPSLongitudeRef
        { tag: 0x0004, type: 5, count: 3, bytes: lonRat },                       // GPSLongitude
        { tag: 0x0007, type: 5, count: 3, bytes: timeRat },                      // GPSTimeStamp
        { tag: 0x001D, type: 2, count: dateStamp.length, bytes: dateStamp }      // GPSDateStamp
      ];
      gpsIfdBytes = serializeIfd(gpsEntries, gpsIfdOffset);
    }

    // Regrava IFD0 com os ponteiros reais
    ifd0EntriesBase.forEach((e) => {
      if (e.tag === 0x8769) e.inlineUint32 = exifIfdOffset;
      if (e.tag === 0x8825) e.inlineUint32 = gpsIfdOffset;
    });
    const ifd0Bytes = serializeIfd(ifd0EntriesBase, ifd0Offset);

    // TIFF Header (8 bytes) + IFD0 + ExifIFD + GPSIFD
    const tiffLen = 8 + ifd0Bytes.length + exifIfdBytes.length + gpsIfdBytes.length;
    const app1Len = 2 + 6 + tiffLen; // length field (2) + "Exif\0\0" (6) + TIFF
    const seg = new Uint8Array(2 + app1Len);
    const sdv = new DataView(seg.buffer);

    seg[0] = 0xFF; seg[1] = 0xE1;                  // APP1 marker
    sdv.setUint16(2, app1Len, false);
    // "Exif\0\0"
    seg[4] = 0x45; seg[5] = 0x78; seg[6] = 0x69; seg[7] = 0x66; seg[8] = 0x00; seg[9] = 0x00;
    // TIFF Header Big-Endian ("MM", 0x002A, offset 8)
    seg[10] = 0x4D; seg[11] = 0x4D;
    sdv.setUint16(12, 0x002A, false);
    sdv.setUint32(14, 8, false);

    let p = 18;
    seg.set(ifd0Bytes, p); p += ifd0Bytes.length;
    seg.set(exifIfdBytes, p); p += exifIfdBytes.length;
    if (gpsIfdBytes.length) seg.set(gpsIfdBytes, p);

    return seg;
  }

  async function injectExifIntoJpegBlob(blob, meta) {
    try {
      const buf = await blob.arrayBuffer();
      const bytes = new Uint8Array(buf);
      if (bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) {
        return blob;
      }
      const exifSeg = buildExifSegment(meta);
      const combined = new Uint8Array(bytes.length + exifSeg.length);
      combined[0] = 0xFF;
      combined[1] = 0xD8;
      combined.set(exifSeg, 2);
      combined.set(bytes.subarray(2), 2 + exifSeg.length);
      return new Blob([combined], { type: 'image/jpeg' });
    } catch (e) {
      return blob;
    }
  }

  /**
   * Aplica carimbo visual de coordenadas/data/hora + grava EXIF GPS/Data/Hora no JPEG.
   * Retorna { blob, width, height, dataUrl }.
   */
  async function stampPhoto(source, meta) {
    const img = await loadImage(source);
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
      const baseSize = Math.max(18, Math.round(w * 0.026));
      const padX = Math.round(baseSize * 0.85);
      const padY = Math.round(baseSize * 0.65);
      const lineHeight = Math.round(baseSize * 1.38);

      const utm = meta.utm || (meta.lat != null && meta.lon != null ? FloraGeo.latLonToUTM(meta.lat, meta.lon) : null);
      const statusText = meta.perimeterStatus === 'inside'
        ? 'DENTRO'
        : (meta.perimeterStatus === 'outside' ? 'FORA' : 'SEM KML');
      const statusColor = meta.perimeterStatus === 'inside'
        ? '#4ADE80'
        : (meta.perimeterStatus === 'outside' ? '#F87171' : '#93C5FD');

      const dateTimeStr = formatDateBR(meta.timestamp);

      const lines = [
        `${meta.code || 'ARV'} • ${meta.commonName || 'Espécie n/i'}${meta.scientificName ? ' (' + meta.scientificName + ')' : ''}`,
        `DATA/HORA: ${dateTimeStr}   |   ${meta.projectName || 'FloraSIG'}`,
        utm
          ? `UTM (${meta.datum || 'SIRGAS 2000'}): ${utm.zoneShort}  E ${utm.easting.toFixed(2)} m  |  N ${utm.northing.toFixed(2)} m`
          : 'UTM: Coordenada não capturada (ative o GPS)',
        meta.lat != null && meta.lon != null
          ? `GEO: Lat ${meta.lat.toFixed(6)}°  |  Lon ${meta.lon.toFixed(6)}°${meta.accuracyM ? '  (±' + Math.round(meta.accuracyM) + ' m)' : ''}`
          : 'GEO: Lat/Lon indisponível'
      ];

      if (meta.capSummary || meta.heightM != null) {
        lines.push(`CAP: ${meta.capSummary || '-'}  |  Alt: ${meta.heightM != null ? meta.heightM + ' m' : '-'}  |  ${meta.health || ''}`);
      }

      const barHeight = padY * 2 + lineHeight * lines.length + Math.round(baseSize * 0.25);
      const barY = h - barHeight;

      // Fundo escuro semitransparente de alto contraste
      ctx.fillStyle = 'rgba(8, 18, 12, 0.84)';
      ctx.fillRect(0, barY, w, barHeight);

      // Barra lateral colorida (Verde=Dentro, Vermelho=Fora)
      const stripeW = Math.max(10, Math.round(w * 0.012));
      ctx.fillStyle = statusColor;
      ctx.fillRect(0, barY, stripeW, barHeight);

      // Badge compacto no canto superior direito da barra
      ctx.font = `700 ${Math.round(baseSize * 0.88)}px system-ui, -apple-system, Arial, sans-serif`;
      const badgeMetrics = ctx.measureText(statusText);
      const badgeW = badgeMetrics.width + baseSize * 1.1;
      const badgeH = Math.round(baseSize * 1.45);
      const badgeX = w - badgeW - padX;
      const badgeY = barY + padY * 0.65;

      ctx.fillStyle = meta.perimeterStatus === 'inside'
        ? 'rgba(22, 163, 74, 0.95)'
        : (meta.perimeterStatus === 'outside' ? 'rgba(220, 38, 38, 0.95)' : 'rgba(37, 99, 235, 0.95)');
      ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(statusText, badgeX + baseSize * 0.55, badgeY + badgeH / 2);

      // Textos do carimbo
      ctx.textBaseline = 'top';
      let curY = barY + padY;
      lines.forEach((line, idx) => {
        if (idx === 0) {
          ctx.font = `700 ${baseSize}px system-ui, -apple-system, Arial, sans-serif`;
          ctx.fillStyle = '#FFFFFF';
        } else if (idx === 1) {
          ctx.font = `700 ${Math.round(baseSize * 0.9)}px Consolas, Menlo, monospace`;
          ctx.fillStyle = '#FDE68A'; // Amarelo claro destacando Data e Hora
        } else {
          ctx.font = `600 ${Math.round(baseSize * 0.88)}px Consolas, Menlo, monospace`;
          ctx.fillStyle = '#E2F3E8';
        }
        const leftX = stripeW + padX;
        const maxWidth = idx === 0 ? (badgeX - leftX - padX * 0.7) : (w - leftX - padX);
        ctx.fillText(line, leftX, curY, Math.max(120, maxWidth));
        curY += lineHeight;
      });
    }

    const rawBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
    const blobWithExif = await injectExifIntoJpegBlob(rawBlob, meta);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
    return { blob: blobWithExif, width: w, height: h, dataUrl };
  }

  global.FloraPhotoStamp = {
    stampPhoto,
    formatDateBR
  };
})(window);
