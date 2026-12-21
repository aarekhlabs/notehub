// Bounded local diagram sources and chart data, relative to persisted note/wiki files.
// Synchronous read/create/write return {path, source, version}; paths remain context-relative and
// versions hash UTF-8 source with SHA-256. data returns raw text. Errors never silently create files.
const { tr } = require('../../shared/i18n');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Wiki = require('../../shared/wiki');

const SOURCE_LIMIT = 2 * 1024 * 1024;
const DATA_LIMIT = 5 * 1024 * 1024;
const SOURCE_EXTENSIONS = new Set([
  '.dot', '.gv', '.json', '.nomnoml', '.bob', '.txt', '.edn', '.puml', '.plantuml', '.mmd', '.mermaid'
]);
const DATA_EXTENSIONS = new Set(['.csv', '.tsv', '.json']);
const hash = (source) => crypto.createHash('sha256').update(source, 'utf8').digest('hex');
const inside = (root, file) => {
  const relative = path.relative(root, file);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
};

module.exports = function createDiagramFiles({ config, items, wiki }) {
  // Config.dir creates folders, so mirror its path lookup without its side effect on reads.
  const folder = (name) => {
    const stored = config.data && config.data.subfolders && config.data.subfolders[name];
    return path.resolve(config.baseDir, stored || name);
  };
  const fail = (error) => {
    if (error.code === 'ENOENT') throw new Error(tr('File not found'));
    if (error.code === 'EEXIST') throw new Error(tr('A file already exists at this path; nothing was overwritten'));
    if (error.code === 'EACCES' || error.code === 'EPERM') throw new Error(tr('Permission denied for this file'));
    if (error.code === 'ENOTDIR') throw new Error(tr('A parent path is not a folder'));
    if (error.code === 'ELOOP') throw new Error(tr('Unsafe symbolic link'));
    throw error;
  };

  function scope() {
    const root = path.resolve(config.baseDir);
    const realRoot = fs.realpathSync(root);
    const vaults = [path.join(root, 'vault'), folder('vault')];
    const realVaults = vaults.map((vault) => {
      // Resolve existing ancestors too: a configured vault can sit below an alias.
      let parent = vault;
      const suffix = [];
      while (!fs.existsSync(parent) && parent !== path.dirname(parent)) {
        suffix.unshift(path.basename(parent));
        parent = path.dirname(parent);
      }
      return path.resolve(fs.realpathSync(parent), ...suffix);
    });
    return { root, realRoot, vaults, realVaults };
  }

  function check(file, bounds, allowMissing = false) {
    if (!inside(bounds.root, file)) throw new Error(tr('Path must stay inside the current workspace'));
    if (bounds.vaults.some((vault) => inside(vault, file))) throw new Error(tr('Vault files are not accessible'));

    let current = bounds.root;
    const parts = path.relative(bounds.root, file).split(path.sep).filter(Boolean);
    for (const part of parts) {
      current = path.join(current, part);
      try {
        const real = fs.realpathSync(current);
        if (!inside(bounds.realRoot, real)) throw new Error(tr('Symbolic link leaves the current workspace'));
        if (bounds.realVaults.some((vault) => inside(vault, real))) throw new Error(tr('Vault files are not accessible'));
      } catch (error) {
        if (error.code === 'ENOENT' && allowMissing) {
          // A dangling link is not an absent, safe parent.
          try {
            if (fs.lstatSync(current).isSymbolicLink()) throw new Error(tr('Unsafe dangling symbolic link'));
          } catch (missing) {
            if (missing.code !== 'ENOENT') throw missing;
          }
          continue;
        }
        throw error;
      }
    }
    return file;
  }

  function noteFolder(context, bounds) {
    if (!context || typeof context !== 'object') throw new Error(tr('A note or wiki page context is required'));
    const isItem = Object.hasOwn(context, 'itemId');
    const isWiki = Object.hasOwn(context, 'wiki') || Object.hasOwn(context, 'path');
    if (isItem === isWiki) throw new Error(tr('Use either a note itemId or a wiki and page path'));

    let file;
    if (isItem) {
      const id = Number(context.itemId);
      if (!Number.isSafeInteger(id) || id < 1) throw new Error(tr('Invalid note itemId'));
      if (!items || !items.get(id)) throw new Error(tr('Note not found'));
      // fileStore.sync/rebuild persist items/<id>.md; items.get has no file_path field.
      file = path.join(folder('items'), id + '.md');
    } else {
      if (typeof context.wiki !== 'string' || typeof context.path !== 'string' || !context.path)
        throw new Error(tr('A wiki name and page path are required'));
      const names = [context.wiki, ...context.path.split('/')];
      for (const name of names) {
        const error = Wiki.invalidName(name);
        if (error) throw new Error(tr('Invalid wiki page: {error}', { error: error }));
      }
      // wiki.read deliberately hides missing pages; use its authoritative file layout instead.
      file = path.join(folder('wikis'), context.wiki, context.path + '.md');
    }
    check(file, bounds);
    if (!fs.statSync(file).isFile()) throw new Error(tr('The note or wiki page is not a regular file'));
    return path.dirname(file);
  }

  function locate(context, relativePath, extensions, allowMissing) {
    if (typeof relativePath !== 'string' || !relativePath.trim() ||
        /[\\:\u0000-\u001f]/.test(relativePath) ||
        path.isAbsolute(relativePath) || path.win32.isAbsolute(relativePath))
      throw new Error(tr('Use a local relative file path, not an absolute path or URL'));
    if (!extensions.has(path.extname(relativePath).toLowerCase())) throw new Error(tr('Unsupported file extension'));
    const bounds = scope();
    const base = noteFolder(context, bounds);
    const file = check(path.resolve(base, relativePath), bounds, allowMissing);
    if (extensions === SOURCE_EXTENSIONS) protectSource(file, bounds);
    return { file, bounds, path: path.relative(base, file).split(path.sep).join('/') };
  }

  function protectSource(file, bounds) {
    const reservedNames = new Set(['config.json', 'workspace.json', 'app.json', '.order.json']);
    const managedFolders = ['data', 'tables', 'backups', 'vault']
      .flatMap((name) => [path.join(bounds.root, name), folder(name)]);
    // Resolve each existing component, including aliases to managed folders or metadata.
    let current = bounds.root;
    const candidates = [file];
    for (const part of path.relative(bounds.root, file).split(path.sep).filter(Boolean)) {
      current = path.join(current, part);
      try {
        const real = fs.realpathSync(current);
        candidates.push(real);
        if (fs.lstatSync(current).isSymbolicLink()) {
          const suffix = path.relative(current, file);
          candidates.push(path.resolve(real, suffix));
        }
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    const protectedFolders = managedFolders.flatMap((managed) => {
      try {
        return [managed, fs.realpathSync(managed)];
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return [managed];
      }
    });
    if (candidates.some((candidate) =>
      reservedNames.has(path.basename(candidate).toLowerCase()) ||
      protectedFolders.some((managed) => inside(managed, candidate))))
      throw new Error(tr('Managed workspace metadata cannot be used as a diagram source'));
  }

  function text(file, bounds, limit) {
    check(file, bounds);
    if (limit === SOURCE_LIMIT) protectSource(file, bounds);
    // Open the checked canonical target without following a replacement final symlink.
    const canonical = fs.realpathSync(file);
    const descriptor = fs.openSync(canonical,
      fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
    try {
      const stat = fs.fstatSync(descriptor);
      if (!stat.isFile()) throw new Error(tr('Path is not a regular file'));
      if (stat.size > limit) throw new Error(tr('File exceeds the {mb} MB size limit', { mb: limit / 1024 / 1024 }));
      const buffer = Buffer.alloc(limit + 1);
      let length = 0;
      while (length < buffer.length) {
        const count = fs.readSync(descriptor, buffer, length, buffer.length - length, null);
        if (!count) break;
        length += count;
      }
      if (length > limit) throw new Error(tr('File exceeds the {mb} MB size limit', { mb: limit / 1024 / 1024 }));
      return buffer.toString('utf8', 0, length);
    } finally {
      fs.closeSync(descriptor);
    }
  }

  function sourceText(source) {
    if (typeof source !== 'string') throw new Error(tr('Diagram source must be text'));
    if (Buffer.byteLength(source, 'utf8') > SOURCE_LIMIT) throw new Error(tr('Diagram source exceeds the 2 MB size limit'));
    return source;
  }
  const result = (location, source) => ({ path: location.path, source, version: hash(source) });
  const protect = (operation) => (...args) => {
    try {
      return operation(...args);
    } catch (error) {
      return fail(error);
    }
  };

  return {
    read: protect((context, relativePath) => {
      const location = locate(context, relativePath, SOURCE_EXTENSIONS, false);
      return result(location, text(location.file, location.bounds, SOURCE_LIMIT));
    }),
    create: protect((context, relativePath, source) => {
      sourceText(source);
      const location = locate(context, relativePath, SOURCE_EXTENSIONS, true);
      const parent = path.dirname(location.file);
      let current = location.bounds.root;
      for (const part of path.relative(current, parent).split(path.sep).filter(Boolean)) {
        current = path.join(current, part);
        check(current, location.bounds, true);
        try {
          fs.mkdirSync(current);
        } catch (error) {
          if (error.code !== 'EEXIST') throw error;
        }
        check(current, location.bounds);
        if (!fs.statSync(current).isDirectory()) throw new Error(tr('A parent path is not a folder'));
      }
      check(location.file, location.bounds, true);
      protectSource(location.file, location.bounds);
      const descriptor = fs.openSync(location.file, 'wx');
      try {
        fs.writeFileSync(descriptor, source, 'utf8');
      } catch (error) {
        fs.unlinkSync(location.file);
        throw error;
      } finally {
        fs.closeSync(descriptor);
      }
      return result(location, source);
    }),
    write: protect((context, relativePath, source, expectedVersion) => {
      sourceText(source);
      if (typeof expectedVersion !== 'string' || !/^[a-f0-9]{64}$/.test(expectedVersion))
        throw new Error(tr('An expected source version is required before saving'));
      const location = locate(context, relativePath, SOURCE_EXTENSIONS, false);
      const verify = () => {
        if (hash(text(location.file, location.bounds, SOURCE_LIMIT)) !== expectedVersion)
          throw new Error(tr('File conflict: the source changed; reload it before saving'));
      };
      verify();
      const canonical = fs.realpathSync(location.file);
      const temporary = path.join(path.dirname(canonical), '.diagram-' + crypto.randomUUID() + '.tmp');
      let created = false;
      try {
        const descriptor = fs.openSync(temporary, 'wx', fs.statSync(canonical).mode & 0o777);
        created = true;
        try {
          fs.writeFileSync(descriptor, source, 'utf8');
          fs.fsyncSync(descriptor);
        } finally {
          fs.closeSync(descriptor);
        }
        verify();
        if (fs.realpathSync(location.file) !== canonical) throw new Error(tr('File conflict: the source path changed'));
        fs.renameSync(temporary, canonical);
        created = false;
      } finally {
        if (created) fs.unlinkSync(temporary);
      }
      return result(location, source);
    }),
    data: protect((context, relativePath) => {
      const location = locate(context, relativePath, DATA_EXTENSIONS, false);
      return text(location.file, location.bounds, DATA_LIMIT);
    })
  };
};
