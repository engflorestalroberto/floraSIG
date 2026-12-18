/**
 * FloraSIG Mobile — Controlador Principal (app.js)
 */
(function (global) {
  'use strict';

  const state = {
    projects: [],
    activeProject: null,
    trees: [],
    customSpecies: [],
    gps: { lat: null, lon: null, accuracy: null, watchId: null, error: null },
    formCoords: { lat: null, lon: null, accuracy: null, source: null },
    pendingPhotos: [], // [{ id?, fileName, blob, previewUrl, savedId? }]
    deletedPhotoIds: [],
    listFilter: 'all',
    listQuery: '',
    modalKmlRaw: null,
    modalKmlName: null,
    modalPerimeter: null
  };

  let mapCtrl = null;
  let toastTimer = null;

  function $(id) { return document.getElementById(id); }

  function showToast(msg, ms) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2800);
  }

  function sanitizeFilename(str) {
    return String(str || 'projeto')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'projeto';
  }

  function formatTreeCode(seq) {
    return 'ARV-' + String(seq || 1).padStart(3, '0');
  }

  // ==================== SERVICE WORKER ====================
  function registerSW() {
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  // ==================== GPS ====================
  function startGPS() {
    if (!('geolocation' in navigator)) {
      state.gps.error = 'GPS não suportado';
      updateGpsHeader();
      return;
    }
    if (state.gps.watchId != null) {
      navigator.geolocation.clearWatch(state.gps.watchId);
    }

    const onPos = (pos) => {
      state.gps.lat = pos.coords.latitude;
      state.gps.lon = pos.coords.longitude;
      state.gps.accuracy = pos.coords.accuracy;
      state.gps.error = null;
      updateGpsHeader();
      updateLiveMapGps(false);
    };

    const onErr = (err) => {
      state.gps.error = err.code === 1 ? 'Sem permissão GPS' : 'Sinal GPS fraco';
      updateGpsHeader();
    };

    state.gps.watchId = navigator.geolocation.watchPosition(onPos, onErr, {
      enableHighAccuracy: true,
      maximumAge: 3000,
      timeout: 15000
    });
  }

  function requestSingleGPS() {
    return new Promise((resolve, reject) => {
      if (!('geolocation' in navigator)) {
        return reject(new Error('GPS indisponível neste dispositivo.'));
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          state.gps.lat = pos.coords.latitude;
          state.gps.lon = pos.coords.longitude;
          state.gps.accuracy = pos.coords.accuracy;
          state.gps.error = null;
          updateGpsHeader();
          updateLiveMapGps(true);
          resolve(state.gps);
        },
        (err) => {
          state.gps.error = err.message;
          updateGpsHeader();
          reject(err);
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    });
  }

  function updateGpsHeader() {
    const pill = $('btn-gps-header');
    const txt = $('gps-header-text');
    pill.classList.remove('active', 'error');
    if (state.gps.lat != null) {
      pill.classList.add('active');
      txt.textContent = `GPS ±${Math.round(state.gps.accuracy || 0)}m`;
    } else if (state.gps.error) {
      pill.classList.add('error');
      txt.textContent = 'GPS Off';
    } else {
      txt.textContent = 'GPS ...';
    }
  }

  function updateLiveMapGps(center) {
    if (state.gps.lat == null) return;
    if (mapCtrl) {
      mapCtrl.updateGPS(state.gps.lat, state.gps.lon, state.gps.accuracy, center);
    }
    const check = FloraGeo.checkPointInPerimeter(
      state.gps.lat,
      state.gps.lon,
      state.activeProject ? state.activeProject.perimeter : null
    );
    const utm = FloraGeo.latLonToUTM(state.gps.lat, state.gps.lon);
    const txt = $('map-status-text');
    const pill = $('map-status-pill');

    if (check.status === 'inside') {
      txt.textContent = `Você está DENTRO (${check.distanceToBorderM} m da borda) • ${utm ? utm.zoneShort + ' E ' + Math.round(utm.easting) + ' N ' + Math.round(utm.northing) : ''}`;
      pill.className = 'pill pill-inside';
      pill.textContent = 'DENTRO';
    } else if (check.status === 'outside') {
      txt.textContent = `Você está FORA (${check.distanceToBorderM} m da borda) • ${utm ? utm.zoneShort + ' E ' + Math.round(utm.easting) + ' N ' + Math.round(utm.northing) : ''}`;
      pill.className = 'pill pill-outside';
      pill.textContent = 'FORA';
    } else {
      txt.textContent = utm ? `UTM ${utm.zoneShort} E ${utm.easting.toFixed(1)} | N ${utm.northing.toFixed(1)}` : 'GPS ativo (sem KML)';
      pill.className = 'pill pill-neutral';
      pill.textContent = 'SEM KML';
    }
  }

  // ==================== NAVEGAÇÃO ====================
  function switchTab(tabName) {
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
    const panel = $('tab-' + tabName);
    const btn = document.querySelector(`.nav-btn[data-tab="${tabName}"]`);
    if (panel) panel.classList.add('active');
    if (btn) btn.classList.add('active');

    if (tabName === 'map') {
      if (!mapCtrl) {
        mapCtrl = new FloraMapController('field-map', {
          onPointPicked: (lat, lon) => {
            mapCtrl.setPickMode(false);
            $('map-pick-banner').style.display = 'none';
            $('btn-map-pick').classList.remove('active');
            setFormCoordinates(lat, lon, null, 'mapa');
            switchTab('collect');
            showToast('Coordenada marcada pelo mapa!');
          },
          onTreeSelect: (tree) => openTreeForEdit(tree)
        });
      }
      mapCtrl.init();
      refreshMapView(false);
    } else if (tabName === 'collect') {
      updateCollectAvailability();
    } else if (tabName === 'list') {
      renderTreesList();
    } else if (tabName === 'export') {
      renderExportSummary();
    }
  }

  function refreshMapView(fitPerimeter) {
    if (!mapCtrl || !mapCtrl.initialized) return;
    mapCtrl.invalidate();
    if (state.activeProject) {
      mapCtrl.renderPerimeter(state.activeProject.perimeter, fitPerimeter);
      mapCtrl.renderTrees(state.trees);
    } else {
      mapCtrl.renderPerimeter(null, false);
      mapCtrl.renderTrees([]);
    }
    if (state.gps.lat != null) updateLiveMapGps(false);
  }

  // ==================== PROJETOS ====================
  async function loadProjects() {
    state.projects = await FloraDB.listProjects();
    state.customSpecies = await FloraDB.listCustomSpecies();

    const savedActiveId = localStorage.getItem('flora_active_project');
    let active = state.projects.find((p) => p.id === savedActiveId) || state.projects[0] || null;
    await selectProject(active ? active.id : null);
    renderProjectsList();
  }

  async function selectProject(projectId) {
    state.activeProject = state.projects.find((p) => p.id === projectId) || null;
    if (state.activeProject) {
      localStorage.setItem('flora_active_project', state.activeProject.id);
      state.trees = await FloraDB.listTrees(state.activeProject.id);
      $('active-project-label').textContent = state.activeProject.name;
    } else {
      localStorage.removeItem('flora_active_project');
      state.trees = [];
      $('active-project-label').textContent = 'Nenhum projeto ativo';
    }
    resetTreeForm();
    renderProjectsList();
    renderTreesList();
    renderExportSummary();
    refreshMapView(true);
  }

  function renderProjectsList() {
    const container = $('projects-list');
    if (state.projects.length === 0) {
      container.innerHTML = `
        <div class="card empty-state">
          <p style="font-size:15px;font-weight:700;color:var(--text);">Nenhum projeto cadastrado</p>
          <p style="font-size:13px;">Toque em <strong>+ Novo Projeto</strong> para criar seu primeiro levantamento e importar o perímetro KML.</p>
        </div>`;
      return;
    }

    container.innerHTML = state.projects.map((p) => {
      const isSelected = state.activeProject && state.activeProject.id === p.id;
      const hasKml = !!(p.perimeter && p.perimeter.polygons && p.perimeter.polygons.length);
      const areaTxt = hasKml
        ? `Perímetro KML: ${p.perimeter.areaHa.toFixed(2)} ha (${Math.round(p.perimeter.areaM2).toLocaleString('pt-BR')} m²)`
        : 'Sem perímetro KML anexado';
      return `
        <div class="project-card ${isSelected ? 'selected' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <strong style="font-size:15px;">${escapeHtml(p.name)}</strong>
            ${isSelected ? '<span class="pill pill-inside">ATIVO</span>' : ''}
          </div>
          <div class="project-meta">
            ${p.location ? '📍 ' + escapeHtml(p.location) + '<br/>' : ''}
            ${p.technician ? '👤 ' + escapeHtml(p.technician) + '<br/>' : ''}
            🗺️ ${areaTxt}
          </div>
          <div class="btn-row">
            <button class="btn ${isSelected ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="FloraApp.activateProject('${p.id}')">
              ${isSelected ? 'Abrir Mapa' : 'Selecionar'}
            </button>
            <button class="btn btn-secondary btn-sm" onclick="FloraApp.editProject('${p.id}')">Editar</button>
            <button class="btn btn-danger btn-sm" style="flex:0;" onclick="FloraApp.deleteProject('${p.id}')">🗑️</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function openProjectModal(project) {
    state.modalKmlRaw = project ? project.kmlRaw || null : null;
    state.modalKmlName = project ? project.kmlFileName || null : null;
    state.modalPerimeter = project ? project.perimeter || null : null;

    $('modal-project-title').textContent = project ? 'Editar Projeto' : 'Novo Projeto de Levantamento';
    $('proj-id').value = project ? project.id : '';
    $('proj-name').value = project ? project.name : '';
    $('proj-location').value = project ? (project.location || '') : '';
    $('proj-tech').value = project ? (project.technician || '') : '';
    $('proj-kml').value = '';
    $('proj-kml-info').textContent = state.modalPerimeter
      ? `✅ Perímetro carregado: ${state.modalPerimeter.name} (${state.modalPerimeter.areaHa.toFixed(2)} ha)`
      : '';
    $('modal-project').classList.add('open');
  }

  async function handleKmlFileInput(file) {
    const text = await file.text();
    const perimeter = FloraGeo.parsePerimeterFile(text, file.name);
    return { raw: text, name: file.name, perimeter };
  }

  async function recalculateTreesPerimeter(project) {
    const trees = await FloraDB.listTrees(project.id);
    for (const t of trees) {
      const check = FloraGeo.checkPointInPerimeter(t.lat, t.lon, project.perimeter);
      t.perimeterStatus = check.status;
      t.distanceToBorderM = check.distanceToBorderM;
      await FloraDB.saveTree(t);
    }
  }

  // ==================== FORMULÁRIO DE COLETA ====================
  function initHealthOptions() {
    const sel = $('input-health');
    sel.innerHTML = FloraSpecies.HEALTH_OPTIONS
      .map((opt) => `<option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`)
      .join('');
  }

  function updateCollectAvailability() {
    const hasProj = !!state.activeProject;
    $('collect-no-project').style.display = hasProj ? 'none' : 'block';
    $('tree-form').style.display = hasProj ? 'block' : 'none';
  }

  function renderStemInputs(values) {
    const container = $('stems-container');
    const arr = (values && values.length) ? values : [''];
    container.innerHTML = '';
    arr.forEach((val, idx) => addStemRow(val, idx));
    recalcFormDendrometry();
  }

  function addStemRow(initialVal, forceIdx) {
    const container = $('stems-container');
    const idx = forceIdx != null ? forceIdx : container.children.length;
    const row = document.createElement('div');
    row.className = 'stem-row';
    row.innerHTML = `
      <span class="stem-label">Fuste ${idx + 1}</span>
      <input type="number" step="0.1" min="0" class="stem-cap-input" placeholder="CAP (cm)" value="${initialVal !== '' && initialVal != null ? initialVal : ''}" />
      <span class="stem-dap">DAP --</span>
      <button type="button" class="btn btn-secondary btn-sm btn-remove-stem" style="min-height:38px;padding:0 10px;" title="Remover fuste">×</button>
    `;
    const input = row.querySelector('.stem-cap-input');
    input.addEventListener('input', recalcFormDendrometry);
    row.querySelector('.btn-remove-stem').addEventListener('click', () => {
      if (container.children.length <= 1) {
        input.value = '';
      } else {
        row.remove();
        Array.from(container.children).forEach((el, i) => {
          el.querySelector('.stem-label').textContent = `Fuste ${i + 1}`;
        });
      }
      recalcFormDendrometry();
    });
    container.appendChild(row);
  }

  function getFormCaps() {
    return Array.from(document.querySelectorAll('.stem-cap-input'))
      .map((el) => parseFloat(String(el.value).replace(',', '.')))
      .filter((v) => !isNaN(v) && v > 0);
  }

  function recalcFormDendrometry() {
    const rows = Array.from(document.querySelectorAll('.stem-row'));
    const caps = [];
    rows.forEach((row) => {
      const val = parseFloat(String(row.querySelector('.stem-cap-input').value).replace(',', '.'));
      const dapEl = row.querySelector('.stem-dap');
      if (!isNaN(val) && val > 0) {
        caps.push(val);
        dapEl.textContent = `DAP ${(val / Math.PI).toFixed(1)} cm`;
      } else {
        dapEl.textContent = 'DAP --';
      }
    });
    const d = FloraGeo.calcDendrometry(caps);
    $('summary-cap-eq').textContent = d.capEqCm.toFixed(1).replace('.', ',') + ' cm';
    $('summary-dap-eq').textContent = d.dapEqCm.toFixed(1).replace('.', ',') + ' cm';
    $('summary-basal').textContent = d.totalBasalAreaM2.toFixed(4).replace('.', ',') + ' m²';
    return d;
  }

  function setFormCoordinates(lat, lon, accuracy, source) {
    state.formCoords = { lat, lon, accuracy: accuracy || null, source: source || 'gps' };
    $('input-lat').value = lat != null ? Number(lat).toFixed(6) : '';
    $('input-lon').value = lon != null ? Number(lon).toFixed(6) : '';
    renderFormCoordinateBox();
  }

  function renderFormCoordinateBox() {
    const { lat, lon, accuracy, source } = state.formCoords;
    const banner = $('form-perimeter-status');
    const box = $('form-coord-box');

    if (lat == null || lon == null || isNaN(lat) || isNaN(lon)) {
      banner.className = 'status-banner status-neutral';
      banner.innerHTML = '<span>Nenhuma coordenada capturada</span>';
      box.innerHTML = 'UTM: --<br/>GEO: --';
      return;
    }

    const utm = FloraGeo.latLonToUTM(lat, lon);
    const check = FloraGeo.checkPointInPerimeter(lat, lon, state.activeProject ? state.activeProject.perimeter : null);

    if (check.status === 'inside') {
      banner.className = 'status-banner status-inside';
      banner.innerHTML = `<span>✅ DENTRO DO PERÍMETRO DO PROJETO</span><span>${check.distanceToBorderM} m da borda</span>`;
    } else if (check.status === 'outside') {
      banner.className = 'status-banner status-outside';
      banner.innerHTML = `<span>⚠️ FORA DO PERÍMETRO DO PROJETO</span><span>${check.distanceToBorderM} m fora</span>`;
    } else {
      banner.className = 'status-banner status-neutral';
      banner.innerHTML = '<span>ℹ️ Projeto sem KML de perímetro</span>';
    }

    const srcLabel = source === 'mapa' ? 'Mapa' : (source === 'manual' ? 'Manual' : 'GPS');
    box.innerHTML = `
      <strong>UTM (${utm.zoneShort}):</strong> E ${utm.easting.toFixed(2)} m &nbsp;|&nbsp; N ${utm.northing.toFixed(2)} m<br/>
      <strong>GEO:</strong> ${lat.toFixed(6)}, ${lon.toFixed(6)} &nbsp;•&nbsp; Origem: ${srcLabel}${accuracy ? ' (±' + Math.round(accuracy) + 'm)' : ''}
    `;
  }

  function resetTreeForm() {
    updateCollectAvailability();
    if (!state.activeProject) return;

    $('tree-id').value = '';
    const nextCode = formatTreeCode(state.activeProject.nextTreeSeq || (state.trees.length + 1));
    $('form-mode-title').textContent = 'Nova Árvore';
    $('form-code-badge').textContent = nextCode;
    $('input-code').value = nextCode;
    $('input-height').value = '';
    $('input-common').value = '';
    $('input-scientific').value = '';
    $('input-family').value = '';
    $('input-health').selectedIndex = 0;
    $('input-notes').value = '';
    renderStemInputs(['']);

    // Limpa previews antigos
    state.pendingPhotos.forEach((p) => { if (p.revokeUrl) URL.revokeObjectURL(p.previewUrl); });
    state.pendingPhotos = [];
    state.deletedPhotoIds = [];
    renderFormPhotos();

    // Se GPS já tem posição, pré-preenche
    if (state.gps.lat != null) {
      setFormCoordinates(state.gps.lat, state.gps.lon, state.gps.accuracy, 'gps');
    } else {
      setFormCoordinates(null, null, null, null);
    }
  }

  async function openTreeForEdit(tree) {
    switchTab('collect');
    $('tree-id').value = tree.id;
    $('form-mode-title').textContent = 'Editando Árvore';
    $('form-code-badge').textContent = tree.code || 'ARV';
    $('input-code').value = tree.code || '';
    $('input-height').value = tree.heightM != null ? tree.heightM : '';
    $('input-common').value = tree.commonName || '';
    $('input-scientific').value = tree.scientificName || '';
    $('input-family').value = tree.family || '';
    $('input-health').value = tree.health || FloraSpecies.HEALTH_OPTIONS[0];
    $('input-notes').value = tree.notes || '';
    renderStemInputs(tree.capsCm && tree.capsCm.length ? tree.capsCm : ['']);
    setFormCoordinates(tree.lat, tree.lon, tree.accuracyM, tree.coordSource || 'gps');

    state.pendingPhotos.forEach((p) => { if (p.revokeUrl) URL.revokeObjectURL(p.previewUrl); });
    state.pendingPhotos = [];
    state.deletedPhotoIds = [];
    const savedPhotos = await FloraDB.listTreePhotos(tree.id);
    for (const sp of savedPhotos) {
      const url = URL.createObjectURL(sp.blob);
      state.pendingPhotos.push({
        savedId: sp.id,
        fileName: sp.fileName,
        blob: sp.blob,
        width: sp.width,
        height: sp.height,
        previewUrl: url,
        revokeUrl: true
      });
    }
    renderFormPhotos();
  }

  // ==================== FOTOS COM CARIMBO ====================
  async function ensureCoordsBeforePhoto() {
    if (state.formCoords.lat != null && state.formCoords.lon != null) return;
    if (state.gps.lat != null && state.gps.lon != null) {
      setFormCoordinates(state.gps.lat, state.gps.lon, state.gps.accuracy, 'gps');
      return;
    }
    try {
      const g = await Promise.race([
        requestSingleGPS(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3500))
      ]);
      if (g && g.lat != null) {
        setFormCoordinates(g.lat, g.lon, g.accuracy, 'gps');
      }
    } catch (e) {
      // Prossegue mesmo se GPS estiver indisponível no momento
    }
  }

  async function takeNativePhoto() {
    if (!state.activeProject) {
      showToast('Selecione um projeto primeiro.');
      return;
    }
    await ensureCoordsBeforePhoto();

    const cap = window.Capacitor;
    if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform() && cap.Plugins && cap.Plugins.Camera) {
      try {
        const photo = await cap.Plugins.Camera.getPhoto({
          source: 'CAMERA',
          resultType: 'dataUrl',
          quality: 92,
          correctOrientation: true,
          allowEditing: false,
          saveToGallery: false
        });
        if (photo && photo.dataUrl) {
          await processAndAddPhoto(photo.dataUrl);
        }
      } catch (err) {
        const msg = String(err && err.message ? err.message : err || '');
        if (!/cancel/i.test(msg)) {
          showToast('Erro ao abrir câmera: ' + msg, 3500);
        }
      }
    } else {
      // Fallback navegador / PWA
      $('input-camera').click();
    }
  }

  async function saveStampedCopyToDevice(blob, fileName) {
    const chk = $('chk-save-device');
    if (chk && !chk.checked) return false;
    const cap = window.Capacitor;
    if (!cap || typeof cap.isNativePlatform !== 'function' || !cap.isNativePlatform() || !cap.Plugins || !cap.Plugins.Filesystem) {
      return false;
    }
    try {
      const base64Data = await blobToBase64(blob);
      const projFolder = sanitizeFilename(state.activeProject ? state.activeProject.name : 'Projeto');
      await cap.Plugins.Filesystem.writeFile({
        path: `FloraSIG/Fotos/${projFolder}/${fileName}`,
        data: base64Data,
        directory: 'DOCUMENTS',
        recursive: true
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  async function processAndAddPhoto(source) {
    if (!state.activeProject) return;
    await ensureCoordsBeforePhoto();

    const caps = getFormCaps();
    const dendro = FloraGeo.calcDendrometry(caps);
    const check = (state.formCoords.lat != null)
      ? FloraGeo.checkPointInPerimeter(state.formCoords.lat, state.formCoords.lon, state.activeProject.perimeter)
      : { status: 'no_perimeter' };

    showToast('Carimbando coordenadas, data e hora na foto...');
    try {
      const stamped = await FloraPhotoStamp.stampPhoto(source, {
        applyStamp: $('chk-stamp').checked,
        projectName: state.activeProject.name,
        datum: state.activeProject.datum || 'SIRGAS 2000',
        code: $('input-code').value.trim() || 'ARV',
        commonName: $('input-common').value.trim() || 'Espécie n/i',
        scientificName: $('input-scientific').value.trim(),
        lat: state.formCoords.lat,
        lon: state.formCoords.lon,
        accuracyM: state.formCoords.accuracy,
        perimeterStatus: check.status,
        capSummary: caps.length ? `${caps.join('/')} cm (DAP ${dendro.dapEqCm}cm)` : '',
        heightM: $('input-height').value ? parseFloat($('input-height').value) : null,
        health: $('input-health').value,
        timestamp: new Date().toISOString()
      });

      const codeSafe = sanitizeFilename($('input-code').value.trim() || 'ARV');
      const idx = state.pendingPhotos.length + 1;
      const fileName = `${codeSafe}_foto${idx}_${Date.now().toString(36).slice(-4)}.jpg`;

      state.pendingPhotos.push({
        fileName,
        blob: stamped.blob,
        width: stamped.width,
        height: stamped.height,
        previewUrl: stamped.dataUrl,
        revokeUrl: false
      });

      const savedCopy = await saveStampedCopyToDevice(stamped.blob, fileName);
      renderFormPhotos();
      showToast(savedCopy ? '✅ Foto carimbada e salva em Documentos/FloraSIG/Fotos!' : '✅ Foto carimbada com coordenadas e data/hora!');
    } catch (err) {
      showToast('Erro ao processar foto: ' + err.message, 3500);
    }
  }

  async function handlePhotoFiles(fileList) {
    if (!fileList || fileList.length === 0) return;
    if (!state.activeProject) return;
    for (let i = 0; i < fileList.length; i++) {
      await processAndAddPhoto(fileList[i]);
    }
  }

  function renderFormPhotos() {
    const grid = $('form-photos-grid');
    if (state.pendingPhotos.length === 0) {
      grid.innerHTML = '';
      return;
    }
    grid.innerHTML = state.pendingPhotos.map((p, idx) => `
      <div class="photo-thumb">
        <img src="${p.previewUrl}" alt="Foto ${idx + 1}" onclick="FloraApp.previewPendingPhoto(${idx})" title="Toque para ampliar" />
        <button type="button" class="photo-del-btn" onclick="FloraApp.removePendingPhoto(${idx})">×</button>
      </div>
    `).join('');
  }

  // ==================== SALVAR ÁRVORE ====================
  async function handleSaveTree(e) {
    e.preventDefault();
    if (!state.activeProject) return;

    if (state.formCoords.lat == null || state.formCoords.lon == null) {
      showToast('Capture o GPS ou marque a árvore no mapa antes de salvar!');
      return;
    }

    const caps = getFormCaps();
    if (caps.length === 0) {
      showToast('Informe pelo menos um valor de CAP (cm).');
      return;
    }

    const editingId = $('tree-id').value;
    const isNew = !editingId;
    const existing = isNew ? null : await FloraDB.getTree(editingId);

    const commonName = $('input-common').value.trim();
    const scientificName = $('input-scientific').value.trim();
    const family = $('input-family').value.trim();
    const heightVal = $('input-height').value.trim();
    const heightM = heightVal !== '' ? parseFloat(heightVal.replace(',', '.')) : null;
    const code = $('input-code').value.trim() || formatTreeCode(state.activeProject.nextTreeSeq || 1);

    const lat = Number(state.formCoords.lat);
    const lon = Number(state.formCoords.lon);
    const utm = FloraGeo.latLonToUTM(lat, lon);
    const check = FloraGeo.checkPointInPerimeter(lat, lon, state.activeProject.perimeter);
    const dendrometry = FloraGeo.calcDendrometry(caps);

    const seq = isNew ? (state.activeProject.nextTreeSeq || (state.trees.length + 1)) : (existing.seq || 1);

    const treeRecord = await FloraDB.saveTree({
      id: editingId || FloraDB.uid('tree'),
      projectId: state.activeProject.id,
      seq,
      code,
      lat,
      lon,
      accuracyM: state.formCoords.accuracy,
      coordSource: state.formCoords.source || 'gps',
      utm,
      perimeterStatus: check.status,
      distanceToBorderM: check.distanceToBorderM,
      commonName,
      scientificName,
      family,
      capsCm: caps,
      dendrometry,
      heightM: isNaN(heightM) ? null : heightM,
      health: $('input-health').value,
      notes: $('input-notes').value.trim(),
      createdAt: existing ? existing.createdAt : new Date().toISOString()
    });

    // Salva espécie nova se não estiver na base padrão
    if (commonName) {
      await FloraDB.saveCustomSpecies(commonName, scientificName, family);
      state.customSpecies = await FloraDB.listCustomSpecies();
    }

    // Remove fotos deletadas na edição
    for (const delId of state.deletedPhotoIds) {
      await FloraDB.deletePhoto(delId);
    }

    // Salva novas fotos
    for (const p of state.pendingPhotos) {
      if (!p.savedId) {
        await FloraDB.savePhoto({
          projectId: state.activeProject.id,
          treeId: treeRecord.id,
          fileName: p.fileName,
          blob: p.blob,
          width: p.width,
          height: p.height
        });
      }
    }

    if (isNew) {
      state.activeProject.nextTreeSeq = Math.max((state.activeProject.nextTreeSeq || 1) + 1, seq + 1);
      await FloraDB.saveProject(state.activeProject);
    }

    state.trees = await FloraDB.listTrees(state.activeProject.id);
    showToast(`✅ ${code} salva (${check.status === 'inside' ? 'DENTRO' : (check.status === 'outside' ? 'FORA' : 'OK')})!`);
    resetTreeForm();
    renderTreesList();
    renderExportSummary();
    refreshMapView(false);
  }

  // ==================== LISTA DE ÁRVORES ====================
  function renderTreesList() {
    const total = state.trees.length;
    const inside = state.trees.filter((t) => t.perimeterStatus === 'inside').length;
    const outside = state.trees.filter((t) => t.perimeterStatus === 'outside').length;

    $('kpi-total').textContent = total;
    $('kpi-inside').textContent = inside;
    $('kpi-outside').textContent = outside;

    const q = FloraSpecies.normalizeText(state.listQuery);
    const filtered = state.trees.filter((t) => {
      if (state.listFilter !== 'all' && t.perimeterStatus !== state.listFilter) return false;
      if (q) {
        const hay = FloraSpecies.normalizeText(`${t.code} ${t.commonName} ${t.scientificName} ${t.health} ${t.notes}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const listEl = $('trees-list');
    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="card empty-state">Nenhuma árvore encontrada neste filtro.</div>`;
      return;
    }

    listEl.innerHTML = filtered.slice().reverse().map((t) => {
      const cls = t.perimeterStatus === 'inside' ? 'inside' : (t.perimeterStatus === 'outside' ? 'outside' : '');
      const pill = t.perimeterStatus === 'inside'
        ? '<span class="pill pill-inside">DENTRO</span>'
        : (t.perimeterStatus === 'outside'
          ? '<span class="pill pill-outside">FORA</span>'
          : '<span class="pill pill-neutral">SEM KML</span>');
      const d = t.dendrometry || FloraGeo.calcDendrometry(t.capsCm);
      const utm = t.utm || FloraGeo.latLonToUTM(t.lat, t.lon);
      return `
        <div class="tree-item ${cls}">
          <div class="tree-item-head">
            <div>
              <strong>${escapeHtml(t.code)} — ${escapeHtml(t.commonName || 'Sem espécie')}</strong>
              ${t.scientificName ? `<div style="font-size:12px;font-style:italic;color:var(--muted);">${escapeHtml(t.scientificName)}</div>` : ''}
            </div>
            ${pill}
          </div>
          <div class="tree-item-sub">
            Fustes (${d.stemCount}): <strong>${(t.capsCm || []).join(' / ')} cm</strong> • DAP eq.: ${d.dapEqCm} cm • Alt: ${t.heightM != null ? t.heightM + ' m' : '-'}<br/>
            Fitossanidade: ${escapeHtml(t.health || '-')} • UTM ${utm ? `${utm.zoneShort} E ${Math.round(utm.easting)} N ${Math.round(utm.northing)}` : '-'}
            ${t.notes ? `<br/>📝 ${escapeHtml(t.notes)}` : ''}
          </div>
          <div class="btn-row" style="margin-top:8px;">
            <button class="btn btn-outline btn-sm" onclick="FloraApp.editTreeById('${t.id}')">✏️ Editar</button>
            <button class="btn btn-secondary btn-sm" onclick="FloraApp.focusTreeOnMap('${t.id}')">🗺️ Ver no Mapa</button>
            <button class="btn btn-danger btn-sm" style="flex:0;" onclick="FloraApp.deleteTreeById('${t.id}')">🗑️</button>
          </div>
        </div>
      `;
    }).join('');
  }

  // ==================== EXPORTAÇÃO PACOTE ZIP OFFLINE ====================
  async function renderExportSummary() {
    const el = $('export-summary');
    if (!state.activeProject) {
      el.innerHTML = '<em>Selecione um projeto para exportar.</em>';
      return;
    }
    const photos = await FloraDB.listProjectPhotos(state.activeProject.id);
    const inside = state.trees.filter((t) => t.perimeterStatus === 'inside').length;
    const outside = state.trees.filter((t) => t.perimeterStatus === 'outside').length;
    el.innerHTML = `
      <strong>Projeto:</strong> ${escapeHtml(state.activeProject.name)}<br/>
      <strong>Indivíduos coletados:</strong> ${state.trees.length} (${inside} dentro / ${outside} fora do perímetro)<br/>
      <strong>Fotos carimbadas:</strong> ${photos.length}<br/>
      <strong>Perímetro KML:</strong> ${state.activeProject.perimeter ? state.activeProject.perimeter.name + ' (' + state.activeProject.perimeter.areaHa.toFixed(2) + ' ha)' : 'Não anexado'}
    `;
  }

  async function exportProjectZip() {
    if (!state.activeProject) {
      showToast('Selecione um projeto primeiro.');
      return;
    }

    const wrap = $('zip-progress-wrap');
    const fill = $('zip-progress-fill');
    wrap.style.display = 'block';
    fill.style.width = '10%';

    try {
      const proj = state.activeProject;
      const trees = await FloraDB.listTrees(proj.id);
      const photos = await FloraDB.listProjectPhotos(proj.id);

      const photosByTree = {};
      photos.forEach((p) => {
        if (!photosByTree[p.treeId]) photosByTree[p.treeId] = [];
        photosByTree[p.treeId].push(p);
      });

      const entries = [];
      const exportedTrees = trees.map((t) => {
        const tPhotos = (photosByTree[t.id] || []).map((p) => ({
          id: p.id,
          fileName: 'fotos/' + p.fileName,
          width: p.width,
          height: p.height,
          createdAt: p.createdAt
        }));
        return Object.assign({}, t, { photos: tPhotos });
      });

      const manifestObj = {
        format: 'FloraSIG-Package',
        version: '1.0',
        exportedAt: new Date().toISOString(),
        project: {
          id: proj.id,
          name: proj.name,
          location: proj.location || '',
          technician: proj.technician || '',
          datum: proj.datum || 'SIRGAS 2000 / WGS84',
          createdAt: proj.createdAt,
          kmlFileName: proj.kmlFileName || null,
          perimeter: proj.perimeter || null
        },
        trees: exportedTrees
      };

      entries.push({
        name: 'projeto.json',
        data: JSON.stringify(manifestObj, null, 2)
      });

      if (proj.kmlRaw) {
        entries.push({
          name: 'perimetro/' + (proj.kmlFileName || 'perimetro.kml'),
          data: proj.kmlRaw
        });
      }

      // Camadas SIG prontas para QGIS e Google Earth
      entries.push({
        name: 'sig/levantamento.kml',
        data: FloraGeo.buildProjectKML(proj, trees)
      });
      entries.push({
        name: 'sig/levantamento.geojson',
        data: FloraGeo.buildProjectGeoJSON(proj, trees)
      });

      // Planilha CSV UTF-8 BOM para abertura direta no Excel
      entries.push({
        name: 'planilha/levantamento.csv',
        data: buildCsvExport(trees)
      });

      // Fotos carimbadas
      for (let i = 0; i < photos.length; i++) {
        const p = photos[i];
        const buf = await p.blob.arrayBuffer();
        entries.push({
          name: 'fotos/' + p.fileName,
          data: new Uint8Array(buf),
          compress: false
        });
        fill.style.width = `${15 + Math.round(((i + 1) / Math.max(1, photos.length)) * 70)}%`;
      }

      fill.style.width = '92%';
      const zipBlob = await FloraZip.createZipBlob(entries, 'application/zip');
      fill.style.width = '100%';

      const dateTag = new Date().toISOString().slice(0, 10);
      const fileName = `FloraSIG_${sanitizeFilename(proj.name)}_${dateTag}.zip`;

      // Se rodando no APK Android (Capacitor), grava nativamente via Filesystem + abre Compartilhar
      const cap = window.Capacitor;
      if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform() && cap.Plugins && cap.Plugins.Filesystem) {
        const base64Data = await blobToBase64(zipBlob);
        const fs = cap.Plugins.Filesystem;

        // Salva no cache para compartilhamento imediato (funciona em Android 10-15 sem permissão legada)
        const cacheWrite = await fs.writeFile({
          path: fileName,
          data: base64Data,
          directory: 'CACHE'
        });

        // Tenta também guardar uma cópia em Documentos/FloraSIG
        let savedInDocs = false;
        try {
          await fs.writeFile({
            path: 'FloraSIG/' + fileName,
            data: base64Data,
            directory: 'DOCUMENTS',
            recursive: true
          });
          savedInDocs = true;
        } catch (docErr) {
          // Alguns aparelhos restringem DOCUMENTS; o compartilhamento via CACHE garante a entrega
        }

        if (cap.Plugins.Share) {
          await cap.Plugins.Share.share({
            title: fileName,
            text: `Pacote FloraSIG — ${proj.name} (${trees.length} árvores)`,
            url: cacheWrite.uri,
            dialogTitle: 'Exportar / Enviar Pacote .ZIP do Levantamento'
          });
        }

        showToast(
          savedInDocs
            ? `📦 Salvo em Documentos/FloraSIG/${fileName}`
            : `📦 Pacote exportado: ${fileName}`,
          4000
        );
      } else {
        // Modo Navegador / PWA
        const url = URL.createObjectURL(zipBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        showToast(`📦 Pacote salvo: ${fileName}`, 3500);
      }
    } catch (err) {
      showToast('Erro ao gerar ZIP: ' + err.message, 4000);
    } finally {
      setTimeout(() => { wrap.style.display = 'none'; fill.style.width = '0%'; }, 1200);
    }
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || '');
        const comma = res.indexOf(',');
        resolve(comma >= 0 ? res.slice(comma + 1) : res);
      };
      reader.onerror = () => reject(new Error('Falha ao converter ZIP para base64.'));
      reader.readAsDataURL(blob);
    });
  }

  function buildCsvExport(trees) {
    const header = [
      'Codigo', 'Nome_Popular', 'Nome_Cientifico', 'Familia',
      'Qtd_Fustes', 'CAPs_cm', 'CAP_Eq_cm', 'DAP_Eq_cm', 'Area_Basal_m2',
      'Altura_m', 'Fitossanidade', 'Status_Perimetro', 'Dist_Borda_m',
      'UTM_Zona', 'UTM_E', 'UTM_N', 'Latitude', 'Longitude', 'Precisao_m', 'Observacoes', 'Data_Coleta'
    ];
    const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const rows = [header.join(';')];
    trees.forEach((t) => {
      const d = t.dendrometry || FloraGeo.calcDendrometry(t.capsCm);
      const utm = t.utm || FloraGeo.latLonToUTM(t.lat, t.lon);
      const st = t.perimeterStatus === 'inside' ? 'DENTRO' : (t.perimeterStatus === 'outside' ? 'FORA' : 'SEM_PERIMETRO');
      rows.push([
        t.code, t.commonName, t.scientificName, t.family,
        d.stemCount, (t.capsCm || []).join(' / '), d.capEqCm, d.dapEqCm, d.totalBasalAreaM2,
        t.heightM, t.health, st, t.distanceToBorderM,
        utm ? utm.zoneShort : '', utm ? utm.easting : '', utm ? utm.northing : '',
        t.lat, t.lon, t.accuracyM, t.notes, t.createdAt
      ].map(esc).join(';'));
    });
    return '\uFEFF' + rows.join('\r\n');
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ==================== EVENTOS ====================
  function bindEvents() {
    // Navegação inferior
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // GPS Header
    $('btn-gps-header').addEventListener('click', () => {
      showToast('Atualizando posição GPS...');
      requestSingleGPS()
        .then(() => showToast('GPS atualizado!'))
        .catch(() => showToast('Não foi possível obter GPS. Use "Marcar no Mapa" se necessário.'));
    });

    // Modal Novo Projeto
    $('btn-open-new-project').addEventListener('click', () => openProjectModal(null));
    $('btn-close-project-modal').addEventListener('click', () => $('modal-project').classList.remove('open'));
    $('proj-kml').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const parsed = await handleKmlFileInput(file);
        state.modalKmlRaw = parsed.raw;
        state.modalKmlName = parsed.name;
        state.modalPerimeter = parsed.perimeter;
        $('proj-kml-info').textContent = `✅ Perímetro OK: ${parsed.perimeter.name} — ${parsed.perimeter.areaHa.toFixed(2)} ha (${parsed.perimeter.polygons.length} polígono(s))`;
      } catch (err) {
        $('proj-kml-info').textContent = '❌ ' + err.message;
      }
    });

    $('project-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = $('proj-id').value;
      const existing = id ? await FloraDB.getProject(id) : null;
      const saved = await FloraDB.saveProject({
        id: id || FloraDB.uid('proj'),
        name: $('proj-name').value.trim(),
        location: $('proj-location').value.trim(),
        technician: $('proj-tech').value.trim(),
        kmlRaw: state.modalKmlRaw,
        kmlFileName: state.modalKmlName,
        perimeter: state.modalPerimeter,
        nextTreeSeq: existing ? existing.nextTreeSeq : 1,
        createdAt: existing ? existing.createdAt : new Date().toISOString()
      });
      if (existing) {
        await recalculateTreesPerimeter(saved);
      }
      $('modal-project').classList.remove('open');
      state.projects = await FloraDB.listProjects();
      await selectProject(saved.id);
      showToast('Projeto salvo!');
    });

    // Controles do Mapa
    $('btn-map-layer').addEventListener('click', () => {
      if (!mapCtrl) return;
      const mode = mapCtrl.toggleBaseLayer();
      showToast(mode === 'satellite' ? 'Camada: Satélite' : 'Camada: Mapa Ruas (OSM)');
    });

    $('btn-map-fit').addEventListener('click', () => {
      if (!state.activeProject || !state.activeProject.perimeter) {
        showToast('Projeto atual não possui perímetro KML.');
        return;
      }
      mapCtrl.fitPerimeter(state.activeProject.perimeter);
    });

    $('btn-map-gps').addEventListener('click', () => {
      if (state.gps.lat != null) {
        mapCtrl.centerOn(state.gps.lat, state.gps.lon, 18);
      } else {
        requestSingleGPS().catch(() => showToast('GPS indisponível no momento.'));
      }
    });

    $('btn-map-pick').addEventListener('click', () => {
      if (!state.activeProject) { showToast('Crie ou selecione um projeto primeiro.'); return; }
      const next = !mapCtrl.pickMode;
      mapCtrl.setPickMode(next);
      $('map-pick-banner').style.display = next ? 'flex' : 'none';
      $('btn-map-pick').classList.toggle('active', next);
    });

    $('btn-cancel-pick').addEventListener('click', () => {
      mapCtrl.setPickMode(false);
      $('map-pick-banner').style.display = 'none';
      $('btn-map-pick').classList.remove('active');
    });

    $('btn-map-quick-add').addEventListener('click', () => {
      if (!state.activeProject) { showToast('Selecione um projeto primeiro.'); switchTab('projects'); return; }
      resetTreeForm();
      switchTab('collect');
    });

    // Formulário de Coleta
    $('btn-capture-gps').addEventListener('click', () => {
      showToast('Capturando GPS de alta precisão...');
      requestSingleGPS()
        .then((g) => {
          setFormCoordinates(g.lat, g.lon, g.accuracy, 'gps');
          showToast(`GPS capturado (±${Math.round(g.accuracy || 0)} m)`);
        })
        .catch(() => showToast('Sem sinal GPS. Use "Marcar no Mapa" ou entrada manual.'));
    });

    $('btn-pick-on-map').addEventListener('click', () => {
      switchTab('map');
      setTimeout(() => {
        if (mapCtrl) {
          mapCtrl.setPickMode(true);
          $('map-pick-banner').style.display = 'flex';
          $('btn-map-pick').classList.add('active');
        }
      }, 150);
    });

    const onManualCoord = () => {
      const lat = parseFloat($('input-lat').value);
      const lon = parseFloat($('input-lon').value);
      if (!isNaN(lat) && !isNaN(lon)) {
        state.formCoords = { lat, lon, accuracy: null, source: 'manual' };
        renderFormCoordinateBox();
      }
    };
    $('input-lat').addEventListener('change', onManualCoord);
    $('input-lon').addEventListener('change', onManualCoord);

    $('btn-add-stem').addEventListener('click', () => addStemRow(''));

    // Autocomplete de espécies
    const commonInput = $('input-common');
    const sugBox = $('species-suggestions');
    const renderSuggestions = () => {
      const matches = FloraSpecies.searchSpecies(commonInput.value, state.customSpecies);
      if (matches.length === 0) {
        sugBox.classList.remove('open');
        return;
      }
      sugBox.innerHTML = matches.map((m, i) => `
        <div class="autocomplete-item" data-idx="${i}">
          <strong>${escapeHtml(m.common)}</strong>
          <em>${escapeHtml(m.scientific)}${m.family ? ' • ' + escapeHtml(m.family) : ''}</em>
        </div>
      `).join('');
      sugBox.querySelectorAll('.autocomplete-item').forEach((item, i) => {
        item.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          const chosen = matches[i];
          $('input-common').value = chosen.common;
          $('input-scientific').value = chosen.scientific;
          $('input-family').value = chosen.family || '';
          sugBox.classList.remove('open');
        });
      });
      sugBox.classList.add('open');
    };
    commonInput.addEventListener('input', renderSuggestions);
    commonInput.addEventListener('focus', renderSuggestions);
    commonInput.addEventListener('blur', () => setTimeout(() => sugBox.classList.remove('open'), 180));

    // Fotos
    $('btn-take-photo').addEventListener('click', takeNativePhoto);
    $('input-camera').addEventListener('change', (e) => { handlePhotoFiles(e.target.files); e.target.value = ''; });
    $('input-gallery').addEventListener('change', (e) => { handlePhotoFiles(e.target.files); e.target.value = ''; });
    $('btn-close-photo-preview').addEventListener('click', () => $('modal-photo-preview').classList.remove('open'));
    $('modal-photo-preview').addEventListener('click', (e) => {
      if (e.target.id === 'modal-photo-preview') $('modal-photo-preview').classList.remove('open');
    });

    $('btn-reset-form').addEventListener('click', () => {
      resetTreeForm();
      showToast('Formulário limpo.');
    });
    $('tree-form').addEventListener('submit', handleSaveTree);

    // Filtros da Lista
    $('list-filters').querySelectorAll('.chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        $('list-filters').querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        state.listFilter = chip.dataset.filter;
        renderTreesList();
      });
    });
    $('list-search').addEventListener('input', (e) => {
      state.listQuery = e.target.value;
      renderTreesList();
    });

    // Exportação e Offline
    $('btn-export-zip').addEventListener('click', exportProjectZip);

    $('btn-cache-tiles').addEventListener('click', async () => {
      if (!state.activeProject || !state.activeProject.perimeter) {
        showToast('Anexe um arquivo KML ao projeto primeiro.');
        return;
      }
      if (!mapCtrl) {
        mapCtrl = new FloraMapController('field-map', {});
      }
      const wrap = $('tile-progress-wrap');
      const fill = $('tile-progress-fill');
      const st = $('tile-cache-status');
      wrap.style.display = 'block';
      fill.style.width = '5%';
      st.textContent = 'Baixando tiles do mapa para uso offline...';
      try {
        const res = await mapCtrl.cachePerimeterTiles(state.activeProject.perimeter, (done, total) => {
          fill.style.width = `${Math.round((done / total) * 100)}%`;
          st.textContent = `Salvando offline: ${done} / ${total} blocos de mapa...`;
        });
        st.textContent = `✅ Concluído! ${res.cached} blocos salvos na memória do aparelho.`;
        showToast('Mapa do perímetro salvo offline!');
      } catch (err) {
        st.textContent = '❌ ' + err.message;
      }
    });

    $('input-update-kml').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file || !state.activeProject) return;
      try {
        const parsed = await handleKmlFileInput(file);
        state.activeProject.kmlRaw = parsed.raw;
        state.activeProject.kmlFileName = parsed.name;
        state.activeProject.perimeter = parsed.perimeter;
        await FloraDB.saveProject(state.activeProject);
        await recalculateTreesPerimeter(state.activeProject);
        state.trees = await FloraDB.listTrees(state.activeProject.id);
        renderProjectsList();
        renderTreesList();
        renderExportSummary();
        refreshMapView(true);
        showToast(`Perímetro atualizado! ${state.trees.length} árvore(s) revalidadas.`);
      } catch (err) {
        showToast('Erro no KML: ' + err.message, 3500);
      }
    });
  }

  // ==================== API GLOBAL PARA BOTÕES INLINE ====================
  global.FloraApp = {
    switchTab,
    async activateProject(id) {
      await selectProject(id);
      switchTab('map');
    },
    async editProject(id) {
      const p = await FloraDB.getProject(id);
      if (p) openProjectModal(p);
    },
    async deleteProject(id) {
      if (!confirm('Excluir este projeto e todas as suas árvores e fotos?')) return;
      await FloraDB.deleteProject(id);
      await loadProjects();
      showToast('Projeto excluído.');
    },
    previewPendingPhoto(idx) {
      const item = state.pendingPhotos[idx];
      if (!item) return;
      $('photo-preview-img').src = item.previewUrl;
      $('modal-photo-preview').classList.add('open');
    },
    removePendingPhoto(idx) {
      const item = state.pendingPhotos[idx];
      if (!item) return;
      if (item.savedId) state.deletedPhotoIds.push(item.savedId);
      if (item.revokeUrl) URL.revokeObjectURL(item.previewUrl);
      state.pendingPhotos.splice(idx, 1);
      renderFormPhotos();
    },
    async editTreeById(id) {
      const t = await FloraDB.getTree(id);
      if (t) await openTreeForEdit(t);
    },
    async deleteTreeById(id) {
      if (!confirm('Excluir este indivíduo arbóreo?')) return;
      await FloraDB.deleteTree(id);
      state.trees = await FloraDB.listTrees(state.activeProject.id);
      renderTreesList();
      renderExportSummary();
      refreshMapView(false);
      showToast('Indivíduo excluído.');
    },
    focusTreeOnMap(id) {
      const t = state.trees.find((x) => x.id === id);
      if (!t) return;
      switchTab('map');
      setTimeout(() => { if (mapCtrl) mapCtrl.centerOn(t.lat, t.lon, 19); }, 180);
    }
  };

  // ==================== BOOT ====================
  document.addEventListener('DOMContentLoaded', async () => {
    registerSW();
    initHealthOptions();
    bindEvents();
    await loadProjects();
    startGPS();
  });
})(window);
