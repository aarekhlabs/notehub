const { tr } = require('../../shared/i18n');
const U = require('../../shared/util');
const MD = require('../../shared/markdown');
const ORDER = require('../../shared/itemOrder');
const MS = require('../../shared/milestones');

// Items and their tags, people assignments and links.
/** Creates the item repository, including item hydration and related metadata operations. */
module.exports = function createItems(db, search) {
  const now = () => new Date().toISOString();
  // The largest id held by an item file the index skipped (files.reservedId); new items are numbered above it.
  let reserved = () => 0;
  const tagsOf = db.prepare(
    'SELECT t.name FROM tags t JOIN item_tags it ON it.tag_id = t.id WHERE it.item_id = ? ORDER BY t.name'
  );
  const peopleOf = db.prepare(
    'SELECT p.id, p.name FROM people p JOIN item_people ip ON ip.person_id = p.id WHERE ip.item_id = ? ORDER BY p.name'
  );
  const docOf = db.prepare('SELECT * FROM documents WHERE item_id = ?');
  const byId = db.prepare('SELECT * FROM items WHERE id = ?');
  const kindOf = db.prepare('SELECT kind FROM lists WHERE id = ?');

  // Checklist progress, and whether a task is blocked (an open "blocked by" task) or waiting (an open "waiting for" task).
  const chkSum = db.prepare(
    'SELECT COUNT(*) AS total, COALESCE(SUM(done), 0) AS done FROM task_checklist WHERE task_id = ?'
  );
  const blkCount = db.prepare(
    "SELECT COUNT(*) AS n FROM task_deps d JOIN items t ON t.id = d.target_id WHERE d.task_id = ? AND d.kind = 'blocked_by' AND t.done = 0"
  );
  const waitCount = db.prepare(
    "SELECT COUNT(*) AS n FROM task_deps d JOIN items t ON t.id = d.target_id WHERE d.task_id = ? AND d.kind = 'waiting_for' AND t.type = 'task' AND t.done = 0"
  );
  const taskExtras = (r) =>
    r.type === 'task'
      ? {
          checklist: chkSum.get(r.id),
          blocked: blkCount.get(r.id).n > 0,
          waiting: waitCount.get(r.id).n > 0
        }
      : {};

  function hydrate(r) {
    if (!r) return null;

    return {
      ...r,
      done: !!r.done,
      recur: r.recur ? JSON.parse(r.recur) : null,
      milestones: MS.normalize(r.milestones),
      ...taskExtras(r),
      tags: tagsOf.all(r.id).map((t) => t.name),
      people: peopleOf.all(r.id),
      document: r.type === 'document' ? docOf.get(r.id) || null : null
    };
  }
  const get = (id) => hydrate(byId.get(id));

  function setTags(id, names) {
    const had = new Set(
      db
        .prepare('SELECT t.name FROM tags t JOIN item_tags x ON x.tag_id = t.id WHERE x.item_id = ?')
        .all(id)
        .map((r) => r.name)
    );
    db.prepare('DELETE FROM item_tags WHERE item_id = ?').run(id);

    for (const n of names || []) {
      const name = String(n).trim().replace(/^#/, '').toLowerCase();

      if (!name || !/^[\p{L}\p{N}_-]+$/u.test(name)) continue;

      const ts = now();
      db.prepare('INSERT OR IGNORE INTO tags(name, created_at, last_used_at) VALUES (?,?,?)').run(name, ts, ts);
      db.prepare('INSERT OR IGNORE INTO item_tags SELECT ?, id FROM tags WHERE name = ?').run(id, name);

      if (!had.has(name)) db.prepare('UPDATE tags SET last_used_at = ? WHERE name = ?').run(ts, name);
    }
  }
  function setPeople(id, ids) {
    db.prepare('DELETE FROM item_people WHERE item_id = ?').run(id);

    for (const pid of ids || [])
      db.prepare('INSERT OR IGNORE INTO item_people(item_id, person_id) VALUES (?,?)').run(id, pid);
  }
  // [[Title]] in a body becomes a 'wiki' link to the item with that title (case-insensitive).
  function syncWiki(id, body) {
    db.prepare("DELETE FROM links WHERE src_id = ? AND kind = 'wiki'").run(id);

    for (const t of U.extractWikiLinks(body)) {
      const r = db.prepare('SELECT id FROM items WHERE lower(title) = lower(?) AND id <> ? LIMIT 1').get(t, id);

      if (r) db.prepare("INSERT OR IGNORE INTO links(src_id, dst_id, kind) VALUES (?,?, 'wiki')").run(id, r.id);
    }
  }

  function list(f = {}) {
    const w = [],
      p = [],
      t = U.dayKey();

    if (f.type) {
      w.push('i.type = ?');
      p.push(f.type);
    }

    if (f.listId === 'none') w.push('i.list_id IS NULL');
    else if (f.listId) {
      w.push('i.list_id = ?');
      p.push(f.listId);
    }


    if (f.done !== undefined && f.done !== null) {
      w.push('i.done = ?');
      p.push(f.done ? 1 : 0);
    }

    if (f.tag) {
      w.push(
        'EXISTS (SELECT 1 FROM item_tags it JOIN tags tg ON tg.id = it.tag_id WHERE it.item_id = i.id AND tg.name = ?)'
      );
      p.push(f.tag);
    }

    if (f.personId) {
      w.push('EXISTS (SELECT 1 FROM item_people ip WHERE ip.item_id = i.id AND ip.person_id = ?)');
      p.push(f.personId);
    }

    if (f.hasPeople) w.push('EXISTS (SELECT 1 FROM item_people ip WHERE ip.item_id = i.id)');

    const d = 'substr(i.due_at,1,10)';

    switch (f.due) {
      case 'overdue':
        w.push(d + ' < ?');
        p.push(t);
        break;
      case 'today':
        w.push(d + ' = ?');
        p.push(t);
        break;
      case 'soon':
        w.push(d + ' <= ?');
        p.push(U.addDays(t, 1));
        break;
      case 'dueNow':
        w.push(d + ' <= ?');
        p.push(t);
        break;
      case 'week':
        w.push(d + ' > ? AND ' + d + ' <= ?');
        p.push(t, U.addDays(t, 7));
        break;
      case 'later':
        w.push(d + ' > ?');
        p.push(U.addDays(t, 7));
        break;
      case 'none':
        w.push('i.due_at IS NULL');
        break;
    }

    const order = ORDER.sql(f.order);

    if (f.resource && f.folder !== undefined && f.folder !== null) {
      if (f.folder === '') w.push("(i.folder IS NULL OR i.folder = '')");
      else {
        w.push('(i.folder = ? OR substr(i.folder, 1, ?) = ?)');
        p.push(f.folder, f.folder.length + 1, f.folder + '/');
      }
    }

    if (f.resource) w.push("i.type IN ('link','document')");

    p.push(f.resource ? 5000 : f.limit || 500);
    const sql = `SELECT i.* FROM items i ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY ${order} LIMIT ?`;
    let rows = db
      .prepare(sql)
      .all(...p)
      .map(hydrate);

    if (f.resource && f.resource !== 'all') rows = rows.filter((it) => U.resourceKind(it) === f.resource);

    return f.resource ? rows.slice(0, f.limit || 500) : rows;
  }

  // Links and documents live in Documents folders. Every other item always belongs to a list. Without one it goes to the
  // list called General at the top level; an item added to a folder goes to the General list inside that folder (folders hold no
  // items). A General list is an ordinary list: made here the first time it is needed, or made, renamed or deleted by you. The
  // name is matched in any case, and a shortcut named General counts (its items go to the original list).
  const listless = (type) => type === 'link' || type === 'document';
  const generalRows = db.prepare(
    `SELECT l.id, l.kind FROM list_edges e JOIN lists l ON l.id = e.child_id
     WHERE e.parent_id IS ? AND lower(trim(l.name)) = 'general' ORDER BY e.alias, l.id`
  );
  function generalIn(parentId) {
    const parent = parentId == null ? null : Number(parentId),
      rows = generalRows.all(parent),
      hit = rows.find((r) => r.kind === 'list');

    if (hit) return hit.id;

    // Only possible after the files were edited outside the app: the app does not allow a folder named General.
    if (rows.length) throw new Error(tr('A folder named "General" is in the way. Rename it so new items have a list to go to.'));

    const ts = now();
    const id = Number(
      db.prepare("INSERT INTO lists(kind, name, color, created_at) VALUES ('list', 'General', NULL, ?)").run(ts)
        .lastInsertRowid
    );
    db.prepare('INSERT INTO list_edges(parent_id, child_id, alias, created_at) VALUES (?, ?, 0, ?)').run(parent, id, ts);
    return id;
  }
  const homeList = () => generalIn(null);
  // The list an item given listId goes to: the list itself, or the General list inside a folder.
  function target(listId) {
    const k = kindOf.get(Number(listId));

    if (!k) throw new Error(tr('List not found'));

    return k.kind === 'list' ? Number(listId) : generalIn(listId);
  }
  // Items with no list, or whose list no longer exists (item files edited outside the app), are moved into General.
  const ORPHAN = "type NOT IN ('link','document') AND (list_id IS NULL OR list_id NOT IN (SELECT id FROM lists WHERE kind = 'list'))";
  function adoptOrphans() {
    const n = db.prepare('SELECT COUNT(*) AS n FROM items WHERE ' + ORPHAN).get().n;

    if (!n) return 0;

    db.prepare('UPDATE items SET list_id = ? WHERE ' + ORPHAN).run(homeList());
    return n;
  }

  // Null lets SQLite pick the next id, unless a skipped item file holds a higher one.
  function nextId() {
    const top = reserved(),
      max = db.prepare('SELECT MAX(id) FROM items').pluck().get() || 0;
    return top > max ? top + 1 : null;
  }

  function create(d) {
    if (!U.TYPES[d.type || 'note']) throw new Error(tr('Unknown item type'));

    const ts = now();
    const listId = d.listId ? target(d.listId) : listless(d.type || 'note') ? null : homeList();
    const info = db
      .prepare(
        `INSERT INTO items(id,type,title,body,url,list_id,done,due_at,created_at,updated_at)
      VALUES (?,?,?,?,?,?,0,?,?,?)`
      )
      .run(
        nextId(),
        d.type || 'note',
        d.title || 'Untitled',
        d.body || '',
        d.url || null,
        listId,
        d.due || null,
        ts,
        ts
      );
    const id = Number(info.lastInsertRowid);

    if (d.folder) db.prepare('UPDATE items SET folder = ? WHERE id = ?').run(d.folder, id);

    setTags(id, d.tags);
    setPeople(id, d.personIds);
    syncWiki(id, d.body);
    search.reindex(id, d.extractedText);
    return get(id);
  }

  const MAP = {
    title: 'title',
    body: 'body',
    url: 'url',
    listId: 'list_id',
    due: 'due_at',
    done: 'done',
    sourceTitle: 'source_title',
    titleCheckedAt: 'title_checked_at',
    boardCol: 'board_col',
    recur: 'recur',
    boardPos: 'board_pos',
    cardColor: 'card_color',
    start: 'start_at',
    folder: 'folder',
    milestones: 'milestones'
  };
  function update(id, patch) {
    if (patch.listId) patch = { ...patch, listId: target(patch.listId) };
    // A note, task, whiteboard or table cannot be taken out of every list; it goes to General instead.
    else if (
      (patch.listId === '' || patch.listId === null) &&
      !listless((db.prepare('SELECT type FROM items WHERE id = ?').get(id) || {}).type)
    )
      patch = { ...patch, listId: homeList() };

    const prev = byId.get(id);
    const sets = [],
      p = [];

    for (const k in MAP) {
      if (patch[k] === undefined) continue;

      let v = patch[k];

      if (typeof v === 'boolean') v = v ? 1 : 0;

      if (k === 'recur' && v && typeof v === 'object') v = JSON.stringify(v);

      if (k === 'milestones') v = MS.serialize(v);

      if (v === '' && k !== 'title' && k !== 'body') v = null;

      sets.push(MAP[k] + ' = ?');
      p.push(v);
    }

    sets.push('updated_at = ?');
    p.push(now(), id);
    db.prepare(`UPDATE items SET ${sets.join(', ')} WHERE id = ?`).run(...p);

    if (patch.tags) setTags(id, patch.tags);

    if (patch.personIds) setPeople(id, patch.personIds);

    if (patch.body !== undefined) syncWiki(id, patch.body);

    if (patch.recur) db.prepare('UPDATE items SET series_id = COALESCE(series_id, id) WHERE id = ?').run(id);

    if ((patch.done === true || patch.done === 1) && prev && !prev.done) spawnNext(id);

    search.reindex(id);
    const out = get(id),
      synced =
        prev && prev.type === 'task' && patch.done !== undefined && !!patch.done !== !!prev.done
          ? tickLinkedCheckboxes(id, !!patch.done)
          : [];

    // The window merges these into a note it has open, so unsaved typing does not undo the tick.
    if (out && synced.length) out.syncedSources = synced;

    return out;
  }

  // A checkbox line made into a task ("- [ ] [Title](nh://item/ID)") follows the task: ticked when it is done, cleared when
  // it is reopened. Returns the ids of the notes and tasks that changed.
  function tickLinkedCheckboxes(taskId, done) {
    const changed = [];

    for (const row of db
      .prepare("SELECT id, body FROM items WHERE id != ? AND type IN ('note','task') AND body LIKE ?")
      .all(taskId, '%nh://item/' + taskId + ')%')) {
      const next = MD.setLinkedTaskDone(row.body, taskId, done);

      if (next === row.body) continue;

      update(row.id, { body: next });
      changed.push(row.id);
    }
    return changed;
  }

  function remove(id) {
    db.prepare('DELETE FROM items WHERE id = ?').run(id);
    search.remove(id);
  }

  const outQ = db.prepare(
    'SELECT i.*, l.kind AS link_kind FROM links l JOIN items i ON i.id = l.dst_id WHERE l.src_id = ? ORDER BY i.title'
  );
  const inQ = db.prepare(
    'SELECT i.*, l.kind AS link_kind FROM links l JOIN items i ON i.id = l.src_id WHERE l.dst_id = ? ORDER BY i.title'
  );
  const related = (id) => ({ out: outQ.all(id).map(hydrate), in: inQ.all(id).map(hydrate) });

  // kind: manual (a plain link), related (shown on both items as Related to) or previous (src comes before dst in a sequence).
  function addLink(src, dst, kind) {
    if (src === dst) return;

    kind = ['manual', 'related', 'previous'].includes(kind) ? kind : 'manual';

    if (kind !== 'manual')
      db.prepare("DELETE FROM links WHERE src_id = ? AND dst_id = ? AND kind IN ('manual','related','previous')").run(
        dst,
        src
      );

    db.prepare(
      'INSERT INTO links(src_id, dst_id, kind) VALUES (?,?,?) ON CONFLICT(src_id, dst_id) DO UPDATE SET kind = excluded.kind'
    ).run(src, dst, kind);
  }
  function removeLink(src, dst) {
    db.prepare('DELETE FROM links WHERE (src_id = ? AND dst_id = ?) OR (src_id = ? AND dst_id = ?)').run(
      src,
      dst,
      dst,
      src
    );
  }
  const createTasks = db.transaction((id, selected) => {
    const source = get(Number(id));

    if (!source || !['note', 'task'].includes(source.type)) throw new Error(tr('Choose a note or task'));

    const found = new Set(MD.extractUncheckedItems(source.body));

    if (!Array.isArray(selected) || !selected.length || selected.some((title) => !found.has(title)))
      throw new Error(tr('Choose unchecked items from the current content'));

    const linked = related(source.id),
      have = new Set(
        [...linked.out, ...linked.in].filter((item) => item.type === 'task').map((item) => item.title)
      ),
      made = [];

    for (const title of new Set(selected)) {
      if (have.has(title)) continue;

      const task = create({ type: 'task', title, listId: source.list_id });
      addLink(source.id, task.id, 'related');
      made.push(task);
    }
    return made;
  });

  const linkRows = db.prepare('SELECT src_id, dst_id FROM links WHERE src_id = ? OR dst_id = ?');
  const slim = db.prepare('SELECT id, type, title FROM items WHERE id = ?');
  const listRow = db.prepare('SELECT id, name, kind FROM lists WHERE id = ?');
  const parentOf = db.prepare('SELECT parent_id FROM list_edges WHERE child_id = ? AND alias = 0');
  // Local graph: the item, items linked to it up to `depth` hops, plus its list and people.
  function graph(id, depth = 1) {
    const root = get(id);

    if (!root) return { center: null, nodes: [], edges: [] };

    const nodes = new Map(),
      edges = new Map();
    const addItem = (it) =>
      nodes.set('i' + it.id, { id: 'i' + it.id, kind: 'item', itemId: it.id, type: it.type, label: it.title });
    addItem(root);
    let frontier = [id];
    const seen = new Set([id]);

    for (let d = 0; d < depth; d++) {
      const next = [];

      for (const cur of frontier) {
        for (const r of linkRows.all(cur, cur)) {
          const other = r.src_id === cur ? r.dst_id : r.src_id;
          const it = slim.get(other);

          if (!it) continue;

          if (!nodes.has('i' + other)) addItem(it);

          edges.set(r.src_id + '-' + r.dst_id, { from: 'i' + r.src_id, to: 'i' + r.dst_id });

          if (!seen.has(other)) {
            seen.add(other);
            next.push(other);
          }
        }
      }

      frontier = next;
    }

    // For a link or file: the lists of the items that use it.
    if (root.type === 'link' || root.type === 'document') {
      for (const n of [...nodes.values()]) {
        if (n.kind !== 'item' || n.itemId === id) continue;

        const it = byId.get(n.itemId),
          l = it && it.list_id ? listRow.get(it.list_id) : null;

        if (l) {
          nodes.set('l' + l.id, { id: 'l' + l.id, kind: l.kind, listId: l.id, label: l.name });
          edges.set('u' + n.itemId, { from: 'i' + n.itemId, to: 'l' + l.id });
        }
      }
    }

    // The item's list and the folders and lists above it.
    {
      let lid = root.list_id,
        prev = 'i' + id,
        guard = 0;

      while (lid && guard++ < 30) {
        const l = listRow.get(lid);

        if (!l) break;

        nodes.set('l' + l.id, { id: 'l' + l.id, kind: l.kind, listId: l.id, label: l.name });
        edges.set('l' + l.id, { from: prev, to: 'l' + l.id });
        prev = 'l' + l.id;
        const pe = parentOf.get(lid);
        lid = pe ? pe.parent_id : null;
      }
    }
    root.people.forEach((p) => {
      nodes.set('p' + p.id, { id: 'p' + p.id, kind: 'person', personId: p.id, label: p.name });
      edges.set('p' + p.id, { from: 'i' + id, to: 'p' + p.id });
    });
    return { center: 'i' + id, nodes: [...nodes.values()], edges: [...edges.values()] };
  }

  // Folders for documents and links: how many each holds, and moving everything from one folder path to another.
  const folderCounts = () =>
    db
      .prepare(
        "SELECT folder AS path, COUNT(*) AS count FROM items WHERE type IN ('link','document') AND folder IS NOT NULL AND folder <> '' GROUP BY folder"
      )
      .all();
  function moveFolder(from, to) {
    const rows = db
      .prepare(
        "SELECT id, folder FROM items WHERE type IN ('link','document') AND (folder = ? OR substr(folder, 1, ?) = ?)"
      )
      .all(from, from.length + 1, from + '/');
    const up = db.prepare('UPDATE items SET folder = ? WHERE id = ?');

    for (const r of rows) up.run((to + r.folder.slice(from.length)).replace(/^\//, '') || null, r.id);

    return rows.length;
  }

  // Counts of links and files by kind, for the sidebar.
  function resourceCounts() {
    const c = { all: 0 };

    for (const r of db
      .prepare(
        "SELECT i.type, i.title, d.file_name FROM items i LEFT JOIN documents d ON d.item_id = i.id WHERE i.type IN ('link','document')"
      )
      .all()) {
      const k = U.resourceKind({
        type: r.type,
        title: r.title,
        document: r.file_name ? { file_name: r.file_name } : null
      });
      c.all++;
      c[k] = (c[k] || 0) + 1;
    }

    return c;
  }

  // Items by the date the calendar uses: tasks by due date, notes by the local day they were last updated.
  function calendar({ from, to, types }) {
    const want = new Set(types || []),
      out = [];

    if (want.has('task'))
      out.push(
        ...db
          .prepare(
            "SELECT id, type, title, done, list_id, substr(due_at, 1, 10) AS date, CASE WHEN recur IS NULL THEN substr(start_at, 1, 10) END AS start, (SELECT COUNT(*) FROM task_deps d JOIN items t ON t.id = d.target_id WHERE d.task_id = items.id AND d.kind = 'blocked_by' AND t.done = 0) AS blk FROM items WHERE type = 'task' AND due_at IS NOT NULL AND (substr(due_at, 1, 10) BETWEEN ? AND ? OR (start_at IS NOT NULL AND recur IS NULL AND substr(start_at, 1, 10) <= ? AND substr(due_at, 1, 10) >= ?))"
          )
          .all(from, to, to, from)
      );

    // Milestones (off unless Settings > Calendar shows them): one entry per milestone, opening its task.
    if (want.has('milestone'))
      for (const r of db
        .prepare("SELECT id, title, done, list_id, milestones FROM items WHERE type = 'task' AND milestones IS NOT NULL")
        .all())
        MS.inRange(r.milestones, from, to).forEach((m, i) =>
          out.push({ id: r.id, type: 'milestone', key: r.id + '-' + m.date + '-' + i, title: m.label, task: r.title, done: r.done, list_id: r.list_id, date: m.date })
        );

    const lu = ['note', 'whiteboard'].filter((t) => want.has(t));

    if (lu.length) {
      const lo = new Date(from + 'T00:00:00').toISOString(),
        hi = new Date(U.addDays(to, 1) + 'T00:00:00').toISOString();
      db.prepare(
        'SELECT id, type, title, list_id, updated_at FROM items WHERE type IN (' +
          lu.map(() => '?').join(',') +
          ') AND updated_at >= ? AND updated_at < ?'
      )
        .all(...lu, lo, hi)
        .forEach((r) =>
          out.push({
            id: r.id,
            type: r.type,
            title: r.title,
            done: 0,
            list_id: r.list_id,
            date: U.dayKey(new Date(r.updated_at))
          })
        );
    }

    return out.map((r) => ({ ...r, done: !!r.done, blocked: !!r.blk })).sort((a, b) => a.date.localeCompare(b.date));
  }

  // Repeating tasks. When an occurrence is completed on or before its due date, or is still open on its due date, the next one is
  // created on the next recurrence date after today. The earlier occurrence stays as it is.
  function spawnNext(id) {
    const t = byId.get(id);

    if (!t || !t.recur || t.spawned || !t.due_at) return null;

    const rule = JSON.parse(t.recur),
      n = t.recur_n || 1;
    db.prepare('UPDATE items SET spawned = 1 WHERE id = ?').run(id);

    if (rule.end && rule.end.count && n >= rule.end.count) return null;

    const today = U.dayKey();
    let next = U.nextDue(rule, t.due_at),
      guard = 0;

    while (next && next <= today && guard++ < 2000) next = U.nextDue(rule, next);

    if (!next) return null;

    const made = create({
      type: 'task',
      title: t.title,
      body: t.body,
      listId: t.list_id,
      due: next,
      tags: tagsOf.all(id).map((r) => r.name),
      personIds: peopleOf.all(id).map((p) => p.id)
    });
    db.prepare('UPDATE items SET recur = ?, series_id = ?, recur_n = ?, board_col = ? WHERE id = ?').run(
      t.recur,
      t.series_id || t.id,
      n + 1,
      t.board_col,
      made.id
    );
    // The checklist comes along with every box unticked. Dependencies do not.
    db.prepare(
      'INSERT INTO task_checklist(task_id, text, done, pos, created_at) SELECT ?, text, 0, pos, ? FROM task_checklist WHERE task_id = ?'
    ).run(made.id, now(), id);
    search.reindex(made.id);
    db.prepare(
      "INSERT OR IGNORE INTO links(src_id, dst_id, kind) SELECT ?, dst_id, 'manual' FROM links WHERE src_id = ? AND kind = 'manual' AND dst_id IN (SELECT id FROM items WHERE type IN ('link','document'))"
    ).run(made.id, id);
    return made.id;
  }
  // Creates the next occurrence for every open repeating task whose due date has arrived.
  function sweepRecurring() {
    const rows = db
      .prepare(
        "SELECT id FROM items WHERE type = 'task' AND recur IS NOT NULL AND done = 0 AND spawned = 0 AND due_at IS NOT NULL AND substr(due_at, 1, 10) <= ?"
      )
      .all(U.dayKey());
    let made = 0;

    for (const r of rows) if (spawnNext(r.id)) made++;

    return made;
  }
  // The next open occurrence of each repeating series.
  function repeating() {
    const seen = new Set(),
      out = [];
    db.prepare(
      "SELECT * FROM items WHERE type = 'task' AND recur IS NOT NULL AND done = 0 AND due_at IS NOT NULL AND substr(due_at, 1, 10) >= ? ORDER BY due_at"
    )
      .all(U.dayKey())
      .map(hydrate)
      .forEach((r) => {
        const k = r.series_id || r.id;

        if (!seen.has(k)) {
          seen.add(k);
          out.push(r);
        }
      });
    return out;
  }

  // A whiteboard's drawing lives in a file, so saving it only needs to mark the item as changed (the Calendar uses this).
  function touch(id) {
    db.prepare('UPDATE items SET updated_at = ? WHERE id = ?').run(now(), Number(id));
  }

  return {
    setReserved: (fn) => {
      reserved = fn;
    },
    homeList,
    adoptOrphans,
    createTasks,
    touch,
    sweepRecurring,
    repeating,
    calendar,
    resourceCounts,
    get,
    list,
    create,
    update,
    remove,
    related,
    addLink,
    removeLink,
    graph,
    folderCounts,
    moveFolder
  };
};
