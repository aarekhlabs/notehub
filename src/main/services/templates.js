// Templates: one JSON file describes a starting workspace (settings, features, lists, people, items with dates relative to the day it is applied,
// tables, wikis, images). `apply` builds it through the repos; `exportWorkspace` writes the current workspace in the same format.
const { tr } = require('../../shared/i18n');
const fs = require('fs');
const path = require('path');
const T = require('../../shared/table');
const dayKey = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + Number(n || 0));
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const relMonth = (n) => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + Number(n));
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
};
const rel = (v) => (v == null || v === '' ? undefined : dayKey(String(v).replace('+', '')));
const diffDays = (s) =>
  s
    ? Math.round((new Date(String(s).slice(0, 10) + 'T00:00:00') - new Date(dayKey(0) + 'T00:00:00')) / 86400000)
    : null;
const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return null;
  }
};
const EMPTY_SCENE = JSON.stringify({
  type: 'excalidraw',
  version: 2,
  source: 'notehub',
  elements: [],
  appState: {},
  files: {}
});
const inside = (root, file) => {
  const r = path.relative(root, file);
  return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
};

function assetFile(dir, file) {
  if (!dir || !file || path.isAbsolute(String(file))) throw new Error(tr('Template asset path is required'));

  const base = path.resolve(dir),
    p = path.resolve(base, String(file));

  if (!inside(base, p)) throw new Error(tr('Template asset is outside its package'));

  return p;
}
function rowsFor(table, dir) {
  if (!table.rowsFile) return Array.isArray(table.rows) ? table.rows : [];

  const value = JSON.parse(fs.readFileSync(assetFile(dir, table.rowsFile), 'utf8'));
  const rows = Array.isArray(value) ? value : value && value.rows;

  if (!Array.isArray(rows)) throw new Error(tr('Dataset must contain a rows array: {rowsFile}', { rowsFile: table.rowsFile }));

  return rows;
}

/**
 * Creates a workspace's contents from a template. Package asset paths are resolved relative to templateDir.
 * When withData is false, structure is created without sample records, documents, or populated drawings.
 */
