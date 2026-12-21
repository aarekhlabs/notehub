// Wiki page tags, people and linked items (.meta.json): the shared rules and the repo keeping them beside the pages.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const WM = require('../src/shared/wikiMeta');
const { Config } = require('../src/main/config');
const { openDb } = require('../src/main/db');
const createRepos = require('../src/main/repos');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-wiki-meta-')),
    config = new Config({ userDataDir: path.join(dir, 'user'), defaultRoot: path.join(dir, 'root') }),
    db = openDb(config.dbFile()),
    repos = createRepos({ db, config });
  fs.mkdirSync(config.dir('wikis'), { recursive: true });
  t.after(() => {
    if (db.open) db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const metaFile = (w) => path.join(config.dir('wikis'), w, '.meta.json');
  return { repos, metaFile, read: (w) => JSON.parse(fs.readFileSync(metaFile(w), 'utf8')) };
}

test('entries are cleaned, unknown keys kept, empty entries dropped', () => {
  const m = WM.set({ version: 2, pages: { A: { owner: 'Ana', tags: ['x'] } } }, 'A', {
    tags: ['#Design', 'design', 'two words', 'q1'],
    people: [3, '3', 0, -1, 'x', 4],
    links: [7]
  });
  assert.equal(m.version, 2, 'top-level keys are kept');
  assert.deepEqual(m.pages.A, { owner: 'Ana', tags: ['design', 'q1'], people: [3, 4], links: [7] });
  assert.deepEqual(WM.set(m, 'A', { tags: [], people: [], links: [] }).pages.A, { owner: 'Ana', tags: [], people: [], links: [] });
  assert.equal('B' in WM.set(WM.set({}, 'B', { tags: ['x'] }), 'B', { tags: [] }).pages, false);
  assert.deepEqual(WM.get(null, 'nope'), { tags: [], people: [], links: [] });
});

test('move and drop take sub-pages along; tag, person and item changes reach every page', () => {
  let m = WM.file({});
  m = WM.set(m, 'Eng', { tags: ['a'] });
  m = WM.set(m, 'Eng/Setup', { tags: ['a', 'b'], people: [1] });
  m = WM.set(m, 'Engine', { tags: ['b'], links: [9] });
  assert.deepEqual(Object.keys(WM.move(m, 'Eng', 'Dev').pages).sort(), ['Dev', 'Dev/Setup', 'Engine']);
  assert.deepEqual(Object.keys(WM.drop(m, 'Eng').pages), ['Engine']);
  assert.deepEqual(WM.renameTag(m, 'a', 'b').pages['Eng/Setup'].tags, ['b']);
  assert.deepEqual(Object.keys(WM.dropTag(m, 'a').pages).sort(), ['Eng/Setup', 'Engine']);
  assert.equal('Eng/Setup' in WM.dropPerson(WM.dropTag(m, 'a'), 1).pages, true, 'still has tag b');
  assert.deepEqual(WM.dropLink(m, 9).pages.Engine.links, []);
  assert.deepEqual(WM.pagesWith(m, 'tags', '#A'), ['Eng', 'Eng/Setup']);
  assert.deepEqual(WM.tagCounts(m), { a: 2, b: 2 });
});

test('the repo keeps .meta.json beside the pages through rename, delete and outside changes', (t) => {
  const { repos, metaFile, read } = fixture(t);
  const { wiki, taxonomy, items, tree } = repos;
  wiki.createWiki('Eng');
  wiki.createPage('Eng', '', 'Setup');
  wiki.createPage('Eng', 'Setup', 'Install');
  const ana = taxonomy.people.create({ name: 'Ana' });
  const list = tree.create({ name: 'Work', kind: 'list' });
  const task = items.create({ type: 'task', title: 'Fix build', listId: list.id });

  assert.equal(fs.existsSync(metaFile('Eng')), false, 'no file until something is set');
  assert.throws(() => wiki.setPageMeta('Eng', 'Nope', { tags: ['x'] }), /no longer exists/);
  wiki.setPageMeta('Eng', 'Setup', { tags: ['Onboarding'], people: [ana.id], links: [task.id] });
  wiki.setPageMeta('Eng', 'Setup/Install', { tags: ['onboarding', 'linux'] });
  assert.deepEqual(wiki.pageMeta('Eng', 'Setup'), { tags: ['onboarding'], people: [ana.id], links: [task.id] });

  // Page text stays plain Markdown.
  assert.equal(wiki.read('Eng', 'Setup'), '# Setup\n');

  // Tags count on the shared tag list (with their database row for color and favorite).
  const counts = Object.fromEntries(taxonomy.tags.list().map((x) => [x.name, x.count]));
  assert.deepEqual(counts, { linux: 1, onboarding: 2 });
  assert.deepEqual(wiki.pagesWith('people', ana.id), [{ wiki: 'Eng', path: 'Setup' }]);

  wiki.renamePage('Eng', 'Setup', 'Getting started');
  assert.deepEqual(Object.keys(read('Eng').pages).sort(), ['Getting started', 'Getting started/Install']);

  taxonomy.tags.rename('onboarding', 'start');
  assert.deepEqual(wiki.pageMeta('Eng', 'Getting started').tags, ['start']);
  taxonomy.tags.delete('linux');
  assert.deepEqual(wiki.pageMeta('Eng', 'Getting started/Install').tags, ['start']);
  taxonomy.people.delete(ana.id);
  assert.deepEqual(wiki.pageMeta('Eng', 'Getting started').people, []);
  repos.removeItem(task.id);
  assert.deepEqual(wiki.pageMeta('Eng', 'Getting started').links, []);

  wiki.deletePage('Eng', 'Getting started');
  assert.equal(fs.existsSync(metaFile('Eng')), false, 'the file goes when no page has anything');

  // A renamed wiki keeps its file (it sits in the wiki folder).
  wiki.createPage('Eng', '', 'Notes');
  wiki.setPageMeta('Eng', 'Notes', { tags: ['keep'] });
  wiki.renameWiki('Eng', 'Engineering');
  assert.deepEqual(wiki.pageMeta('Engineering', 'Notes').tags, ['keep']);
  assert.deepEqual(wiki.tree('Engineering').map((n) => n.name), ['Notes'], '.meta.json is not a page');
});
