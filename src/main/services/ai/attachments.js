// Workspace-owned chat images. Renderer input is bytes and opaque ids, never filesystem paths.
const { tr } = require('../../../shared/i18n');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const MAX_IMAGE = 10 * 1024 * 1024;
const MAX_TOTAL = 25 * 1024 * 1024;
const MAX_IMAGES = 10;
const TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const OWNER = 'notehub-ai-image-v1';
const idPattern = /^[a-f0-9]{32}$/;

function guard(file, directory = false) {
  const resolved = path.resolve(file);
  // Trust the selected workspace's canonical root, not OS aliases in its ancestors.
  // All descendants are app-owned and must remain real files/directories.
  let boundary = resolved;
  if (path.basename(resolved) === 'ai-chat.json') boundary = path.dirname(resolved);
  else {
    while (path.basename(boundary) !== 'ai-chat') {
      const parent = path.dirname(boundary);
      if (parent === boundary) throw new Error(tr('AI chat storage must remain inside the workspace.'));
      boundary = parent;
    }
    boundary = path.dirname(boundary);
  }
  const canonical = fs.realpathSync(boundary);
  const relative = path.relative(boundary, resolved);
  const target = path.join(canonical, relative);
  const parts = relative.split(path.sep).filter(Boolean);
  let current = canonical;
  for (const part of parts) {
    current = path.join(current, part);
    if (!fs.existsSync(current)) {
      if (!directory) {
        try {
          if (fs.lstatSync(current).isSymbolicLink()) throw new Error(tr('AI chat storage cannot use symbolic links.'));
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
        return target;
      }
      fs.mkdirSync(current, { mode: 0o700 });
    }
    const stat = fs.lstatSync(current);
    if (stat.isSymbolicLink() || ((current !== target || directory) && !stat.isDirectory()))
      throw new Error(tr('AI chat storage cannot use symbolic links.'));
  }
  return target;
}

function atomic(file, bytes) {
  file = guard(file);
  if (path.basename(file) !== 'ai-chat.json') guard(path.dirname(file), true);
  guard(file);
  const folder = path.dirname(file);
  const stagingFolder = path.basename(folder) === 'files' && path.basename(path.dirname(folder)) === 'ai-chat' ?
    path.join(path.dirname(folder), 'tmp') : path.join(folder, 'ai-chat', 'tmp');
  guard(stagingFolder, true);
  const staging = path.join(stagingFolder, crypto.randomBytes(16).toString('hex') + '.pending');
  try {
    fs.writeFileSync(staging, bytes, { flag: 'wx', mode: 0o600 });
    guard(file);
    fs.renameSync(staging, file);
  } finally {
    if (fs.existsSync(staging)) fs.unlinkSync(staging);
  }
}

function validate(bytes, mime, nativeImage) {
  if (!TYPES[mime]) throw new Error(tr('Images must be PNG, JPEG or WebP.'));
  if (!bytes.length || bytes.length > MAX_IMAGE) throw new Error(tr('Each image must be at most 10 MB and not empty.'));
  let width = 0, height = 0;
  try {
    if (mime === 'image/png') {
      if (!bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) throw new Error();
      let offset = 8, ended = false, imageData = [], header;
      while (offset + 12 <= bytes.length) {
        const length = bytes.readUInt32BE(offset), type = bytes.toString('ascii', offset + 4, offset + 8);
        if (offset + length + 12 > bytes.length || length > MAX_IMAGE) throw new Error();
        const chunk = bytes.subarray(offset + 4, offset + 8 + length);
        let crc = 0xffffffff;
        for (const value of chunk) {
          crc ^= value;
          for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
        }
        if (((crc ^ 0xffffffff) >>> 0) !== bytes.readUInt32BE(offset + 8 + length)) throw new Error();
        if (offset === 8 && (type !== 'IHDR' || length !== 13)) throw new Error();
        if (type === 'IHDR') {
          header = bytes.subarray(offset + 8, offset + 8 + length);
          width = header.readUInt32BE(0); height = header.readUInt32BE(4);
          if (header[10] || header[11] || header[12] > 1) throw new Error();
        }
        if (type === 'IDAT') imageData.push(bytes.subarray(offset + 8, offset + 8 + length));
        offset += length + 12;
        if (type === 'IEND') { ended = length === 0 && offset === bytes.length; break; }
      }
      if (!ended || !imageData.length || !header || width * height > 40000000) throw new Error();
      const decoded = zlib.inflateSync(Buffer.concat(imageData), { maxOutputLength: 200 * 1024 * 1024 });
      const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[header[9]];
      if (!channels || ![1, 2, 4, 8, 16].includes(header[8]) || !decoded.length) throw new Error();
      if (header[12] === 0) {
        const stride = Math.ceil(width * channels * header[8] / 8) + 1;
        if (decoded.length !== stride * height) throw new Error();
        for (let offset = 0; offset < decoded.length; offset += stride) if (decoded[offset] > 4) throw new Error();
      }
    } else if (mime === 'image/jpeg') {
      if (bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) throw new Error();
      let offset = 2, scan = false;
      while (offset < bytes.length - 2) {
        if (bytes[offset++] !== 0xff) throw new Error();
        while (bytes[offset] === 0xff) offset++;
        const marker = bytes[offset++], length = bytes.readUInt16BE(offset);
        if (length < 2 || offset + length > bytes.length) throw new Error();
        if ([0xc0, 0xc1, 0xc2].includes(marker)) {
          if (length < 8) throw new Error();
          height = bytes.readUInt16BE(offset + 3); width = bytes.readUInt16BE(offset + 5);
        }
        if (marker === 0xda) { scan = offset + length < bytes.length - 2; break; }
        offset += length;
      }
      if (!scan) throw new Error();
    } else {
      if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP' ||
          bytes.readUInt32LE(4) + 8 !== bytes.length) throw new Error();
      let offset = 12, image = false;
      while (offset + 8 <= bytes.length) {
        const type = bytes.toString('ascii', offset, offset + 4), length = bytes.readUInt32LE(offset + 4);
        const start = offset + 8;
        if (start + length > bytes.length) throw new Error();
        if (type === 'VP8X' && length === 10) {
          width = bytes.readUIntLE(start + 4, 3) + 1; height = bytes.readUIntLE(start + 7, 3) + 1;
        } else if (type === 'VP8 ' && length >= 10) {
          if (!bytes.subarray(start + 3, start + 6).equals(Buffer.from([0x9d, 0x01, 0x2a]))) throw new Error();
          width = bytes.readUInt16LE(start + 6) & 0x3fff; height = bytes.readUInt16LE(start + 8) & 0x3fff; image = true;
        } else if (type === 'VP8L' && length >= 5) {
          if (bytes[start] !== 0x2f) throw new Error();
          const bits = bytes.readUInt32LE(start + 1);
          width = (bits & 0x3fff) + 1; height = ((bits >>> 14) & 0x3fff) + 1; image = true;
        }
        offset = start + length + (length & 1);
      }
      if (!image || offset !== bytes.length) throw new Error();
    }
    if (!width || !height || width * height > 40000000) throw new Error();
    if (nativeImage) {
      const decoded = nativeImage.createFromBuffer(bytes);
      if (decoded.isEmpty()) throw new Error();
      return decoded.resize({ width: Math.min(width, 320), height: Math.min(height, 240) }).toDataURL();
    }
  } catch (error) {
    throw new Error(tr('That file is not a valid {value} image, or its dimensions are too large.', { value: TYPES[mime].toUpperCase() }));
  }
  return 'data:' + mime + ';base64,' + bytes.toString('base64');
}

