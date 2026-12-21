const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Config } = require('../src/main/config');
const { openDb } = require('../src/main/db');
const createRepos = require('../src/main/repos');
const templates = require('../src/main/services/templates');
const FM = require('../src/shared/frontmatter');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-note-workflows-')),
    config = new Config({ userDataDir: path.join(dir, 'user'), defaultRoot: path.join(dir, 'root') }),
    db = openDb(config.dbFile()),
    repos = createRepos({ db, config });
  t.after(() => {
    if (db.open) db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return { dir, config, db, repos };
}

test('note templates are seeded without replacing user edits and stay out of workspace lists', (t) => {
  const { config } = fixture(t),
    bundled = path.join(__dirname, '..', 'templates');
  templates.seed(config.rootDir, bundled);
  assert.equal(templates.listNotes(config.rootDir).length, 3);
  assert.equal(templates.list(config.rootDir).length, 6);
  const file = path.join(config.rootDir, 'templates', 'notes', 'meeting.json');
  fs.writeFileSync(file, '{"id":"meeting","name":"My meeting","body":"Custom"}');
  templates.seed(config.rootDir, bundled);
  assert.equal(templates.listNotes(config.rootDir).find((template) => template.name === 'My meeting').body, 'Custom');
  fs.writeFileSync(file, '{}');
  assert.throws(() => templates.listNotes(config.rootDir), /Invalid note template/);
});

test('selected unchecked items create linked tasks atomically without completing or duplicating them', (t) => {
  const { repos, db } = fixture(t),
    list = repos.tree.create({ name: 'Work', kind: 'list' }),
    body = '- [ ] First\n- [ ] Second\n- [ ] Third\n```\n- [ ] Not a task\n```',
    note = repos.items.create({ type: 'note', title: 'Notes', listId: list.id, body });
  const made = repos.items.createTasks(note.id, ['First']);
  assert.equal(made.length, 1);
  assert.equal(made[0].list_id, list.id);
  assert.equal(made[0].done, false);
  assert.equal(repos.items.related(note.id).out[0].link_kind, 'related');
  assert.equal(repos.items.get(note.id).body, body);
  assert.equal(repos.items.createTasks(note.id, ['First']).length, 0);
  assert.throws(() => repos.items.createTasks(note.id, ['Not a task']), /Choose unchecked/);
  db.exec("CREATE TRIGGER refuse_second BEFORE INSERT ON items WHEN NEW.title = 'Second' BEGIN SELECT RAISE(ABORT, 'test failure'); END");
  assert.throws(() => repos.items.createTasks(note.id, ['Third', 'Second']), /test failure/);
  assert.equal(repos.items.list({ type: 'task' }).length, 1);
  assert.throws(() => repos.items.create({ type: 'meeting', title: 'Old type' }), /Unknown item type/);
  assert.throws(() => repos.tasks.deps.add({ taskId: made[0].id, targetId: note.id, kind: 'waiting_for' }), /Choose a task/);
});

test('workspace templates round-trip note custom fields and relative meeting dates', async (t) => {
  const { repos, config } = fixture(t),
    template = {
      fields: [{ name: 'Meeting date', kind: 'date', targets: ['note'] }],
      items: [{ type: 'note', title: 'Sync', fields: { 'Meeting date': '+2' } }]
    };
  await templates.apply({ repos, config }, template);
  const note = repos.items.list({ type: 'note' })[0],
    date = repos.fields.get('item', note.id, 'note')[0].value;
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  const exported = templates.exportWorkspace({ repos, config }, 'Copy');
  assert.equal(exported.fields[0].name, 'Meeting date');
  assert.equal(exported.items[0].fields['Meeting date'], '+2');
});

test('custom dates are optional per item and appear on all selected types', (t) => {
  const { repos } = fixture(t),
    field = repos.fields.create({ name: 'Meeting date', kind: 'date', targets: ['note', 'task'] }),
    first = repos.items.create({ type: 'task', title: 'First' }),
    second = repos.items.create({ type: 'task', title: 'Second' });
  repos.fields.set(field.id, 'item', first.id, '2026-10-31');
  assert.equal(repos.fields.get('item', first.id, 'task')[0].value, '2026-10-31');
  assert.equal(repos.fields.get('item', second.id, 'task')[0].value, '');
});

test('an index rebuild keeps ids and relationships, and leaves fields the schema does not have in the file', (t) => {
  const { config, db, repos } = fixture(t);
  const note = repos.items.create({ title: 'Weekly sync', body: '- [ ] Follow up' }),
    task = repos.items.create({ type: 'task', title: 'Next step' }),
    person = repos.taxonomy.people.create({ name: 'Alex' }),
    custom = repos.fields.create({ name: 'Location', kind: 'text', targets: ['note'] });
  repos.items.update(note.id, { tags: ['sync'], personIds: [person.id] });
  repos.fields.set(custom.id, 'item', note.id, 'Room A');
  db.prepare("INSERT INTO task_deps(task_id,target_id,kind,created_at) VALUES (?,?,'waiting_for','now')").run(task.id, note.id);
  repos.files.sync();
  // A file written by an earlier development build carries fields the schema no longer has.
  const file = path.join(config.dir('items'), note.id + '.md'),
    parsed = FM.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, FM.format({ ...parsed.meta, triaged: 0, event_at: '2026-10-31' }, parsed.body));
  db.close();

  const rebuilt = openDb(':memory:'),
    restored = createRepos({ db: rebuilt, config });
  try {
    restored.files.rebuild();
    const item = restored.items.get(note.id);
    assert.equal(item.type, 'note');
    assert.equal(item.triaged, undefined);
    assert.deepEqual(item.tags, ['sync']);
    assert.equal(item.people[0].name, 'Alex');
    assert.equal(item.body, '- [ ] Follow up');
    assert.equal(restored.fields.get('item', note.id, 'note').find((field) => field.name === 'Location').value, 'Room A');
    assert.equal(restored.tasks.deps.get(task.id).waitingFor[0].id, note.id);
    assert.equal(FM.parse(fs.readFileSync(file, 'utf8')).meta.event_at, '2026-10-31', 'the file keeps the fields the index does not have');
  } finally {
    rebuilt.close();
  }
});