async function apply({ repos, config }, tpl, { withData = true, templateDir = null } = {}) {
  const { items, tree, taxonomy, tasks, documents, tables, wiki, whiteboards, diagrams, fields } = repos;
  const fieldIds = {};

  for (const definition of tpl.fields || []) {
    const existing = fields.list().find((field) => field.name === definition.name);

    if (existing && existing.kind !== definition.kind)
      throw new Error(tr('Template custom field type conflicts with the existing field: {name}', { name: definition.name }));

    fieldIds[definition.name] = existing || fields.create(definition);
  }

  if (tpl.settings) config.save(tpl.settings);

  // Resolve each nested path once so lists, folders, and their table links share the same nodes.
  const lid = {},
    ensure = (p) => {
      const parts = p.replace(/\/$/, '').split('/'),
        leafIsList = !p.endsWith('/');
      let parent = null,
        acc = '';
      parts.forEach((name, i) => {
        acc += (i ? '/' : '') + name;

        if (!lid[acc])
          lid[acc] = tree.create({
            name,
            kind: i === parts.length - 1 && leafIsList ? 'list' : 'folder',
            parentId: parent
          }).id;

        parent = lid[acc];
      });
      return lid[p.replace(/\/$/, '')];
    };
  (tpl.lists || []).forEach(ensure);

  if (tpl.ganttRoot) config.save({ ganttRoot: ensure(tpl.ganttRoot) });

  if (tpl.documentFolders) config.save({ documentFolders: tpl.documentFolders });

  const tbl = async (t) => {
    const it = items.create({ type: 'table', title: t.name, listId: t.list ? ensure(t.list) : null });
    tables.ensure(it.id, t.name);
    tables.saveDef(it.id, { version: 1, name: t.name, fields: t.fields, ...(t.calculated ? { calculated: t.calculated } : {}) });
    const data = T.emptyData(),
      dateKeys = t.fields.filter((f) => f.type === 'date').map((f) => f.key),
      monthKeys = t.fields.filter((f) => f.type === 'month').map((f) => f.key);

    if (withData)
      rowsFor(t, templateDir).forEach((r) =>
        T.addRow(
          data,
          Object.fromEntries(
            Object.entries(r).map(([k, v]) => [
              k,
              dateKeys.includes(k) && /^[+-]?\d+$/.test(String(v))
                ? rel(v)
                : monthKeys.includes(k) && /^[+-]?\d+$/.test(String(v))
                  ? relMonth(v)
                  : v
            ])
          )
        )
      );

    tables.saveData(it.id, data);

    if (t.form) tables.saveForm(it.id, { version: 1, description: t.form, order: [] });

    (t.charts || []).forEach((c) => {
      try {
        tables.saveChart(it.id, { version: 1, ...c });
      } catch (e) {
        console.warn('Template chart skipped:', e.message);
      }
    });
  };
  const safe = async (fn) => {
    try {
      await fn();
    } catch (e) {
      console.warn('Template step skipped:', e.message);
    }
  };
  const pid = {};

  if (withData) for (const p of tpl.people || []) pid[p.name] = taxonomy.people.create(p).id;

  const img = {};

  if (withData)
    for (const [k, v] of Object.entries(tpl.images || {}))
      await safe(async () => {
        const bytes = v.file
          ? fs.readFileSync(assetFile(templateDir, v.file))
          : Buffer.from(String(v.svg || ''), 'utf8');
        const name = v.file ? path.basename(v.file) : k + '.svg';
        img[k] = (await documents.addBytes({ bytes, name, title: v.title || k, mode: 'copy' })).id;
      });

  const doc = {};

  if (withData)
    for (const d of tpl.documents || [])
      await safe(async () => {
        const bytes = fs.readFileSync(assetFile(templateDir, d.file)),
          name = d.name || path.basename(d.file);
        const it = await documents.addBytes({ bytes, name, title: d.title || name, tags: d.tags, mode: 'copy' });

        if (d.list) items.update(it.id, { listId: ensure(d.list) });

        if (d.folder) items.update(it.id, { folder: d.folder });

        if (d.key) doc[d.key] = it.id;
      });

  const diagram = {};

  if (withData)
    for (const [i, d] of (tpl.diagrams || []).entries())
      await safe(async () => {
        const key = d.key || String(i + 1),
          slug = key.replace(/[^\w.-]+/g, '-'),
          dest = 'diagrams/diagram-' + slug + '.excalidraw';
        const scene = d.file ? fs.readFileSync(assetFile(templateDir, d.file), 'utf8') : String(d.scene || EMPTY_SCENE);
        diagrams.write(dest, scene);
        diagram[key] =
          '\n```diagram\ntype: excalidraw\nname: ' + (d.name || key) + '\ndiagramFile: ' + dest + '\n```\n';
      });

  const board = {};

  for (const b of tpl.whiteboards || [])
    await safe(async () => {
      const it = items.create({
        type: 'whiteboard',
        title: b.title,
        body: b.description || '',
        listId: b.list ? ensure(b.list) : null
      });
      const scene =
        withData && b.file
          ? fs.readFileSync(assetFile(templateDir, b.file), 'utf8')
          : String(withData ? b.scene || EMPTY_SCENE : EMPTY_SCENE);
      whiteboards.write(it.id, scene);

      if (b.key) board[b.key] = it.id;
    });

  const key = {},
    made = [];

  for (const x of withData ? tpl.items || [] : []) {
    const body = String(x.body || '')
      .replace(/\{\{img:([\w-]+)\}\}/g, (m, k) =>
        img[k] ? '![' + (tpl.images[k] || {}).title + '](nh://res/' + img[k] + ')' : ''
      )
      .replace(/\{\{doc:([\w-]+)\}\}/g, (m, k) =>
        doc[k]
          ? '[' +
            (((tpl.documents || []).find((d) => d.key === k) || {}).title || 'Document') +
            '](nh://res/' +
            doc[k] +
            ')'
          : ''
      )
      .replace(/\{\{diagram:([\w-]+)\}\}/g, (m, k) => diagram[k] || '')
      .replace(/\{\{whiteboard:([\w-]+)\}\}/g, (m, k) =>
        board[k]
          ? '\n```diagram\ntype: excalidraw\nname: ' +
            (((tpl.whiteboards || []).find((b) => b.key === k) || {}).title || 'Whiteboard') +
            '\nwhiteboardId: ' +
            board[k] +
            '\n```\n'
          : ''
      );
    const it = items.create({
      type: x.type || 'note',
      title: x.title,
      body,
      listId: x.list ? ensure(x.list) : null,
      due: rel(x.due),
      tags: x.tags,
      personIds: (x.people || []).map((n) => pid[n]).filter(Boolean)
    });
    for (const [name, value] of Object.entries(x.fields || {})) {
      const field = fieldIds[name];

      if (!field) throw new Error(tr('Template custom field is not defined: {name}', { name: name }));

      fields.set(
        field.id,
        'item',
        it.id,
        field.kind === 'date' && /^[+-]?\d+$/.test(String(value)) ? rel(value) : value
      );
    }

    if (x.start != null || x.done)
      items.update(it.id, { ...(x.start != null ? { start: rel(x.start) } : {}), ...(x.done ? { done: true } : {}) });

    (x.checklist || []).forEach((c) => tasks.checklist.add(it.id, c));
    (x.images || []).forEach((k) => {
      if (img[k]) items.addLink(it.id, img[k]);
    });
    (x.documents || []).forEach((k) => {
      if (doc[k]) items.addLink(it.id, doc[k]);
    });

    if (x.k) key[x.k] = it.id;

    made.push([it, x]);
  }

  for (const [it, x] of made) {
    for (const k of x.blockedBy || [])
      if (key[k]) await safe(() => tasks.deps.add({ taskId: it.id, targetId: key[k], kind: 'blocked_by' }));

    for (const k of x.related || []) if (key[k]) await safe(() => items.addLink(it.id, key[k], 'related'));
  }

  for (const t of tpl.tables || []) await safe(() => tbl(t));

  for (const [w, pages] of Object.entries(tpl.wikis || {})) {
    await safe(async () => {
      wiki.createWiki(w);
    });
    const have = new Set();

    for (const pg of pages)
      await safe(async () => {
        const parts = pg.path.split('/');
        parts.forEach((n, i) => {
          const p = parts.slice(0, i + 1).join('/');

          if (!have.has(p)) {
            wiki.createPage(w, parts.slice(0, i).join('/'), n);
            have.add(p);
          }
        });
        wiki.write(w, pg.path, withData ? pg.text : '');
      });
  }
}