module.exports = function createAttachments({ nativeImage } = {}) {
  const workspaces = new Map();
  const state = (workspace) => {
    if (!workspaces.has(workspace)) workspaces.set(workspace, new Map());
    return workspaces.get(workspace);
  };
  const directory = (workspace) => path.join(workspace, 'ai-chat', 'files');
  const metadata = ({ id, name, mime, size }) => ({ id, name, mime, size });
  function load(workspace, id) {
    if (!idPattern.test(id)) throw new Error(tr('Unknown image attachment.'));
    const cached = state(workspace).get(id);
    if (cached) return cached;
    try {
      const file = guard(path.join(directory(workspace), id + '.json'));
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (saved.owner !== OWNER || saved.id !== id || !TYPES[saved.mime] ||
          !Number.isInteger(saved.size) || saved.size < 1 || saved.size > MAX_IMAGE) throw new Error();
      return { ...metadata(saved), persistent: true };
    } catch (error) {
      throw new Error(tr('Image attachment is missing or unsafe. Remove it and attach it again.'));
    }
  }
  function bytes(workspace, image) {
    if (image.bytes) return image.bytes;
    const file = guard(path.join(directory(workspace), image.id + '.' + TYPES[image.mime]));
    if (fs.statSync(file).size !== image.size) throw new Error(tr('Image attachment has changed.'));
    const buffer = fs.readFileSync(file);
    validate(buffer, image.mime, nativeImage);
    return buffer;
  }
  function persist(workspace, image) {
    if (image.persistent) return;
    const folder = directory(workspace);
    const buffer = bytes(workspace, image);
    atomic(path.join(folder, image.id + '.' + TYPES[image.mime]), buffer);
    try {
      atomic(path.join(folder, image.id + '.json'), JSON.stringify({ ...metadata(image), owner: OWNER }));
    } catch (error) {
      fs.unlinkSync(guard(path.join(folder, image.id + '.' + TYPES[image.mime])));
      throw error;
    }
    image.persistent = true;
  }
  function remove(workspace, id) {
    const image = load(workspace, id);
    if (image.persistent) {
      for (const suffix of ['.' + TYPES[image.mime], '.json']) {
        const file = guard(path.join(directory(workspace), id + suffix));
        if (fs.existsSync(file)) fs.unlinkSync(file);
      }
    }
    state(workspace).delete(id);
  }
  return {
    attach(workspace, mode, input) {
      guard(directory(workspace));
      if (!input || !(input.bytes instanceof Uint8Array || input.bytes instanceof ArrayBuffer))
        throw new Error(tr('Attach image bytes, not a file path.'));
      const buffer = Buffer.from(input.bytes instanceof ArrayBuffer ? new Uint8Array(input.bytes) : input.bytes);
      const src = validate(buffer, input.mime, nativeImage);
      const image = {
        id: crypto.randomBytes(16).toString('hex'),
        name: String(input.name || 'Image').replace(/[\u0000-\u001f]/g, '').slice(0, 255),
        mime: input.mime, size: buffer.length, bytes: buffer, pending: true
      };
      state(workspace).set(image.id, image);
      return { ...metadata(image), src };
    },
    preview(workspace, id) {
      const image = load(workspace, id);
      return { ...metadata(image), src: validate(bytes(workspace, image), image.mime, nativeImage) };
    },
    select(workspace, ids) {
      if (!Array.isArray(ids) || ids.length > MAX_IMAGES) throw new Error(tr('Attach at most 10 images per message.'));
      if (new Set(ids).size !== ids.length) throw new Error(tr('The same image was attached twice.'));
      const images = ids.map((id) => load(workspace, id));
      if (images.reduce((total, image) => total + image.size, 0) > MAX_TOTAL)
        throw new Error(tr('Images in one message must total at most 25 MB.'));
      return images.map(metadata);
    },
    hydrate(workspace, images) {
      return images.map((image) => {
        const stored = load(workspace, image.id);
        return { mime: stored.mime, data: bytes(workspace, stored).toString('base64') };
      });
    },
    commit(workspace, mode, images) {
      const changed = [];
      const rollback = () => {
        for (const entry of changed.reverse()) {
          if (!entry.persistent && entry.image.persistent) {
            const buffer = bytes(workspace, entry.image);
            remove(workspace, entry.image.id);
            entry.image.bytes = buffer;
            entry.image.persistent = false;
          }
          entry.image.pending = entry.pending;
          state(workspace).set(entry.image.id, entry.image);
        }
      };
      try {
        for (const image of images) {
          const stored = load(workspace, image.id);
          changed.push({ image: stored, pending: stored.pending, persistent: stored.persistent });
          if (mode === 'workspace') persist(workspace, stored);
          stored.pending = false;
          state(workspace).set(image.id, stored);
        }
      } catch (error) {
        rollback();
        throw error;
      }
      return rollback;
    },
    cleanup(workspace, keep, clear = false) {
      const candidates = new Set(state(workspace).keys());
      const folder = directory(workspace);
      guard(path.dirname(folder));
      if (fs.existsSync(folder)) {
        guard(folder, true);
        for (const name of fs.readdirSync(folder)) {
          if (/^[a-f0-9]{32}\.json$/.test(name)) {
            const id = name.slice(0, 32);
            try { load(workspace, id); candidates.add(id); } catch (error) { /* Not an owned image. */ }
          }
        }
      }
      for (const id of candidates) {
        const image = load(workspace, id);
        if (!keep.has(id) && (clear || !image.pending)) remove(workspace, id);
      }
    },
    remove,
    atomic,
    guard
  };
};
module.exports.validate = validate;
module.exports.limits = { MAX_IMAGE, MAX_TOTAL, MAX_IMAGES };
