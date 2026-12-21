const createSearch = require('./search');
const createItems = require('./items');
const createTaxonomy = require('./taxonomy');
const createDocuments = require('./documents');
const createTree = require('./tree');
const createTasks = require('./tasks');
const createWhiteboards = require('./whiteboards');
const createDiagrams = require('./diagrams');
const createFields = require('./fields');
const createFileStore = require('../services/fileStore');
const createWiki = require('./wiki');
const createTables = require('./tables');
const createLibraries = require('./libraries');

// The text of a whiteboard's text elements, read straight from the file's JSON (a full parse of a scene with pictures is
// slow): every "text" value, up to 200 000 characters.
function whiteboardText(json, max = 200000) {
  const out = [],
    re = /"text"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
  let m,
    size = 0;

  while ((m = re.exec(json)) && size < max) {
    let s;

    try {
      s = JSON.parse('"' + m[1] + '"');
    } catch (e) {
      continue;
    }

    size += s.length + 1;
    out.push(s);
  }

  return out.join(' ');
}

// Composition root for data access. Each repo takes the shared db handle and only the repos it needs.
/** Wires the workspace's data repositories together and exposes their shared operations. */
module.exports = function createRepos({ db, config, vault }) {
  const search = createSearch(db);
  const items = createItems(db, search);
  // Wiki pages share tags and people with items (shared/wikiMeta.js); `wiki` is made below and used only when called.
  const taxonomy = createTaxonomy(db, {
    extraTagCounts: () => wiki.tagCounts(),
    onTagRename: (a, b) => wiki.renameTag(a, b),
    onTagDelete: (n) => wiki.dropTag(n),
    onPersonDelete: (id) => wiki.dropPerson(id)
  });
  const documents = createDocuments({ db, config, vault, search, items });
  const tasks = createTasks(db, search);
  const whiteboards = createWhiteboards({ config });
  const diagrams = createDiagrams({ config });
  const fields = createFields(db);
  const files = createFileStore({ db, config, search, afterLoad: () => items.adoptOrphans() });
  items.setReserved(() => files.reservedId());
  const wiki = createWiki({ db, config, search, ensureTag: (n) => taxonomy.tags.ensure(n) });
  const tables = createTables({ config });
  const libraries = createLibraries({ config });
  const tree = createTree(db, (id) => removeItem(id));
  // Whiteboard labels and table cells live in their own files; the search index reads them through this.
  search.setContent((it) => {
    if (it.type === 'table') return tables.text(it.id);

    if (it.type !== 'whiteboard') return '';

    const json = whiteboards.read(it.id);
    return json ? whiteboardText(json) : '';
  });

  function dashboard() {
    items.sweepRecurring();
    const due = [
      ...items.list({ type: 'task', done: false, due: 'overdue', order: 'due' }),
      ...items.list({ type: 'task', done: false, due: 'today', order: 'due' })
    ];
    const counts = {};
    db.prepare('SELECT type, COUNT(*) AS n FROM items GROUP BY type')
      .all()
      .forEach((r) => {
        counts[r.type] = r.n;
      });
    return {
      due,
      recent: items.list({ limit: 8 }),
      reminders: items.list({ type: 'task', done: false, due: 'soon', order: 'due' }),
      repeating: items.repeating(),
      waiting: items.list({ type: 'task', done: false, hasPeople: true, order: 'due', limit: 8 }),
      lists: tree
        .list()
        .filter((l) => l.parent_id == null)
        .slice(0, 8),
      counts
    };
  }

  function removeItem(id) {
    fields.purge('item', [id]);
    documents.removeFiles(id);
    whiteboards.remove(id);
    tables.remove(id);
    wiki.dropLink(id);
    items.remove(id);
  }

  return {
    search,
    items,
    taxonomy,
    documents,
    tree,
    tasks,
    whiteboards,
    diagrams,
    fields,
    files,
    wiki,
    tables,
    libraries,
    dashboard,
    removeItem
  };
};
