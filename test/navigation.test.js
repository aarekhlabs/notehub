const test = require('node:test');
const assert = require('node:assert');
const N = require('../src/shared/navigation');

test('history moves back and forward like a browser', () => {
  const hist = N.createHistory();
  assert.strictEqual(hist.canBack(), false);
  hist.visit('#/dashboard');
  hist.visit('#/list/3');
  hist.visit('#/list/3?sel=12');
  assert.strictEqual(hist.canBack(), true);
  assert.strictEqual(hist.canForward(), false);
  assert.strictEqual(hist.back(), '#/list/3');
  assert.strictEqual(hist.back(), '#/dashboard');
  assert.strictEqual(hist.back(), null, 'nothing before the first page');
  assert.strictEqual(hist.forward(), '#/list/3');
  assert.strictEqual(hist.canForward(), true);
});

test('arriving at the page the cursor already shows adds nothing', () => {
  const hist = N.createHistory();
  hist.visit('#/a');
  hist.visit('#/b');
  hist.back();
  assert.strictEqual(hist.visit('#/a'), false, 'the hashchange after Back is not a new visit');
  assert.strictEqual(hist.size(), 2);
  assert.strictEqual(hist.canForward(), true);
});

test('visiting from the middle drops the pages ahead', () => {
  const hist = N.createHistory();
  ['#/a', '#/b', '#/c'].forEach((key) => hist.visit(key));
  hist.back();
  hist.back();
  hist.visit('#/d');
  assert.strictEqual(hist.canForward(), false);
  assert.deepStrictEqual(hist.list('back').map((e) => e.key), ['#/a']);
});

test('the start page is one entry however the hash is written', () => {
  const hist = N.createHistory();
  hist.visit('');
  assert.strictEqual(hist.visit('#'), false);
  assert.strictEqual(hist.visit('#/'), false);
  assert.strictEqual(hist.current().key, '#/');
});

test('history is capped and keeps the newest pages', () => {
  const hist = N.createHistory(5);

  for (let i = 0; i < 9; i++) hist.visit('#/p' + i);

  assert.strictEqual(hist.size(), 5);
  assert.deepStrictEqual(hist.list('back', 10).map((e) => e.key), ['#/p7', '#/p6', '#/p5', '#/p4']);
});

test('replace swaps the current page and labels follow the key', () => {
  const hist = N.createHistory();
  hist.visit('#/dashboard');
  hist.visit('#/all');
  hist.replace('#/all?sel=4', 'Everything');
  hist.label('#/all?sel=4', 'Groceries');
  assert.strictEqual(hist.size(), 2);
  assert.deepStrictEqual(hist.current(), { key: '#/all?sel=4', label: 'Groceries' });
  assert.deepStrictEqual(hist.list('back'), [{ key: '#/dashboard', label: '', offset: -1 }]);
});

test('go jumps several entries and refuses to leave the list', () => {
  const hist = N.createHistory();
  ['#/a', '#/b', '#/c', '#/d'].forEach((key) => hist.visit(key));
  assert.strictEqual(hist.go(-3), '#/a');
  assert.strictEqual(hist.go(-1), null);
  assert.strictEqual(hist.go(0), null);
  assert.deepStrictEqual(hist.list('forward').map((e) => e.offset), [1, 2, 3]);
});

test('route hashes round-trip, including wiki pages and tree rows', () => {
  const route = { name: 'wiki', arg: 'Eng docs', sel: null, page: 'Setup/Install & run', node: null };
  const hash = N.routeHash(route);
  assert.strictEqual(hash, '#/wiki/Eng%20docs?page=Setup%2FInstall%20%26%20run');
  assert.deepStrictEqual(N.parseHash(hash), route);
  assert.deepStrictEqual(N.parseHash('#/list/3?sel=12&node=n3%2Fn5'), {
    name: 'list',
    arg: '3',
    sel: 12,
    page: null,
    node: 'n3/n5'
  });
  assert.strictEqual(N.routeHash({ name: 'dashboard' }), '#/dashboard');
  assert.strictEqual(N.routeHash({ name: 'wiki', arg: 'Eng', page: '' }), '#/wiki/Eng?page=', 'an empty page is the home');
  assert.strictEqual(N.parseHash('#/wiki/Eng?page=').page, '');
  assert.strictEqual(N.parseHash('#/wiki/Eng').page, null, 'no page: reopen the last one');
  assert.deepStrictEqual(N.parseHash('#/x/%E0%A4%A?sel=abc').arg, '%E0%A4%A', 'a broken escape is kept as written');
  assert.strictEqual(N.parseHash('#/x?sel=abc').sel, null);
});

const lists = [
  { id: 1, name: 'Work', kind: 'folder', parent_id: null },
  { id: 2, name: 'Website', kind: 'list', parent_id: 1 },
  { id: 3, name: 'Launch', kind: 'list', parent_id: 2 }
];
const labels = (crumbs) => crumbs.map((c) => c.label);

