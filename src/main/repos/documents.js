const { tr } = require('../../shared/i18n');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const F = require('../services/files');

// Documents: SQLite stores a reference (mode, path, hash, size, text). The file lives on disk
// ('copy' in the docs folder, 'vault' encrypted, or 'link' at its original location).
/** Creates document metadata and file-storage operations for copied, linked, and encrypted documents. */
module.exports = function createDocuments({ db, config, vault, search, items }) {
  const now = () => new Date().toISOString();
  const row = (id) => db.prepare('SELECT * FROM documents WHERE item_id = ?').get(id);
  const abs = (d) => config.resolve(d.path);
  const maxBytes = () => Math.max(1, Number(config.data.maxFileMB) || 50) * 1048576;
  const safeName = (n) =>
    String(n || 'file')
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 120) || 'file';

  // Puts the file where its mode says. Runs before any database change, so a failure leaves nothing half-done.
  function store(sourcePath, mode, name, st) {
    if (mode !== 'link' && st.size > maxBytes()) {
      throw new Error(
        tr('File is larger than {value} MB. Keep it at its original location, or raise the limit in Settings > Storage.', { value: Math.round(maxBytes() / 1048576) })
      );
    }

    if (mode === 'vault' && !vault.status().unlocked) throw new Error(tr('Vault is locked'));

    if (mode === 'link') return { stored: sourcePath, text: F.extractText(sourcePath) };

    if (mode === 'copy') {
      const d = new Date(),
        dir = path.join(config.dir('docs'), String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'));
      const dest = F.copyInto(sourcePath, dir);
      return { stored: config.toStored(dest), text: F.extractText(dest) };
    }

    return { stored: config.toStored(vault.encryptFile(sourcePath, name)), text: '' };
  }

  async function withTemp(bytes, name, fn) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-paste-'));
    const p = path.join(dir, safeName(name));
    fs.writeFileSync(p, Buffer.from(bytes));

    try {
      return await fn(p);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  async function add({ sourcePath, mode, tags, title, originalPath }) {
    mode = mode || config.data.defaultStorageMode;
    const st = fs.statSync(sourcePath);

    if (!st.isFile()) throw new Error(tr('Not a file: {sourcePath}', { sourcePath: sourcePath }));

    const name = path.basename(sourcePath);
    const sha = await F.sha256File(sourcePath);
    const { stored, text } = store(sourcePath, mode, name, st);
    const item = items.create({ type: 'document', title: title || name, tags, extractedText: text });
    db.prepare(
      `INSERT INTO documents(item_id, storage_mode, path, original_path, file_name, mime, size, sha256, extracted_text, added_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`
    ).run(
      item.id,
      mode,
      stored,
      originalPath !== undefined ? originalPath : sourcePath,
      name,
      F.mimeOf(name),
      st.size,
      sha,
      text,
      now()
    );
    search.reindex(item.id, text);
    return items.get(item.id);
  }

  // Pasted content has no path: write it to a temp file, store it like any other file, remove the temp file.
  function addBytes({ bytes, name, title, mode, tags, originalPath }) {
    return withTemp(bytes, name, (p) =>
      add({
        sourcePath: p,
        mode: !mode || mode === 'link' ? 'copy' : mode,
        tags,
        title,
        originalPath: originalPath || null
      })
    );
  }

  // Is this content, or this name, already a resource? Used to offer "use existing" and "replace".
  async function inspect({ path: filePath, bytes, sha256, title }) {
    let sha = sha256 || null,
      size = 0;

    if (!sha && bytes) {
      sha = crypto.createHash('sha256').update(Buffer.from(bytes)).digest('hex');
      size = bytes.byteLength;
    } else if (!sha && filePath) {
      sha = await F.sha256File(filePath);
      size = fs.statSync(filePath).size;
    }

    const byHash = sha ? db.prepare('SELECT item_id FROM documents WHERE sha256 = ? LIMIT 1').get(sha) : null;
    const byName = title
      ? db
          .prepare(
            'SELECT d.item_id FROM documents d JOIN items i ON i.id = d.item_id WHERE lower(i.title) = lower(?) AND (? IS NULL OR d.sha256 <> ?) LIMIT 1'
          )
          .get(title, sha, sha)
      : null;
    return {
      sha256: sha,
      size,
      sameHash: byHash ? items.get(byHash.item_id) : null,
      sameName: byName ? items.get(byName.item_id) : null
    };
  }

  function moveFile(from, to) {
    try {
      fs.renameSync(from, to);
    } catch (e) {
      try {
        fs.copyFileSync(from, to);
        fs.unlinkSync(from);
      } catch (e2) {
        /* nothing to keep */
      }
    }
  }

  // Same resource, new content: every note using it shows the new file. The previous file is kept in docs/.versions/<id>/.
  async function replace({ id, sourcePath, name }) {
    const d = row(id);

    if (!d) throw new Error(tr('Not a document'));

    if (d.storage_mode === 'link')
      throw new Error(tr('Linked files cannot be replaced. Add the new file as a separate resource.'));

    const st = fs.statSync(sourcePath),
      nm = name || path.basename(sourcePath);
    const sha = await F.sha256File(sourcePath);
    const { stored, text } = store(sourcePath, d.storage_mode, nm, st);
    const oldPath = abs(d),
      vdir = path.join(config.dir('docs'), '.versions', String(id));
    fs.mkdirSync(vdir, { recursive: true });

    if (fs.existsSync(oldPath)) moveFile(oldPath, path.join(vdir, 'v' + d.version + '-' + path.basename(oldPath)));

    db.prepare(
      "UPDATE documents SET path = ?, file_name = ?, mime = ?, size = ?, sha256 = ?, extracted_text = ?, version = version + 1, status = 'ok' WHERE item_id = ?"
    ).run(stored, nm, F.mimeOf(nm), st.size, sha, text, id);
    return items.update(id, {});
  }
  function replaceBytes({ id, bytes, name }) {
    return withTemp(bytes, name, (p) => replace({ id, sourcePath: p, name }));
  }

  // Returns the path for the shell layer to open. Vault files are decrypted to a temp copy first.
  function open(id) {
    const d = row(id);

    if (!d) return { ok: false, error: 'Not a document' };

    const p = abs(d);

    if (!fs.existsSync(p)) {
      db.prepare("UPDATE documents SET status = 'missing' WHERE item_id = ?").run(id);
      return { ok: false, error: 'missing' };
    }

    return { ok: true, path: d.storage_mode === 'vault' ? vault.decryptToTemp(p, d.file_name) : p };
  }
  function reveal(id) {
    const d = row(id);

    if (!d || d.storage_mode === 'vault') return { ok: false, error: 'Not available for vault files' };

    return { ok: true, path: abs(d) };
  }
  function locate(id, newPath) {
    if (!fs.existsSync(newPath)) throw new Error(tr('File not found'));

    const d = row(id);
    const stored = d.storage_mode === 'link' ? newPath : config.toStored(newPath);
    db.prepare("UPDATE documents SET path = ?, status = 'ok' WHERE item_id = ?").run(stored, id);
    return items.get(id);
  }
  function preview(id) {
    const d = row(id);

    if (!d) return { kind: 'none' };

    const p = abs(d);

    if (!fs.existsSync(p)) return { kind: 'missing' };

    const read = () => (d.storage_mode === 'vault' ? vault.decryptBuffer(p) : fs.readFileSync(p));

    try {
      if (d.mime && d.mime.startsWith('image/') && d.size < 10 * 1024 * 1024)
        return { kind: 'image', src: `data:${d.mime};base64,${read().toString('base64')}` };

      if (F.isText(d.file_name) && d.size < F.MAX_TEXT * 5)
        return { kind: 'text', text: read().toString('utf8').slice(0, 20000) };
    } catch (e) {
      return { kind: 'locked' };
    }

    return { kind: 'none' };
  }
  // The file's bytes for the preview (office files up to 25 MB, audio and video up to 200 MB).
  function bytes(id) {
    const d = row(id);

    if (!d) return { error: 'missing' };

    const cap = /\.(mp4|webm|mov|m4v|mp3|wav|ogg|m4a|aac|flac)$/i.test(d.file_name) ? 200 * 1048576 : 25 * 1048576;

    if (d.size > cap) return { error: 'too-large', size: d.size };

    const p = abs(d);

    if (!fs.existsSync(p)) return { error: 'missing' };

    try {
      return {
        name: d.file_name,
        mime: d.mime,
        storageMode: d.storage_mode,
        bytes: new Uint8Array(d.storage_mode === 'vault' ? vault.decryptBuffer(p) : fs.readFileSync(p))
      };
    } catch (e) {
      return { error: 'locked' };
    }
  }
  // Image bytes for the nh://res/<id> protocol. Only images are served.
  function readBytes(id) {
    const d = row(id);

    if (!d) return { error: 404 };

    if (!/^image\//.test(d.mime || '')) return { error: 415 };

    const p = abs(d);

    if (!fs.existsSync(p)) return { error: 404 };

    try {
      return { mime: d.mime, buffer: d.storage_mode === 'vault' ? vault.decryptBuffer(p) : fs.readFileSync(p) };
    } catch (e) {
      return { error: 403 };
    }
  }
  function checkMissing() {
    let missing = 0;

    for (const d of db.prepare('SELECT * FROM documents').all()) {
      const ok = fs.existsSync(abs(d));

      if (!ok) missing++;

      db.prepare('UPDATE documents SET status = ? WHERE item_id = ?').run(ok ? 'ok' : 'missing', d.item_id);
    }

    return { missing };
  }
  // Called before an item is deleted: managed copies go with it, linked originals are never touched.
  function removeFiles(id) {
    const d = row(id);

    if (!d || d.storage_mode === 'link') return;

    try {
      fs.unlinkSync(abs(d));
    } catch (e) {
      /* already gone */
    }
  }

  return {
    add,
    addBytes,
    inspect,
    replace,
    replaceBytes,
    open,
    reveal,
    locate,
    preview,
    bytes,
    readBytes,
    checkMissing,
    removeFiles,
    rowOf: row,
    absPath: abs
  };
};
