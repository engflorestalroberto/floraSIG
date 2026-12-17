/**
 * FloraSIG — Controlador de Mapa SIG (Leaflet + KML + GPS + Cache Offline)
 */
(function (global) {
  'use strict';

  const TILE_URLS = {
    satellite: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    osm: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
  };

  class MapController {
    constructor(containerId, callbacks) {
      this.containerId = containerId;
      this.callbacks = callbacks || {};
      this.map = null;
      this.baseLayers = {};
      this.activeLayerKey = 'satellite';
      this.perimeterLayer = null;
      this.treeLayer = null;
      this.gpsMarker = null;
      this.gpsCircle = null;
      this.pickMode = false;
      this.pickMarker = null;
      this.initialized = false;
    }

    init() {
      if (this.initialized) {
        if (this.map) setTimeout(() => this.map.invalidateSize(), 120);
        return true;
      }
      if (typeof L === 'undefined') {
        const el = document.getElementById(this.containerId);
        if (el) {
          el.innerHTML = '<div class="map-offline-fallback"><p><strong>Mapa base indisponível offline.</strong></p><p>Conecte-se à internet uma vez para carregar o Leaflet e baixar os tiles do perímetro. A coleta GPS e validação KML continuam funcionando normalmente!</p></div>';
        }
        return false;
      }

      this.map = L.map(this.containerId, {
        zoomControl: true,
        attributionControl: false
      }).setView([-15.6014, -56.0979], 14); // Padrão Brasil Central (Cuiabá-MT)

      this.baseLayers.satellite = L.tileLayer(TILE_URLS.satellite, {
        maxZoom: 20,
        maxNativeZoom: 19,
        crossOrigin: true
      });
      this.baseLayers.osm = L.tileLayer(TILE_URLS.osm, {
        maxZoom: 20,
        maxNativeZoom: 19,
        crossOrigin: true
      });

      this.baseLayers.satellite.addTo(this.map);
      this.perimeterLayer = L.layerGroup().addTo(this.map);
      this.treeLayer = L.layerGroup().addTo(this.map);

      this.map.on('click', (e) => {
        if (!this.pickMode) return;
        this.setPickPoint(e.latlng.lat, e.latlng.lng);
        if (this.callbacks.onPointPicked) {
          this.callbacks.onPointPicked(e.latlng.lat, e.latlng.lng);
        }
      });

      this.initialized = true;
      setTimeout(() => this.map.invalidateSize(), 150);
      return true;
    }

    invalidate() {
      if (this.map) setTimeout(() => this.map.invalidateSize(), 100);
    }

    toggleBaseLayer() {
      if (!this.map) return this.activeLayerKey;
      const next = this.activeLayerKey === 'satellite' ? 'osm' : 'satellite';
      this.map.removeLayer(this.baseLayers[this.activeLayerKey]);
      this.baseLayers[next].addTo(this.map);
      this.activeLayerKey = next;
      return next;
    }

    setPickMode(enabled) {
      this.pickMode = !!enabled;
      const el = document.getElementById(this.containerId);
      if (el) el.classList.toggle('pick-cursor', this.pickMode);
      if (!enabled && this.pickMarker && this.map) {
        this.map.removeLayer(this.pickMarker);
        this.pickMarker = null;
      }
    }

    setPickPoint(lat, lon) {
      if (!this.map) return;
      if (this.pickMarker) {
        this.pickMarker.setLatLng([lat, lon]);
      } else {
        this.pickMarker = L.circleMarker([lat, lon], {
          radius: 10,
          color: '#FFFFFF',
          weight: 3,
          fillColor: '#F59E0B',
          fillOpacity: 1
        }).addTo(this.map);
      }
    }

    renderPerimeter(perimeter, fitBounds) {
      if (!this.map || !this.perimeterLayer) return;
      this.perimeterLayer.clearLayers();
      if (!perimeter || !perimeter.polygons || perimeter.polygons.length === 0) return;

      const groupBounds = [];
      perimeter.polygons.forEach((poly) => {
        const rings = [poly.outer].concat(poly.holes || []);
        const layer = L.polygon(rings, {
          color: '#FACC15',
          weight: 3,
          fillColor: '#22C55E',
          fillOpacity: 0.14,
          dashArray: '8, 5'
        });
        layer.addTo(this.perimeterLayer);
        groupBounds.push(layer.getBounds());
      });

      if (fitBounds && groupBounds.length > 0) {
        let total = groupBounds[0];
        for (let i = 1; i < groupBounds.length; i++) total.extend(groupBounds[i]);
        this.map.fitBounds(total, { padding: [24, 24], maxZoom: 18 });
      }
    }

    renderTrees(trees) {
      if (!this.map || !this.treeLayer) return;
      this.treeLayer.clearLayers();

      (trees || []).forEach((t) => {
        if (typeof t.lat !== 'number' || typeof t.lon !== 'number') return;
        const color = t.perimeterStatus === 'inside'
          ? '#16A34A'
          : (t.perimeterStatus === 'outside' ? '#DC2626' : '#2563EB');

        const icon = L.divIcon({
          className: 'tree-map-pin-wrapper',
          html: `<div class="tree-map-pin" style="background:${color}">${t.seq || '?'}</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13]
        });

        const marker = L.marker([t.lat, t.lon], { icon });
        const statusTxt = t.perimeterStatus === 'inside'
          ? '<span style="color:#16A34A;font-weight:700">DENTRO do perímetro</span>'
          : (t.perimeterStatus === 'outside'
            ? '<span style="color:#DC2626;font-weight:700">FORA do perímetro</span>'
            : '<span style="color:#2563EB">Sem perímetro</span>');
        const capTxt = (t.capsCm || []).join(' / ');
        marker.bindPopup(`
          <div style="font-size:13px;line-height:1.35">
            <strong>${t.code || 'ARV'} — ${t.commonName || 'Sem espécie'}</strong><br/>
            <em>${t.scientificName || ''}</em><br/>
            CAP: ${capTxt || '-'} cm | Alt: ${t.heightM != null ? t.heightM + ' m' : '-'}<br/>
            Fitossanidade: ${t.health || '-'}<br/>
            ${statusTxt}
          </div>
        `);
        marker.on('dblclick', () => {
          if (this.callbacks.onTreeSelect) this.callbacks.onTreeSelect(t);
        });
        marker.addTo(this.treeLayer);
      });
    }

    updateGPS(lat, lon, accuracyM, center) {
      if (!this.map) return;
      if (this.gpsCircle) {
        this.gpsCircle.setLatLng([lat, lon]).setRadius(Math.min(accuracyM || 15, 250));
      } else {
        this.gpsCircle = L.circle([lat, lon], {
          radius: Math.min(accuracyM || 15, 250),
          color: '#3B82F6',
          weight: 1,
          fillColor: '#3B82F6',
          fillOpacity: 0.16
        }).addTo(this.map);
      }

      if (this.gpsMarker) {
        this.gpsMarker.setLatLng([lat, lon]);
      } else {
        this.gpsMarker = L.circleMarker([lat, lon], {
          radius: 7,
          color: '#FFFFFF',
          weight: 3,
          fillColor: '#2563EB',
          fillOpacity: 1
        }).addTo(this.map);
      }

      if (center) {
        this.map.setView([lat, lon], Math.max(this.map.getZoom(), 17));
      }
    }

    centerOn(lat, lon, zoom) {
      if (this.map) this.map.setView([lat, lon], zoom || 17);
    }

    fitPerimeter(perimeter) {
      if (!this.map || !perimeter || !perimeter.bounds) return;
      const b = perimeter.bounds;
      this.map.fitBounds([[b.minLat, b.minLon], [b.maxLat, b.maxLon]], { padding: [24, 24], maxZoom: 18 });
    }

    /**
     * Pré-baixa tiles de Satélite/OSM ao redor do perímetro no Cache Storage para uso 100% offline.
     */
    async cachePerimeterTiles(perimeter, onProgress) {
      if (!perimeter || !perimeter.bounds) {
        throw new Error('Importe um arquivo KML de perímetro primeiro.');
      }
      if (!('caches' in window)) {
        throw new Error('Cache de navegador indisponível neste ambiente.');
      }
      const tiles = FloraGeo.getTilesForBounds(perimeter.bounds, 15, 18, 280);
      const cache = await caches.open('flora-sig-tiles-v1');
      const template = TILE_URLS[this.activeLayerKey] || TILE_URLS.satellite;

      let done = 0;
      let okCount = 0;
      for (const tile of tiles) {
        const url = template
          .replace('{z}', tile.z)
          .replace('{x}', tile.x)
          .replace('{y}', tile.y);
        try {
          const existing = await cache.match(url);
          if (!existing) {
            const resp = await fetch(url, { mode: 'no-cors' });
            if (resp) await cache.put(url, resp);
          }
          okCount++;
        } catch (e) {
          // ignora falha pontual de tile
        }
        done++;
        if (onProgress) onProgress(done, tiles.length);
      }
      return { total: tiles.length, cached: okCount };
    }
  }

  global.FloraMapController = MapController;
})(window);
