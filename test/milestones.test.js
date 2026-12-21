// Task milestones: the shared rules, the database column, the task file and the calendar entries.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const MS = require('../src/shared/milestones');
const FM = require('../src/shared/frontmatter');
const { openDb } = require('../src/main/db');
const createSearch = require('../src/main/repos/search');
const createFileStore = require('../src/main/services/fileStore');
const { Config } = require('../src/main/config');
const createRepos = require('../src/main/repos');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-milestones-')),
    config = new Config({ userDataDir: path.join(dir, 'user'), defaultRoot: path.join(dir, 'root') }),
    db = openDb(config.dbFile()),
    repos = createRepos({ db, config });
  t.after(() => {
    if (db.open) db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return { db, repos, config };
}

test('normalize keeps valid dates in order, trims labels and drops the rest', () => {
  assert.deepEqual(
    MS.normalize([
      { date: '2026-05-10', label: '  Beta   ready ' },
      { date: '2026-02-30', label: 'not a day' },
      { date: 'soon' },
      null,
      { date: '2026-05-01T08:00:00Z' }
    ]),
    [
      { date: '2026-05-01', label: '' },
      { date: '2026-05-10', label: 'Beta ready' }
    ]
  );
  assert.deepEqual(MS.normalize('[{"date":"2026-01-02","label":"A"}]'), [{ date: '2026-01-02', label: 'A' }]);
  assert.deepEqual(MS.normalize('not json'), []);
  assert.equal(MS.serialize([]), null);
  assert.equal(MS.normalize(Array.from({ length: 80 }, () => ({ date: '2026-01-01' }))).length, 50);
});

test('unnamed milestones are numbered by date; outside() finds dates before start or after due', () => {
  const list = [{ date: '2026-03-01' }, { date: '2026-02-01', label: 'Kick-off' }, { date: '2026-04-15' }];
  const n = MS.normalize(list);
  assert.deepEqual(n.map(MS.labelOf), ['Kick-off', 'Milestone 2', 'Milestone 3']);
  assert.deepEqual(MS.outside(list, '2026-02-10', '2026-04-01').map((m) => m.date), ['2026-02-01', '2026-04-15']);
  assert.deepEqual(MS.outside(list, '', '2026-03-31').map((m) => m.date), ['2026-04-15']);
  assert.deepEqual(MS.outside(list, null, null), []);
  assert.deepEqual(MS.inRange(list, '2026-03-01', '2026-04-30'), [
    { date: '2026-03-01', label: 'Milestone 2' },
    { date: '2026-04-15', label: 'Milestone 3' }
  ]);
});

test('suggest picks the middle of the span, then the day after the last milestone, capped at due', () => {
  assert.equal(MS.suggest([], '2026-01-01', '2026-01-11', '2026-06-01'), '2026-01-06');
  assert.equal(MS.suggest([{ date: '2026-01-06' }], '2026-01-01', '2026-01-11', '2026-06-01'), '2026-01-07');
  assert.equal(MS.suggest([{ date: '2026-01-11' }], '2026-01-01', '2026-01-11', '2026-06-01'), '2026-01-11');
  assert.equal(MS.suggest([], '', '', '2026-06-01'), '2026-06-01');
  assert.equal(MS.suggest([], '', '2026-02-01', '2026-06-01'), '2026-02-01');
});

test('a task keeps its milestones through update, its file and a rebuild; the calendar lists them by date', (t) => {
  const { db, repos, config } = fixture(t);
  const list = repos.tree.create({ name: 'Launch', kind: 'list' });
  const task = repos.items.create({ type: 'task', title: 'Ship v2', listId: list.id, due: '2026-06-30' });
  assert.deepEqual(repos.items.get(task.id).milestones, []);

  const saved = repos.items.update(task.id, {
    start: '2026-06-01',
    milestones: [{ date: '2026-06-20', label: 'Code freeze' }, { date: '2026-06-10' }, { date: 'bad' }]
  });
  assert.deepEqual(saved.milestones, [
    { date: '2026-06-10', label: '' },
    { date: '2026-06-20', label: 'Code freeze' }
  ]);

  const files = createFileStore({ db, config, search: createSearch(db) });
  files.sync();
  const file = path.join(config.dir('items'), task.id + '.md');
  const meta = FM.parse(fs.readFileSync(file, 'utf8')).meta;
  assert.deepEqual(JSON.parse(meta.milestones), saved.milestones);

  // A list written by hand in the file is read back too.
  fs.writeFileSync(file, FM.format({ ...meta, milestones: [{ date: '2026-06-15', label: 'By hand' }] }, 'body'));
  files.rebuild();
  assert.deepEqual(repos.items.get(task.id).milestones, [{ date: '2026-06-15', label: 'By hand' }]);

  const cal = repos.items.calendar({ from: '2026-06-01', to: '2026-06-30', types: ['milestone'] });
  assert.deepEqual(
    cal.map((r) => [r.type, r.id, r.date, r.title, r.task]),
    [['milestone', task.id, '2026-06-15', 'By hand', 'Ship v2']]
  );
  assert.equal(repos.items.calendar({ from: '2026-06-01', to: '2026-06-30', types: ['task'] }).some((r) => r.type === 'milestone'), false);

  repos.items.update(task.id, { milestones: [] });
  assert.equal(db.prepare('SELECT milestones FROM items WHERE id = ?').get(task.id).milestones, null);
});
