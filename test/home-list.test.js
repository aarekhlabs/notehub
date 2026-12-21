// Every note, task, whiteboard and table belongs to a list: without one it goes to the top-level General list.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Config } = require('../src/main/config');
const { openDb } = require('../src/main/db');
const createRepos = require('../src/main/repos');
const FM = require('../src/shared/frontmatter');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-home-list-')),
    config = new Config({ userDataDir: path.join(dir, 'user'), defaultRoot: path.join(dir, 'root') }),
    db = openDb(config.dbFile()),
    repos = createRepos({ db, config });
  t.after(() => {
    if (db.open) db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return { config, db, repos };
}
const generals = (db) =>
  db
    .prepare(
      `SELECT l.id FROM lists l JOIN list_edges e ON e.child_id = l.id AND e.alias = 0
       WHERE e.parent_id IS NULL AND l.name = 'General'`
    )
    .all();

test('a note made without a list goes to one top-level General list, made once', (t) => {
  const { db, repos } = fixture(t);
  assert.equal(generals(db).length, 0);
  const a = repos.items.create({ type: 'note', title: 'A' }),
    b = repos.items.create({ type: 'task', title: 'B' });
  assert.equal(generals(db).length, 1);
  assert.equal(a.list_id, generals(db)[0].id);
  assert.equal(b.list_id, a.list_id);
  assert.ok(repos.tree.list().some((l) => l.id === a.list_id && l.parent_id == null && l.name === 'General'));
});

test('links and documents stay out of lists', (t) => {
  const { db, repos } = fixture(t);
  const link = repos.items.create({ type: 'link', title: 'Site', url: 'https://example.com' });
  assert.equal(link.list_id, null);
  assert.equal(generals(db).length, 0);
});

test('taking an item out of its list moves it to General instead of leaving it with no list', (t) => {
  const { repos } = fixture(t);
  const work = repos.tree.create({ name: 'Work', kind: 'list' });
  const it = repos.items.create({ type: 'note', title: 'Plan', listId: work.id });
  assert.equal(it.list_id, work.id);
  const moved = repos.items.update(it.id, { listId: '' });
  assert.notEqual(moved.list_id, null);
  assert.equal(repos.tree.get(moved.list_id).name, 'General');
});

test('a General list inside a folder is not taken for the top-level one', (t) => {
  const { db, repos } = fixture(t);
  const folder = repos.tree.create({ name: 'Projects', kind: 'folder' });
  const inner = repos.tree.create({ name: 'General', kind: 'list', parentId: folder.id, system: true });
  const it = repos.items.create({ type: 'note', title: 'Loose' });
  assert.notEqual(it.list_id, inner.id);
  assert.equal(generals(db).length, 1);
});

test('items with no list in the files are moved into General when the index is rebuilt', (t) => {
  const { config, db, repos } = fixture(t);
  const kept = repos.tree.create({ name: 'Kept', kind: 'list' });
  const inList = repos.items.create({ type: 'note', title: 'Filed', listId: kept.id });
  const loose = repos.items.create({ type: 'task', title: 'Loose' });
  const link = repos.items.create({ type: 'link', title: 'Site', url: 'https://example.com' });
  // An item file edited outside the app: no list.
  db.prepare('UPDATE items SET list_id = NULL WHERE id = ?').run(loose.id);
  db.prepare("DELETE FROM list_edges WHERE child_id IN (SELECT id FROM lists WHERE name = 'General')").run();
  db.prepare("DELETE FROM lists WHERE name = 'General'").run();
  repos.files.sync();

  const r = repos.files.rebuild();
  assert.equal(r.items, 3);
  const home = generals(db);
  assert.equal(home.length, 1);
  assert.equal(repos.items.get(loose.id).list_id, home[0].id);
  assert.equal(repos.items.get(inList.id).list_id, kept.id);
  assert.equal(repos.items.get(link.id).list_id, null);
  // The repair is written back to the item's file, so it holds after the next rebuild too.
  const meta = FM.parse(fs.readFileSync(path.join(config.dir('items'), loose.id + '.md'), 'utf8')).meta;
  assert.equal(meta.list_id, home[0].id);
});

test('a second rebuild finds nothing to move and makes no second General', (t) => {
  const { db, repos } = fixture(t);
  repos.items.create({ type: 'note', title: 'A' });
  repos.files.sync();
  repos.files.rebuild();
  repos.files.rebuild();
  assert.equal(generals(db).length, 1);
  assert.equal(repos.items.adoptOrphans(), 0);
});

test('a General list you make or rename yourself is used like one Note Hub makes, in any letter case', (t) => {
  const { db, repos } = fixture(t);
  const mine = repos.tree.create({ name: 'general', kind: 'list' });
  assert.equal(repos.items.create({ type: 'note', title: 'A' }).list_id, mine.id);
  assert.equal(generals(db).length, 0, 'no second General is made (the query above is case-sensitive)');

  // Renamed away: the next item gets a new General; renaming another list to General makes it the home instead.
  repos.tree.update(mine.id, { name: 'Misc' });
  const fresh = repos.items.create({ type: 'note', title: 'B' }).list_id;
  assert.notEqual(fresh, mine.id);
  assert.equal(repos.tree.get(fresh).name, 'General');
  repos.tree.remove(fresh);
  const work = repos.tree.create({ name: 'Work', kind: 'list' });
  repos.tree.update(work.id, { name: 'GENERAL' });
  assert.equal(repos.items.create({ type: 'task', title: 'C' }).list_id, work.id);
  assert.throws(() => repos.tree.update(mine.id, { name: 'General' }), /already exists/);
});

test('an item added to a folder goes to the General list inside it, made once', (t) => {
  const { repos } = fixture(t);
  const folder = repos.tree.create({ name: 'Projects', kind: 'folder' });
  const a = repos.items.create({ type: 'note', title: 'A', listId: folder.id }),
    b = repos.items.create({ type: 'note', title: 'B', listId: folder.id });
  const inner = repos.tree.get(a.list_id);
  assert.equal(inner.name, 'General');
  assert.equal(inner.parent_id, folder.id);
  assert.equal(b.list_id, a.list_id);
  const other = repos.tree.create({ name: 'Other', kind: 'list' });
  assert.equal(repos.items.update(a.id, { listId: other.id }).list_id, other.id);
  assert.equal(repos.items.update(a.id, { listId: folder.id }).list_id, inner.id);
});

test('a shortcut named General inside a folder sends new items in the folder to its original list', (t) => {
  const { repos } = fixture(t);
  const projects = repos.tree.create({ name: 'Projects', kind: 'folder' }),
    area = repos.tree.create({ name: 'Area', kind: 'folder' });
  const inner = repos.tree.create({ name: 'General', kind: 'list', parentId: projects.id });
  repos.tree.addShortcut({ listId: inner.id, parentId: area.id });
  assert.equal(repos.items.create({ type: 'note', title: 'Loose', listId: area.id }).list_id, inner.id);
  assert.equal(repos.tree.get(area.id).children.length, 1, 'no second General inside the folder');
});

test('items whose list no longer exists are moved into General when the files are loaded', (t) => {
  const { db, repos } = fixture(t);
  const gone = repos.tree.create({ name: 'Gone', kind: 'list' });
  const it = repos.items.create({ type: 'note', title: 'Stranded', listId: gone.id });
  repos.files.sync();
  // Like an outside edit of lists.json that drops the list but leaves the item file.
  db.pragma('foreign_keys = OFF');
  db.prepare('DELETE FROM list_edges WHERE child_id = ?').run(gone.id);
  db.prepare('DELETE FROM lists WHERE id = ?').run(gone.id);
  db.pragma('foreign_keys = ON');
  repos.files.sync();
  repos.files.rebuild();
  const home = generals(db);
  assert.equal(home.length, 1);
  assert.equal(repos.items.get(it.id).list_id, home[0].id);
});
