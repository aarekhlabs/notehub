const SQ = require('../../shared/searchQuery');

// Full-text index (FTS5). rowid == items.id. Vault document text is never indexed.
// Columns: title, body (text and url), extra (document text, checklist lines, table cells, whiteboard text). Titles count five
// times the rest when ranking. The query syntax (phrases, -word, OR, #tag, @person, type:, in:) is shared/searchQuery.js.
/** Creates the index maintenance and query operations used by the search repository. */
module.exports = function createSearch(db) {
  const del = db.prepare('DELETE FROM search_fts WHERE rowid = ?');
  const ins = db.prepare('INSERT INTO search_fts(rowid, title, body, extra) VALUES (?,?,?,?)');
  const row = db.prepare('SELECT id, type, title, body, url FROM items WHERE id = ?');
  const checkText = db.prepare("SELECT group_concat(text, ' ') AS t FROM task_checklist WHERE task_id = ?");
  const docText = db.prepare('SELECT extracted_text AS e FROM documents WHERE item_id = ?');
  // Text kept outside the item (table cells, whiteboard labels) comes from contentOf(item), set by repos/index.js.
  let contentOf = () => '';
  const CONTENT_MAX = 200000;

  /** Rebuilds an item's index row, including extracted document and checklist text when available. */
  function reindex(id, extra) {
    const r = row.get(id);
    del.run(id);

    if (!r) return;

    const doc = extra !== undefined ? extra : (docText.get(id) || {}).e || '';
    let own = '';

    try {
      own = String(contentOf(r) || '').slice(0, CONTENT_MAX);
    } catch (e) {
      own = '';
    }

    ins.run(
      id,
      r.title,
      (r.body || '') + ' ' + (r.url || ''),
      (doc || '') + ' ' + ((checkText.get(id) || {}).t || '') + ' ' + own
    );
  }
  // Whiteboards and tables save often while being edited; their text is indexed once the saves pause.
  const soon = new Map();
  function reindexSoon(id, ms = 1500) {
    clearTimeout(soon.get(id));
    soon.set(
      id,
      setTimeout(() => {
        soon.delete(id);

        try {
          reindex(id);
        } catch (e) {
          /* the workspace was closed */
        }
      }, ms)
    );
  }
  function remove(id) {
    del.run(id);
  }

  // Turns the names in a parsed query into ids. Unknown names make the search find nothing rather than ignore the filter.
  function resolve(p, f = {}) {
    const out = { ok: true, type: f.type || '', listIds: null, tags: p.tags.slice(), personIds: [], since: f.since || '' };

    if (f.tag) out.tags.push(f.tag);

    if (f.personId) out.personIds.push(Number(f.personId));

    for (const name of p.people) {
      const n = name.toLowerCase();
      const all = db.prepare('SELECT id, name FROM people').all();
      const exact = all.filter((x) => x.name.toLowerCase() === n),
        starts = all.filter((x) => x.name.toLowerCase().startsWith(n));
      const hit = exact.length ? exact : starts;

      if (!hit.length) out.ok = false;
      else out.personIds.push(hit[0].id);
    }

    if (p.type) {
      if (out.type && out.type !== p.type) out.ok = false;

      out.type = p.type;
    }

    if (f.listId) out.listIds = [Number(f.listId)];

    if (p.list) {
      const n = p.list.toLowerCase();
      const ids = db
        .prepare('SELECT id, name FROM lists')
        .all()
        .filter((l) => l.name.toLowerCase() === n || l.name.toLowerCase().startsWith(n))
        .map((l) => l.id);
      out.listIds = out.listIds ? out.listIds.filter((id) => ids.includes(id)) : ids;
      out.inName = p.list;
    }

    return out;
  }

  // Items matching a parsed query and its resolved filters. sort: 'best' (rank) or 'recent' (last changed).
  function items(p, r, sort, limit) {
    const match = SQ.fts(p);

    if (!r.ok || (!match && !SQ.hasFilters(p) && !r.tags.length && !r.personIds.length)) return [];

    if (r.type === 'wiki') return [];

    const w = [],
      args = [];

    if (match) {
      w.push('search_fts MATCH ?');
      args.push(match);
    }

    if (r.type) {
      w.push('i.type = ?');
      args.push(r.type);
    }

    if (r.listIds) {
      if (!r.listIds.length && !r.inName) return [];

      w.push('i.list_id IN (' + (r.listIds.map(() => '?').join(',') || 'NULL') + ')');
      args.push(...r.listIds);
    }

    for (const t of r.tags) {
      w.push('EXISTS (SELECT 1 FROM item_tags it JOIN tags t ON t.id = it.tag_id WHERE it.item_id = i.id AND t.name = ?)');
      args.push(t);
    }

    for (const id of r.personIds) {
      w.push('EXISTS (SELECT 1 FROM item_people ip WHERE ip.item_id = i.id AND ip.person_id = ?)');
      args.push(id);
    }

    if (r.since) {
      w.push('i.updated_at >= ?');
      args.push(r.since);
    }

    const cols = `i.id, i.type, i.title, i.list_id, i.due_at, i.done, i.updated_at, i.recur IS NOT NULL AS repeats`;
    const sql = match
      ? `SELECT ${cols}, bm25(search_fts, 5.0, 1.0, 1.0) AS score,
          snippet(search_fts, 1, char(1), char(2), '…', 14) AS s_body,
          snippet(search_fts, 2, char(1), char(2), '…', 14) AS s_extra
        FROM search_fts JOIN items i ON i.id = search_fts.rowid
        WHERE ${w.join(' AND ')} ORDER BY ${sort === 'recent' ? 'i.updated_at DESC' : 'score'} LIMIT ${limit}`
      : `SELECT ${cols}, 0 AS score, '' AS s_body, '' AS s_extra FROM items i
        WHERE ${w.join(' AND ')} ORDER BY i.updated_at DESC LIMIT ${limit}`;

    try {
      return db
        .prepare(sql)
        .all(...args)
        .map((x) => {
          const snippet = x.s_extra && x.s_extra.includes('\u0001') ? x.s_extra : x.s_body;
          const { s_body, s_extra, ...rest } = x;
          return { ...rest, done: !!x.done, snippet: snippet || '' };
        });
    } catch (e) {
      return [];
    }
  }

  /** Searches indexed text and optionally filters matches by type, list, tag, or person (from f or the query text). */
  function query(q, f = {}) {
    const p = SQ.parse(q);
    return items(p, resolve(p, f), 'best', 100);
  }

  // Known words for "Did you mean": titles, list, tag and people names, item text and (with wiki) page text. Kept until
  // an item, list, tag, person or wiki page changes.
  let dict = null,
    dictKey = '';
  const stamp = () => {
    const q = (sql) => JSON.stringify(db.prepare(sql).get());
    return [
      q('SELECT COUNT(*) AS n, MAX(updated_at) AS t FROM items'),
      q('SELECT COUNT(*) AS n FROM lists'),
      q('SELECT COUNT(*) AS n FROM tags'),
      q('SELECT COUNT(*) AS n FROM people'),
      q('SELECT COUNT(*) AS n, MAX(mtime) AS t, MAX(row) AS r FROM wiki_index')
    ].join('|');
  };
  function dictionary(extraText) {
    const key = stamp() + (extraText ? '|wiki' : '');

    if (dict && key === dictKey) return dict;

    const m = new Map(),
      add = (s, weight = 1) => {
        for (const w of SQ.words(String(s || '').slice(0, 200000)))
          if (w.length >= 3 && !/^\d+$/.test(w)) m.set(w, (m.get(w) || 0) + weight);
      };
    db.prepare('SELECT title, body FROM items')
      .all()
      .forEach((r) => {
        add(r.title, 3);
        add(r.body);
      });
    db.prepare('SELECT name FROM lists').all().forEach((r) => add(r.name, 3));
    db.prepare('SELECT name FROM tags').all().forEach((r) => add(r.name, 3));
    db.prepare('SELECT name FROM people').all().forEach((r) => add(r.name, 3));

    if (extraText) extraText(add);

    dict = m;
    dictKey = stamp() + (extraText ? '|wiki' : '');
    return m;
  }

  /**
   * The Search page: items, lists and (with wiki) wiki pages in one ranked list, with sort and a changed-since filter, and a
   * spelling suggestion when few things match. o: { sort: 'best'|'recent', since: ISO, type, listId, wiki: repo or null }.
   */
  function full(q, o = {}) {
    const p = SQ.parse(q),
      r = resolve(p, { type: o.type, listId: o.listId, since: o.since }),
      sort = o.sort === 'recent' ? 'recent' : 'best',
      out = items(p, r, sort, 200).map((x) => ({ ...x, kind: 'item' }));
    const sinceMs = r.since ? Date.parse(r.since) : 0;

    if (o.wiki && r.ok && (!r.type || r.type === 'wiki') && !o.listId && (SQ.fts(p) || SQ.hasFilters(p))) {
      // in:name also picks a wiki by its name; a list filter that matched lists only leaves wiki pages out.
      const wikiName = p.list && !(r.listIds && r.listIds.length) ? p.list : '';

      if (!p.list || wikiName)
        o.wiki
          .query(p, { wiki: wikiName, since: sinceMs, tags: r.tags, personIds: r.personIds, limit: 200 })
          .forEach((x) =>
            out.push({
              kind: 'wiki',
              wiki: x.wiki,
              path: x.path,
              title: x.title,
              snippet: x.snippet,
              score: x.score,
              updated_at: new Date(x.mtime || 0).toISOString()
            })
          );
    }

    // Lists and folders by name, when no filter narrows the search.
    if (!r.type && !r.listIds && !r.tags.length && !r.personIds.length && !r.since && p.text.length) {
      const words = p.text;
      db.prepare('SELECT id, name, kind FROM lists')
        .all()
        .filter((l) => words.every((w) => l.name.toLowerCase().includes(w)))
        .forEach((l) => out.push({ kind: 'node', node: true, id: l.id, type: l.kind, title: l.name, score: -1e6 }));
    }

    if (sort === 'recent') out.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
    else out.sort((a, b) => (a.score || 0) - (b.score || 0));

    const results = out.slice(0, 200);
    let suggestion = '';

    if (results.length < 3 && p.text.length) {
      const known = (w) => {
        try {
          if (db.prepare('SELECT 1 FROM search_fts WHERE search_fts MATCH ? LIMIT 1').get('"' + w + '"*')) return true;
        } catch (e) {
          /* not a word FTS can look up */
        }

        return !!(o.wiki && o.wiki.has && o.wiki.has(w));
      };
      if (o.wiki && o.wiki.refreshIndex) o.wiki.refreshIndex();

      suggestion = SQ.suggest(q, dictionary(o.wiki && o.wiki.words ? (add) => o.wiki.words(add) : null), known);
    }

    return { results, total: out.length, suggestion };
  }

  return { reindex, reindexSoon, remove, query, full, setContent: (fn) => (contentOf = fn) };
};
