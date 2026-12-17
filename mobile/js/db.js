/**
 * FloraSIG — Banco Local Offline (IndexedDB)
 * Armazena projetos, perímetros KML, árvores coletadas, fotos (Blob) e espécies personalizadas.
 */
(function (global) {
  'use strict';

  const DB_NAME = 'FloraSIG_Field_DB';
  const DB_VERSION = 1;
  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('projects')) {
          db.createObjectStore('projects', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('trees')) {
          const tStore = db.createObjectStore('trees', { keyPath: 'id' });
          tStore.createIndex('projectId', 'projectId', { unique: false });
        }
        if (!db.objectStoreNames.contains('photos')) {
          const pStore = db.createObjectStore('photos', { keyPath: 'id' });
          pStore.createIndex('projectId', 'projectId', { unique: false });
          pStore.createIndex('treeId', 'treeId', { unique: false });
        }
        if (!db.objectStoreNames.contains('customSpecies')) {
          db.createObjectStore('customSpecies', { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function tx(storeName, mode, operation) {
    return openDB().then((db) => new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, mode);
      const store = transaction.objectStore(storeName);
      const req = operation(store);
      if (req && typeof req === 'object' && 'onsuccess' in req) {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } else {
        transaction.oncomplete = () => resolve(req);
        transaction.onerror = () => reject(transaction.error);
      }
    }));
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  const FloraDB = {
    uid,

    async listProjects() {
      const items = await tx('projects', 'readonly', (s) => s.getAll());
      return items.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    },

    async getProject(id) {
      return tx('projects', 'readonly', (s) => s.get(id));
    },

    async saveProject(project) {
      const now = new Date().toISOString();
      const record = Object.assign({
        id: uid('proj'),
        createdAt: now,
        nextTreeSeq: 1,
        datum: 'SIRGAS 2000 / WGS84'
      }, project, { updatedAt: now });
      await tx('projects', 'readwrite', (s) => s.put(record));
      return record;
    },

    async deleteProject(projectId) {
      const trees = await this.listTrees(projectId);
      for (const t of trees) {
        await this.deleteTree(t.id);
      }
      await tx('projects', 'readwrite', (s) => s.delete(projectId));
    },

    async listTrees(projectId) {
      const items = await tx('trees', 'readonly', (s) => s.index('projectId').getAll(projectId));
      return items.sort((a, b) => (a.seq || 0) - (b.seq || 0));
    },

    async getTree(id) {
      return tx('trees', 'readonly', (s) => s.get(id));
    },

    async saveTree(tree) {
      const now = new Date().toISOString();
      const record = Object.assign({
        id: uid('tree'),
        createdAt: now
      }, tree, { updatedAt: now });
      await tx('trees', 'readwrite', (s) => s.put(record));
      return record;
    },

    async deleteTree(treeId) {
      const photos = await this.listTreePhotos(treeId);
      for (const p of photos) {
        await tx('photos', 'readwrite', (s) => s.delete(p.id));
      }
      await tx('trees', 'readwrite', (s) => s.delete(treeId));
    },

    async savePhoto(photo) {
      const record = Object.assign({
        id: uid('img'),
        createdAt: new Date().toISOString()
      }, photo);
      await tx('photos', 'readwrite', (s) => s.put(record));
      return record;
    },

    async listTreePhotos(treeId) {
      return tx('photos', 'readonly', (s) => s.index('treeId').getAll(treeId));
    },

    async listProjectPhotos(projectId) {
      return tx('photos', 'readonly', (s) => s.index('projectId').getAll(projectId));
    },

    async deletePhoto(photoId) {
      await tx('photos', 'readwrite', (s) => s.delete(photoId));
    },

    async listCustomSpecies() {
      return tx('customSpecies', 'readonly', (s) => s.getAll());
    },

    async saveCustomSpecies(common, scientific, family) {
      if (!common && !scientific) return null;
      const list = await this.listCustomSpecies();
      const exists = list.find(
        (s) => s.common.toLowerCase() === (common || '').toLowerCase()
          && s.scientific.toLowerCase() === (scientific || '').toLowerCase()
      );
      if (exists) return exists;
      const rec = { id: uid('sp'), common: common || '', scientific: scientific || '', family: family || '' };
      await tx('customSpecies', 'readwrite', (s) => s.put(rec));
      return rec;
    }
  };

  global.FloraDB = FloraDB;
})(window);
