const { tr } = require('../../shared/i18n');
const fs = require('fs');
const path = require('path');
const W = require('../../shared/wiki');
const WM = require('../../shared/wikiMeta');
const SQ = require('../../shared/searchQuery');

// Wikis are plain folders: <base>/wikis/<wiki>/<page>.md, with sub-pages in a folder named like the page.
// The files are the source of truth. The database holds only a search index of the pages (wiki_fts, wiki_index), brought up
// to date from the files' modified times before each search, and links to pages in item text are updated on a rename.
module.exports = function createWiki({ db, config, search, ensureTag }) {
  const root = () => config.dir('wikis');
  const bad = (n) => {
    const e = W.invalidName(n);

    if (e) throw new Error(e);

    return n;
  };
  const wdir = (w) => path.join(root(), bad(w));
  const clean = (p) =>
    String(p || '')
      .split('/')
      .filter(Boolean)
      .map(bad)
      .join('/');
  const file = (w, p) => path.join(wdir(w), ...clean(p).split('/')) + '.md';
  const folder = (w, p) => path.join(wdir(w), ...clean(p).split('/'));
  const orderFile = (w) => path.join(wdir(w), '.order.json');
  const readOrder = (w) => {
    try {
      return JSON.parse(fs.readFileSync(orderFile(w), 'utf8'));
    } catch (e) {
      return {};
    }
  };
  const writeOrder = (w, o) => fs.writeFileSync(orderFile(w), JSON.stringify(o, null, 2));
  // Tags, people and linked items of the pages (shared/wikiMeta.js). Written only when it changes.
  const metaFile = (w) => path.join(wdir(w), '.meta.json');
  const readMeta = (w) => {
    try {
      return WM.file(JSON.parse(fs.readFileSync(metaFile(w), 'utf8')));
    } catch (e) {
      return WM.file({});
    }
  };
  const writeMeta = (w, m) => {
    const before = readMeta(w),
      text = JSON.stringify(m, null, 2);

    if (JSON.stringify(before, null, 2) === text) return;

    // An empty file is not kept; a wiki without tags, people or links has none.
    if (!Object.keys(m.pages).length && Object.keys(m).length === 1) {
      mark();
      fs.rmSync(metaFile(w), { force: true });
      return;
    }

    atomic(metaFile(w), text);
  };
  // Tag counts and tag or person changes reach here even when no wiki folder exists yet.
  const someWikis = () => {
    try {
      return wikis();
    } catch (e) {
      return [];
    }
  };
  const allMeta = (fn) => {
    for (const w of someWikis()) writeMeta(w, fn(readMeta(w)));
  };
  // A LIKE pattern for text that contains the needle (with % _ and backslash taken literally).
  const like = (needle) => '%' + needle.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
  let own = 0;
  const mark = () => {
    own = Date.now();
  };
  const atomic = (f, text) => {
    mark();
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const t = f + '.tmp';
    fs.writeFileSync(t, text);
    fs.renameSync(t, f);
  };

  function pages(w) {
    const out = [];
    (function walk(dir, prefix) {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name === 'assets' || e.name.startsWith('.') || e.name.endsWith('.tmp')) continue;

        if (e.isDirectory()) {
          out.push(prefix + e.name);
          walk(path.join(dir, e.name), prefix + e.name + '/');
        } else if (e.name.endsWith('.md')) out.push(prefix + e.name.slice(0, -3));
      }
    })(wdir(w), '');
    return [...new Set(out)];
  }
  const findKids = (ns, parent) => {
    if (!parent) return ns;

    for (const n of ns) {
      if (n.path === parent) return n.children;

      const r = findKids(n.children, parent);

      if (r) return r;
    }

    return null;
  };
  const siblings = (w, parent) => findKids(W.tree(pages(w), {}), parent) || [];
  const taken = (w, parent, name, except) =>
    siblings(w, parent).some((n) => n.name.toLowerCase() === name.toLowerCase() && n.path !== except);

  // Links in items and wiki pages that point at a renamed page are rewritten.
  function rewrite(w, from, to, newWiki) {
    const re = W.linkRe(w, from),
      repl = W.href(newWiki || w, to),
      needle = W.href(w, from);

    for (const r of db.prepare("SELECT id, body FROM items WHERE body LIKE ? ESCAPE '\\'").all(like(needle))) {
      const b = r.body.replace(re, repl);

      if (b !== r.body) {
        db.prepare('UPDATE items SET body = ? WHERE id = ?').run(b, r.id);
        search.reindex(r.id);
      }
    }

    for (const ww of wikis())
      for (const p of pages(ww)) {
        const f = file(ww, p);
        let t;

        try {
          t = fs.readFileSync(f, 'utf8');
        } catch (e) {
          continue;
        }

        const b = t.replace(W.linkRe(w, from), repl);

        if (b !== t) atomic(f, b);
      }
  }
  const wikis = () =>
    fs
      .readdirSync(root(), { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));

  // Search index. A page is re-read only when its modified time differs from the one stored, so edits made outside the app
  // are picked up too; pages that are gone are dropped. Skipped when nothing was written here in the last two seconds.
  const IX = {
    row: db.prepare('SELECT mtime, row FROM wiki_index WHERE wiki = ? AND path = ?'),
    all: db.prepare('SELECT wiki, path, row FROM wiki_index'),
    put: db.prepare('INSERT OR REPLACE INTO wiki_index(wiki, path, mtime, row) VALUES (?,?,?,?)'),
    drop: db.prepare('DELETE FROM wiki_index WHERE wiki = ? AND path = ?'),
    ins: db.prepare('INSERT INTO wiki_fts(title, body) VALUES (?,?)'),
    del: db.prepare('DELETE FROM wiki_fts WHERE rowid = ?')
  };
  let synced = 0;
  const syncIndex = db.transaction(() => {
    const seen = new Set();

    for (const w of someWikis())
      for (const p of pages(w)) {
        seen.add(w + '\0' + p);
        let mtime = 0,
          text = '';

        try {
          mtime = fs.statSync(file(w, p)).mtimeMs;
        } catch (e) {
          /* a page that is only a folder of sub-pages */
        }

        const had = IX.row.get(w, p);

        if (had && had.mtime === mtime) continue;

        if (had) IX.del.run(had.row);

        try {
          text = mtime ? fs.readFileSync(file(w, p), 'utf8') : '';
        } catch (e) {
          text = '';
        }

        IX.put.run(w, p, mtime, IX.ins.run(p.split('/').pop(), text).lastInsertRowid);
      }

    for (const r of IX.all.all())
      if (!seen.has(r.wiki + '\0' + r.path)) {
        IX.del.run(r.row);
        IX.drop.run(r.wiki, r.path);
      }
  });
  function refreshIndex(force) {
    if (!force && own < synced && Date.now() - synced < 2000) return;

    synced = Date.now();
    syncIndex();
  }
  const plain = (s) => String(s || '').replace(/[\u0001\u0002]/g, '');
  // Indexed search over every wiki. pq is a parsed query (shared/searchQuery.js). Options: wiki (only this one), since (ms,
  // changed at or after), tags and personIds (every one must be on the page), limit. Titles count five times the text.
  // A query with no words lists the most recently changed pages. Snippets mark the matches with \u0001 and \u0002.
  function query(pq, o = {}) {
    refreshIndex();
    const match = SQ.fts(pq);
    let rows;

    try {
      rows = match
        ? db
            .prepare(
              `SELECT x.wiki, x.path, x.mtime, bm25(wiki_fts, 5.0, 1.0) AS score,
                 snippet(wiki_fts, 1, char(1), char(2), '…', 14) AS snippet
               FROM wiki_fts JOIN wiki_index x ON x.row = wiki_fts.rowid
               WHERE wiki_fts MATCH ? ORDER BY score LIMIT 500`
            )
            .all(match)
        : db.prepare("SELECT wiki, path, mtime, 0 AS score, '' AS snippet FROM wiki_index ORDER BY mtime DESC LIMIT 500").all();
    } catch (e) {
      return [];
    }

    const metas = {},
      metaOf = (w) => metas[w] || (metas[w] = readMeta(w)),
      want = String(o.wiki || '').toLowerCase(),
      tags = o.tags || [],
      people = (o.personIds || []).map(Number);

    return rows
      .filter((r) => {
        if (want && r.wiki.toLowerCase() !== want) return false;

        if (o.since && r.mtime < o.since) return false;

        if (!tags.length && !people.length) return true;

        const e = WM.get(metaOf(r.wiki), r.path);
        return tags.every((t) => e.tags.includes(t)) && people.every((id) => e.people.includes(id));
      })
      .slice(0, o.limit || 100)
      .map((r) => ({ wiki: r.wiki, path: r.path, title: r.path.split('/').pop(), snippet: r.snippet, score: r.score, mtime: r.mtime }));
  }

  return {
    wikis,
    createWiki(name) {
      bad(name);

      if (wikis().some((x) => x.toLowerCase() === name.toLowerCase()))
        throw new Error(tr('A wiki named "{name}" already exists', { name: name }));

      mark();
      fs.mkdirSync(wdir(name));
      return name;
    },
    renameWiki(old, name) {
      bad(name);

      if (old !== name && wikis().some((x) => x.toLowerCase() === name.toLowerCase()))
        throw new Error(tr('A wiki named "{name}" already exists', { name: name }));

      const ps = pages(old);
      mark();
      fs.renameSync(wdir(old), wdir(name));
      ps.forEach((p) => rewrite(old, p, p, name));
      return name;
    },
    deleteWiki(name) {
      mark();
      fs.rmSync(wdir(name), { recursive: true, force: true });
    },
    tree(w) {
      return W.tree(pages(w), readOrder(w));
    },
    // When each page was last changed (ms), for the Recent filter.
    meta(w) {
      const out = {};

      for (const p of pages(w)) {
        try {
          out[p] = fs.statSync(file(w, p)).mtimeMs;
        } catch (e) {
          /* gone */
        }
      }

      return out;
    },
    // Search inside one wiki: page names and text (the same index and syntax as Search). Up to 200 pages.
    find(w, q) {
      if (!String(q || '').trim()) return [];

      return query(SQ.parse(q), { wiki: w, limit: 200 }).map((r) => ({ path: r.path, title: r.title, snippet: plain(r.snippet) }));
    },
    read(w, p) {
      try {
        return fs.readFileSync(file(w, p), 'utf8');
      } catch (e) {
        return '';
      }
    },
    write(w, p, text) {
      atomic(file(w, p), String(text));
    },
    createPage(w, parent, name) {
      bad(name);

      if (taken(w, clean(parent), name)) throw new Error(tr('"{name}" already exists here', { name: name }));

      const p = (clean(parent) ? clean(parent) + '/' : '') + name;
      atomic(file(w, p), '# ' + name + '\n');
      return p;
    },
    renamePage(w, p, name) {
      bad(name);
      const parent = p.split('/').slice(0, -1).join('/'),
        to = (parent ? parent + '/' : '') + name;

      if (to === p) return p;

      if (taken(w, parent, name, p)) throw new Error(tr('"{name}" already exists here', { name: name }));

      mark();

      if (fs.existsSync(file(w, p))) fs.renameSync(file(w, p), file(w, to));

      if (fs.existsSync(folder(w, p))) fs.renameSync(folder(w, p), folder(w, to));

      const o = readOrder(w);

      if (o[parent]) o[parent] = o[parent].map((n) => (n === p.split('/').pop() ? name : n));

      Object.keys(o).forEach((k) => {
        if (k === p || k.indexOf(p + '/') === 0) {
          o[to + k.slice(p.length)] = o[k];
          delete o[k];
        }
      });
      writeOrder(w, o);
      writeMeta(w, WM.move(readMeta(w), p, to));
      rewrite(w, p, to);
      return to;
    },
    deletePage(w, p) {
      mark();

      try {
        fs.unlinkSync(file(w, p));
      } catch (e) {
        /* no file of its own */
      }

      fs.rmSync(folder(w, p), { recursive: true, force: true });
      writeMeta(w, WM.drop(readMeta(w), p));
    },
    // A page's tags, people (ids) and linked items (ids).
    pageMeta(w, p) {
      return WM.get(readMeta(w), clean(p));
    },
    setPageMeta(w, p, patch) {
      const key = clean(p);

      if (!fs.existsSync(file(w, key)) && !fs.existsSync(folder(w, key))) throw new Error(tr('That page no longer exists'));

      const next = WM.set(readMeta(w), key, patch);
      const e = WM.get(next, key);

      if (ensureTag) e.tags.forEach(ensureTag);

      writeMeta(w, next);
      return e;
    },
    // Pages across all wikis with a tag, a person or a linked item: [{ wiki, path }].
    pagesWith(key, value) {
      const out = [];

      for (const w of someWikis()) WM.pagesWith(readMeta(w), key, value).forEach((p) => out.push({ wiki: w, path: p }));

      return out;
    },
    tagCounts() {
      const out = {};

      for (const w of someWikis()) WM.tagCounts(readMeta(w), out);

      return out;
    },
    renameTag(from, to) {
      allMeta((m) => WM.renameTag(m, from, to));
    },
    dropTag(name) {
      allMeta((m) => WM.dropTag(m, name));
    },
    dropPerson(id) {
      allMeta((m) => WM.dropPerson(m, id));
    },
    dropLink(id) {
      allMeta((m) => WM.dropLink(m, id));
    },
    reorder(w, parent, names) {
      const o = readOrder(w);
      o[clean(parent)] = names;
      writeOrder(w, o);
    },
    backlinks(w, p) {
      const needle = W.href(w, p),
        re = W.linkRe(w, p),
        out = { items: [], pages: [] };

      for (const r of db
        .prepare("SELECT id, type, title, body FROM items WHERE body LIKE ? ESCAPE '\\'")
        .all(like(needle)))
        if (re.test(r.body)) {
          re.lastIndex = 0;
          out.items.push({ id: r.id, type: r.type, title: r.title });
        } else re.lastIndex = 0;

      for (const ww of wikis())
        for (const pp of pages(ww)) {
          if (ww === w && pp === p) continue;

          if (new RegExp(re.source).test(this.read(ww, pp))) out.pages.push({ wiki: ww, path: pp });
        }

      return out;
    },
    // Page names and text, for the link pickers and Ctrl+K: best matches first. An empty query lists the first pages.
    search(q) {
      if (!String(q || '').trim()) {
        const out = [];

        for (const w of wikis())
          for (const p of pages(w)) {
            out.push({ wiki: w, path: p, title: p.split('/').pop(), snippet: '' });

            if (out.length >= 20) return out;
          }

        return out;
      }

      return query(SQ.parse(q), { limit: 20 }).map((r) => ({ wiki: r.wiki, path: r.path, title: r.title, snippet: plain(r.snippet) }));
    },
    query,
    refreshIndex,
    // Words of every page, for spelling suggestions (repos/search.js).
    words(add) {
      refreshIndex();
      db.prepare('SELECT title, body FROM wiki_fts')
        .all()
        .forEach((r) => {
          add(r.title, 3);
          add(r.body);
        });
    },
    // True when a word (as a prefix) appears in some page.
    has(word) {
      refreshIndex();

      try {
        return !!db.prepare('SELECT 1 FROM wiki_fts WHERE wiki_fts MATCH ? LIMIT 1').get('"' + word + '"*');
      } catch (e) {
        return false;
      }
    },
    // Optional: tell the window when the files change from outside (the app's own writes are ignored).
    watch(cb) {
      this.unwatch();
      let t = null;

      try {
        this._w = fs.watch(root(), { recursive: true }, () => {
          if (Date.now() - own < 1500) return;

          clearTimeout(t);
          t = setTimeout(cb, 500);
        });
      } catch (e) {
        console.warn('Cannot watch wikis:', e.message);
      }
    },
    unwatch() {
      if (this._w) {
        try {
          this._w.close();
        } catch (e) {
          /* closed */
        }

        this._w = null;
      }
    }
  };
};