// The current workspace as a template (lists, notes, tasks with their checklists, tables with their rows, form and charts). Links, dependencies, wikis and files are not included.
function exportWorkspace({ repos, config }, name) {
  const { items, tree, tasks, tables, fields } = repos,
    lists = tree.list(),
    lpath = {};
  lists.forEach((l) => {
    lpath[l.id] = l.path.split(' / ').join('/');
  });
  const out = {
    format: 1,
    id: String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-'),
    name,
    description: '',
    domain: '',
    settings: Object.fromEntries(
      ['wikiEnabled', 'tablesEnabled', 'projectsEnabled', 'whiteboardsEnabled'].map((k) => [k, !!config.data[k]])
    ),
    lists: lists.filter((l) => l.kind === 'list').map((l) => lpath[l.id]),
    items: [],
    fields: fields
      .list()
      .filter((field) => field.targets.some((target) => ['note', 'task'].includes(target)))
      .map(({ name, kind, options, targets }) => ({ name, kind, options, targets })),
    tables: []
  };
  const d = (s) => {
    const n = diffDays(s);
    return n == null ? undefined : (n >= 0 ? '+' : '') + n;
  };
  items
    .list({ limit: 5000 })
    .filter((i) => ['note', 'task'].includes(i.type))
    .forEach((i) =>
      out.items.push({
        type: i.type,
        title: i.title,
        body: i.body || undefined,
        list: i.list_id ? lpath[i.list_id] : undefined,
        due: d(i.due_at),
        start: d(i.start_at),
        done: i.done || undefined,
        tags: i.tags.length ? i.tags : undefined,
        fields: Object.fromEntries(
          fields
            .get('item', i.id, i.type)
            .filter((field) => field.value != null && field.value !== '')
            .map((field) => [field.name, field.kind === 'date' ? d(field.value) : field.value])
        ),
        checklist: i.type === 'task' ? tasks.checklist.list(i.id).map((c) => c.text) : undefined
      })
    );
  tables.list().forEach((t) => {
    const o = tables.open(t.item, t.name);
    out.tables.push({
      name: t.name,
      fields: o.def.fields,
      calculated: o.def.calculated && o.def.calculated.length ? o.def.calculated : undefined,
      rows: o.data.rows.map((r) => {
        const c = { ...r };
        ['_id', '_created', '_updated'].forEach((k) => delete c[k]);
        return c;
      }),
      form: (o.form && o.form.description) || undefined,
      charts: (o.charts || []).map((c) => {
        const x = { ...c.chart };
        delete x.__file;
        return x;
      })
    });
  });
  return out;
}

