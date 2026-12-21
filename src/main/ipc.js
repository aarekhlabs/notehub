const { tr } = require('../shared/i18n');
const channels = require('../shared/channels');
const exportList = require('./services/exportList');
const createLinkPreview = require('./services/linkPreview');
const path = require('path');
const templates = require('./services/templates');
const fs = require('fs');
const { pathToFileURL, fileURLToPath } = require('url');
const rendererPath = path.resolve(__dirname, '../renderer/index.html');
const rendererUrl = pathToFileURL(rendererPath).href;
const buildNumber = String(require('../../package.json').buildNumber || '1');

function isRendererFrame(frame) {
  if (!frame || frame.parent !== null) return false;

  try {
    const url = new URL(frame.url);

    if (url.protocol !== 'file:') return false;

    url.search = '';
    url.hash = '';
    return path.resolve(fileURLToPath(url)) === rendererPath;
  } catch (e) {
    return false;
  }
}

// Maps every channel in shared/channels.js to a handler. Registration fails loudly if one is missing.
module.exports = function registerIpc({ ipcMain, dialog, shell, app, config, repos, vault, ai, whiteboardImages, languages, onSettings }) {
  const linkPreview = createLinkPreview({ config });
  const { items, taxonomy, documents, search, tree, tasks, whiteboards, fields, libraries } = repos;
  const backup = require('./services/backup')({ config, files: repos.files, version: app.getVersion() });
  const diagramFiles = require('./services/diagramFiles')({ config, items, wiki: repos.wiki });
  const cleanFolder = (p) =>
    String(p || '')
      .split('/')
      .map((s) => s.trim().replace(/[\\:*?"<>|]/g, ''))
      .filter(Boolean)
      .join('/');
  const registry = () => config.data.documentFolders || [];
  const folderList = () => {
    const m = new Map(),
      add = (p, n) => {
        const parts = p.split('/');

        for (let i = 1; i <= parts.length; i++) {
          const q = parts.slice(0, i).join('/');

          if (!m.has(q)) m.set(q, 0);
        }

        m.set(p, m.get(p) + n);
      };
    registry().forEach((p) => add(p, 0));
    items.folderCounts().forEach((r) => add(r.path, r.count));
    return [...m].map(([path, count]) => ({ path, count })).sort((a, b) => a.path.localeCompare(b.path));
  };
  const dirs = () => ({ docs: config.dir('docs'), lists: config.dir('lists'), vault: config.dir('vault') });

  const H = {
    'items:list': (f) => items.list(f || {}),
    'items:get': (id) => items.get(id),
    'items:create': (d) => items.create(d),
    'items:update': (id, patch) => {
      const r = items.update(id, patch);

      if (patch && patch.title != null) {
        const it = items.get(id);

        if (it && it.type === 'table') repos.tables.ensure(id, it.title);
      }

      return r;
    },
    'items:delete': (id) => repos.removeItem(id),
    'items:related': (id) => items.related(id),
    'items:calendar': (o) => items.calendar(o),
    'items:blockers': (id) => tasks.deps.openBlockers(id),

    'checklist:list': (id) => tasks.checklist.list(id),
    'checklist:add': (id, text, o) => tasks.checklist.add(id, text, o),
    'checklist:update': (id, p) => tasks.checklist.update(id, p),
    'checklist:delete': (id) => tasks.checklist.remove(id),
    'checklist:reorder': (id, ids) => tasks.checklist.reorder(id, ids),

    'deps:get': (id) => tasks.deps.get(id),
    'deps:add': (o) => tasks.deps.add(o),
    'deps:remove': (id) => tasks.deps.remove(id),
    'deps:edges': (ids) => tasks.deps.edges(ids),
    'deps:graph': (id, depth) => tasks.deps.graph(id, depth),

    'fields:list': () => fields.list(),
    'fields:create': (o) => fields.create(o),
    'fields:update': (id, o) => fields.update(id, o),
    'fields:delete': (id) => fields.remove(id),
    'fields:reorder': (ids) => fields.reorder(ids),
    'fields:get': (entity, id, target) => fields.get(entity, id, target),
    'fields:set': (fid, entity, id, v) => fields.set(fid, entity, id, v),
    'fields:values': (entity, ids, fids) => fields.values(entity, ids, fids),

    'wiki:wikis': () => repos.wiki.wikis(),
    'wiki:meta': (w) => repos.wiki.meta(w),
    'wiki:find': (w, q) => repos.wiki.find(w, q),
    'wiki:createWiki': (n) => repos.wiki.createWiki(n),
    'wiki:renameWiki': (o, n) => repos.wiki.renameWiki(o, n),
    'wiki:deleteWiki': (n) => repos.wiki.deleteWiki(n),
    'wiki:tree': (w) => repos.wiki.tree(w),
    'wiki:read': (w, p) => repos.wiki.read(w, p),
    'wiki:write': (w, p, t) => repos.wiki.write(w, p, t),
    'wiki:createPage': (w, parent, n) => repos.wiki.createPage(w, parent, n),
    'wiki:renamePage': (w, p, n) => repos.wiki.renamePage(w, p, n),
    'wiki:deletePage': (w, p) => repos.wiki.deletePage(w, p),
    'wiki:reorder': (w, parent, names) => repos.wiki.reorder(w, parent, names),
    'wiki:backlinks': (w, p) => repos.wiki.backlinks(w, p),
    'wiki:search': (q) => repos.wiki.search(q),
    'wiki:pageMeta': (w, p) => repos.wiki.pageMeta(w, p),
    'wiki:setPageMeta': (w, p, patch) => repos.wiki.setPageMeta(w, p, patch),
    'wiki:pagesWith': (key, value) => {
      if (!['tags', 'people', 'links'].includes(key)) throw new Error(tr('Unknown page field'));

      return repos.wiki.pagesWith(key, value);
    },
    'files:rebuild': () => repos.files.rebuild(),
    'files:report': () => repos.files.report(),
    'backup:create': () => backup.create(),
    'backup:info': (dir) => backup.info(dir),
    'backup:restore': (dir) => {
      const r = backup.restore(dir);
      app.relaunch();
      app.exit(0);
      return r;
    },
    'diagrams:list': () => repos.diagrams.list(),
    'diagrams:read': (f) => repos.diagrams.read(f),
    'diagrams:write': (f, json) => repos.diagrams.write(f, json),
    'diagramFiles:read': (context, file) => diagramFiles.read(context, file),
    'diagramFiles:create': (context, file, source) => diagramFiles.create(context, file, source),
    'diagramFiles:write': (context, file, source, version) => diagramFiles.write(context, file, source, version),
    'diagramFiles:data': (context, file) => diagramFiles.data(context, file),
    'tables:open': (id, title) => repos.tables.open(id, title),
    'tables:list': () => repos.tables.list(),
    'tables:saveDef': (id, d) => repos.tables.saveDef(id, d),
    'tables:saveData': (id, d) => {
      repos.tables.saveData(id, d);
      items.touch(id);
      search.reindexSoon(id);
      return { rows: d.rows.length };
    },
    'tables:saveForm': (id, f) => repos.tables.saveForm(id, f),
    'tables:deleteForm': (id) => repos.tables.deleteForm(id),
    'tables:saveChart': (id, c, old) => repos.tables.saveChart(id, c, old),
    'tables:deleteChart': (id, f) => repos.tables.deleteChart(id, f),
    'whiteboards:read': (id) => whiteboards.read(id),
    'whiteboards:write': (id, json) => {
      const r = whiteboards.write(id, json);
      items.touch(id);
      search.reindexSoon(id);
      return r;
    },
    'whiteboards:readState': (id) => whiteboards.readState(id),
    'whiteboards:writeState': (id, json, expected) => {
      const r = whiteboards.writeState(id, json, expected);
      items.touch(id);
      search.reindexSoon(id);
      return r;
    },
    'whiteboards:applyOperation': (id, operation, expected) => {
      const r = whiteboards.applyOperation(id, operation, expected);
      items.touch(id);
      search.reindexSoon(id);
      return { workspace: r.workspace, version: r.version };
    },
    'whiteboards:pickImage': () => whiteboardImages.pickLocal(),
    'whiteboards:readImageDocument': (id, allowVault) => whiteboardImages.fromDocument(id, allowVault),
    'whiteboards:downloadImage': (url) => whiteboardImages.download(url),
    'whiteboards:refreshImage': (source) => whiteboardImages.refresh(source),
    'whiteboards:openImageSource': (source) => whiteboardImages.openSource(source),
    'libraries:list': () => libraries.list(),
    'libraries:read': () => libraries.read(),
    'libraries:import': async () => {
      const result = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name: 'Excalidraw library', extensions: ['excalidrawlib'] }]
      });
      return result.canceled ? null : libraries.importFile(result.filePaths[0]);
    },
    'libraries:rename': (id, name, version) => libraries.rename(id, name, version),
    'libraries:setEnabled': (id, enabled, version) => libraries.setEnabled(id, enabled, version),
    'libraries:remove': (id, version) => libraries.remove(id, version),
    'libraries:save': (changes) => libraries.save(changes),
    'libraries:export': async (id) => {
      const catalog = libraries.read().catalogs.find((entry) => entry.id === id);
      if (!catalog) throw new Error(tr('Local library not found.'));
      const result = await dialog.showSaveDialog({
        defaultPath: catalog.name + '.excalidrawlib',
        filters: [{ name: 'Excalidraw library', extensions: ['excalidrawlib'] }]
      });
      return result.canceled ? null : libraries.exportTo(id, result.filePath);
    },
    'items:graph': (id, depth) => items.graph(id, depth || 1),

    'lists:list': () => tree.list(),
    'lists:tree': (id) => tree.tree(id),
    'lists:get': (id) => tree.get(id),
    'lists:create': (d) => tree.create(d),
    'lists:update': (id, p) => tree.update(id, p),
    'lists:move': (o) => tree.move(o),
    'lists:addShortcut': (o) => tree.addShortcut(o),
    'lists:removeShortcut': (id) => tree.removeShortcut(id),
    'lists:deleteInfo': (id) => tree.deleteInfo(id),
    'lists:delete': (id) => tree.remove(id),
    'lists:graph': (id) => tree.graph(id),
    'lists:export': (id) => exportList({ config, tree, items, documents, tasks }, id),

    'tags:list': () => taxonomy.tags.list(),
    'tags:update': (name, p) => taxonomy.tags.update(name, p),
    'tags:rename': (a, b) => taxonomy.tags.rename(a, b),
    'tags:delete': (n) => taxonomy.tags.delete(n),
    'people:list': () => taxonomy.people.list(),
    'people:create': (d) => taxonomy.people.create(d),
    'people:update': (id, p) => taxonomy.people.update(id, p),
    'people:delete': (id) => taxonomy.people.delete(id),

    'links:add': (a, b, kind) => items.addLink(a, b, kind),
    'links:remove': (a, b) => items.removeLink(a, b),

    'documents:pick': async () => {
      const r = await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'] });
      return r.canceled ? [] : r.filePaths;
    },
    'documents:add': async (o) => {
      const out = [];

      for (const p of o.paths) out.push(await documents.add({ ...o, sourcePath: p }));

      return out;
    },
    'documents:open': async (id) => {
      const r = documents.open(id);

      if (!r.ok) return r;

      const err = await shell.openPath(r.path);
      return err ? { ok: false, error: err } : r;
    },
    'documents:reveal': (id) => {
      const r = documents.reveal(id);

      if (r.ok) shell.showItemInFolder(r.path);

      return r;
    },
    'documents:locate': async (id) => {
      const r = await dialog.showOpenDialog({ properties: ['openFile'] });
      return r.canceled ? null : documents.locate(id, r.filePaths[0]);
    },
    'documents:preview': (id) => documents.preview(id),
    'documents:bytes': (id) => documents.bytes(id),
    'documents:checkMissing': () => documents.checkMissing(),
    'documents:inspect': (o) => documents.inspect(o),
    'documents:addBytes': (o) => documents.addBytes(o),
    'documents:replace': (o) =>
      o.bytes ? documents.replaceBytes(o) : documents.replace({ id: o.id, sourcePath: o.path, name: o.name }),

    'search:query': (q, f) => {
      f = f || {};
      const r = search.query(q, f);
      return f.type || f.listId || f.tag || f.personId ? r : [...tree.searchNodes(q), ...r];
    },
    'search:full': (q, o) => search.full(q, { ...(o || {}), wiki: config.data.wikiEnabled ? repos.wiki : null }),
    'dashboard:summary': () => repos.dashboard(),

    'resources:counts': () => items.resourceCounts(),
    'resources:openPath': async (url) => {
      let p = String(url || '');

      try {
        if (/^file:/i.test(p)) p = fileURLToPath(p);
      } catch (e) {
        return { ok: false, error: 'Not a valid file address' };
      }

      if (!path.isAbsolute(p) || !fs.existsSync(p)) return { ok: false, error: 'missing' };

      const err = await shell.openPath(p);
      return err ? { ok: false, error: err } : { ok: true };
    },
    'resources:folders': () => folderList(),
    'resources:createFolder': (p) => {
      p = cleanFolder(p);

      if (!p) throw new Error(tr('Give the folder a name'));

      config.save({ documentFolders: [...new Set([...registry(), p])] });
      return folderList();
    },
    'resources:renameFolder': (from, to) => {
      from = cleanFolder(from);
      to = cleanFolder(to);

      if (!from || !to) throw new Error(tr('Give the folder a name'));

      if (to === from) return folderList();

      if (to.startsWith(from + '/')) throw new Error(tr('A folder cannot be moved into itself'));

      items.moveFolder(from, to);
      config.save({
        documentFolders: [
          ...new Set([
            ...registry().map((x) => (x === from || x.startsWith(from + '/') ? to + x.slice(from.length) : x)),
            to
          ])
        ]
      });
      return folderList();
    },
    'resources:deleteFolder': (p) => {
      p = cleanFolder(p);
      const parent = p.split('/').slice(0, -1).join('/');
      const moved = items.moveFolder(p, parent);
      config.save({ documentFolders: registry().filter((x) => x !== p && !x.startsWith(p + '/')) });
      return { moved, folders: folderList() };
    },
    'resources:fetchTitle': (url) => linkPreview.title(typeof url === 'string' ? url : ''),
    'resources:linkPreview': (url) => linkPreview.preview(typeof url === 'string' ? url : ''),
    'resources:refreshTitle': async (id) => {
      const it = items.get(id);

      if (!it || !it.url) return { status: 'error', error: 'No URL' };

      const r = await linkPreview.title(it.url);

      if (!r.title) return { status: 'error', error: r.error || 'No title found' };

      const prev = it.source_title || it.title;

      if (r.title === prev) {
        items.update(id, { titleCheckedAt: new Date().toISOString() });
        return { status: 'same', title: r.title };
      }

      return { status: 'changed', title: r.title, previous: prev };
    },

    'languages:list': () => languages.list(),
    'languages:get': (code) => languages.get(code),
    'languages:install': (json) => languages.install(json),
    'languages:remove': (code) => languages.remove(code),
    'settings:get': () => ({ ...config.data, baseDir: config.baseDir, rootDir: config.rootDir, dirs: dirs() }),
    'settings:set': (patch) => {
      const d = config.save(patch);
      onSettings && onSettings(patch);
      return { ...d, baseDir: config.baseDir, rootDir: config.rootDir, dirs: dirs() };
    },
    'settings:chooseFolder': async () => {
      const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
      return r.canceled ? null : r.filePaths[0];
    },
    'settings:setBaseDir': ({ dir, move }) => {
      config.setBaseDir(dir, move);
      app.relaunch();
      app.exit(0);
    },
    'settings:confirmBase': () => config.confirmBase(),
    'settings:openFolder': (name) => shell.openPath(name ? config.dir(name) : config.rootDir),

    'vault:status': () => vault.status(),
    'vault:init': (pw) => {
      vault.init(pw);
      return vault.status();
    },
    'vault:unlock': (pw) => {
      vault.unlock(pw);
      return vault.status();
    },
    'vault:lock': () => {
      vault.lock();
      return vault.status();
    },

    // Workspaces: each is a folder under <root>/workspaces. Switching restarts the app on the other one.
    'workspaces:list': () => ({
      current: config.workspace,
      workspaces: config.listWorkspaces(),
      named: config.app.workspaceNamed !== false
    }),
    'workspaces:create': (o) => {
      const id = config.createWorkspace(o && o.name);
      return { id, name: String(o.name).trim() };
    },
    'workspaces:rename': (id, name) => {
      config.renameWorkspace(id, name);
      return {
        current: config.workspace,
        workspaces: config.listWorkspaces(),
        named: config.app.workspaceNamed !== false
      };
    },
    'workspaces:switch': (id) => {
      config.switchWorkspace(id);
      app.relaunch();
      app.exit(0);
    },
    'workspaces:delete': async (id) => {
      if (id === config.workspaceId) throw new Error(tr('Switch to another workspace before deleting this one'));

      if (!config.listWorkspaces().some((w) => w.id === id)) throw new Error(tr('Workspace not found'));

      await shell.trashItem(config.workspaceDir(id));
      return { workspaces: config.listWorkspaces() };
    },

    // Templates: JSON files in <root>/templates. Making a workspace from one leaves a note in the new workspace, which is applied when the app starts on it.
    'templates:list': () => templates.list(config.rootDir),
    'templates:listNotes': () => templates.listNotes(config.rootDir),
    'items:createTasks': (id, selected) => repos.items.createTasks(id, selected),
    'templates:create': (o) => {
      templates.read(config.rootDir, o.file);
      const id = config.createWorkspace(o.name);
      fs.writeFileSync(
        path.join(config.workspaceDir(id), 'pending-template.json'),
        JSON.stringify({ file: o.file, withData: o.withData !== false })
      );
      return { id, name: String(o.name).trim() };
    },
    'templates:export': async (name) => {
      const r = await dialog.showSaveDialog({
        defaultPath: String(name || config.workspace.name) + '.nhtemplate.json',
        filters: [{ name: 'Note Hub template', extensions: ['json'] }]
      });

      if (r.canceled) return null;

      fs.writeFileSync(
        r.filePath,
        JSON.stringify(templates.exportWorkspace({ repos, config }, String(name || config.workspace.name)), null, 2)
      );
      return { path: r.filePath };
    },
    'templates:install': async (kind) => {
      if (kind === 'folder') {
        const d = await dialog.showOpenDialog({ properties: ['openDirectory'] });
        return d.canceled ? null : templates.installFolder(config.rootDir, d.filePaths[0]);
      }

      const r = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name: 'Note Hub template', extensions: ['json'] }]
      });

      if (r.canceled) return null;

      const t = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));

      if (t.format !== 1 || !t.name) throw new Error(tr('This is not a Note Hub template file'));

      fs.copyFileSync(
        r.filePaths[0],
        path.join(config.rootDir, 'templates', 'workspaces', path.basename(r.filePaths[0]).replace(/[^\w.-]+/g, '-'))
      );
      return { name: t.name };
    },

    // The AI assistant (services/ai). Keys never come back to the window; it only learns whether one is saved.
    'ai:status': () => ai.status(),
    'ai:configure': (patch) => ai.configure(patch),
    'ai:setKey': (provider, key) => ai.setKey(provider, key),
    'ai:removeKey': (provider) => ai.removeKey(provider),
    'ai:models': (provider) => ai.models(provider),
    'ai:send': (o) => ai.send(o),
    'ai:attach': (o) => ai.attach(o),
    'ai:attachment': (id) => ai.attachment(id),
    'ai:removeAttachment': (id) => ai.removeAttachment(id),
    'ai:refine': (o) => ai.refine(o),
    'ai:refineStop': (id) => ai.refineStop(id),
    'ai:stop': () => ai.stop(),
    'ai:confirm': (actionId, yes) => ai.confirm(actionId, yes),
    'ai:history': () => ai.history(),
    'ai:clear': () => ai.clear(),
    'ai:undoList': () => ai.undoList(),
    'ai:undo': (id) => ai.undo(id),
    'ai:mcpInfo': () => ai.mcpInfo(),
    'ai:mcpNewToken': () => ai.mcpNewToken(),

    'app:info': () => ({
      version: app.getVersion(),
      buildNumber,
      fullVersion: app.getVersion(),
      platform: process.platform,
      baseDir: config.baseDir,
      rootDir: config.rootDir,
      dbFile: config.dbFile(),
      firstRun: config.firstRun,
      workspace: config.workspace,
      workspaceNamed: config.app.workspaceNamed !== false
    })
  };

  for (const ch of channels) {
    if (!H[ch]) throw new Error(tr('No handler for channel {ch}', { ch: ch }));

    // After any call, the item files are brought up to date a moment later (only if something changed).
    ipcMain.handle(ch, async (event, ...args) => {
      if (!isRendererFrame(event.senderFrame)) throw new Error(tr('Untrusted IPC sender'));

      if (args.length > H[ch].length) throw new Error(tr('Too many arguments for IPC channel {ch}', { ch: ch }));

      try {
        return await H[ch](...args);
      } finally {
        repos.files.schedule();
      }
    });
  }
};
