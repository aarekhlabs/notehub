// Search: title weighting, the query syntax against the real index, wiki pages in the index (outside edits included), table
// and whiteboard text, sort and date filters, and spelling suggestions.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Config } = require('../src/main/config');
const { openDb } = require('../src/main/db');
const createRepos = require('../src/main/repos');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-search-')),
    config = new Config({ userDataDir: path.join(dir, 'user'), defaultRoot: path.join(dir, 'root') }),
    db = openDb(config.dbFile()),
    repos = createRepos({ db, config });
  fs.mkdirSync(config.dir('wikis'), { recursive: true });
  t.after(() => {
    if (db.open) db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return { repos, config, db };
}
const titles = (r) => r.results.map((x) => x.title);

test('a title match ranks above text that only mentions the word', (t) => {
  const { repos } = fixture(t);
  const { items, search } = repos;
  items.create({ type: 'note', title: 'Weekly notes', body: 'budget budget budget and more about the budget' });
  items.create({ type: 'note', title: 'Budget', body: 'numbers' });
  assert.deepEqual(titles(search.full('budget')), ['Budget', 'Weekly notes']);
  assert.deepEqual(search.query('budget').map((x) => x.title), ['Budget', 'Weekly notes'], 'pickers use the same order');
});

test('phrases, exclusions, OR, tags, people, type and list', (t) => {
  const { repos } = fixture(t);
  const { items, search, taxonomy, tree } = repos;
  const ana = taxonomy.people.create({ name: 'Ana Lee' });
  const home = tree.create({ name: 'Home stuff', kind: 'list' });
  items.create({ type: 'note', title: 'Palak', body: 'spinach recipe with paneer', tags: ['food'], personIds: [ana.id], listId: home.id });
  items.create({ type: 'note', title: 'Soup', body: 'tomato recipe', tags: ['food'] });
  items.create({ type: 'task', title: 'Buy spinach', body: 'recipe shopping' });
  items.create({ type: 'note', title: 'Review', body: 'the review of the budget' });

  assert.deepEqual(titles(search.full('"budget review"')), [], 'a phrase needs the words together');
  assert.deepEqual(titles(search.full('"review of the budget"')), ['Review']);
  assert.deepEqual(titles(search.full('recipe -spinach')), ['Soup']);
  assert.deepEqual(titles(search.full('tomato OR paneer')).sort(), ['Palak', 'Soup']);
  assert.deepEqual(titles(search.full('recipe #food')).sort(), ['Palak', 'Soup']);
  assert.deepEqual(titles(search.full('#food')).sort(), ['Palak', 'Soup'], 'a tag on its own lists its items');
  assert.deepEqual(titles(search.full('@ana')), ['Palak'], 'a person by the start of the name');
  assert.deepEqual(titles(search.full('@"Ana Lee" recipe')), ['Palak']);
  assert.deepEqual(titles(search.full('@nobody recipe')), [], 'an unknown person finds nothing');
  assert.deepEqual(titles(search.full('recipe type:tasks')), ['Buy spinach']);
  assert.deepEqual(titles(search.full('recipe in:"home"')), ['Palak']);
  assert.ok(titles(search.full('home')).includes('Home stuff'), 'lists match by name');
});

test('sort by recently changed and a changed-since filter', (t) => {
  const { repos, db } = fixture(t);
  const { items, search } = repos;
  const old = items.create({ type: 'note', title: 'Plan old', body: 'plan' });
  const fresh = items.create({ type: 'note', title: 'Other', body: 'plan plan plan' });
  db.prepare('UPDATE items SET updated_at = ? WHERE id = ?').run('2020-01-01T00:00:00.000Z', old.id);
  db.prepare('UPDATE items SET updated_at = ? WHERE id = ?').run('2026-06-01T00:00:00.000Z', fresh.id);
  assert.deepEqual(titles(search.full('plan')), ['Plan old', 'Other'], 'best match: the title wins');
  assert.deepEqual(titles(search.full('plan', { sort: 'recent' })), ['Other', 'Plan old']);
  assert.deepEqual(titles(search.full('plan', { since: '2025-01-01T00:00:00.000Z' })), ['Other']);
});

test('wiki pages are indexed, ranked with items, and follow outside edits, renames and deletes', (t) => {
  const { repos, config } = fixture(t);
  const { items, search, wiki, taxonomy } = repos;
  wiki.createWiki('Eng');
  wiki.createPage('Eng', '', 'Setup');
  wiki.write('Eng', 'Setup', '# Setup\n\nInstall the review of the budget tool.');
  wiki.createPage('Eng', '', 'Budget');
  items.create({ type: 'note', title: 'Note', body: 'budget' });
  const r = search.full('budget', { wiki });
  assert.equal(r.results[0].kind + ':' + r.results[0].title, 'wiki:Budget', 'a page title match comes first');
  assert.deepEqual(r.results.map((x) => x.kind + ':' + x.title).sort(), ['item:Note', 'wiki:Budget', 'wiki:Setup']);
  assert.ok(r.results.find((x) => x.title === 'Setup').snippet.includes('\u0001budget\u0002'), 'the snippet marks the match');
  assert.deepEqual(titles(search.full('"review of the budget"', { wiki })), ['Setup'], 'phrases work in pages');
  assert.deepEqual(titles(search.full('budget in:eng', { wiki })), ['Budget', 'Setup'], 'in: picks a wiki');
  assert.deepEqual(titles(search.full('budget type:wiki', { wiki })), ['Budget', 'Setup']);
  assert.deepEqual(titles(search.full('budget', { wiki: null })), ['Note'], 'no wiki when it is switched off');

  // Edited outside the app: the new text is found without a restart.
  const f = path.join(config.dir('wikis'), 'Eng', 'Setup.md');
  fs.writeFileSync(f, '# Setup\n\nNow about kubernetes.');
  fs.utimesSync(f, new Date(), new Date(Date.now() + 5000));
  wiki.refreshIndex(true);
  assert.deepEqual(titles(search.full('kubernetes', { wiki })), ['Setup']);
  assert.deepEqual(titles(search.full('"review of the budget"', { wiki })), []);

  wiki.renamePage('Eng', 'Setup', 'Install');
  assert.deepEqual(titles(search.full('kubernetes', { wiki })), ['Install']);
  wiki.deletePage('Eng', 'Install');
  assert.deepEqual(titles(search.full('kubernetes', { wiki })), []);

  // Page tags and people filter pages too.
  const ana = taxonomy.people.create({ name: 'Ana' });
  wiki.setPageMeta('Eng', 'Budget', { tags: ['money'], people: [ana.id] });
  assert.deepEqual(titles(search.full('#money', { wiki })), ['Budget']);
  assert.deepEqual(titles(search.full('@ana', { wiki })), ['Budget']);
  assert.deepEqual(wiki.search('budg').map((x) => x.title), ['Budget'], 'link pickers use the index, prefix included');
  assert.deepEqual(wiki.find('Eng', 'budget').map((x) => x.title), ['Budget']);
});

test('table cells and whiteboard text are searchable', (t) => {
  const { repos } = fixture(t);
  const { items, search, tables, whiteboards } = repos;
  const tb = items.create({ type: 'table', title: 'Inventory' });
  tables.open(tb.id, 'Inventory');
  tables.saveData(tb.id, { version: 1, nextId: 2, rows: [{ id: 1, name: 'Quokka plush' }] });
  search.reindex(tb.id);
  assert.deepEqual(titles(search.full('quokka')), ['Inventory']);
  const wb = items.create({ type: 'whiteboard', title: 'Sketch' });
  whiteboards.write(wb.id, JSON.stringify({ type: 'excalidraw', elements: [{ type: 'text', text: 'Zebra \"crossing\"' }], files: {} }));
  search.reindex(wb.id);
  assert.deepEqual(titles(search.full('zebra crossing')), ['Sketch']);
});

test('a misspelt word suggests the closest known word', (t) => {
  const { repos } = fixture(t);
  const { items, search, wiki } = repos;
  items.create({ type: 'note', title: 'Recipes', body: 'spinach and paneer' });
  wiki.createWiki('Eng');
  wiki.createPage('Eng', '', 'Kubernetes');
  const r = search.full('recepies spinch', { wiki });
  assert.equal(r.results.length, 0);
  assert.equal(r.suggestion, 'recipes spinach');
  assert.equal(search.full('kubernets', { wiki }).results.length, 1, 'a dropped letter near the end still matches');
  assert.equal(search.full('kuberbetes', { wiki }).suggestion, 'kubernetes', 'wiki words count');
  assert.equal(search.full('spinach').suggestion, '', 'no suggestion when the words match');
});

test('rebuilding the index from files leaves the wiki index alone and never writes it to a data file', (t) => {
  const { repos, config } = fixture(t);
  const { items, search, wiki, files } = repos;
  items.create({ type: 'note', title: 'Kept note', body: 'apples' });
  wiki.createWiki('Eng');
  wiki.createPage('Eng', '', 'Apples page');
  assert.equal(search.full('apples', { wiki }).results.length, 2);
  files.sync();
  const r = files.rebuild();
  assert.deepEqual(r.skipped, []);
  assert.deepEqual(titles(search.full('apples', { wiki })).sort(), ['Apples page', 'Kept note']);
  const data = fs.readdirSync(config.dir('data'));
  assert.ok(!data.some((f) => /wiki_(fts|index)/.test(f)), 'no wiki index data file: ' + data);
});
