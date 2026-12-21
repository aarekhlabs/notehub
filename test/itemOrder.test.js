// Sort in list and type pages: the SQLite query and the browser preview put items in the same order.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ORDER = require('../src/shared/itemOrder');
const { Config } = require('../src/main/config');
const { openDb } = require('../src/main/db');
const createRepos = require('../src/main/repos');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-item-order-')),
    config = new Config({ userDataDir: path.join(dir, 'user'), defaultRoot: path.join(dir, 'root') }),
    db = openDb(config.dbFile()),
    repos = createRepos({ db, config });
  t.after(() => {
    if (db.open) db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return { db, repos };
}

test('unknown orders fall back to recently changed; the old "tasks" name means due date', () => {
  assert.equal(ORDER.known('nope'), 'recent');
  assert.equal(ORDER.known(undefined), 'recent');
  assert.equal(ORDER.known('tasks'), 'due');
  assert.deepEqual(ORDER.CHOICES.map(([v]) => v), ['recent', 'title', 'due', 'created']);
});

test('every order gives the same sequence from the database and from the comparator', (t) => {
  const { db, repos } = fixture(t);
  const list = repos.tree.create({ name: 'Work', kind: 'list' });
  const rows = [
    ['banana', '2026-03-02', 0, '2026-01-05T00:00:00.000Z', '2026-02-01T00:00:00.000Z'],
    ['Apple', null, 0, '2026-01-01T00:00:00.000Z', '2026-02-03T00:00:00.000Z'],
    ['cherry', '2026-03-01', 1, '2026-01-03T00:00:00.000Z', '2026-02-02T00:00:00.000Z'],
    ['  apricot', '2026-02-10', 0, '2026-01-04T00:00:00.000Z', '2026-02-04T00:00:00.000Z']
  ];
  for (const [title, due, done, created, updated] of rows) {
    const it = repos.items.create({ type: 'task', title, listId: list.id, due });
    db.prepare('UPDATE items SET done = ?, created_at = ?, updated_at = ? WHERE id = ?').run(done, created, updated, it.id);
  }
  const titles = (order) => repos.items.list({ listId: list.id, order }).map((it) => it.title);
  const expected = {
    recent: ['  apricot', 'Apple', 'cherry', 'banana'],
    title: ['Apple', '  apricot', 'banana', 'cherry'],
    due: ['  apricot', 'banana', 'Apple', 'cherry'],
    created: ['banana', '  apricot', 'cherry', 'Apple']
  };
  for (const [order, want] of Object.entries(expected)) {
    assert.deepEqual(titles(order), want, 'database ' + order);
    const all = repos.items.list({ listId: list.id });
    assert.deepEqual([...all].sort(ORDER.compare(order)).map((it) => it.title), want, 'comparator ' + order);
  }
  assert.deepEqual(titles('tasks'), expected.due);
});
