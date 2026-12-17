/**
 * FloraSIG — Motor ZIP 100% Puro JS (zip-engine.js)
 * Zero dependências externas: funciona offline no Android PWA, Capacitor e Desktop (file://).
 * Suporta criar e ler arquivos .zip padrão (Store método 0 e Deflate método 8 via CompressionStream).
 * Compatível com Windows Explorer, Android, Python zipfile e Microsoft Word (.docx).
 */
(function (global) {
  'use strict';

  const textEncoder = new TextEncoder();
  const textDecoder = new TextDecoder('utf-8');

  // Tabela CRC32 IEEE 802.3
  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[i] = c >>> 0;
  }

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  async function deflateRaw(bytes) {
    if (typeof CompressionStream === 'undefined') return null;
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    } catch (e) {
      return null;
    }
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Navegador não suporta DecompressionStream para arquivos ZIP comprimidos.');
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }

  function dosDateTime(date) {
    const d = date || new Date();
    const dosTime = ((d.getHours() & 0x1F) << 11)
      | ((d.getMinutes() & 0x3F) << 5)
      | ((Math.floor(d.getSeconds() / 2)) & 0x1F);
    const year = Math.max(1980, d.getFullYear()) - 1980;
    const dosDate = ((year & 0x7F) << 9)
      | (((d.getMonth() + 1) & 0x0F) << 5)
      | (d.getDate() & 0x1F);
    return { dosTime, dosDate };
  }

  function toUint8Array(data) {
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (typeof data === 'string') return textEncoder.encode(data);
    throw new Error('Tipo de dado não suportado para entrada ZIP.');
  }

  /**
   * Cria um Blob ZIP a partir de um array de entradas:
   * [{ name: 'pasta/arquivo.txt', data: string | Uint8Array | ArrayBuffer, compress?: boolean }]
   */
  async function createZipBlob(entries, mimeType) {
    const parts = [];
    const centralRecords = [];
    let offset = 0;
    const now = dosDateTime(new Date());

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const nameStr = String(entry.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
      const nameBytes = textEncoder.encode(nameStr);
      const rawBytes = toUint8Array(entry.data);
      const crc = crc32(rawBytes);

      // Arquivos já comprimidos (jpg/png/zip) vão em Store (método 0) para ser instantâneo
      const lower = nameStr.toLowerCase();
      const alreadyCompressed = lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.png') || lower.endsWith('.webp');
      const shouldCompress = entry.compress !== undefined ? entry.compress : !alreadyCompressed;

      let method = 0;
      let payload = rawBytes;
      if (shouldCompress && rawBytes.length > 64) {
        const deflated = await deflateRaw(rawBytes);
        if (deflated && deflated.length < rawBytes.length) {
          method = 8;
          payload = deflated;
        }
      }

      // Local File Header (30 bytes + name)
      const localHeader = new ArrayBuffer(30);
      const lv = new DataView(localHeader);
      lv.setUint32(0, 0x04034b50, true);      // assinatura
      lv.setUint16(4, 20, true);              // versão 2.0
      lv.setUint16(6, 0x0800, true);          // flag UTF-8
      lv.setUint16(8, method, true);          // método (0=Store, 8=Deflate)
      lv.setUint16(10, now.dosTime, true);
      lv.setUint16(12, now.dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, payload.length, true);
      lv.setUint32(22, rawBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);              // extra length

      const localHeaderBytes = new Uint8Array(localHeader);
      parts.push(localHeaderBytes, nameBytes, payload);

      // Central Directory Header (46 bytes + name)
      const centralHeader = new ArrayBuffer(46);
      const cv = new DataView(centralHeader);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);              // version made by
      cv.setUint16(6, 20, true);              // version needed
      cv.setUint16(8, 0x0800, true);          // flag UTF-8
      cv.setUint16(10, method, true);
      cv.setUint16(12, now.dosTime, true);
      cv.setUint16(14, now.dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, payload.length, true);
      cv.setUint32(24, rawBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);              // extra
      cv.setUint16(32, 0, true);              // comment
      cv.setUint16(34, 0, true);              // disk start
      cv.setUint16(36, 0, true);              // internal attrs
      cv.setUint32(38, 0, true);              // external attrs
      cv.setUint32(42, offset, true);         // relative offset of local header

      centralRecords.push(new Uint8Array(centralHeader), nameBytes);
      offset += localHeaderBytes.length + nameBytes.length + payload.length;
    }

    let centralSize = 0;
    for (let i = 0; i < centralRecords.length; i++) {
      centralSize += centralRecords[i].length;
      parts.push(centralRecords[i]);
    }

    // End of Central Directory (22 bytes)
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    parts.push(new Uint8Array(eocd));

    return new Blob(parts, { type: mimeType || 'application/zip' });
  }

  /**
   * Lê um ArrayBuffer / File / Blob ZIP e retorna um mapa { 'caminho/arquivo': Uint8Array }
   * além de métodos auxiliares text(path) e blob(path, type).
   */
  async function readZip(input) {
    let buffer;
    if (input instanceof ArrayBuffer) {
      buffer = input;
    } else if (input instanceof Uint8Array) {
      buffer = input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength);
    } else if (typeof input.arrayBuffer === 'function') {
      buffer = await input.arrayBuffer();
    } else {
      throw new Error('Entrada inválida para readZip.');
    }

    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);

    // Localiza End of Central Directory (0x06054b50) de trás para frente
    let eocdOffset = -1;
    const minPos = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minPos; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error('Arquivo ZIP corrompido ou formato inválido.');
    }

    const entryCount = view.getUint16(eocdOffset + 10, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);

    const files = {};
    let cursor = cdOffset;

    for (let i = 0; i < entryCount; i++) {
      if (view.getUint32(cursor, true) !== 0x02014b50) {
        throw new Error('Cabeçalho de diretório central inválido no ZIP.');
      }
      const method = view.getUint16(cursor + 10, true);
      const compSize = view.getUint32(cursor + 20, true);
      const nameLen = view.getUint16(cursor + 28, true);
      const extraLen = view.getUint16(cursor + 30, true);
      const commentLen = view.getUint16(cursor + 32, true);
      const localHeaderOffset = view.getUint32(cursor + 42, true);

      const nameBytes = bytes.slice(cursor + 46, cursor + 46 + nameLen);
      const name = textDecoder.decode(nameBytes).replace(/\\/g, '/');
      cursor += 46 + nameLen + extraLen + commentLen;

      if (name.endsWith('/')) continue; // diretório

      // Lê Local File Header para achar início exato dos dados
      if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
        throw new Error('Cabeçalho local inválido no ZIP para ' + name);
      }
      const lNameLen = view.getUint16(localHeaderOffset + 26, true);
      const lExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
      const compData = bytes.slice(dataStart, dataStart + compSize);

      if (method === 0) {
        files[name] = compData;
      } else if (method === 8) {
        files[name] = await inflateRaw(compData);
      } else {
        throw new Error(`Método de compressão ZIP não suportado (${method}) em ${name}`);
      }
    }

    return {
      files,
      names: Object.keys(files),
      text(path) {
        const b = files[path];
        return b ? textDecoder.decode(b) : null;
      },
      json(path) {
        const t = this.text(path);
        return t ? JSON.parse(t) : null;
      },
      blob(path, type) {
        const b = files[path];
        return b ? new Blob([b], { type: type || 'application/octet-stream' }) : null;
      }
    };
  }

  global.FloraZip = {
    createZipBlob,
    readZip,
    crc32
  };
})(typeof window !== 'undefined' ? window : globalThis);
