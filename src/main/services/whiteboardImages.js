// Picks, validates and downloads image snapshots for whiteboards.
const { tr } = require('../../shared/i18n');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const dns = require('dns').promises;
const http = require('http');
const https = require('https');
const net = require('net');
const images = require('../../shared/imageResource');

const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 15000;
const MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function ipv4IsPublic(address) {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b, c] = parts;
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || (b === 0 && c === 0) || (b === 0 && c === 2) || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function ipv6Parts(address) {
  let value = address.toLowerCase();
  if (value.includes('.')) {
    const split = value.lastIndexOf(':');
    const ipv4 = value.slice(split + 1).split('.').map(Number);
    if (ipv4.length !== 4 || ipv4.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
    value = value.slice(0, split) + ':' + (((ipv4[0] << 8) | ipv4[1]).toString(16)) + ':' +
      (((ipv4[2] << 8) | ipv4[3]).toString(16));
  }
  const sections = value.split('::');
  if (sections.length > 2) return null;
  const left = sections[0] ? sections[0].split(':') : [];
  const right = sections.length === 2 && sections[1] ? sections[1].split(':') : [];
  const missing = sections.length === 2 ? 8 - left.length - right.length : 0;
  if (missing < 0 || (sections.length === 1 && left.length !== 8)) return null;
  const parts = [...left, ...Array(missing).fill('0'), ...right].map((part) => parseInt(part || '0', 16));
  return parts.length === 8 && parts.every((part) => Number.isInteger(part) && part >= 0 && part <= 0xffff)
    ? parts
    : null;
}

function ipIsPublic(address) {
  const family = net.isIP(address);
  if (family === 4) return ipv4IsPublic(address);
  if (family !== 6) return false;
  const parts = ipv6Parts(address);
  if (!parts) return false;
  if (parts.slice(0, 5).every((part) => part === 0) && parts[5] === 0xffff) {
    const mapped = [(parts[6] >> 8) & 255, parts[6] & 255, (parts[7] >> 8) & 255, parts[7] & 255].join('.');
    return ipv4IsPublic(mapped);
  }
  return (
    parts[0] >= 0x2000 &&
    parts[0] <= 0x3fff &&
    !(parts[0] === 0x2001 && parts[1] === 0x0db8) &&
    !(parts[0] === 0x2001 && parts[1] <= 0x01ff) &&
    !(parts[0] === 0x2002) &&
    !(parts[0] === 0x3fff && parts[1] <= 0x0fff)
  );
}

function parsePublicUrl(value) {
  let url;
  try {
    const raw = String(value || '').trim();
    if (!raw || raw.length > 2048) throw new Error();
    url = new URL(raw);
  } catch (error) {
    throw new Error(tr('Enter a valid public web image address.'));
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  const port = url.port;
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    !hostname ||
    (port && port !== (url.protocol === 'https:' ? '443' : '80')) ||
    /(^|\.)((localhost|local|internal|lan|test|invalid|example|onion)$)/i.test(hostname) ||
    (!net.isIP(hostname) && !hostname.includes('.'))
  )
    throw new Error(tr('Use a public HTTP or HTTPS image address on the standard web port.'));
  url.hash = '';
  return url;
}

function inside(root, file) {
  const relative = path.relative(root, file);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

function createWhiteboardImages({
  dialog,
  shell,
  documents,
  config,
  vault,
  lookup = dns.lookup,
  request = requestImage
}) {
  async function resolvePublic(url) {
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(hostname)) {
      if (!ipIsPublic(hostname)) throw new Error(tr('Images cannot be downloaded from a private or local address.'));
      return { address: hostname, family: net.isIP(hostname) };
    }

    let records,
      timer;
    try {
      records = await Promise.race([
        lookup(hostname, { all: true, verbatim: true }),
        new Promise((resolve, reject) => {
          timer = setTimeout(() => reject(new Error(tr('The image address lookup timed out.'))), 5000);
        })
      ]);
    } catch (error) {
      if (error.message && /timed out/.test(error.message)) throw error;
      throw new Error(tr('The image address could not be reached.'));
    } finally {
      clearTimeout(timer);
    }
    if (!Array.isArray(records) || !records.length || records.some((record) => !ipIsPublic(record.address)))
      throw new Error(tr('Images cannot be downloaded from a private or local address.'));
    return records[0];
  }

  function readLocalFile(filePath, resourceId) {
    if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) throw new Error(tr('Choose a local image file.'));
    let canonical;
    try {
      canonical = fs.realpathSync(filePath);
    } catch (error) {
      throw new Error(tr('The selected image file could not be opened.'));
    }
    if (config && vault) {
      const vaultPaths = [path.join(config.baseDir, 'vault'), config.dir('vault')];
      const inVault = vaultPaths.some((vaultPath) => {
        try {
          return inside(fs.realpathSync(vaultPath), canonical);
        } catch (error) {
          return false;
        }
      });
      if (inVault) {
        if (!vault.status().unlocked)
          throw new Error(tr('The vault is locked. Unlock it and choose the saved image from Documents.'));
        throw new Error(tr('Choose a vault image from Documents so its access checks remain in place.'));
      }
    }
    let descriptor;
    try {
      descriptor = fs.openSync(canonical, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) |
        (fs.constants.O_NONBLOCK || 0));
      const stat = fs.fstatSync(descriptor);
      if (!stat.isFile()) throw new Error(tr('Choose a regular image file.'));
      if (stat.size > images.MAX_BYTES) throw new Error(tr('Images must be at most 10 MB.'));
      const bytes = Buffer.alloc(Math.max(1, stat.size + 1));
      const length = fs.readSync(descriptor, bytes, 0, bytes.length, 0);
      if (length > stat.size) throw new Error(tr('The selected image changed while it was being read.'));
      const data = bytes.subarray(0, length);
      const info = images.inspect(data);
      return {
        dataURL: 'data:' + info.mimeType + ';base64,' + data.toString('base64'),
        height: info.height,
        mimeType: info.mimeType,
        name: path.basename(canonical),
        source: { kind: 'image', resourceId: resourceId || crypto.randomUUID(), path: canonical },
        width: info.width
      };
    } catch (error) {
      if (error.code === 'ELOOP' || error.code === 'EACCES' || error.code === 'EPERM')
        throw new Error(tr('The selected image file is not accessible.'));
      throw error;
    } finally {
      if (descriptor != null) fs.closeSync(descriptor);
    }
  }

  async function pickLocal(defaultPath, resourceId) {
    const selected = await dialog.showOpenDialog({
      properties: ['openFile'],
      defaultPath: typeof defaultPath === 'string' && path.isAbsolute(defaultPath) ? defaultPath : undefined,
      filters: [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
    });
    if (selected.canceled || !selected.filePaths.length) return null;
    return readLocalFile(selected.filePaths[0], resourceId);
  }

  function fromDocument(id, resourceId, allowVault = false) {
    const documentId = Number(id);
    if (!Number.isSafeInteger(documentId) || documentId < 1) throw new Error(tr('Choose a saved image document.'));
    const result = documents.bytes(documentId);
    if (result.error === 'locked') throw new Error(tr('The vault is locked. Unlock it before inserting this image.'));
    if (result.error === 'missing') throw new Error(tr('The saved image is no longer available.'));
    if (result.error === 'too-large') throw new Error(tr('Images must be at most 10 MB.'));
    if (result.error || !result.bytes) throw new Error(tr('The saved image could not be read.'));
    if (result.storageMode === 'vault' && !allowVault) return { needsVaultConfirmation: true };
    const bytes = Buffer.from(result.bytes);
    const info = images.inspect(bytes, result.mime);
    return {
      dataURL: 'data:' + info.mimeType + ';base64,' + bytes.toString('base64'),
      height: info.height,
      mimeType: info.mimeType,
      name: result.name,
      source: { kind: 'image', resourceId: resourceId || 'document-' + documentId, id: String(documentId) },
      width: info.width
    };
  }

  async function download(rawUrl, resourceId, redirects = 0, originalUrl = String(rawUrl)) {
    if (redirects > MAX_REDIRECTS) throw new Error(tr('The image address redirected too many times.'));
    const url = parsePublicUrl(rawUrl);
    const destination = await resolvePublic(url);
    let response;
    try {
      response = await request(url, destination);
    } catch (error) {
      if (error.message && /timed out|large|public|private|local/i.test(error.message)) throw error;
      throw new Error(tr('The image could not be downloaded from that address.'));
    }
    if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
      const location = response.headers.location;
      if (!location) throw new Error(tr('The image address returned an invalid redirect.'));
      try {
        return download(new URL(location, url).href, resourceId, redirects + 1, originalUrl);
      } catch (error) {
        throw new Error(tr('The image address returned an invalid redirect.'));
      }
    }
    if (response.statusCode !== 200) throw new Error(tr('The image address did not return an image.'));
    const mimeType = String(response.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!MIME_TYPES.has(mimeType)) throw new Error(tr('The address must return a PNG, JPEG or WebP image.'));
    const bytes = Buffer.from(response.body);
    const info = images.inspect(bytes, mimeType);
    return {
      dataURL: 'data:' + info.mimeType + ';base64,' + bytes.toString('base64'),
      height: info.height,
      mimeType: info.mimeType,
      name: path.basename(url.pathname) || 'image',
      source: { kind: 'image', resourceId: resourceId || crypto.randomUUID(), url: originalUrl },
      width: info.width
    };
  }

  async function refresh(source) {
    if (!source || source.kind !== 'image' || typeof source.resourceId !== 'string')
      throw new Error(tr('The image source is no longer available.'));
    if (source.id != null) return fromDocument(source.id, source.resourceId);
    if (typeof source.url === 'string') return download(source.url, source.resourceId);
    if (typeof source.path === 'string') return pickLocal(source.path, source.resourceId);
    throw new Error(tr('The image source is no longer available.'));
  }

  async function openSource(source) {
    if (!source || source.kind !== 'image') throw new Error(tr('The image source is no longer available.'));
    if (source.id != null) {
      const result = documents.open(Number(source.id));
      if (!result.ok)
        throw new Error(result.error === 'missing' ? tr('The saved image is no longer available.') : result.error);
      const error = await shell.openPath(result.path);
      if (error) throw new Error(tr('The source image could not be opened.'));
      return { ok: true };
    }
    if (typeof source.url === 'string') {
      const url = parsePublicUrl(source.url);
      await resolvePublic(url);
      await shell.openExternal(url.href);
      return { ok: true };
    }
    if (typeof source.path === 'string') {
      const validated = readLocalFile(source.path, source.resourceId);
      const error = await shell.openPath(validated.source.path);
      if (error) throw new Error(tr('The source image could not be opened.'));
      return { ok: true };
    }
    throw new Error(tr('The image source is no longer available.'));
  }

  return {
    pickLocal: () => pickLocal(),
    fromDocument: (id, allowVault) => fromDocument(id, null, allowVault),
    download: (url) => download(url),
    refresh,
    openSource
  };
}

