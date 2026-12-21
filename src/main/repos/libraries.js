const { tr } = require('../../shared/i18n');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const library = require('../../shared/excalidrawLibrary');

const MAX_MANIFEST_BYTES = 1024 * 1024;
const MAX_TOTAL_BYTES = 100 * 1024 * 1024;
const MAX_CATALOGS = 100;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

module.exports = function createLibraries({ config }) {
  const librariesRoot = path.join(config.rootDir, 'libraries');
  const directory = path.join(librariesRoot, 'excalidraw');
  const manifestPath = path.join(directory, 'manifest.json');

  function ensureDirectory(dir) {
    fs.mkdirSync(dir, { recursive: true });
    const stat = fs.lstatSync(dir);
    if (stat.isSymbolicLink() || !stat.isDirectory())
      throw new Error(tr('The local library folder cannot be a symbolic link.'));
  }

  function ensure() {
    ensureDirectory(librariesRoot);
    ensureDirectory(directory);
  }

  function checkedFile(file) {
    let stat;
    try {
      stat = fs.lstatSync(file);
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error(tr('Local library files cannot be symbolic links.'));
    return stat;
  }

  function readText(file, maxBytes, message) {
    let descriptor;
    try {
      descriptor = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
      const stat = fs.fstatSync(descriptor);
      if (!stat.isFile() || stat.size > maxBytes) throw new Error(message);
      return fs.readFileSync(descriptor, 'utf8');
    } finally {
      if (descriptor != null) fs.closeSync(descriptor);
    }
  }

  function readManifest() {
    ensure();
    const stat = checkedFile(manifestPath);
    if (!stat) {
      const empty = { version: 1, libraries: [] };
      writeManifest(empty);
      return empty;
    }

    let manifest;
    try {
      manifest = JSON.parse(
        readText(manifestPath, MAX_MANIFEST_BYTES, 'The local library manifest is larger than 1 MB.')
      );
    } catch (error) {
      throw new Error(tr('The local library manifest is invalid.'));
    }
    if (
      !manifest ||
      manifest.version !== 1 ||
      !Array.isArray(manifest.libraries) ||
      manifest.libraries.length > MAX_CATALOGS
    )
      throw new Error(tr('The local library manifest is invalid.'));

    const ids = new Set();
    const names = new Set();
    manifest.libraries.forEach((entry) => {
      if (
        !entry ||
        typeof entry !== 'object' ||
        !ID.test(String(entry.id || '')) ||
        ids.has(entry.id) ||
        typeof entry.name !== 'string' ||
        !entry.name.trim() ||
        entry.name.length > 80 ||
        typeof entry.enabled !== 'boolean'
      )
        throw new Error(tr('The local library manifest contains an invalid entry.'));
      const key = entry.name.trim().toLocaleLowerCase();
      if (names.has(key)) throw new Error(tr('The local library manifest has duplicate library names.'));
      ids.add(entry.id);
      names.add(key);
    });
    return manifest;
  }

  const fileFor = (id) => {
    if (!ID.test(String(id || ''))) throw new Error(tr('This local library ID is invalid.'));
    return path.join(directory, id + '.excalidrawlib');
  };

  function readCatalog(entry) {
    const file = fileFor(entry.id);
    const stat = checkedFile(file);
    if (!stat) throw new Error(tr('A local library file is missing. Remove the library and import it again.'));
    const text = readText(file, library.MAX_BYTES, 'A local library file is larger than 20 MB.');
    return { items: library.parse(text).items, text };
  }

  function totalBytes(manifest) {
    return manifest.libraries.reduce((total, entry) => {
      const stat = checkedFile(fileFor(entry.id));
      if (!stat) throw new Error(tr('A local library file is missing. Remove the library and import it again.'));
      return total + stat.size;
    }, 0);
  }

  function version(manifest, files) {
    const hash = crypto.createHash('sha256');
    hash.update(JSON.stringify(manifest));
    files.forEach(({ id, text }) => {
      hash.update('\0' + id + '\0');
      hash.update(text);
    });
    return hash.digest('hex');
  }

  function read() {
    const manifest = readManifest();
    if (totalBytes(manifest) > MAX_TOTAL_BYTES)
      throw new Error(tr('Local Excalidraw libraries are limited to 100 MB in total.'));
    const files = [];
    const catalogs = manifest.libraries.map((entry) => {
      const content = readCatalog(entry);
      files.push({ id: entry.id, text: content.text });
      return { ...entry, itemCount: content.items.length, libraryItems: entry.enabled ? content.items : [] };
    });
    return { catalogs, version: version(manifest, files) };
  }

  function list() {
    const state = read();
    return { catalogs: state.catalogs.map(({ libraryItems, ...entry }) => entry), version: state.version };
  }

  function writeAtomically(file, text) {
    const temporary = file + '.' + crypto.randomUUID() + '.tmp';
    try {
      fs.writeFileSync(temporary, text, { flag: 'wx' });
      fs.renameSync(temporary, file);
    } finally {
      try {
        fs.unlinkSync(temporary);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
  }

  function writeManifest(manifest) {
    writeAtomically(manifestPath, JSON.stringify(manifest, null, 2));
  }

  function find(manifest, id) {
    const entry = manifest.libraries.find((current) => current.id === id);
    if (!entry) throw new Error(tr('Local library not found.'));
    return entry;
  }

  function assertVersion(expected) {
    const current = read();
    if (!expected || expected !== current.version)
      throw new Error(tr('The local libraries changed elsewhere. Reopen this whiteboard before saving library changes.'));
    return current;
  }

  function normalizeName(value, manifest, currentId) {
    const name = String(value || '').trim();
    if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name))
      throw new Error(tr('Library names must be 1 to 80 characters.'));
    if (
      manifest.libraries.some(
        (entry) => entry.id !== currentId && entry.name.toLocaleLowerCase() === name.toLocaleLowerCase()
      )
    )
      throw new Error(tr('A local library already has that name.'));
    return name;
  }

  function nextName(manifest, base) {
    let name = base;
    let suffix = 2;
    while (manifest.libraries.some((entry) => entry.name.toLocaleLowerCase() === name.toLocaleLowerCase()))
      name = base + ' ' + suffix++;
    return name;
  }

  function updateManifest(mutator, expected) {
    const current = assertVersion(expected);
    const manifest = readManifest();
    mutator(manifest, current.catalogs);
    writeManifest(manifest);
    return read();
  }

  function rename(id, name, expected) {
    return updateManifest((manifest) => {
      const entry = find(manifest, id);
      entry.name = normalizeName(name, manifest, id);
      entry.updatedAt = new Date().toISOString();
    }, expected);
  }

  function setEnabled(id, enabled, expected) {
    if (typeof enabled !== 'boolean') throw new Error(tr('Choose whether to enable or disable this library.'));
    return updateManifest((manifest) => {
      const entry = find(manifest, id);
      entry.enabled = enabled;
      entry.updatedAt = new Date().toISOString();
    }, expected);
  }

  function remove(id, expected) {
    let removed;
    const state = updateManifest((manifest) => {
      removed = find(manifest, id);
      manifest.libraries = manifest.libraries.filter((entry) => entry.id !== id);
    }, expected);
    try {
      fs.unlinkSync(fileFor(id));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    return state;
  }

  function importFile(sourcePath) {
    ensure();
    if (typeof sourcePath !== 'string' || path.extname(sourcePath).toLowerCase() !== '.excalidrawlib')
      throw new Error(tr('Choose an .excalidrawlib file.'));
    const stat = checkedFile(path.resolve(sourcePath));
    if (!stat) throw new Error(tr('The selected library file could not be found.'));
    if (stat.size > library.MAX_BYTES) throw new Error(tr('An Excalidraw library must be 20 MB or smaller.'));
    const parsed = library.parse(
      readText(
        path.resolve(sourcePath),
        library.MAX_BYTES,
        'An Excalidraw library must be a regular file no larger than 20 MB.'
      )
    );
    const manifest = readManifest();
    if (manifest.libraries.length >= MAX_CATALOGS) throw new Error(tr('You can keep up to 100 local libraries.'));
    if (totalBytes(manifest) + stat.size > MAX_TOTAL_BYTES)
      throw new Error(tr('Local Excalidraw libraries are limited to 100 MB in total.'));

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const name = normalizeName(
      nextName(manifest, path.basename(sourcePath, path.extname(sourcePath)).slice(0, 70) || 'Library'),
      manifest
    );
    const catalogPath = fileFor(id);
    writeAtomically(catalogPath, library.serialize(parsed.items));
    manifest.libraries.push({ id, name, enabled: true, createdAt: now, updatedAt: now });
    try {
      writeManifest(manifest);
    } catch (error) {
      fs.unlinkSync(catalogPath);
      throw error;
    }
    return read();
  }

  function save({ updates = [], newLibraryItems = [], expectedVersion }) {
    if (!Array.isArray(updates) || !Array.isArray(newLibraryItems))
      throw new Error(tr('Local library changes are invalid.'));
    const current = assertVersion(expectedVersion);
    const manifest = readManifest();
    const seen = new Set();
    const files = [];

    updates.forEach((update) => {
      if (!update || typeof update !== 'object' || seen.has(update.id))
        throw new Error(tr('Local library updates need unique IDs.'));
      seen.add(update.id);
      const entry = find(manifest, update.id);
      if (!entry.enabled) throw new Error(tr('Enable this library before saving changes to it.'));
      const text = library.serialize(update.libraryItems);
      files.push({ entry, text });
    });

    let created = null;
    const newText = newLibraryItems.length ? library.serialize(newLibraryItems) : null;
    if (newText) {
      if (manifest.libraries.length >= MAX_CATALOGS) throw new Error(tr('You can keep up to 100 local libraries.'));
      const now = new Date().toISOString();
      created = {
        id: crypto.randomUUID(),
        name: nextName(manifest, 'My library'),
        enabled: true,
        createdAt: now,
        updatedAt: now
      };
      files.push({ entry: created, text: newText });
      manifest.libraries.push(created);
    }

    if (!files.length) return current;
    const changedIds = new Set(
      files.filter(({ entry }) => !created || entry.id !== created.id).map(({ entry }) => entry.id)
    );
    const previousBytes = manifest.libraries.reduce((total, entry) => {
      if (!changedIds.has(entry.id)) return total;
      const stat = checkedFile(fileFor(entry.id));
      if (!stat) throw new Error(tr('A local library file is missing. Remove the library and import it again.'));
      return total + stat.size;
    }, 0);
    const nextBytes = files.reduce((total, entry) => total + Buffer.byteLength(entry.text), 0);
    const existingManifest = { libraries: manifest.libraries.filter((entry) => !created || entry.id !== created.id) };
    if (totalBytes(existingManifest) - previousBytes + nextBytes > MAX_TOTAL_BYTES)
      throw new Error(tr('Local Excalidraw libraries are limited to 100 MB in total.'));
    try {
      files.forEach(({ entry, text }) => {
        writeAtomically(fileFor(entry.id), text);
        entry.updatedAt = new Date().toISOString();
      });
      writeManifest(manifest);
    } catch (error) {
      if (created) {
        try {
          fs.unlinkSync(fileFor(created.id));
        } catch (cleanupError) {
          if (cleanupError.code !== 'ENOENT') throw cleanupError;
        }
      }
      throw error;
    }
    return read();
  }

  function exportTo(id, destination) {
    const manifest = readManifest();
    const entry = find(manifest, id);
    if (typeof destination !== 'string' || !destination) throw new Error(tr('Choose where to export the library.'));
    const outputPath = destination.toLowerCase().endsWith('.excalidrawlib')
      ? destination
      : destination + '.excalidrawlib';
    const target = path.resolve(outputPath);
    const stat = checkedFile(target);
    if (stat && stat.isDirectory()) throw new Error(tr('Choose a file name for the exported library.'));
    writeAtomically(target, library.serialize(readCatalog(entry).items));
    return { path: target };
  }

  return { exportTo, importFile, list, read, remove, rename, save, setEnabled };
};
