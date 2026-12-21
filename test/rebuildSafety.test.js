// Rebuilding the index from files that Note Hub cannot fully read: bad files and rows are skipped and reported, and no file is
// deleted, overwritten or stripped of fields the app does not know.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Config } = require('../src/main/config');
const { openDb } = require('../src/main/db');
const createRepos = require('../src/main/repos');
const FM = require('../src/shared/frontmatter');

function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-rebuild-')),
    config = new Config({ userDataDir: path.join(dir, 'user'), defaultRoot: path.join(dir, 'root') });
  let db = openDb(config.dbFile()),
    repos = createRepos({ db, config });
  const open = [db];
  t.after(() => {
    open.forEach((d) => d.open && d.close());
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return {
    config,
    get db() {
      return db;
    },
    get repos() {
      return repos;
    },
    item: (id) => path.join(config.dir('items'), id + '.md'),
    data: (t) => path.join(config.dir('data'), t + '.json'),
    // Closes the index and deletes it, as after a damaged or old index, then starts again from the files.
    restart() {
      repos.files.sync();
      db.close();
      for (const f of ['notehub.db', 'notehub.db-wal', 'notehub.db-shm']) fs.rmSync(path.join(config.baseDir, f), { force: true });
      db = openDb(config.dbFile());
      open.push(db);
      repos = createRepos({ db, config });
      return repos.files.start();
    },
    // Starts again on the same index (a normal start).
    reopen() {
      repos.files.sync();
      db.close();
      db = openDb(config.dbFile());
      open.push(db);
      repos = createRepos({ db, config });
      return repos.files.start();
    }
  };
}
const itemFiles = (w) => fs.readdirSync(w.config.dir('items')).filter((f) => /^\d+\.md$/.test(f)).sort();
const ts = '2026-10-01T10:00:00.000Z';

test('an item of an unknown type is skipped and reported, and its file is never deleted, overwritten or reused', (t) => {
  const w = workspace(t);
  w.repos.items.create({ title: 'Kept note' });
  w.repos.items.create({ type: 'task', title: 'Kept task' });
  w.repos.files.sync();
  const meeting = FM.format({ id: 99, type: 'meeting', title: 'Old meeting', event_at: '2026-10-31', created_at: ts, updated_at: ts }, 'notes');
  fs.writeFileSync(w.item(99), meeting);

  const r = w.restart().rebuilt;
  assert.equal(r.items, 2);
  assert.deepEqual(r.skipped.map((s) => s.file), ['items/99.md']);
  assert.match(r.skipped[0].reason, /item type "meeting"/);

  const made = w.repos.items.create({ title: 'New note after the rebuild' });
  assert.ok(made.id > 99, 'a new item is numbered above the skipped file');
  w.repos.files.sync();
  assert.equal(fs.readFileSync(w.item(99), 'utf8'), meeting, 'the skipped file is unchanged');
  assert.equal(itemFiles(w).length, 4);
});

test('the report comes back at every start until the file is fixed, and a clean rebuild clears it', (t) => {
  const w = workspace(t);
  w.repos.items.create({ title: 'Note' });
  w.repos.files.sync();
  fs.writeFileSync(w.item(50), 'Notes I typed myself, not a Note Hub file');

  assert.equal(w.restart().rebuilt.skipped.length, 1);
  assert.equal(w.reopen().rebuilt.skipped.length, 1, 'rebuilt and reported again at the next start');
  assert.equal(w.repos.files.report().skipped[0].file, 'items/50.md');
  assert.equal(fs.readFileSync(w.item(50), 'utf8'), 'Notes I typed myself, not a Note Hub file');

  fs.unlinkSync(w.item(50));
  assert.deepEqual(w.repos.files.rebuild().skipped, []);
  assert.equal(w.repos.files.report(), null, 'nothing to show when everything loaded');
  assert.equal(w.reopen().rebuilt, null, 'a normal start again');
});

test('a data file that is not valid JSON is skipped and never rewritten; skipped rows are written back with their file', (t) => {
  const w = workspace(t);
  const note = w.repos.items.create({ title: 'Note' });
  w.repos.items.update(note.id, { tags: ['alpha'] });
  w.repos.files.sync();
  fs.writeFileSync(w.data('people'), '[ { "id": 1, "name": "Ana", ');
  const tags = JSON.parse(fs.readFileSync(w.data('tags'), 'utf8'));
  tags.push({ id: 7, name: null, favorite: 0 });
  fs.writeFileSync(w.data('tags'), JSON.stringify(tags));

  const r = w.restart().rebuilt;
  assert.deepEqual(r.skipped.map((s) => s.file).sort(), ['data/people.json', 'data/tags.json']);

  w.repos.taxonomy.people.create({ name: 'Bo' });
  w.repos.items.update(note.id, { tags: ['alpha', 'beta'] });
  w.repos.files.sync();
  assert.equal(fs.readFileSync(w.data('people'), 'utf8'), '[ { "id": 1, "name": "Ana", ', 'the broken file is unchanged');
  const after = JSON.parse(fs.readFileSync(w.data('tags'), 'utf8'));
  assert.ok(after.some((x) => x.name === 'beta'), 'the change was written');
  assert.ok(after.some((x) => x.id === 7 && x.name === null), 'the row that was not loaded is kept');
});

test('fields this version does not know are kept in item files and data rows, and a rebuild rewrites nothing', (t) => {
  const w = workspace(t);
  const note = w.repos.items.create({ title: 'Note' });
  const list = w.repos.tree.create({ name: 'Projects', kind: 'list' });
  w.repos.files.sync();
  const p = FM.parse(fs.readFileSync(w.item(note.id), 'utf8'));
  fs.writeFileSync(w.item(note.id), FM.format({ ...p.meta, rating: 5, triaged: 0 }, p.body));
  const lists = JSON.parse(fs.readFileSync(w.data('lists'), 'utf8')).map((l) => (l.id === list.id ? { ...l, icon: 'star' } : l));
  fs.writeFileSync(w.data('lists'), JSON.stringify(lists));
  const before = { item: fs.readFileSync(w.item(note.id), 'utf8'), lists: fs.readFileSync(w.data('lists'), 'utf8') };

  assert.deepEqual(w.restart().rebuilt.skipped, []);
  w.repos.files.sync();
  assert.equal(fs.readFileSync(w.item(note.id), 'utf8'), before.item, 'not rewritten by the rebuild');
  assert.equal(fs.readFileSync(w.data('lists'), 'utf8'), before.lists, 'not rewritten by the rebuild');

  w.repos.items.update(note.id, { title: 'Renamed' });
  w.repos.tree.update(list.id, { name: 'Work' });
  w.repos.files.sync();
  const meta = FM.parse(fs.readFileSync(w.item(note.id), 'utf8')).meta;
  assert.equal(meta.title, 'Renamed');
  assert.equal(meta.rating, 5);
  assert.equal(meta.triaged, 0);
  const row = JSON.parse(fs.readFileSync(w.data('lists'), 'utf8')).find((l) => l.id === list.id);
  assert.equal(row.name, 'Work');
  assert.equal(row.icon, 'star');
});

test('only item files the index has had are deleted; other files in the folder are left alone', (t) => {
  const w = workspace(t);
  const gone = w.repos.items.create({ title: 'To delete' });
  w.repos.files.sync();
  fs.writeFileSync(path.join(w.config.dir('items'), 'readme.txt'), 'mine');
  w.reopen();
  w.repos.items.remove(gone.id);
  w.repos.files.sync();
  assert.ok(!fs.existsSync(w.item(gone.id)), 'a deleted item loses its file');
  assert.equal(fs.readFileSync(path.join(w.config.dir('items'), 'readme.txt'), 'utf8'), 'mine');
});
