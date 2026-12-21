// Checkbox lines made into tasks: the line becomes a link to the task, and its checkbox follows the task.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const MD = require('../src/shared/markdown');
const { Config } = require('../src/main/config');
const { openDb } = require('../src/main/db');
const createRepos = require('../src/main/repos');

test('unchecked lines whose text is a new task become links to it, once each, outside code', () => {
  const body = '- [ ] Buy milk\n- [x] Done\n  1. [ ] Call [Bob]\n```\n- [ ] Buy milk\n```\n- [ ] Buy milk';
  const linked = MD.linkTaskLines(body, [{ id: 5, title: 'Buy milk' }, { id: 6, title: 'Call [Bob]' }]);
  assert.equal(
    linked,
    '- [ ] [Buy milk](nh://item/5)\n- [x] Done\n  1. [ ] [Call \\[Bob\\]](nh://item/6)\n```\n- [ ] Buy milk\n```\n- [ ] Buy milk'
  );
  assert.deepEqual(MD.linkedTask('[Call \\[Bob\\]](nh://item/6)'), { title: 'Call [Bob]', id: 6 });
  assert.equal(MD.linkedTask('Buy milk'), null);
  // A linked line is not offered again by "Create tasks from unchecked items"; the unlinked repeat still is.
  assert.deepEqual(MD.extractUncheckedItems(linked), ['Buy milk']);
});

test('a linked checkbox is ticked and cleared with its task, and nothing else changes', () => {
  const body = '- [ ] [Buy milk](nh://item/5)\n- [ ] [Other](nh://item/55)\n```\n- [ ] [Buy milk](nh://item/5)\n```';
  const done = MD.setLinkedTaskDone(body, 5, true);
  assert.equal(done, '- [x] [Buy milk](nh://item/5)\n- [ ] [Other](nh://item/55)\n```\n- [ ] [Buy milk](nh://item/5)\n```');
  assert.equal(MD.setLinkedTaskDone(done, 5, false), body);
  assert.equal(MD.setLinkedTaskDone(body, 9, true), body);
});

test('completing a task ticks its line in the notes that link to it, and reopening clears it', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-task-links-')),
    config = new Config({ userDataDir: path.join(dir, 'user'), defaultRoot: path.join(dir, 'root') }),
    db = openDb(config.dbFile()),
    repos = createRepos({ db, config });
  t.after(() => {
    if (db.open) db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const note = repos.items.create({ type: 'note', title: 'Plan', body: '- [ ] Book room\n- [ ] Send invite' });
  const [task] = repos.items.createTasks(note.id, ['Book room']);
  repos.items.update(note.id, { body: MD.linkTaskLines(repos.items.get(note.id).body, [task]) });
  const other = repos.items.create({ type: 'note', title: 'Unrelated', body: 'nh://item/' + task.id + ' in prose' });

  const done = repos.items.update(task.id, { done: true });
  assert.deepEqual(done.syncedSources, [note.id]);
  assert.equal(repos.items.get(note.id).body, '- [x] [Book room](nh://item/' + task.id + ')\n- [ ] Send invite');
  assert.equal(repos.items.get(other.id).body, 'nh://item/' + task.id + ' in prose');

  assert.equal(repos.items.update(task.id, { title: 'Book the room' }).syncedSources, undefined);
  repos.items.update(task.id, { done: false });
  assert.equal(repos.items.get(note.id).body, '- [ ] [Book room](nh://item/' + task.id + ')\n- [ ] Send invite');
});
