const { tr } = require('../../shared/i18n');
const T = require('../../shared/tree');

// Lists and folders: the tree, shortcuts, tags and notes. Items belong to lists through items.list_id.
// All rules (loops, unique names, shortcuts only to lists) live in shared/tree.js; this file reads and writes SQLite.
/** Creates the SQLite-backed list and folder repository. */
module.exports = function createTree(db, removeItem) {
  const now = () => new Date().toISOString();

  function load() {
    const nodes = db.prepare('SELECT id, kind, name, notes, color, favorite FROM lists').all();
    const tags = new Map();
    db.prepare('SELECT lt.list_id AS id, t.name FROM list_tags lt JOIN tags t ON t.id = lt.tag_id ORDER BY t.name')
      .all()
      .forEach((r) => {
        if (!tags.has(r.id)) tags.set(r.id, []);

        tags.get(r.id).push(r.name);
      });
    nodes.forEach((n) => {
      n.tags = tags.get(n.id) || [];
    });
    const edges = db.prepare('SELECT id, parent_id, child_id, alias FROM list_edges').all();
    const own = new Map(),
      byList = new Map();
    db.prepare('SELECT id, list_id, type, done FROM items WHERE list_id IS NOT NULL')
      .all()
      .forEach((r) => {
        own.set(r.list_id, (own.get(r.list_id) || 0) + 1);

        if (!(r.type === 'task' && r.done)) {
          if (!byList.has(r.list_id)) byList.set(r.list_id, []);

          byList.get(r.list_id).push(r.id);
        }
      });
    const ix = T.index(nodes, edges);
    return { ix, nodes, edges, own, byList, count: T.counts(ix, nodes, byList) };
  }
  function need(c, id) {
    const n = c.ix.byId.get(id);

    if (!n) throw new Error(tr('List or folder not found'));

    return n;
  }
  const pid = (v) => (v == null ? null : Number(v));

  function setTags(id, names) {
    const had = new Set(
      db
        .prepare('SELECT t.name FROM tags t JOIN list_tags x ON x.tag_id = t.id WHERE x.list_id = ?')
        .all(id)
        .map((r) => r.name)
    );
    db.prepare('DELETE FROM list_tags WHERE list_id = ?').run(id);

    for (const n of names || []) {
      const name = String(n).trim().replace(/^#/, '').toLowerCase();

      if (!name || !/^[\p{L}\p{N}_-]+$/u.test(name)) continue;

      const ts = now();
      db.prepare('INSERT OR IGNORE INTO tags(name, created_at, last_used_at) VALUES (?,?,?)').run(name, ts, ts);
      db.prepare('INSERT OR IGNORE INTO list_tags SELECT ?, id FROM tags WHERE name = ?').run(id, name);

      if (!had.has(name)) db.prepare('UPDATE tags SET last_used_at = ? WHERE name = ?').run(ts, name);
    }
  }

  const list = () => {
    const c = load();
    return T.listing(c.ix, c.nodes, c);
  };
  const tree = (id) => {
    const c = load();
    return c.ix.byId.has(Number(id)) ? T.treeFor(c.ix, Number(id), c) : null;
  };
  const get = (id) => {
    const c = load();
    return T.detail(c.ix, need(c, Number(id)), c);
  };

  // A list may be called General (it is then where new items go, see items.generalIn); a folder may not, since that name is
  // where an item added to a folder goes.
  const FOLDER_GENERAL = 'A folder cannot be called General: that name is for the list where new items go. Choose another name.';
  const isGeneral = (nm) => /^general$/i.test(String(nm).trim());
  /** Creates a list or folder. Names are unique in their parent, whatever the case. */
  function create({ name, kind, parentId, color }) {
    const nm = String(name || '').trim();

    if (!nm) throw new Error(tr('Name is required'));

    if (kind === 'folder' && isGeneral(nm)) throw new Error(FOLDER_GENERAL);

    const c = load(),
      parent = pid(parentId);

    if (parent != null) need(c, parent);

    if (T.nameClash(c.ix, parent, nm)) throw new Error(tr('A list or folder named "{nm}" already exists here', { nm: nm }));

    const id = Number(
      db
        .prepare('INSERT INTO lists(kind, name, color, created_at) VALUES (?,?,?,?)')
        .run(kind === 'folder' ? 'folder' : 'list', nm, color || null, now()).lastInsertRowid
    );
    db.prepare('INSERT INTO list_edges(parent_id, child_id, alias, created_at) VALUES (?,?,0,?)').run(
      parent,
      id,
      now()
    );
    return get(id);
  }

  /** Updates node metadata; a rename must stay unique in every place the node appears. */
  function update(id, patch) {
    id = Number(id);
    const c = load();
    need(c, id);

    if (patch.name !== undefined) {
      const nm = String(patch.name).trim(),
        err = T.renameError(c.ix, id, nm);

      if (err) throw new Error(err);

      if (c.ix.byId.get(id).kind === 'folder' && isGeneral(nm)) throw new Error(FOLDER_GENERAL);

      db.prepare('UPDATE lists SET name = ? WHERE id = ?').run(nm, id);
    }

    if (patch.notes !== undefined) db.prepare('UPDATE lists SET notes = ? WHERE id = ?').run(String(patch.notes), id);

    if (patch.color !== undefined) db.prepare('UPDATE lists SET color = ? WHERE id = ?').run(patch.color, id);

    if (patch.favorite !== undefined)
      db.prepare('UPDATE lists SET favorite = ? WHERE id = ?').run(patch.favorite ? 1 : 0, id);

    if (patch.archived !== undefined)
      db.prepare('UPDATE lists SET archived = ? WHERE id = ?').run(patch.archived ? 1 : 0, id);

    if (patch.tags) setTags(id, patch.tags);

    return get(id);
  }

  function move({ id, parentId }) {
    const c = load(),
      parent = pid(parentId);
    need(c, Number(id));
    const err = T.placeError(c.ix, { parentId: parent, childId: Number(id), alias: false });

    if (err) throw new Error(err);

    db.prepare('UPDATE list_edges SET parent_id = ? WHERE child_id = ? AND alias = 0').run(parent, Number(id));
  }

  function addShortcut({ listId, parentId }) {
    const c = load(),
      parent = pid(parentId);
    need(c, Number(listId));
    const err = T.placeError(c.ix, { parentId: parent, childId: Number(listId), alias: true });

    if (err) throw new Error(err);

    db.prepare('INSERT INTO list_edges(parent_id, child_id, alias, created_at) VALUES (?,?,1,?)').run(
      parent,
      Number(listId),
      now()
    );
  }
  function removeShortcut(edgeId) {
    db.prepare('DELETE FROM list_edges WHERE id = ? AND alias = 1').run(Number(edgeId));
  }

  function deleteInfo(id) {
    const c = load();
    need(c, Number(id));
    return T.deleteInfo(c.ix, Number(id), c.own);
  }
  // Deletes the node, everything it really contains, and every item in those lists. Shortcuts to them go too.
  function remove(id) {
    const c = load();
    need(c, Number(id));
    const ids = T.deleteInfo(c.ix, Number(id), c.own).ids,
      ph = ids.map(() => '?').join(',');
    db.transaction(() => {
      db.prepare(`SELECT id FROM items WHERE list_id IN (${ph})`)
        .all(...ids)
        .forEach((r) => removeItem(r.id));
      db.prepare(`DELETE FROM lists WHERE id IN (${ph})`).run(...ids);
      db.prepare(`DELETE FROM field_values WHERE entity = 'node' AND entity_id IN (${ph})`).run(...ids);
    })();
    return { deleted: ids.length };
  }

  const graph = (id) => {
    const c = load();
    return T.graph(c.ix, Number(id));
  };
  const flatten = (id) => {
    const c = load();
    return c.ix.byId.has(Number(id)) ? T.flatten(c.ix, Number(id)) : [];
  };
  const searchNodes = (q) => {
    const c = load();
    return T.searchNodes(c.ix, c.nodes, q);
  };

  return {
    list,
    tree,
    get,
    create,
    update,
    move,
    addShortcut,
    removeShortcut,
    deleteInfo,
    remove,
    graph,
    flatten,
    searchNodes
  };
};