function copyTree(src, dest, overwrite = false) {
  const stat = fs.lstatSync(src);

  if (stat.isSymbolicLink()) return;

  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    fs.readdirSync(src).forEach((name) => copyTree(path.join(src, name), path.join(dest, name), overwrite));
  } else if (stat.isFile() && (overwrite || !fs.existsSync(dest))) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}
/** Copies bundled template packages into the data root, refreshing those with a newer revision. */
function seed(root, bundledDir) {
  const dir = path.join(root, 'templates', 'workspaces'),
    bundledWorkspaces = path.join(bundledDir, 'workspaces');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'templates', 'notes'), { recursive: true });

  if (fs.existsSync(bundledWorkspaces)) {
    fs.readdirSync(bundledWorkspaces, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .forEach((entry) => {
        const name = entry.name,
          source = path.join(bundledWorkspaces, name),
          sourceManifest = path.join(source, name + '.json');
        const target = path.join(dir, name),
          targetManifest = path.join(target, name + '.json');

        const bundled = readJson(sourceManifest),
          installed = readJson(targetManifest);
        const newer =
          bundled &&
          installed &&
          bundled.id === installed.id &&
          Number(bundled.revision || 1) > Number(installed.revision || 1);
        copyTree(source, target, !!newer);
      });
  }
  const notes = path.join(bundledDir, 'notes');

  if (fs.existsSync(notes)) copyTree(notes, path.join(root, 'templates', 'notes'));
}
function list(root) {
  const dir = path.resolve(root, 'templates', 'workspaces'),
    out = [];
  function walk(at) {
    let entries = [];

    try {
      entries = fs.readdirSync(at, { withFileTypes: true });
    } catch (e) {
      return;
    }

    entries.forEach((entry) => {
      const file = path.join(at, entry.name);

      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && entry.name.endsWith('.json')) {
        const base = path.basename(entry.name, '.json');

        if (at !== dir && path.basename(at) !== base) return;

        try {
          const t = JSON.parse(fs.readFileSync(file, 'utf8'));

          if (t.format === 1 && t.name)
            out.push({
              file: path.relative(dir, file).split(path.sep).join('/'),
              id: t.id || base,
              name: t.name,
              description: t.description || '',
              domain: t.domain || ''
            });
        } catch (e) {
          /* ignore invalid template files */
        }
      }
    });
  }
  walk(dir);
  const unique = new Map();
  out.forEach((entry) => {
    const old = unique.get(entry.id);

    if (!old || (entry.file.includes('/') && !old.file.includes('/'))) unique.set(entry.id, entry);
  });
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name));
}
const filePath = (root, file) => {
  const dir = path.resolve(root, 'templates', 'workspaces'),
    fileAbs = path.resolve(dir, String(file || '')),
    relPath = path.relative(dir, fileAbs);

  if (
    !file ||
    path.isAbsolute(String(file)) ||
    relPath.startsWith('..') ||
    path.isAbsolute(relPath) ||
    path.extname(fileAbs).toLowerCase() !== '.json'
  )
    throw new Error(tr('Invalid template file'));

  return fileAbs;
};
const read = (root, file) => JSON.parse(fs.readFileSync(filePath(root, file), 'utf8'));
const directory = (root, file) => path.dirname(filePath(root, file));
/** Installs a package folder (<name>/<name>.json and its assets) into the user's template directory. */
function installFolder(root, src) {
  const name = path.basename(src),
    manifest = readJson(path.join(src, name + '.json'));

  if (!manifest || manifest.format !== 1 || !manifest.name)
    throw new Error(tr('This folder is not a Note Hub template. It needs a file named {name}.json inside it.', { name: name }));

  copyTree(src, path.join(root, 'templates', 'workspaces', name.replace(/[^\w.-]+/g, '-')), true);
  return { name: manifest.name };
}
function listNotes(root) {
  const dir = path.join(root, 'templates', 'notes');

  if (!fs.existsSync(dir)) return [];

  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => {
      const template = JSON.parse(fs.readFileSync(path.join(dir, entry.name), 'utf8'));

      if (!template.id || !template.name || typeof template.body !== 'string')
        throw new Error(tr('Invalid note template: {name}. Expected id, name and Markdown body.', { name: entry.name }));

      return { id: entry.name, name: template.name, body: template.body };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
module.exports = { apply, exportWorkspace, seed, list, read, directory, installFolder, listNotes };
