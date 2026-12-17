/**
 * FloraSIG Desktop — Controlador Principal (desktop/js/app.js)
 */
(function (global) {
  'use strict';

  const state = {
    project: null,
    trees: [],
    photosMap: {}, // { 'fotos/ARV_001.jpg': { bytes: Uint8Array, url: string, width, height, included: true } }
    filterStatus: 'all',
    searchQuery: '',
    map: null,
    baseLayers: {},
    activeBase: 'satellite',
    perimeterLayer: null,
    treeLayer: null
  };

  let toastTimer = null;
  function $(id) { return document.getElementById(id); }

  function showToast(msg, ms) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms || 3000);
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function sanitizeFilename(str) {
    return String(str || 'relatorio')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 50) || 'relatorio';
  }

  function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // ==================== IMPORTAÇÃO DO PACOTE ZIP ====================
  async function importZipFile(file) {
    try {
      showToast('Lendo pacote ZIP...');
      const zip = await FloraZip.readZip(file);
      const manifest = zip.json('projeto.json');
      if (!manifest || !manifest.project) {
        throw new Error('Arquivo projeto.json não encontrado dentro do pacote ZIP.');
      }

      // Revoga URLs antigos
      Object.values(state.photosMap).forEach((p) => { if (p.url) URL.revokeObjectURL(p.url); });
      state.photosMap = {};

      // Carrega imagens
      for (const name of zip.names) {
        if (name.startsWith('fotos/') && /\.(jpg|jpeg|png|webp)$/i.test(name)) {
          const bytes = zip.files[name];
          const mime = name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
          const blob = new Blob([bytes], { type: mime });
          const url = URL.createObjectURL(blob);
          const dims = await getImageDimensions(url);
          state.photosMap[name] = {
            name,
            bytes,
            mime,
            url,
            width: dims.width,
            height: dims.height,
            included: true
          };
        }
      }

      state.project = manifest.project;
      state.trees = (manifest.trees || []).map((t, idx) => normalizeTree(t, idx + 1));

      applyProjectToUI();
      showToast(`✅ Pacote importado: ${state.trees.length} indivíduos e ${Object.keys(state.photosMap).length} fotos!`);
    } catch (err) {
      showToast('❌ Erro ao ler ZIP: ' + err.message, 4500);
    }
  }

  function getImageDimensions(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth || 1200, height: img.naturalHeight || 900 });
      img.onerror = () => resolve({ width: 1200, height: 900 });
      img.src = url;
    });
  }

  function normalizeTree(t, fallbackSeq) {
    const caps = Array.isArray(t.capsCm) ? t.capsCm : [];
    const dendro = FloraGeo.calcDendrometry(caps);
    const utm = FloraGeo.latLonToUTM(Number(t.lat), Number(t.lon));
    const check = FloraGeo.checkPointInPerimeter(Number(t.lat), Number(t.lon), state.project ? state.project.perimeter : null);
    return Object.assign({}, t, {
      seq: t.seq || fallbackSeq,
      lat: Number(t.lat),
      lon: Number(t.lon),
      capsCm: caps,
      dendrometry: dendro,
      utm,
      perimeterStatus: check.status,
      distanceToBorderM: check.distanceToBorderM,
      photos: Array.isArray(t.photos) ? t.photos : []
    });
  }

  // ==================== PROJETO DE DEMONSTRAÇÃO ====================
  async function loadDemoProject() {
    showToast('Gerando projeto de demonstração com fotos carimbadas...');
    const demoKml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Área Verde Exemplo — Cuiabá/MT</name>
<Placemark><name>Perímetro Projeto Exemplo</name><Polygon><outerBoundaryIs><LinearRing><coordinates>
-56.07720,-15.56560,0 -56.07480,-15.56560,0 -56.07480,-15.56750,0 -56.07720,-15.56750,0 -56.07720,-15.56560,0
</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Document></kml>`;

    const perimeter = FloraGeo.parsePerimeterFile(demoKml, 'perimetro-exemplo.kml');
    state.project = {
      id: 'demo_proj',
      name: 'Levantamento Florístico — Área Verde Parque Exemplo',
      location: 'Cuiabá - MT',
      technician: 'Eng. Florestal Responsável — CREA-MT',
      datum: 'SIRGAS 2000 / WGS84',
      kmlFileName: 'perimetro-exemplo.kml',
      perimeter
    };

    Object.values(state.photosMap).forEach((p) => { if (p.url) URL.revokeObjectURL(p.url); });
    state.photosMap = {};

    const rawTrees = [
      { code: 'ARV-001', lat: -15.56610, lon: -56.07650, commonName: 'Ipê-amarelo', scientificName: 'Handroanthus chrysotrichus', family: 'Bignoniaceae', capsCm: [88], heightM: 9.5, health: 'Bom', notes: 'Copa bem formada, floração incipiente.' },
      { code: 'ARV-002', lat: -15.56635, lon: -56.07580, commonName: 'Oiti', scientificName: 'Moquilea tomentosa', family: 'Chrysobalanaceae', capsCm: [62, 48], heightM: 8.0, health: 'Regular', notes: 'Indivíduo bifurcado na base (2 fustes); galhos baixos sobre passeio.' },
      { code: 'ARV-003', lat: -15.56690, lon: -56.07610, commonName: 'Mangueira', scientificName: 'Mangifera indica', family: 'Anacardiaceae', capsCm: [145], heightM: 12.0, health: 'Conflito com rede elétrica / Calçada', notes: 'Ramos superiores próximos à rede de média tensão.' },
      { code: 'ARV-004', lat: -15.56670, lon: -56.07520, commonName: 'Ipê-roxo', scientificName: 'Handroanthus impetiginosus', family: 'Bignoniaceae', capsCm: [74, 51, 39], heightM: 10.5, health: 'Bom', notes: 'Três fustes vigorosos.' },
      { code: 'ARV-005', lat: -15.56795, lon: -56.07560, commonName: 'Flamboyant', scientificName: 'Delonix regia', family: 'Fabaceae', capsCm: [118], heightM: 9.0, health: 'Oca / Cavidade no tronco', notes: 'Coletada fora do limite sul do perímetro KML para conferência.' }
    ];

    state.trees = [];
    for (let i = 0; i < rawTrees.length; i++) {
      const t = normalizeTree(Object.assign({ id: 'demo_t_' + (i + 1), seq: i + 1, createdAt: new Date().toISOString() }, rawTrees[i]), i + 1);
      const photoPath = `fotos/${t.code}_foto1.jpg`;
      const demoImg = await createDemoStampedPhoto(t, state.project);
      state.photosMap[photoPath] = {
        name: photoPath,
        bytes: demoImg.bytes,
        mime: 'image/jpeg',
        url: demoImg.url,
        width: demoImg.width,
        height: demoImg.height,
        included: true
      };
      t.photos = [{ id: 'p_' + i, fileName: photoPath, width: demoImg.width, height: demoImg.height }];
      state.trees.push(t);
    }

    applyProjectToUI();
    showToast('✨ Projeto de demonstração carregado! Clique em "Gerar Relatório Word (.docx)" para testar.');
  }

  async function createDemoStampedPhoto(tree, project) {
    const w = 900, h = 620;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');

    // Céu e solo ilustrativos
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.68);
    sky.addColorStop(0, '#7dd3fc');
    sky.addColorStop(1, '#e0f2fe');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.68);

    ctx.fillStyle = '#4d7c0f';
    ctx.fillRect(0, h * 0.68, w, h * 0.32);

    // Árvore estilizada
    ctx.fillStyle = '#5c4033';
    ctx.fillRect(w * 0.46, h * 0.38, w * 0.08, h * 0.34);
    ctx.fillStyle = tree.perimeterStatus === 'outside' ? '#d97706' : '#15803d';
    ctx.beginPath(); ctx.arc(w * 0.50, h * 0.30, 125, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = tree.perimeterStatus === 'outside' ? '#f59e0b' : '#22c55e';
    ctx.beginPath(); ctx.arc(w * 0.43, h * 0.35, 85, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(w * 0.58, h * 0.36, 80, 0, Math.PI * 2); ctx.fill();

    // Carimbo igual ao do App Android
    const barH = 128;
    const barY = h - barH;
    ctx.fillStyle = 'rgba(10, 20, 15, 0.84)';
    ctx.fillRect(0, barY, w, barH);
    const inside = tree.perimeterStatus === 'inside';
    ctx.fillStyle = inside ? '#4ade80' : '#f87171';
    ctx.fillRect(0, barY, 10, barH);

    ctx.fillStyle = inside ? '#16a34a' : '#dc2626';
    ctx.fillRect(w - 245, barY + 14, 225, 32);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px Segoe UI, Arial';
    ctx.fillText(inside ? 'DENTRO DO PERÍMETRO' : 'FORA DO PERÍMETRO', w - 230, barY + 35);

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px Segoe UI, Arial';
    ctx.fillText(`${tree.code}  •  ${tree.commonName} (${tree.scientificName})`, 24, barY + 34);
    ctx.fillStyle = '#dcfce7';
    ctx.font = '16px Consolas, monospace';
    ctx.fillText(`UTM (${project.datum}): ${tree.utm.formatted}`, 24, barY + 66);
    ctx.fillText(`GEO: ${tree.lat.toFixed(6)}, ${tree.lon.toFixed(6)}   |   CAP: ${tree.capsCm.join('/')} cm   |   Alt: ${tree.heightM} m`, 24, barY + 95);

    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
    const buf = await blob.arrayBuffer();
    return { bytes: new Uint8Array(buf), url: URL.createObjectURL(blob), width: w, height: h };
  }

  // ==================== ATUALIZAÇÃO DA UI ====================
  function applyProjectToUI() {
    $('welcome-screen').style.display = 'none';
    $('project-workspace').style.display = 'block';

    $('rep-project').value = state.project.name || '';
    $('rep-location').value = state.project.location || '';
    $('rep-tech').value = state.project.technician || '';

    $('btn-export-docx').disabled = false;
    $('btn-export-csv').disabled = false;
    $('btn-export-kml').disabled = false;
    $('btn-export-geojson').disabled = false;

    updateTopHeader();
    renderKPIs();
    initOrUpdateMap(true);
    renderTreesTable();
    renderFloristicTables();
    renderGallery();
  }

  function updateTopHeader() {
    if (!state.project) return;
    $('top-project-name').textContent = state.project.name || 'Projeto sem nome';
    const perTxt = state.project.perimeter
      ? `Perímetro KML: ${state.project.perimeter.name} (${state.project.perimeter.areaHa.toFixed(2)} ha • ${Math.round(state.project.perimeter.perimeterM).toLocaleString('pt-BR')} m)`
      : 'Sem perímetro KML';
    $('top-project-meta').textContent = `${state.project.location || 'Local não informado'}  •  ${perTxt}`;
  }

  function renderKPIs() {
    const total = state.trees.length;
    const inside = state.trees.filter((t) => t.perimeterStatus === 'inside').length;
    const outside = state.trees.filter((t) => t.perimeterStatus === 'outside').length;
    const spSet = new Set(state.trees.map((t) => (t.scientificName || t.commonName || 'Indeterminada').trim().toLowerCase()));
    const totalBasal = state.trees.reduce((acc, t) => acc + (t.dendrometry ? t.dendrometry.totalBasalAreaM2 : 0), 0);
    const totalPhotos = Object.keys(state.photosMap).length;

    $('dkpi-total').textContent = total;
    $('dkpi-inside').textContent = inside;
    $('dkpi-outside').textContent = outside;
    $('dkpi-species').textContent = spSet.size;
    $('dkpi-basal').textContent = totalBasal.toFixed(3).replace('.', ',');
    $('dkpi-photos').textContent = totalPhotos;
    $('photo-count-badge').textContent = totalPhotos;
  }

  // ==================== MAPA DESKTOP ====================
  function initOrUpdateMap(fit) {
    if (typeof L === 'undefined') return;
    if (!state.map) {
      state.map = L.map('desktop-map', { zoomControl: true, attributionControl: false }).setView([-15.6, -56.1], 14);
      state.baseLayers.satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19 });
      state.baseLayers.osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 20, maxNativeZoom: 19 });
      state.baseLayers.satellite.addTo(state.map);
      state.perimeterLayer = L.layerGroup().addTo(state.map);
      state.treeLayer = L.layerGroup().addTo(state.map);
    }

    state.perimeterLayer.clearLayers();
    state.treeLayer.clearLayers();

    const boundsPts = [];
    if (state.project && state.project.perimeter && state.project.perimeter.polygons) {
      state.project.perimeter.polygons.forEach((poly) => {
        const rings = [poly.outer].concat(poly.holes || []);
        L.polygon(rings, {
          color: '#FACC15',
          weight: 3,
          fillColor: '#22C55E',
          fillOpacity: 0.14,
          dashArray: '8, 5'
        }).addTo(state.perimeterLayer);
        poly.outer.forEach((pt) => boundsPts.push(pt));
      });
    }

    state.trees.forEach((t) => {
      if (isNaN(t.lat) || isNaN(t.lon)) return;
      boundsPts.push([t.lat, t.lon]);
      const color = t.perimeterStatus === 'inside'
        ? '#16A34A'
        : (t.perimeterStatus === 'outside' ? '#DC2626' : '#2563EB');
      const icon = L.divIcon({
        className: 'desk-pin-wrap',
        html: `<div class="tree-pin-desk" style="background:${color}">${t.seq}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });
      const stTxt = t.perimeterStatus === 'inside' ? 'DENTRO' : (t.perimeterStatus === 'outside' ? 'FORA' : 'SEM KML');
      L.marker([t.lat, t.lon], { icon })
        .bindPopup(`<strong>${escapeHtml(t.code)} — ${escapeHtml(t.commonName)}</strong><br/><em>${escapeHtml(t.scientificName)}</em><br/>CAP: ${t.capsCm.join(' / ')} cm | Alt: ${t.heightM ?? '-'} m<br/>Status: <strong>${stTxt}</strong>`)
        .addTo(state.treeLayer);
    });

    setTimeout(() => {
      state.map.invalidateSize();
      if (fit && boundsPts.length > 0) {
        state.map.fitBounds(L.latLngBounds(boundsPts), { padding: [30, 30], maxZoom: 18 });
      }
    }, 100);
  }

  // ==================== TABELA DE INDIVÍDUOS ====================
  function getFilteredTrees(scope) {
    const sc = scope || state.filterStatus;
    const q = FloraSpecies.normalizeText(state.searchQuery);
    return state.trees.filter((t) => {
      if (sc !== 'all' && t.perimeterStatus !== sc) return false;
      if (q) {
        const hay = FloraSpecies.normalizeText(`${t.code} ${t.commonName} ${t.scientificName} ${t.health} ${t.notes}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderTreesTable() {
    const list = getFilteredTrees();
    const tbody = $('desk-trees-tbody');
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;color:var(--muted);padding:24px;">Nenhum indivíduo encontrado.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map((t) => {
      const badge = t.perimeterStatus === 'inside'
        ? '<span class="badge badge-inside">DENTRO</span>'
        : (t.perimeterStatus === 'outside'
          ? '<span class="badge badge-outside">FORA</span>'
          : '<span class="badge badge-neutral">SEM KML</span>');
      const d = t.dendrometry;
      const utm = t.utm;
      const pCount = (t.photos || []).filter((p) => state.photosMap[p.fileName]).length;
      return `
        <tr>
          <td><strong>${escapeHtml(t.code)}</strong></td>
          <td>${escapeHtml(t.commonName)}</td>
          <td><em>${escapeHtml(t.scientificName || '-')}</em></td>
          <td>${t.capsCm.join(' / ')} <span style="color:var(--muted);font-size:11px;">(${d.stemCount}f)</span></td>
          <td>${d.capEqCm.toFixed(1)} / <strong>${d.dapEqCm.toFixed(1)}</strong> cm</td>
          <td>${t.heightM != null ? t.heightM.toFixed(1) : '-'}</td>
          <td>${escapeHtml(t.health || '-')}</td>
          <td style="font-family:Consolas,monospace;font-size:11.5px;white-space:nowrap;">${utm ? `${utm.zoneShort}<br/>E ${utm.easting.toFixed(1)}<br/>N ${utm.northing.toFixed(1)}` : '-'}</td>
          <td>${badge}${t.distanceToBorderM != null ? `<div style="font-size:11px;color:var(--muted);margin-top:2px;">${t.distanceToBorderM} m</div>` : ''}</td>
          <td style="text-align:center;">${pCount}</td>
          <td style="white-space:nowrap;">
            <button class="btn btn-outline btn-sm" onclick="FloraDesktop.editTree('${t.id}')">✏️</button>
            <button class="btn btn-danger btn-sm" onclick="FloraDesktop.deleteTree('${t.id}')">🗑️</button>
          </td>
        </tr>
      `;
    }).join('');
  }

  // ==================== RESUMO FLORÍSTICO ====================
  function computeFloristicSummary(trees) {
    const spMap = {};
    const healthMap = {};
    const total = trees.length || 1;

    trees.forEach((t) => {
      const key = `${(t.commonName || 'Indeterminada').trim()}|${(t.scientificName || '').trim()}`;
      if (!spMap[key]) {
        spMap[key] = {
          commonName: t.commonName || 'Indeterminada',
          scientificName: t.scientificName || '',
          family: t.family || '',
          count: 0,
          sumDap: 0,
          sumHeight: 0,
          heightCount: 0,
          totalBasalAreaM2: 0
        };
      }
      const sp = spMap[key];
      sp.count++;
      sp.sumDap += (t.dendrometry ? t.dendrometry.dapEqCm : 0);
      sp.totalBasalAreaM2 += (t.dendrometry ? t.dendrometry.totalBasalAreaM2 : 0);
      if (t.heightM != null && !isNaN(t.heightM)) {
        sp.sumHeight += t.heightM;
        sp.heightCount++;
      }

      const hKey = t.health || 'Não informado';
      healthMap[hKey] = (healthMap[hKey] || 0) + 1;
    });

    const speciesRows = Object.values(spMap)
      .sort((a, b) => b.count - a.count || a.commonName.localeCompare(b.commonName))
      .map((s) => ({
        commonName: s.commonName,
        scientificName: s.scientificName,
        family: s.family,
        count: s.count,
        freqPct: (s.count / total) * 100,
        avgDapCm: s.sumDap / s.count,
        avgHeightM: s.heightCount ? (s.sumHeight / s.heightCount) : null,
        totalBasalAreaM2: s.totalBasalAreaM2
      }));

    const healthRows = Object.entries(healthMap)
      .sort((a, b) => b[1] - a[1])
      .map(([label, count]) => ({ label, count, pct: (count / total) * 100 }));

    return { speciesRows, healthRows };
  }

  function renderFloristicTables() {
    const { speciesRows, healthRows } = computeFloristicSummary(state.trees);
    $('floristic-species-tbody').innerHTML = speciesRows.map((s, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(s.commonName)}</strong></td>
        <td><em>${escapeHtml(s.scientificName || '-')}</em></td>
        <td>${escapeHtml(s.family || '-')}</td>
        <td><strong>${s.count}</strong></td>
        <td>${s.freqPct.toFixed(1)}%</td>
        <td>${s.avgDapCm.toFixed(1)}</td>
        <td>${s.avgHeightM != null ? s.avgHeightM.toFixed(1) : '-'}</td>
        <td>${s.totalBasalAreaM2.toFixed(4)}</td>
      </tr>
    `).join('');

    $('floristic-health-tbody').innerHTML = healthRows.map((h) => `
      <tr>
        <td>${escapeHtml(h.label)}</td>
        <td><strong>${h.count}</strong></td>
        <td>${h.pct.toFixed(1)}%</td>
      </tr>
    `).join('');
  }

  // ==================== GALERIA FOTOGRÁFICA ====================
  function renderGallery() {
    const grid = $('desk-gallery-grid');
    const items = [];
    state.trees.forEach((t) => {
      (t.photos || []).forEach((p, idx) => {
        const entry = state.photosMap[p.fileName];
        if (entry) {
          items.push({ tree: t, photoRef: p, entry, idx: idx + 1 });
        }
      });
    });

    if (items.length === 0) {
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:var(--muted);padding:24px;">Nenhuma foto encontrada neste pacote.</div>';
      return;
    }

    grid.innerHTML = items.map((it) => `
      <div class="gallery-card">
        <img src="${it.entry.url}" alt="${escapeHtml(it.tree.code)}" />
        <div class="gallery-card-body">
          <label style="display:flex;align-items:center;gap:6px;font-weight:700;cursor:pointer;margin-bottom:4px;">
            <input type="checkbox" ${it.entry.included ? 'checked' : ''} onchange="FloraDesktop.togglePhoto('${escapeHtml(it.photoRef.fileName)}', this.checked)" />
            <span>${escapeHtml(it.tree.code)} — Foto ${it.idx}</span>
          </label>
          <div style="color:var(--muted);font-size:12px;">
            ${escapeHtml(it.tree.commonName)} ${it.tree.scientificName ? `(<em>${escapeHtml(it.tree.scientificName)}</em>)` : ''}<br/>
            CAP: ${it.tree.capsCm.join('/')} cm • ${it.tree.perimeterStatus === 'inside' ? 'DENTRO' : (it.tree.perimeterStatus === 'outside' ? 'FORA' : 'SEM KML')}
          </div>
        </div>
      </div>
    `).join('');
  }

  // ==================== EXPORTAÇÕES ====================
  async function handleExportDocx() {
    if (!state.project) return;
    const scope = $('rep-scope').value;
    const trees = state.trees.filter((t) => scope === 'all' || t.perimeterStatus === scope);
    if (trees.length === 0) {
      showToast('Não há indivíduos no filtro selecionado para o relatório.');
      return;
    }

    const btn = $('btn-export-docx');
    btn.disabled = true;
    btn.textContent = '⏳ Gerando Relatório Word (.docx)...';

    try {
      const reportMeta = {
        title: $('rep-title').value.trim() || 'RELATÓRIO TÉCNICO DE LEVANTAMENTO FLORÍSTICO',
        projectName: $('rep-project').value.trim() || state.project.name,
        location: $('rep-location').value.trim() || state.project.location || '',
        technician: $('rep-tech').value.trim() || state.project.technician || '',
        client: $('rep-client').value.trim() || '',
        scopeLabel: scope === 'inside' ? 'Somente indivíduos DENTRO do perímetro KML'
          : (scope === 'outside' ? 'Somente indivíduos FORA do perímetro KML' : 'Todos os indivíduos coletados')
      };

      let mapPngBytes = null;
      if ($('rep-inc-map').checked && typeof FloraMapSnapshot !== 'undefined') {
        showToast('Renderizando mapa cartográfico de alta resolução...');
        mapPngBytes = await FloraMapSnapshot.renderMapPng(state.project, trees);
      }

      const selectedPhotos = [];
      if ($('rep-inc-photos').checked) {
        trees.forEach((t) => {
          (t.photos || []).forEach((p, idx) => {
            const entry = state.photosMap[p.fileName];
            if (entry && entry.included) {
              selectedPhotos.push({
                tree: t,
                photoIndex: idx + 1,
                bytes: entry.bytes,
                mime: entry.mime,
                width: entry.width,
                height: entry.height
              });
            }
          });
        });
      }

      showToast('Montando documento Word (.docx)...');
      const summary = computeFloristicSummary(trees);
      const docxBlob = await FloraDocxBuilder.buildReportDocx({
        meta: reportMeta,
        project: state.project,
        trees,
        summary,
        mapPngBytes,
        photos: selectedPhotos
      });

      const dateTag = new Date().toISOString().slice(0, 10);
      const fileName = `Relatorio_Floristico_${sanitizeFilename(reportMeta.projectName)}_${dateTag}.docx`;
      downloadBlob(docxBlob, fileName);
      showToast(`📄 Relatório Word gerado: ${fileName}`, 4000);
    } catch (err) {
      console.error(err);
      showToast('❌ Erro ao gerar Word: ' + err.message, 5000);
    } finally {
      btn.disabled = false;
      btn.textContent = '📄 Gerar Relatório Word (.docx)';
    }
  }

  function handleExportCsv() {
    if (!state.project) return;
    const header = [
      'Codigo', 'Nome_Popular', 'Nome_Cientifico', 'Familia',
      'Qtd_Fustes', 'CAPs_cm', 'CAP_Eq_cm', 'DAP_Eq_cm', 'Area_Basal_m2',
      'Altura_m', 'Fitossanidade', 'Status_Perimetro', 'Dist_Borda_m',
      'UTM_Zona', 'UTM_E', 'UTM_N', 'Latitude', 'Longitude', 'Observacoes'
    ];
    const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const rows = [header.join(';')];
    state.trees.forEach((t) => {
      const d = t.dendrometry;
      const utm = t.utm;
      const st = t.perimeterStatus === 'inside' ? 'DENTRO' : (t.perimeterStatus === 'outside' ? 'FORA' : 'SEM_PERIMETRO');
      rows.push([
        t.code, t.commonName, t.scientificName, t.family,
        d.stemCount, t.capsCm.join(' / '), d.capEqCm, d.dapEqCm, d.totalBasalAreaM2,
        t.heightM, t.health, st, t.distanceToBorderM,
        utm ? utm.zoneShort : '', utm ? utm.easting : '', utm ? utm.northing : '',
        t.lat, t.lon, t.notes
      ].map(esc).join(';'));
    });
    const blob = new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    downloadBlob(blob, `Planilha_${sanitizeFilename(state.project.name)}.csv`);
    showToast('📊 Planilha CSV (Excel) exportada!');
  }

  function handleExportKml() {
    if (!state.project) return;
    const kml = FloraGeo.buildProjectKML(state.project, state.trees);
    downloadBlob(new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' }), `SIG_${sanitizeFilename(state.project.name)}.kml`);
    showToast('🌍 Arquivo KML exportado!');
  }

  function handleExportGeoJson() {
    if (!state.project) return;
    const gj = FloraGeo.buildProjectGeoJSON(state.project, state.trees);
    downloadBlob(new Blob([gj], { type: 'application/geo+json' }), `SIG_${sanitizeFilename(state.project.name)}.geojson`);
    showToast('🗺️ Arquivo GeoJSON (QGIS) exportado!');
  }

  // ==================== EDIÇÃO ====================
  function openEditModal(treeId) {
    const t = state.trees.find((x) => x.id === treeId);
    if (!t) return;
    $('et-id').value = t.id;
    $('et-code').value = t.code || '';
    $('et-height').value = t.heightM != null ? t.heightM : '';
    $('et-common').value = t.commonName || '';
    $('et-scientific').value = t.scientificName || '';
    $('et-family').value = t.family || '';
    $('et-caps').value = (t.capsCm || []).join(', ');
    $('et-health').value = t.health || FloraSpecies.HEALTH_OPTIONS[0];
    $('et-lat').value = t.lat;
    $('et-lon').value = t.lon;
    $('et-notes').value = t.notes || '';
    $('modal-edit-tree').classList.add('open');
  }

  function bindEvents() {
    // Health select no modal
    $('et-health').innerHTML = FloraSpecies.HEALTH_OPTIONS.map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join('');

    // Dropzone ZIP
    const dz = $('zip-dropzone');
    const fileInput = $('input-zip-file');
    dz.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
      if (e.target.files[0]) importZipFile(e.target.files[0]);
      e.target.value = '';
    });
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault();
      dz.classList.remove('dragover');
      if (e.dataTransfer.files[0]) importZipFile(e.dataTransfer.files[0]);
    });

    $('btn-load-demo').addEventListener('click', loadDemoProject);
    $('btn-load-demo-2').addEventListener('click', loadDemoProject);

    // Abas
    document.querySelectorAll('.tab-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-pill').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.view-pane').forEach((v) => v.classList.remove('active'));
        btn.classList.add('active');
        $('view-' + btn.dataset.view).classList.add('active');
        if (btn.dataset.view === 'map-table' && state.map) {
          setTimeout(() => state.map.invalidateSize(), 80);
        }
      });
    });

    // Mapa controles
    $('btn-desk-layer').addEventListener('click', () => {
      if (!state.map) return;
      const next = state.activeBase === 'satellite' ? 'osm' : 'satellite';
      state.map.removeLayer(state.baseLayers[state.activeBase]);
      state.baseLayers[next].addTo(state.map);
      state.activeBase = next;
    });
    $('btn-desk-fit').addEventListener('click', () => initOrUpdateMap(true));

    // Filtros tabela
    $('desk-filter-status').addEventListener('change', (e) => { state.filterStatus = e.target.value; renderTreesTable(); });
    $('desk-search').addEventListener('input', (e) => { state.searchQuery = e.target.value; renderTreesTable(); });

    // Galeria
    $('btn-photos-all').addEventListener('click', () => {
      Object.values(state.photosMap).forEach((p) => { p.included = true; });
      renderGallery();
    });
    $('btn-photos-none').addEventListener('click', () => {
      Object.values(state.photosMap).forEach((p) => { p.included = false; });
      renderGallery();
    });

    // Trocar KML no Desktop
    $('input-desk-kml').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f || !state.project) return;
      try {
        const text = await f.text();
        state.project.perimeter = FloraGeo.parsePerimeterFile(text, f.name);
        state.project.kmlFileName = f.name;
        state.trees = state.trees.map((t, i) => normalizeTree(t, i + 1));
        updateTopHeader();
        renderKPIs();
        initOrUpdateMap(true);
        renderTreesTable();
        renderGallery();
        showToast('✅ Novo perímetro KML aplicado e árvores revalidadas!');
      } catch (err) {
        showToast('❌ Erro no KML: ' + err.message, 4000);
      }
    });

    // Modal Edição
    $('btn-close-edit-modal').addEventListener('click', () => $('modal-edit-tree').classList.remove('open'));
    $('edit-tree-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = $('et-id').value;
      const idx = state.trees.findIndex((x) => x.id === id);
      if (idx === -1) return;
      const caps = $('et-caps').value
        .split(/[,;/]+/)
        .map((s) => parseFloat(s.trim().replace(',', '.')))
        .filter((v) => !isNaN(v) && v > 0);
      if (caps.length === 0) { showToast('Informe ao menos um CAP válido.'); return; }

      const hVal = $('et-height').value.trim();
      const updated = Object.assign({}, state.trees[idx], {
        code: $('et-code').value.trim(),
        commonName: $('et-common').value.trim(),
        scientificName: $('et-scientific').value.trim(),
        family: $('et-family').value.trim(),
        capsCm: caps,
        heightM: hVal !== '' ? parseFloat(hVal) : null,
        health: $('et-health').value,
        lat: parseFloat($('et-lat').value),
        lon: parseFloat($('et-lon').value),
        notes: $('et-notes').value.trim()
      });
      state.trees[idx] = normalizeTree(updated, idx + 1);
      $('modal-edit-tree').classList.remove('open');
      renderKPIs();
      initOrUpdateMap(false);
      renderTreesTable();
      renderFloristicTables();
      renderGallery();
      showToast('Registro atualizado!');
    });

    // Exportações
    $('btn-export-docx').addEventListener('click', handleExportDocx);
    $('btn-export-csv').addEventListener('click', handleExportCsv);
    $('btn-export-kml').addEventListener('click', handleExportKml);
    $('btn-export-geojson').addEventListener('click', handleExportGeoJson);
  }

  global.FloraDesktop = {
    editTree: openEditModal,
    deleteTree(id) {
      if (!confirm('Remover este indivíduo do relatório atual?')) return;
      state.trees = state.trees.filter((t) => t.id !== id);
      renderKPIs();
      initOrUpdateMap(false);
      renderTreesTable();
      renderFloristicTables();
      renderGallery();
      showToast('Indivíduo removido.');
    },
    togglePhoto(fileName, checked) {
      if (state.photosMap[fileName]) state.photosMap[fileName].included = !!checked;
    }
  };

  document.addEventListener('DOMContentLoaded', bindEvents);
})(window);
