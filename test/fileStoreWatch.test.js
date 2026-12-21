const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { openDb } = require('../src/main/db');
const createSearch = require('../src/main/repos/search');
const createFileStore = require('../src/main/services/fileStore');
const FM = require('../src/shared/frontmatter');

test('Chokidar imports outside edits and deletions, ignores own/temp writes, and closes on workspace changes', async (t) => {
  const root = path.join(__dirname, '.file-store-watch-' + process.pid);
  fs.rmSync(root, { recursive: true, force: true });

  const makeWorkspace = (name) => {
    const workspace = path.join(root, name);
    fs.mkdirSync(path.join(workspace, 'items'), { recursive: true });
    fs.mkdirSync(path.join(workspace, 'data'), { recursive: true });
    return workspace;
  };
  let baseDir = makeWorkspace('first');
  const config = { dir: (name) => path.join(baseDir, name) };
  const db = openDb(':memory:');
  const files = createFileStore({ db, config, search: createSearch(db) });
  let notifications = 0;
  const changed = () => notifications++;
  const item = {
    id: 1,
    type: 'note',
    title: 'Initial',
    created_at: '2026-10-01T00:00:00.000Z',
    updated_at: '2026-10-01T00:00:00.000Z'
  };

  t.after(async () => {
    await files.unwatch();
    db.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  db.prepare('INSERT INTO items(id, type, title, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    item.id,
    item.type,
    item.title,
    'initial body',
    item.created_at,
    item.updated_at
  );
  files.sync();
  assert.equal(files.watch(changed), true);
  await new Promise((resolve) => setTimeout(resolve, 250));

  const itemPath = path.join(config.dir('items'), '1.md');
  const saved = FM.parse(fs.readFileSync(itemPath, 'utf8'));
  fs.writeFileSync(itemPath, FM.format({ ...saved.meta, title: 'Edited outside' }, 'outside body'));
  await waitFor(() => notifications, 1);
  assert.equal(db.prepare('SELECT title FROM items WHERE id = 1').get().title, 'Edited outside');
  assert.equal(db.prepare('SELECT body FROM items WHERE id = 1').get().body, 'outside body');

  fs.writeFileSync(itemPath + '.tmp', 'ignored temporary write');
  await delay(1100);
  assert.equal(notifications, 1);

  db.prepare('UPDATE items SET title = ? WHERE id = 1').run('Written by the app');
  files.sync();
  await delay(450);
  assert.equal(notifications, 1);

  const listColumns = db.prepare('PRAGMA table_info(lists)').all();
  const listValues = {
    id: 77,
    kind: 'list',
    name: 'External list',
    notes: '',
    color: null,
    favorite: 0,
    archived: 0,
    created_at: item.created_at
  };
  const list = Object.fromEntries(
    listColumns.map(({ name }) => [name, listValues[name]])
  );
  fs.writeFileSync(path.join(config.dir('data'), 'lists.json'), JSON.stringify([list]));
  await waitFor(() => notifications, 2);
  assert.equal(db.prepare('SELECT name FROM lists WHERE id = 77').get().name, 'External list');

  fs.unlinkSync(itemPath);
  await waitFor(() => notifications, 3);
  assert.equal(db.prepare('SELECT 1 FROM items WHERE id = 1').get(), undefined);

  const previousMeta = { ...saved.meta, id: 5, title: 'Second workspace' };
  baseDir = makeWorkspace('second');
  assert.equal(files.watch(changed), true);
  await new Promise((resolve) => setTimeout(resolve, 250));
  fs.writeFileSync(path.join(config.dir('items'), '5.md'), FM.format(previousMeta, 'new workspace body'));
  await waitFor(() => notifications, 4);
  assert.equal(db.prepare('SELECT title FROM items WHERE id = 5').get().title, 'Second workspace');

  fs.writeFileSync(path.join(root, 'first', 'items', '2.md'), FM.format({ ...previousMeta, id: 2 }, 'old workspace'));
  await delay(1100);
  assert.equal(notifications, 4);

  await files.unwatch();
  fs.writeFileSync(path.join(config.dir('items'), '6.md'), FM.format({ ...previousMeta, id: 6 }, 'after close'));
  await delay(1100);
  assert.equal(notifications, 4);
});

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function waitFor(getCurrent, expected) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (getCurrent() >= expected) return resolve();
      if (Date.now() - started > 8000) return reject(new Error('File watcher did not notify for change ' + expected));
      setTimeout(check, 40);
    };
    check();
  });
}
