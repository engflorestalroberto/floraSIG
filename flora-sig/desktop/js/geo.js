/**
 * FloraSIG — Núcleo Geoespacial (geo.js)
 * - Conversão WGS84 / SIRGAS 2000 (Lat/Long <-> UTM)
 * - Parser de KML e GeoJSON (Polígonos e MultiPolígonos com furos)
 * - Verificação Point-in-Polygon (Dentro / Fora do perímetro) + distância até a borda
 * - Cálculo de área (m² e ha) e perímetro (m)
 * - Cálculo dendrométrico (CAP múltiplos fustes -> DAP, CAP eq., DAP eq., Área Basal)
 * - Exportadores KML e GeoJSON dos pontos coletados
 */
(function (global) {
  'use strict';

  const WGS84_A = 6378137.0;
  const WGS84_F = 1 / 298.257223563;
  const WGS84_E2 = WGS84_F * (2 - WGS84_F);
  const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2);
  const UTM_K0 = 0.9996;
  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;

  function utmBandLetter(lat) {
    const bands = 'CDEFGHJKLMNPQRSTUVWX';
    if (lat < -80 || lat > 84) return '';
    const idx = Math.min(Math.floor((lat + 80) / 8), bands.length - 1);
    return bands.charAt(idx);
  }

  /**
   * Converte Latitude / Longitude (WGS84 / SIRGAS 2000) para UTM.
   */
  function latLonToUTM(lat, lon) {
    if (typeof lat !== 'number' || typeof lon !== 'number' || isNaN(lat) || isNaN(lon)) {
      return null;
    }
    const zoneNumber = Math.floor((lon + 180) / 6) + 1;
    const hemisphere = lat >= 0 ? 'N' : 'S';
    const band = utmBandLetter(lat);
    const lonOrigin = (zoneNumber - 1) * 6 - 180 + 3; // meridiano central

    const latRad = lat * DEG2RAD;
    const lonRad = lon * DEG2RAD;
    const lonOriginRad = lonOrigin * DEG2RAD;

    const sinLat = Math.sin(latRad);
    const cosLat = Math.cos(latRad);
    const tanLat = Math.tan(latRad);

    const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
    const T = tanLat * tanLat;
    const C = WGS84_EP2 * cosLat * cosLat;
    const A = cosLat * (lonRad - lonOriginRad);

    const e2 = WGS84_E2;
    const e4 = e2 * e2;
    const e6 = e4 * e2;

    const M = WGS84_A * (
      (1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * latRad
      - ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * latRad)
      + ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * latRad)
      - ((35 * e6) / 3072) * Math.sin(6 * latRad)
    );

    const easting = UTM_K0 * N * (
      A
      + ((1 - T + C) * Math.pow(A, 3)) / 6
      + ((5 - 18 * T + T * T + 72 * C - 58 * WGS84_EP2) * Math.pow(A, 5)) / 120
    ) + 500000.0;

    let northing = UTM_K0 * (
      M + N * tanLat * (
        (A * A) / 2
        + ((5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4)) / 24
        + ((61 - 58 * T + T * T + 600 * C - 330 * WGS84_EP2) * Math.pow(A, 6)) / 720
      )
    );

    if (lat < 0) {
      northing += 10000000.0;
    }

    return {
      zone: zoneNumber,
      hemisphere: hemisphere,
      band: band,
      zoneLabel: zoneNumber + hemisphere + (band ? ' (' + zoneNumber + band + ')' : ''),
      zoneShort: zoneNumber + hemisphere,
      easting: Number(easting.toFixed(2)),
      northing: Number(northing.toFixed(2)),
      formatted: `${zoneNumber}${hemisphere}  E ${easting.toFixed(2)} m  |  N ${northing.toFixed(2)} m`
    };
  }

  /**
   * Distância Haversine em metros entre dois pontos [lat, lon].
   */
  function haversineMeters(lat1, lon1, lat2, lon2) {
    const R = 6371008.8;
    const dLat = (lat2 - lat1) * DEG2RAD;
    const dLon = (lon2 - lon1) * DEG2RAD;
    const a = Math.sin(dLat / 2) ** 2
      + Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  /**
   * Parseia string de coordenadas KML ("lon,lat,alt lon,lat,alt ...")
   * Retorna array de [lat, lon].
   */
  function parseKmlCoordString(text) {
    if (!text) return [];
    const tokens = text.trim().split(/\s+/);
    const ring = [];
    for (let i = 0; i < tokens.length; i++) {
      const parts = tokens[i].split(',');
      if (parts.length >= 2) {
        const lon = parseFloat(parts[0]);
        const lat = parseFloat(parts[1]);
        if (!isNaN(lat) && !isNaN(lon)) {
          ring.push([lat, lon]);
        }
      }
    }
    return ring;
  }

  /**
   * Parseia conteúdo KML ou GeoJSON e retorna estrutura normalizada de polígonos:
   * {
   *   name: string,
   *   polygons: [ { outer: [[lat,lon],...], holes: [ [[lat,lon],...], ... ] } ],
   *   bounds: { minLat, maxLat, minLon, maxLon },
   *   areaM2: number,
   *   areaHa: number,
   *   perimeterM: number
   * }
   */
  function parsePerimeterFile(text, fileName) {
    const trimmed = (text || '').trim();
    if (!trimmed) throw new Error('Arquivo de perímetro vazio.');

    // Verifica se é GeoJSON
    if (trimmed.startsWith('{')) {
      return parseGeoJsonPerimeter(trimmed, fileName);
    }

    // Parse KML (XML)
    const parser = new DOMParser();
    const xml = parser.parseFromString(trimmed, 'text/xml');
    const parseErr = xml.getElementsByTagName('parsererror');
    if (parseErr && parseErr.length > 0) {
      throw new Error('Arquivo KML inválido (erro de leitura XML).');
    }

    const docNameEl = xml.getElementsByTagName('name')[0];
    const name = (docNameEl && docNameEl.textContent.trim()) || fileName || 'Perímetro';

    const polygonEls = xml.getElementsByTagName('Polygon');
    const polygons = [];

    for (let i = 0; i < polygonEls.length; i++) {
      const polyEl = polygonEls[i];
      const outerEl = polyEl.getElementsByTagName('outerBoundaryIs')[0];
      if (!outerEl) continue;
      const outerCoordsEl = outerEl.getElementsByTagName('coordinates')[0];
      const outer = parseKmlCoordString(outerCoordsEl ? outerCoordsEl.textContent : '');
      if (outer.length < 3) continue;

      const holes = [];
      const innerEls = polyEl.getElementsByTagName('innerBoundaryIs');
      for (let h = 0; h < innerEls.length; h++) {
        const innerCoordsEl = innerEls[h].getElementsByTagName('coordinates')[0];
        const holeRing = parseKmlCoordString(innerCoordsEl ? innerCoordsEl.textContent : '');
        if (holeRing.length >= 3) holes.push(holeRing);
      }
      polygons.push({ outer, holes });
    }

    // Fallback: se o KML tiver LineString fechado sem tag Polygon
    if (polygons.length === 0) {
      const lineEls = xml.getElementsByTagName('LineString');
      for (let i = 0; i < lineEls.length; i++) {
        const cEl = lineEls[i].getElementsByTagName('coordinates')[0];
        const pts = parseKmlCoordString(cEl ? cEl.textContent : '');
        if (pts.length >= 3) {
          polygons.push({ outer: pts, holes: [] });
        }
      }
    }

    if (polygons.length === 0) {
      throw new Error('Nenhum polígono encontrado no arquivo KML.');
    }

    return buildPerimeterSummary(name, polygons);
  }

  function parseGeoJsonPerimeter(text, fileName) {
    const obj = JSON.parse(text);
    const polygons = [];

    function extractGeom(geom) {
      if (!geom) return;
      if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
        const outer = geom.coordinates[0].map(c => [c[1], c[0]]);
        const holes = geom.coordinates.slice(1).map(r => r.map(c => [c[1], c[0]]));
        if (outer.length >= 3) polygons.push({ outer, holes });
      } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
        geom.coordinates.forEach(poly => {
          const outer = poly[0].map(c => [c[1], c[0]]);
          const holes = poly.slice(1).map(r => r.map(c => [c[1], c[0]]));
          if (outer.length >= 3) polygons.push({ outer, holes });
        });
      } else if (geom.type === 'GeometryCollection' && Array.isArray(geom.geometries)) {
        geom.geometries.forEach(extractGeom);
      }
    }

    if (obj.type === 'FeatureCollection') {
      (obj.features || []).forEach(f => extractGeom(f.geometry));
    } else if (obj.type === 'Feature') {
      extractGeom(obj.geometry);
    } else {
      extractGeom(obj);
    }

    if (polygons.length === 0) {
      throw new Error('Nenhum polígono encontrado no arquivo GeoJSON.');
    }
    return buildPerimeterSummary(obj.name || fileName || 'Perímetro', polygons);
  }

  /**
   * Calcula área geodésica aproximada (em m²) de um anel [lat, lon] via projeção equiretangular local.
   */
  function ringAreaM2(ring) {
    if (!ring || ring.length < 3) return 0;
    let avgLat = 0;
    for (let i = 0; i < ring.length; i++) avgLat += ring[i][0];
    avgLat /= ring.length;

    const mPerDegLat = 111132.92 - 559.82 * Math.cos(2 * avgLat * DEG2RAD);
    const mPerDegLon = 111412.84 * Math.cos(avgLat * DEG2RAD);

    let area = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][1] * mPerDegLon;
      const yi = ring[i][0] * mPerDegLat;
      const xj = ring[j][1] * mPerDegLon;
      const yj = ring[j][0] * mPerDegLat;
      area += (xj + xi) * (yj - yi);
    }
    return Math.abs(area / 2);
  }

  function ringPerimeterM(ring) {
    if (!ring || ring.length < 2) return 0;
    let total = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      total += haversineMeters(a[0], a[1], b[0], b[1]);
    }
    return total;
  }

  function buildPerimeterSummary(name, polygons) {
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    let areaM2 = 0;
    let perimeterM = 0;

    polygons.forEach(p => {
      p.outer.forEach(pt => {
        if (pt[0] < minLat) minLat = pt[0];
        if (pt[0] > maxLat) maxLat = pt[0];
        if (pt[1] < minLon) minLon = pt[1];
        if (pt[1] > maxLon) maxLon = pt[1];
      });
      areaM2 += ringAreaM2(p.outer);
      perimeterM += ringPerimeterM(p.outer);
      (p.holes || []).forEach(h => {
        areaM2 -= ringAreaM2(h);
      });
    });

    areaM2 = Math.max(0, areaM2);
    return {
      name,
      polygons,
      bounds: { minLat, maxLat, minLon, maxLon },
      areaM2: Number(areaM2.toFixed(2)),
      areaHa: Number((areaM2 / 10000).toFixed(4)),
      perimeterM: Number(perimeterM.toFixed(2))
    };
  }

  /**
   * Ray-casting clássico para ponto [lat, lon] dentro de anel [[lat, lon], ...].
   */
  function pointInRing(lat, lon, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const yi = ring[i][0], xi = ring[i][1];
      const yj = ring[j][0], xj = ring[j][1];
      const intersect = ((yi > lat) !== (yj > lat))
        && (lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  /**
   * Distância mínima (em metros) de um ponto [lat, lon] a um segmento AB.
   */
  function distPointToSegmentM(lat, lon, a, b) {
    const mLat = 111132.92;
    const mLon = 111412.84 * Math.cos(lat * DEG2RAD);
    const px = lon * mLon, py = lat * mLat;
    const ax = a[1] * mLon, ay = a[0] * mLat;
    const bx = b[1] * mLon, by = b[0] * mLat;

    const dx = bx - ax, dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    }
    const cx = ax + t * dx, cy = ay + t * dy;
    return Math.hypot(px - cx, py - cy);
  }

  /**
   * Verifica se um ponto está dentro do perímetro do projeto e calcula distância até a borda.
   * Retorna: { status: 'inside' | 'outside' | 'no_perimeter', inside: boolean|null, distanceToBorderM: number|null }
   */
  function checkPointInPerimeter(lat, lon, perimeter) {
    if (!perimeter || !perimeter.polygons || perimeter.polygons.length === 0) {
      return { status: 'no_perimeter', inside: null, distanceToBorderM: null };
    }

    let isInside = false;
    let minBorderDist = Infinity;

    for (let p = 0; p < perimeter.polygons.length; p++) {
      const poly = perimeter.polygons[p];
      if (pointInRing(lat, lon, poly.outer)) {
        let inHole = false;
        for (let h = 0; h < (poly.holes || []).length; h++) {
          if (pointInRing(lat, lon, poly.holes[h])) {
            inHole = true;
            break;
          }
        }
        if (!inHole) isInside = true;
      }

      // Distância mínima para os segmentos do polígono
      const rings = [poly.outer].concat(poly.holes || []);
      for (let r = 0; r < rings.length; r++) {
        const ring = rings[r];
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i];
          const b = ring[(i + 1) % ring.length];
          const d = distPointToSegmentM(lat, lon, a, b);
          if (d < minBorderDist) minBorderDist = d;
        }
      }
    }

    return {
      status: isInside ? 'inside' : 'outside',
      inside: isInside,
      distanceToBorderM: isFinite(minBorderDist) ? Number(minBorderDist.toFixed(1)) : null
    };
  }

  /**
   * Cálculos dendrométricos para múltiplos fustes (CAP em cm).
   * Retorna:
   * - stems: [{ capCm, dapCm, basalAreaM2 }]
   * - stemCount
   * - capEqCm: √(Σ CAP_i²)
   * - dapEqCm: √(Σ DAP_i²) = capEqCm / π
   * - totalBasalAreaM2: Σ (π * (DAP_i / 100)² / 4)
   */
  function calcDendrometry(capsCm) {
    const valid = (capsCm || [])
      .map(v => parseFloat(String(v).replace(',', '.')))
      .filter(v => !isNaN(v) && v > 0);

    if (valid.length === 0) {
      return {
        stems: [],
        stemCount: 0,
        capEqCm: 0,
        dapEqCm: 0,
        totalBasalAreaM2: 0
      };
    }

    let sumCapSq = 0;
    let totalBasalAreaM2 = 0;
    const stems = valid.map(capCm => {
      const dapCm = capCm / Math.PI;
      const dapM = dapCm / 100;
      const basalAreaM2 = (Math.PI * dapM * dapM) / 4;
      sumCapSq += capCm * capCm;
      totalBasalAreaM2 += basalAreaM2;
      return {
        capCm: Number(capCm.toFixed(1)),
        dapCm: Number(dapCm.toFixed(2)),
        basalAreaM2: Number(basalAreaM2.toFixed(6))
      };
    });

    const capEqCm = Math.sqrt(sumCapSq);
    const dapEqCm = capEqCm / Math.PI;

    return {
      stems,
      stemCount: stems.length,
      capEqCm: Number(capEqCm.toFixed(1)),
      dapEqCm: Number(dapEqCm.toFixed(2)),
      totalBasalAreaM2: Number(totalBasalAreaM2.toFixed(6))
    };
  }

  function escapeXml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  /**
   * Gera KML contendo o perímetro do projeto e todos os pontos arbóreos coletados.
   */
  function buildProjectKML(project, trees) {
    const lines = [];
    lines.push('<?xml version="1.0" encoding="UTF-8"?>');
    lines.push('<kml xmlns="http://www.opengis.net/kml/2.2">');
    lines.push('  <Document>');
    lines.push(`    <name>${escapeXml(project.name || 'Levantamento Florístico')}</name>`);
    lines.push(`    <description>${escapeXml(project.location || '')}</description>`);
    lines.push('    <Style id="perimeterStyle"><LineStyle><color>ff00aaff</color><width>3</width></LineStyle><PolyStyle><color>3300aaff</color></PolyStyle></Style>');
    lines.push('    <Style id="treeInside"><IconStyle><color>ff2e9b38</color><scale>1.0</scale><Icon><href>http://maps.google.com/mapfiles/kml/paddle/grn-circle.png</href></Icon></IconStyle></Style>');
    lines.push('    <Style id="treeOutside"><IconStyle><color>ff3333dd</color><scale>1.0</scale><Icon><href>http://maps.google.com/mapfiles/kml/paddle/red-circle.png</href></Icon></IconStyle></Style>');
    lines.push('    <Style id="treeNeutral"><IconStyle><color>ff0088ff</color><scale>1.0</scale><Icon><href>http://maps.google.com/mapfiles/kml/paddle/blu-circle.png</href></Icon></IconStyle></Style>');

    if (project.perimeter && project.perimeter.polygons && project.perimeter.polygons.length > 0) {
      lines.push('    <Folder><name>Perímetro do Projeto</name>');
      project.perimeter.polygons.forEach((poly, idx) => {
        const outerStr = poly.outer.map(p => `${p[1]},${p[0]},0`).join(' ');
        lines.push('      <Placemark>');
        lines.push(`        <name>${escapeXml(project.perimeter.name || 'Perímetro')} ${idx + 1}</name>`);
        lines.push('        <styleUrl>#perimeterStyle</styleUrl>');
        lines.push('        <Polygon><outerBoundaryIs><LinearRing><coordinates>' + outerStr + '</coordinates></LinearRing></outerBoundaryIs>');
        (poly.holes || []).forEach(hole => {
          const holeStr = hole.map(p => `${p[1]},${p[0]},0`).join(' ');
          lines.push('        <innerBoundaryIs><LinearRing><coordinates>' + holeStr + '</coordinates></LinearRing></innerBoundaryIs>');
        });
        lines.push('        </Polygon>');
        lines.push('      </Placemark>');
      });
      lines.push('    </Folder>');
    }

    lines.push('    <Folder><name>Indivíduos Arbóreos</name>');
    (trees || []).forEach(t => {
      const style = t.perimeterStatus === 'inside'
        ? '#treeInside'
        : (t.perimeterStatus === 'outside' ? '#treeOutside' : '#treeNeutral');
      const statusLabel = t.perimeterStatus === 'inside'
        ? 'DENTRO do perímetro'
        : (t.perimeterStatus === 'outside' ? 'FORA do perímetro' : 'Sem perímetro');
      const utm = t.utm || latLonToUTM(t.lat, t.lon);
      const dendro = calcDendrometry(t.capsCm);
      const desc = [
        `Código: ${t.code || t.id}`,
        `Espécie Popular: ${t.commonName || '-'}`,
        `Nome Científico: ${t.scientificName || '-'}`,
        `Fustes (CAP cm): ${(t.capsCm || []).join(' / ')}`,
        `CAP eq.: ${dendro.capEqCm} cm | DAP eq.: ${dendro.dapEqCm} cm`,
        `Altura: ${t.heightM != null ? t.heightM + ' m' : '-'}`,
        `Fitossanidade: ${t.health || '-'}`,
        `Perímetro: ${statusLabel}`,
        `UTM: ${utm ? utm.formatted : '-'}`,
        `Observações: ${t.notes || '-'}`
      ].join('\n');

      lines.push('      <Placemark>');
      lines.push(`        <name>${escapeXml((t.code || 'ARV') + ' - ' + (t.commonName || t.scientificName || 'Árvore'))}</name>`);
      lines.push(`        <description>${escapeXml(desc)}</description>`);
      lines.push(`        <styleUrl>${style}</styleUrl>`);
      lines.push(`        <Point><coordinates>${t.lon},${t.lat},0</coordinates></Point>`);
      lines.push('      </Placemark>');
    });
    lines.push('    </Folder>');
    lines.push('  </Document>');
    lines.push('</kml>');
    return lines.join('\n');
  }

  /**
   * Gera GeoJSON (FeatureCollection) pronto para QGIS.
   */
  function buildProjectGeoJSON(project, trees) {
    const features = [];

    if (project.perimeter && project.perimeter.polygons) {
      project.perimeter.polygons.forEach((poly, idx) => {
        const rings = [poly.outer.map(p => [p[1], p[0]])].concat(
          (poly.holes || []).map(h => h.map(p => [p[1], p[0]]))
        );
        features.push({
          type: 'Feature',
          properties: {
            layer: 'perimetro',
            name: project.perimeter.name || `Perímetro ${idx + 1}`,
            area_m2: project.perimeter.areaM2,
            area_ha: project.perimeter.areaHa
          },
          geometry: { type: 'Polygon', coordinates: rings }
        });
      });
    }

    (trees || []).forEach(t => {
      const utm = t.utm || latLonToUTM(t.lat, t.lon);
      const dendro = calcDendrometry(t.capsCm);
      features.push({
        type: 'Feature',
        properties: {
          layer: 'arvores',
          code: t.code || '',
          common_name: t.commonName || '',
          scientific_name: t.scientificName || '',
          family: t.family || '',
          stem_count: dendro.stemCount,
          caps_cm: (t.capsCm || []).join('; '),
          cap_eq_cm: dendro.capEqCm,
          dap_eq_cm: dendro.dapEqCm,
          basal_area_m2: dendro.totalBasalAreaM2,
          height_m: t.heightM,
          health: t.health || '',
          perimeter_status: t.perimeterStatus || 'no_perimeter',
          dist_border_m: t.distanceToBorderM,
          utm_zone: utm ? utm.zoneShort : '',
          utm_e: utm ? utm.easting : null,
          utm_n: utm ? utm.northing : null,
          accuracy_m: t.accuracyM,
          notes: t.notes || '',
          collected_at: t.createdAt || ''
        },
        geometry: {
          type: 'Point',
          coordinates: [t.lon, t.lat]
        }
      });
    });

    return JSON.stringify({ type: 'FeatureCollection', features }, null, 2);
  }

  /**
   * Calcula lista de tiles XYZ que cobrem um bounding box para pré-cache offline.
   */
  function getTilesForBounds(bounds, minZoom, maxZoom, maxTiles) {
    const tiles = [];
    const limit = maxTiles || 350;
    function lon2tile(lon, z) {
      return Math.floor(((lon + 180) / 360) * Math.pow(2, z));
    }
    function lat2tile(lat, z) {
      return Math.floor(
        ((1 - Math.log(Math.tan(lat * DEG2RAD) + 1 / Math.cos(lat * DEG2RAD)) / Math.PI) / 2)
        * Math.pow(2, z)
      );
    }

    // Margem de ~15% ao redor do perímetro
    const dLat = Math.max((bounds.maxLat - bounds.minLat) * 0.15, 0.001);
    const dLon = Math.max((bounds.maxLon - bounds.minLon) * 0.15, 0.001);
    const bMinLat = bounds.minLat - dLat;
    const bMaxLat = bounds.maxLat + dLat;
    const bMinLon = bounds.minLon - dLon;
    const bMaxLon = bounds.maxLon + dLon;

    for (let z = minZoom; z <= maxZoom; z++) {
      const xMin = lon2tile(bMinLon, z);
      const xMax = lon2tile(bMaxLon, z);
      const yMin = lat2tile(bMaxLat, z);
      const yMax = lat2tile(bMinLat, z);
      for (let x = xMin; x <= xMax; x++) {
        for (let y = yMin; y <= yMax; y++) {
          tiles.push({ z, x, y });
          if (tiles.length >= limit) return tiles;
        }
      }
    }
    return tiles;
  }

  global.FloraGeo = {
    latLonToUTM,
    haversineMeters,
    parsePerimeterFile,
    checkPointInPerimeter,
    calcDendrometry,
    buildProjectKML,
    buildProjectGeoJSON,
    getTilesForBounds
  };
})(typeof window !== 'undefined' ? window : globalThis);