function requestImage(url, destination) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const request = client.request(
      {
        hostname: url.hostname.replace(/^\[|\]$/g, ''),
        port: url.port || undefined,
        method: 'GET',
        path: url.pathname + url.search,
        agent: false,
        headers: { Accept: 'image/png, image/jpeg, image/webp', 'User-Agent': 'NoteHub/whiteboard-image' },
        // Pinned to the checked address. Node asks for a list when options.all is set (it does since Node 20).
        lookup: (_hostname, options, callback) =>
          options && options.all
            ? callback(null, [{ address: destination.address, family: destination.family }])
            : callback(null, destination.address, destination.family)
      },
      (response) => {
        const statusCode = Number(response.statusCode) || 0;
        const headers = response.headers || {};
        if ([301, 302, 303, 307, 308].includes(statusCode)) {
          response.destroy();
          resolve({ statusCode, headers, body: Buffer.alloc(0) });
          return;
        }
        if (statusCode !== 200) {
          response.destroy();
          resolve({ statusCode, headers, body: Buffer.alloc(0) });
          return;
        }
        const mimeType = String(headers['content-type'] || '').split(';')[0].trim().toLowerCase();
        const size = Number(headers['content-length']);
        if (!MIME_TYPES.has(mimeType) || (Number.isFinite(size) && size > images.MAX_BYTES)) {
          response.destroy();
          reject(new Error(tr('The address must return a PNG, JPEG or WebP image at most 10 MB.')));
          return;
        }
        const chunks = [];
        let length = 0;
        response.on('data', (chunk) => {
          length += chunk.length;
          if (length > images.MAX_BYTES) {
            response.destroy(new Error(tr('The downloaded image is larger than 10 MB.')));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () => resolve({ statusCode, headers, body: Buffer.concat(chunks) }));
        response.on('error', reject);
      }
    );
    request.setTimeout(TIMEOUT_MS, () => request.destroy(new Error(tr('The image download timed out.'))));
    request.on('error', reject);
    request.end();
  });
}

createWhiteboardImages.parsePublicUrl = parsePublicUrl;
createWhiteboardImages.ipIsPublic = ipIsPublic;
module.exports = createWhiteboardImages;
