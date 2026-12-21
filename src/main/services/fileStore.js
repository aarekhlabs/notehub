const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const chokidar = require('chokidar');
const FM = require('../../shared/frontmatter');
const U = require('../../shared/util');
const { tr } = require('../../shared/i18n');

// Files are the source of truth; the database is an index that can be rebuilt from them.
//   <base>/items/<id>.md      one file per item: fields as a JSON block, then the markdown body
//   <base>/data/<table>.json  every other table (lists, edges, people, tags, links, documents, checklists, dependencies, fields)
// After any change, the files are brought up to date a moment later (only what changed is written). If the database is
// missing or empty at start-up and files exist, it is rebuilt from them.
// afterLoad runs after files are loaded into the index (start-up, rebuild, outside edits) to repair what the files allow but the
// app does not, such as a note with no list.
//
// Files Note Hub cannot fully read are left as they are. A rebuild skips an item file or a data row it cannot load and lists it
// in a report (kept in index_state, so every start rebuilds again and shows it until the file is fixed). A skipped item file is
// never deleted or overwritten, and its id is kept free; a data file that is not valid JSON is never rewritten; skipped rows
// are written back with their file. Fields this version does not know, in item files and data rows, are kept when a file is
// written. Only item files this session has had in the index are ever deleted.
module.exports = function createFileStore({ db, config, search, afterLoad }) {
  const itemsDir = () => config.dir('items'),
    dataDir = () => config.dir('data');
  const sha = (s) => crypto.createHash('sha1').update(s).digest('hex');
  // Tables backed by data/*.json. The search indexes are not: search_fts is rebuilt from the items, and wiki_fts/wiki_index
  // from the wiki page files (repos/wiki.js). index_state is about the index itself.
  const tables = () =>
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'search_fts%' AND name NOT LIKE 'wiki_fts%' AND name NOT IN ('wiki_index', 'index_state', 'items') ORDER BY name"
      )
      .pluck()
      .all();
  const cols = (t) =>
    db
      .prepare(`PRAGMA table_info(${t})`)
      .all()
      .map((c) => c.name);
  // The columns that identify a row, to match a row in the index with the same row in its file.
  const keyCols = (t) => {
    const info = db.prepare(`PRAGMA table_info(${t})`).all(),
      pk = info.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk);
    return (pk.length ? pk : info).map((c) => c.name);
  };
  const keyOf = (row, keys) => JSON.stringify(keys.map((k) => (row[k] === undefined ? null : row[k])));
  const SKIP = { documents: ['extracted_text'] };
  const changes = db.prepare('SELECT total_changes()').pluck();
  let seen = -1,
    timer = null;
  // written: file -> hash of its text on disk (what the app wrote or read), so the watcher can tell outside edits.
  // based: file -> hash of the index's version of it, so an unchanged item or table is not looked at again.
  const written = new Map(),
    based = new Map();
  // From the last rebuild: item ids whose files were skipped, data files that could not be read, and rows not loaded.
  let skippedIds = new Set(),
    lockedTables = new Set(),
    keptRows = new Map(),
    report = null;
  // Item ids this session has had in the index: only their files may be deleted.
  let known = new Set();

  const readText = (file) => {
    try {
      return fs.readFileSync(file, 'utf8');
    } catch (e) {
      return null;
    }
  };
  function writeFile(file, text) {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  }

  function itemMeta(it, tg, pp) {
    const { body, ...meta } = it;
    meta.tags = tg[it.id] || [];
    meta.people = pp[it.id] || []; // names, for readers; the rows in data/ are what is loaded back
    return { meta, body };
  }
  const tableText = (rows) => '[\n' + rows.map((r) => '  ' + JSON.stringify(r)).join(',\n') + '\n]\n';

  // The item file as the index has it, with the fields this version does not know taken from the file on disk.
  function writeItem(file, meta, body) {
    const old = readText(file),
      p = old && FM.parse(old);

    if (p && p.meta && typeof p.meta === 'object' && !Array.isArray(p.meta))
      for (const k of Object.keys(p.meta)) if (!(k in meta)) meta[k] = p.meta[k];

    const text = FM.format(meta, body);

    if (text !== old) writeFile(file, text);

    written.set(file, sha(text));
  }
  // The table's file as the index has it, keeping unknown fields of rows already in the file and the rows a rebuild skipped.
  function writeTable(t, file, rows, columns) {
    const old = readText(file);
    let parsed = null;

    try {
      parsed = old ? JSON.parse(old) : null;
    } catch (e) {
      parsed = null;
    }

    let out = rows;

    if (Array.isArray(parsed)) {
      const keys = keyCols(t),
        skip = SKIP[t] || [],
        before = new Map(parsed.filter((r) => r && typeof r === 'object').map((r) => [keyOf(r, keys), r]));
      out = rows.map((r) => {
        const o = before.get(keyOf(r, keys));

        if (!o) return r;

        const extra = {};
        Object.keys(o).forEach((k) => {
          if (!columns.includes(k) && !skip.includes(k)) extra[k] = o[k];
        });
        return { ...r, ...extra };
      });
    }

    const text = tableText(out.concat(keptRows.get(t) || []));

    if (text !== old) writeFile(file, text);

    written.set(file, sha(text));
  }

  // Writes what changed since the last sync. With prime, only remembers the index as it is now (after a rebuild), so files
  // that were just read are not written again.
  function sync(prime) {
    clearTimeout(timer);
    timer = null;
    const n = changes.get();

    if (n === seen && !prime) return false;

    const tag = db.prepare('SELECT it.item_id AS id, t.name FROM item_tags it JOIN tags t ON t.id = it.tag_id').all(),
      ppl = db
        .prepare('SELECT ip.item_id AS id, p.name FROM item_people ip JOIN people p ON p.id = ip.person_id')
        .all();
    const by = (rows) =>
      rows.reduce((m, r) => {
        (m[r.id] = m[r.id] || []).push(r.name);
        return m;
      }, {});
    const tg = by(tag),
      pp = by(ppl),
      live = new Set();

    for (const it of db.prepare('SELECT * FROM items ORDER BY id').all()) {
      live.add(it.id);
      known.add(it.id);
      const file = path.join(itemsDir(), it.id + '.md'),
        { meta, body } = itemMeta(it, tg, pp),
        base = sha(FM.format(meta, body));

      if (based.get(file) === base) continue;

      if (!prime) writeItem(file, meta, body);

      based.set(file, base);
    }

    if (!prime)
      for (const f of fs.readdirSync(itemsDir())) {
        const m = /^(\d+)\.md$/.exec(f),
          id = m && Number(m[1]);

        if (!m || live.has(id) || skippedIds.has(id) || !known.has(id)) continue;

        const file = path.join(itemsDir(), f);

        try {
          fs.unlinkSync(file);
        } catch (e) {
          /* gone */
        }

        written.delete(file);
        based.delete(file);
        known.delete(id);
      }

    for (const t of tables()) {
      if (lockedTables.has(t)) continue;

      const skip = SKIP[t] || [],
        c = cols(t).filter((x) => !skip.includes(x));
      const rows = db.prepare(`SELECT ${c.join(', ')} FROM ${t}`).all(),
        file = path.join(dataDir(), t + '.json'),
        base = sha(tableText(rows));

      if (based.get(file) === base) continue;

      if (!prime) writeTable(t, file, rows, c);

      based.set(file, base);
    }

    seen = changes.get();
    return true;
  }
  const schedule = () => {
    if (timer) return;

    timer = setTimeout(() => {
      try {
        sync();
      } catch (e) {
        console.error('File sync failed:', e.message);
      }
    }, 1500);
  };

  const hasFiles = () => {
    try {
      return (
        fs.existsSync(path.join(dataDir(), 'lists.json')) || fs.readdirSync(itemsDir()).some((f) => /^\d+\.md$/.test(f))
      );
    } catch (e) {
      return false;
    }
  };
  const isEmpty = () =>
    !db.prepare('SELECT 1 FROM items LIMIT 1').get() && !db.prepare('SELECT 1 FROM lists LIMIT 1').get();

  const savedReport = () => {
    try {
      return JSON.parse(db.prepare("SELECT value FROM index_state WHERE key = 'report'").pluck().get() || 'null');
    } catch (e) {
      return null;
    }
  };
  // The largest id of an item file that was skipped: new items are numbered above it, so they never take its file.
  const reservedId = () => (skippedIds.size ? Math.max(...skippedIds) : 0);

  // Replaces what is in the database with what is in the files, then rebuilds search. Never fails on a bad file: it is
  // skipped and listed in the report ({ items, skipped: [{ file, reason }], folder }).
  function rebuild() {
    const names = tables(),
      skipped = [],
      loaded = [];
    skippedIds = new Set();
    lockedTables = new Set();
    keptRows = new Map();
    written.clear();
    based.clear();
    db.pragma('foreign_keys = OFF');

    try {
      db.transaction(() => {
        db.prepare('DELETE FROM search_fts').run();

        for (const t of ['items', ...names]) db.prepare(`DELETE FROM ${t}`).run();

        const icols = cols('items');
        const ins = db.prepare(`INSERT INTO items(${icols.join(',')}) VALUES (${icols.map((c) => '@' + c).join(',')})`);

        for (const f of fs.existsSync(itemsDir()) ? fs.readdirSync(itemsDir()) : []) {
          const m = /^(\d+)\.md$/.exec(f);

          if (!m) continue;

          const id = Number(m[1]),
            file = path.join(itemsDir(), f),
            text = readText(file),
            skip = (reason) => {
              skipped.push({ file: 'items/' + f, reason });
              skippedIds.add(id);
            };

          if (text == null) {
            skip(tr('It could not be read.'));
            continue;
          }

          written.set(file, sha(text));
          const p = FM.parse(text);

          if (!p || !p.meta || typeof p.meta !== 'object' || Array.isArray(p.meta)) {
            skip(tr('The fields block at the top is missing or is not valid JSON.'));
            continue;
          }

          if (p.meta.id == null) {
            skip(tr('It has no id.'));
            continue;
          }

          if (Number(p.meta.id) !== id) {
            skip(tr('Its id ({id}) does not match its file name.', { id: String(p.meta.id) }));
            continue;
          }

          if (!U.TYPES[p.meta.type]) {
            skip(tr('Note Hub does not know the item type "{type}".', { type: String(p.meta.type) }));
            continue;
          }

          const row = {};
          icols.forEach((c) => {
            const v = p.meta[c];
            // A list or object written by hand (milestones as a real array) is stored as the JSON text the app writes.
            row[c] = c === 'body' ? p.body : v === undefined ? null : v && typeof v === 'object' ? JSON.stringify(v) : v;
          });

          try {
            ins.run(row);
            loaded.push(id);
          } catch (e) {
            skip(tr('It could not be loaded: {message}', { message: e.message }));
          }
        }

        for (const t of names) {
          const file = path.join(dataDir(), t + '.json'),
            name = 'data/' + t + '.json';

          if (!fs.existsSync(file)) continue;

          const text = readText(file);
          let rows;

          try {
            rows = JSON.parse(text);
          } catch (e) {
            rows = null;
          }

          if (!Array.isArray(rows)) {
            lockedTables.add(t);
            skipped.push({ file: name, reason: tr('It is not a valid list of rows, so none of it was loaded.') });
            continue;
          }

          written.set(file, sha(text));
          const c = cols(t),
            kept = [];
          const st = db.prepare(`INSERT INTO ${t}(${c.join(',')}) VALUES (${c.map((x) => '@' + x).join(',')})`);
          rows.forEach((r, i) => {
            if (!r || typeof r !== 'object' || Array.isArray(r)) {
              kept.push(r);
              skipped.push({ file: name, reason: tr('Row {n} is not a set of fields.', { n: i + 1 }) });
              return;
            }

            const row = {};
            c.forEach((x) => {
              row[x] = r[x] === undefined ? (x === 'extracted_text' ? '' : null) : r[x];
            });

            try {
              st.run(row);
            } catch (e) {
              kept.push(r);
              skipped.push({ file: name, reason: tr('Row {n} could not be loaded: {message}', { n: i + 1, message: e.message }) });
            }
          });

          if (kept.length) keptRows.set(t, kept);
        }

        report = { items: loaded.length, skipped, folder: config.baseDir };

        if (skipped.length)
          db.prepare("INSERT OR REPLACE INTO index_state(key, value) VALUES ('report', ?)").run(JSON.stringify(report));
        else db.prepare("DELETE FROM index_state WHERE key = 'report'").run();
      })();
    } finally {
      db.pragma('foreign_keys = ON');
    }

    known = new Set(loaded);
    // The files were just read: remember them as they are, so only what changes from here on is written.
    sync(true);

    for (const id of db.prepare('SELECT id FROM items').pluck().all()) search.reindex(id);

    if (afterLoad) afterLoad();

    sync();
    return report;
  }

  // Optional watcher: when an item or data file is changed from outside (an editor, a script), its content is loaded into the index.
  // The app's own writes are recognised by their content and ignored. Off by default (Settings > Storage).
  let watcher = null,
    wtimer = null,
    onExternal = null,
    watchVersion = 0;
  const fresh = (file, event) => {
    const name = path.basename(file);
    if (!name || name.endsWith('.tmp') || !/^\d+\.md$|\.json$/.test(name)) return false;

    if (event === 'unlink') return written.has(file);

    try {
      if (!fs.lstatSync(file).isFile()) return false;
      return written.get(file) !== sha(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      return false;
    }
  };
  function apply(version) {
    wtimer = null;

    if (version !== watchVersion || !onExternal) return;

    try {
      sync();
      const r = rebuild();

      if (onExternal) onExternal(r);
    } catch (e) {
      console.error('Loading changed files failed:', e.message);
    }
  }
  function watch(cb) {
    unwatch();
    onExternal = cb;
    const version = watchVersion;
    const directories = [itemsDir(), dataDir()].filter((dir) => {
      try {
        return fs.statSync(dir).isDirectory();
      } catch (e) {
        return false;
      }
    });
    if (!directories.length) return false;

    watcher = chokidar.watch(directories, {
      ignoreInitial: true,
      depth: 0,
      awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 30 }
    });
    const changed = (event) => (file) => {
      if (version !== watchVersion || !onExternal || !fresh(file, event)) return;

      clearTimeout(wtimer);
      wtimer = setTimeout(() => apply(version), 800);
    };
    watcher.on('add', changed('add'));
    watcher.on('change', changed('change'));
    watcher.on('unlink', changed('unlink'));
    watcher.on('error', (error) => {
      if (version === watchVersion) console.warn('Cannot watch workspace files:', error.message);
    });

    return true;
  }
  function unwatch() {
    watchVersion++;
    onExternal = null;
    clearTimeout(wtimer);
    wtimer = null;

    const current = watcher;
    watcher = null;
    if (current) {
      return current.close().catch((error) => {
        console.warn('Cannot stop workspace file watcher:', error.message);
      });
    }

    return Promise.resolve();
  }

  return {
    sync,
    schedule,
    rebuild,
    hasFiles,
    isEmpty,
    watch,
    unwatch,
    reservedId,
    // What the last rebuild could not load, or null when everything loaded.
    report: () => {
      const r = report || savedReport();
      return r && r.skipped && r.skipped.length ? r : null;
    },
    // Called once at start-up. A rebuild that skipped files is done again at every start, until the files are fixed.
    start() {
      if ((isEmpty() && hasFiles()) || savedReport()) return { rebuilt: rebuild() };

      known = new Set(db.prepare('SELECT id FROM items').pluck().all());

      if (afterLoad) afterLoad();

      sync();
      return { rebuilt: null };
    }
  };
};