test('a list trail walks its parents and links each one', () => {
  const crumbs = N.trail({ name: 'list', arg: '3' }, { lists });
  assert.deepStrictEqual(labels(crumbs), ['Work', 'Website', 'Launch']);
  assert.deepStrictEqual(crumbs[0].route, { name: 'list', arg: '1' });
  assert.strictEqual(crumbs[2].route, null, 'the page itself is not a link');
});

test('an item in a list ends the trail with its title, under the list that holds it', () => {
  const crumbs = N.trail({ name: 'list', arg: '1', sel: 9 }, { lists, itemTitle: 'Plan', itemListId: 3 });
  assert.deepStrictEqual(labels(crumbs), ['Work', 'Website', 'Launch', 'Plan']);
  assert.deepStrictEqual(crumbs[2].route, { name: 'list', arg: '3' });
  assert.strictEqual(crumbs[3].route, null);
});

test('a selected tree row in a list shows that row’s path', () => {
  assert.deepStrictEqual(labels(N.trail({ name: 'list', arg: '1', node: 'n1/n2' }, { lists })), ['Work', 'Website']);
});

test('a list loop or missing list still gives a trail', () => {
  const loop = [
    { id: 1, name: 'A', parent_id: 2 },
    { id: 2, name: 'B', parent_id: 1 }
  ];
  assert.deepStrictEqual(labels(N.trail({ name: 'list', arg: '1' }, { lists: loop })), ['B', 'A']);
  assert.deepStrictEqual(labels(N.trail({ name: 'list', arg: '77' }, { lists })), ['List']);
});

test('wiki trails link the wiki and each parent page', () => {
  const crumbs = N.trail({ name: 'wiki', arg: 'Eng', page: 'Setup/Install' }, {});
  assert.deepStrictEqual(labels(crumbs), ['Wiki', 'Eng', 'Setup', 'Install']);
  assert.strictEqual(crumbs[0].route, null, 'the Wiki heading has no page');
  assert.deepStrictEqual(crumbs[1].route, { name: 'wiki', arg: 'Eng', page: '' }, 'the wiki crumb opens its home');
  assert.deepStrictEqual(crumbs[2].route, { name: 'wiki', arg: 'Eng', page: 'Setup' });
});

test('document folders, types, people, tags, settings and search have trails', () => {
  const ctx = {
    lists,
    people: [{ id: 4, name: 'Ana' }],
    types: { task: { plural: 'Tasks' } },
    resourceLabel: (kind) => ({ pdf: 'PDFs' })[kind] || kind,
    settingsLabel: (key) => ({ ai: 'AI assistant' })[key] || key,
    itemTitle: 'Report'
  };
  const folder = N.trail({ name: 'resource', arg: 'folder:Contracts/2026', sel: 5 }, ctx);
  assert.deepStrictEqual(labels(folder), ['Documents', 'Contracts', '2026', 'Report']);
  assert.deepStrictEqual(folder[1].route, { name: 'resource', arg: 'folder:Contracts' });
  assert.deepStrictEqual(labels(N.trail({ name: 'resource', arg: 'pdf' }, ctx)), ['Documents', 'PDFs']);
  assert.deepStrictEqual(labels(N.trail({ name: 'resource', arg: 'all' }, ctx)), ['Documents']);
  assert.deepStrictEqual(labels(N.trail({ name: 'type', arg: 'task', sel: 2 }, ctx)), ['Tasks', 'Report']);
  assert.deepStrictEqual(labels(N.trail({ name: 'person', arg: '4' }, ctx)), ['People', 'Ana']);
  assert.deepStrictEqual(labels(N.trail({ name: 'tag', arg: 'q1' }, ctx)), ['Tags', '#q1']);
  assert.deepStrictEqual(labels(N.trail({ name: 'tags' }, ctx)), ['Tags']);
  assert.deepStrictEqual(labels(N.trail({ name: 'people' }, ctx)), ['People']);
  // The Tags and People crumbs open the All tags and All people pages.
  assert.deepStrictEqual(N.trail({ name: 'tag', arg: 'q1' }, ctx)[0].route, { name: 'tags' });
  assert.deepStrictEqual(labels(N.trail({ name: 'settings', arg: 'ai' }, ctx)), ['Settings', 'AI assistant']);
  assert.deepStrictEqual(labels(N.trail({ name: 'search', arg: 'plan' }, ctx)), ['Search', '“plan”']);
  assert.deepStrictEqual(labels(N.trail({ name: '' }, { startView: 'board' })), ['Board view']);
  assert.deepStrictEqual(labels(N.trail({ name: 'all', sel: 3 }, {})), ['Everything', 'Item'], 'title not loaded yet');
});
