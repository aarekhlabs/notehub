// The database schema: a new database gets the first public release's schema in one step, and a database from a newer build
// is refused rather than opened.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const { openDb } = require('../src/main/db');
const migrations = require('../src/main/db/migrations');

const columns = (db, table) =>
  db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map((c) => c.name);

test('a new database has the current schema at the current version', () => {
  const db = openDb(':memory:');

  try {
    assert.equal(db.pragma('user_version', { simple: true }), migrations.length);
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%fts_%'")
      .pluck()
      .all()
      .sort();
    assert.deepEqual(tables, [
      'documents',
      'field_defs',
      'field_targets',
      'field_values',
      'index_state',
      'item_people',
      'item_tags',
      'items',
      'links',
      'list_edges',
      'list_tags',
      'lists',
      'people',
      'search_fts',
      'tags',
      'task_checklist',
      'task_deps',
      'wiki_fts',
      'wiki_index'
    ]);
    assert.deepEqual(columns(db, 'items'), [
      'id',
      'type',
      'title',
      'body',
      'url',
      'list_id',
      'done',
      'due_at',
      'created_at',
      'updated_at',
      'source_title',
      'title_checked_at',
      'board_col',
      'recur',
      'series_id',
      'recur_n',
      'spawned',
      'board_pos',
      'card_color',
      'start_at',
      'folder',
      'milestones'
    ]);
    const now = new Date().toISOString(),
      add = (type) => db.prepare('INSERT INTO items(type, title, created_at, updated_at) VALUES (?, ?, ?, ?)').run(type, 'x', now, now);
    ['note', 'task', 'link', 'document', 'whiteboard', 'table'].forEach((type) => add(type));
    assert.throws(() => add('meeting'), /CHECK constraint/);
  } finally {
    db.close();
  }
});

test('an index made by a newer build, or with other tables, is set aside unchanged and a new one is made', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-db-')),
    file = path.join(dir, 'notehub.db');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const make = (version) => {
    const old = new Database(file);
    old.exec('CREATE TABLE future (id INTEGER PRIMARY KEY)');
    old.pragma('user_version = ' + version);
    old.close();
    return fs.readFileSync(file);
  };

  for (const version of [migrations.length + 1, migrations.length]) {
    const before = make(version),
      db = openDb(file);
    assert.equal(db.pragma('user_version', { simple: true }), migrations.length);
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'items'").get(), 'a new index with the current tables');
    db.close();
    assert.ok(before.equals(fs.readFileSync(file + '.previous')), 'the old file is kept as notehub.db.previous, unchanged');
    fs.rmSync(file, { force: true });
  }
});

test('a file that is not a database is set aside too', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-db-')),
    file = path.join(dir, 'notehub.db');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(file, 'not a database, just text that is long enough to have a header and more');
  const db = openDb(file);
  assert.equal(db.pragma('user_version', { simple: true }), migrations.length);
  db.close();
  assert.match(fs.readFileSync(file + '.previous', 'utf8'), /^not a database/);
});
