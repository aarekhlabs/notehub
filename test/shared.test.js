const test = require('node:test');
const assert = require('node:assert');
const ExcelJS = require('exceljs');
const U = require('../src/shared/util');
const MD = require('../src/shared/markdown');
const channels = require('../src/shared/channels');

test('extractWikiLinks', () => {
  assert.deepStrictEqual(U.extractWikiLinks('see [[A]] and [[B c]]'), ['A', 'B c']);
});
test('unchecked items are extracted from every section, not only Action items', () => {
  const body = '## Notes\n- [ ] not this\n## Action items\n- [ ] one\n- [x] done\n- [ ] two\n## Other\n- [ ] no';
  assert.deepStrictEqual(MD.extractUncheckedItems(body), ['not this', 'one', 'two', 'no']);
});
test('unchecked extraction ignores code, inline text, completed boxes and empty placeholders', () => {
  const body = [
    'Inline - [ ] no',
    '```md', '- [ ] fenced', '```',
    '~~~', '- [ ] another fence', '~~~',
    '    - [ ] indented code',
    '- [x] done', '- [X] also done', '- [ ] ',
    '- [ ] parent', '  - [ ] child', '* [ ] star', '1. [ ] ordered',
    '- [ ] parent'
  ].join('\n');
  assert.deepStrictEqual(MD.extractUncheckedItems(body), ['parent', 'child', 'star', 'ordered']);
});
test('templates prepend without replacing existing content', () => {
  assert.strictEqual(U.prependTemplate('Existing\ntext', '## Agenda\n\n'), '## Agenda\n\nExisting\ntext');
  assert.strictEqual(U.prependTemplate('', '## Agenda\n\n'), '## Agenda');
});
test('ftsQuery builds prefix tokens', () => {
  assert.strictEqual(U.ftsQuery('Permit app!'), '"permit"* "app"*');
});
test('detectType', () => {
  assert.strictEqual(U.detectType('https://example.com/x'), 'link');
  assert.strictEqual(U.detectType('todo: call Steven'), 'task');
  assert.strictEqual(U.detectType('meeting thoughts'), 'note');
});
test('dueBucket', () => {
  const t = U.dayKey();
  assert.strictEqual(U.dueBucket(t), 'today');
  assert.strictEqual(U.dueBucket(U.addDays(t, -1)), 'overdue');
  assert.strictEqual(U.dueBucket(U.addDays(t, 3)), 'week');
  assert.strictEqual(U.dueBucket(U.addDays(t, 30)), 'later');
  assert.strictEqual(U.dueBucket(t, true), null);
});
test('markdown escapes html and renders wiki links and tasks', () => {
  const html = MD.render('# Hi <b>\n\n- [ ] task [[Other]]\n- [x] done');
  assert.ok(html.includes('&lt;b&gt;'));
  assert.ok(html.includes('data-wiki="Other"'));
  assert.ok(html.includes('data-line="2"'));
  assert.ok(html.includes('checked'));
});
test('toggleTask flips a checkbox line', () => {
  assert.strictEqual(MD.toggleTask('a\n- [ ] x', 1), 'a\n- [x] x');
  assert.strictEqual(MD.toggleTask('- [x] x', 0), '- [ ] x');
});
test('channels are unique', () => {
  assert.strictEqual(new Set(channels).size, channels.length);
});

const { parseTitle } = require('../src/main/services/pageTitle');
test('parseTitle prefers og:title, decodes entities, collapses whitespace', () => {
  assert.strictEqual(
    parseTitle('<head><title>Fallback</title><meta property="og:title" content="Plan &amp; Scope"></head>'),
    'Plan & Scope'
  );
  assert.strictEqual(parseTitle('<title>\n  Hello   world </title>'), 'Hello world');
  assert.strictEqual(parseTitle('<p>none</p>'), '');
});
test('resourceKind classifies by type and extension', () => {
  const d = (n) => ({ type: 'document', document: { file_name: n } });
  assert.strictEqual(U.resourceKind({ type: 'link' }), 'link');
  assert.strictEqual(U.resourceKind(d('a.PDF')), 'pdf');
  assert.strictEqual(U.resourceKind(d('q.xlsx')), 'sheet');
  assert.strictEqual(U.resourceKind(d('deck.pptx')), 'slides');
  assert.strictEqual(U.resourceKind(d('memo.docx')), 'doc');
  assert.strictEqual(U.resourceKind(d('x.zip')), 'other');
  assert.strictEqual(U.resourceKind({ type: 'note' }), null);
});
test('linkFormat detects where a link points', () => {
  const f = (url) => U.linkFormat({ type: 'link', url });
  assert.strictEqual(f('https://acme.slack.com/archives/C1/p1'), 'slack');
  assert.strictEqual(f('slack://channel?team=T1'), 'slack');
  assert.strictEqual(f('https://chat.google.com/room/AAA/bbb'), 'gchat');
  assert.strictEqual(f('https://outlook.office.com/mail/id/1'), 'email');
  assert.strictEqual(f('mailto:a@b.com'), 'email');
  assert.strictEqual(f('https://teams.microsoft.com/l/message/1'), 'teams');
  assert.strictEqual(f('https://www.example.com/en'), 'web');
});
test('markdown: tables, strikethrough, bare urls', () => {
  assert.ok(MD.render('|a|b|\n|-|-|\n|1|2|').includes('<table>'));
  assert.ok(MD.render('~~x~~').includes('<s>x</s>'));
  const h = MD.render('see https://example.com/a now');
  assert.ok(h.includes('href="https://example.com/a"') && h.includes('target="_blank"'));
});
test('markdown: unsafe links and raw html are not rendered', () => {
  assert.ok(!MD.render('[x](javascript:alert(1))').includes('<a'));
  assert.ok(MD.render('<script>alert(1)</script>').includes('&lt;script&gt;'));
});
test('markdown: <br> is a line break, and an empty line on its own', () => {
  assert.strictEqual(MD.render('a<br>b<br/>c<BR />d'), '<p>a<br>\nb<br>\nc<br>\nd</p>\n');
  assert.strictEqual(MD.render('One\n\n<br>\n\nTwo'), '<p>One</p>\n<p><br>\n</p>\n<p>Two</p>\n');
  assert.ok(MD.render('<br onload="x">').includes('&lt;br onload'));
  assert.ok(MD.render('`<br>`').includes('<code>&lt;br&gt;</code>'));
});
test('markdown: highlight, underline, superscript and subscript', () => {
  assert.strictEqual(MD.render('==hi **b**=='), '<p><mark>hi <strong>b</strong></mark></p>\n');
  assert.strictEqual(MD.render('++u++ x^2^ H~2~O'), '<p><ins>u</ins> x<sup>2</sup> H<sub>2</sub>O</p>\n');
  assert.strictEqual(MD.render('2^10 apples ~5 minutes'), '<p>2^10 apples ~5 minutes</p>\n');
  assert.strictEqual(MD.render('~~strike~~ ~sub~'), '<p><s>strike</s> <sub>sub</sub></p>\n');
  assert.strictEqual(MD.render('a ==b == c === d'), '<p>a ==b == c === d</p>\n');
  assert.ok(MD.render('`==x==`').includes('<code>==x==</code>'));
});
test('markdown: allowed text tags are rebuilt, everything else stays text', () => {
  assert.strictEqual(MD.render('<kbd>Ctrl</kbd>+<q>q</q>'), '<p><kbd>Ctrl</kbd>+<q>q</q></p>\n');
  assert.strictEqual(
    MD.render('<abbr title="World Health" onclick="x">WHO</abbr>'),
    '<p><abbr title="World Health">WHO</abbr></p>\n'
  );
  const span = MD.render(
    '<span style="color:#e5484d; background-color: yellow; font-size:1.25em; font-family: Georgia, serif; position:fixed">r</span>'
  );
  assert.ok(span.includes('style="color: #e5484d; background-color: yellow; font-size: 1.25em; font-family: Georgia, serif"'));
  assert.ok(MD.render('<span style="background:url(x);color:expression(1)">s</span>').includes('<span>s</span>'));
  assert.ok(MD.render('<span onmouseover="a">z</span>').includes('<span>z</span>'));
  assert.ok(MD.render('<script>x</script><div>y</div>').includes('&lt;script&gt;'));
  assert.strictEqual(MD.cleanStyle('color: red; top: 0; font-size: 2em'), 'color: red; font-size: 2em');
});
test('markdown: ::: blocks align their content and can be nested', () => {
  assert.strictEqual(
    MD.render('::: center\nHello\n\n- a\n:::\n\nafter'),
    '<div class="align-center">\n<p>Hello</p>\n<ul>\n<li>a</li>\n</ul>\n</div>\n<p>after</p>\n'
  );
  assert.ok(MD.render('::: right\n::: justify\nin\n:::\nout\n:::').includes('<div class="align-right">\n<div class="align-justify">'));
  assert.ok(MD.render('text\n::: left\nx\n:::').includes('<p>text</p>\n<div class="align-left">'));
  assert.ok(MD.render('::: middle\nx\n:::').includes('<p>::: middle'));
  assert.ok(MD.render('| a |\n|:-:|\n| 1 |').includes('<table>'));
});
test('markdown: aligning lines adds, changes and removes ::: blocks', () => {
  const t = 'a\nb\nc';
  const wrapped = MD.alignLines(t, 2, 3, 'center');
  assert.strictEqual(wrapped.text, 'a\n::: center\nb\n:::\nc');
  assert.strictEqual(wrapped.text.slice(wrapped.start, wrapped.end), 'b');
  const changed = MD.alignLines(wrapped.text, wrapped.start, wrapped.end, 'right');
  assert.strictEqual(changed.text, 'a\n::: right\nb\n:::\nc');
  const removed = MD.alignLines(changed.text, changed.start, changed.end, 'left');
  assert.strictEqual(removed.text, t);
  assert.strictEqual(MD.alignLines('one', 0, 0, 'justify').text, '::: justify\none\n:::');
  assert.ok(MD.render(MD.alignLines('x\ny', 0, 3, 'center').text).includes('<div class="align-center">'));
});
test('markdown: images follow the settings', () => {
  assert.ok(MD.render('![logo](nh://res/7)', { resourceSrc: true }).includes('src="nh://res/7"'));
  assert.ok(MD.render('![logo](nh://res/7)').includes('data-res="7"'));
  const remote = MD.render('![p](https://x.com/a.png)');
  assert.ok(remote.includes('class="blockedimg"') && !remote.includes('<img'));
  assert.ok(
    MD.render('![p](https://x.com/a.png)', { allowRemoteImages: true }).includes('<img src="https://x.com/a.png"')
  );
  assert.ok(MD.render('![p](https://x.com/a.tiff)', { allowRemoteImages: true }).includes('blockedimg'));
  assert.ok(
    MD.render('![p](https://x.com/a.png)', { allowRemoteImages: true, imageTypes: ['jpg'] }).includes('blockedimg')
  );
});
test('markdown: links to resources', () => {
  assert.ok(MD.render('[Spec](nh://res/9)').includes('data-res="9"'));
});
const TR = require('../src/shared/tree');
const mk = () => {
  const nodes = [
    { id: 1, kind: 'list', name: 'A' },
    { id: 2, kind: 'list', name: 'B' },
    { id: 3, kind: 'folder', name: 'F' },
    { id: 4, kind: 'list', name: 'C' }
  ];
  const edges = [
    { id: 1, parent_id: null, child_id: 3, alias: 0 },
    { id: 2, parent_id: 3, child_id: 1, alias: 0 },
    { id: 3, parent_id: 3, child_id: 2, alias: 0 },
    { id: 4, parent_id: null, child_id: 4, alias: 0 }
  ];
  return { nodes, edges, ix: () => TR.index(nodes, edges) };
};
test('tree: loops, shortcuts and names are checked', () => {
  const t = mk();
  assert.strictEqual(TR.placeError(t.ix(), { parentId: 4, childId: 1, alias: true }), null);
  assert.match(TR.placeError(t.ix(), { parentId: 4, childId: 3, alias: true }), /Only lists/);
  assert.match(TR.placeError(t.ix(), { parentId: 1, childId: 3, alias: false }), /loop/);
  assert.match(TR.placeError(t.ix(), { parentId: 3, childId: 3, alias: false }), /itself/);
  t.edges.push({ id: 9, parent_id: 4, child_id: 1, alias: 1 });
  assert.match(TR.placeError(t.ix(), { parentId: 1, childId: 4, alias: true }), /loop/);
  assert.match(TR.placeError(t.ix(), { parentId: 4, childId: 1, alias: true }), /already/i);
  assert.ok(TR.nameClash(t.ix(), 3, 'a'));
  assert.match(TR.renameError(t.ix(), 2, 'a'), /already exists/);
  assert.strictEqual(TR.renameError(t.ix(), 2, 'Z'), null);
});
test('tree: items are counted once and shortcuts show real contents only', () => {
  const t = mk();
  t.edges.push({ id: 9, parent_id: 4, child_id: 1, alias: 1 });
  const byList = new Map([[1, [10, 11]]]),
    ix = t.ix(),
    count = TR.counts(ix, t.nodes, byList);
  assert.strictEqual(count.get(4), 2);
  assert.strictEqual(count.get(3), 2);
  const tree = TR.treeFor(ix, 4, { own: new Map([[1, 2]]), count });
  assert.strictEqual(tree.children[0].alias, true);
  assert.deepStrictEqual(TR.pathNames(ix, 1), ['F', 'A']);
});
test('tree: delete warning counts what goes', () => {
  const t = mk();
  t.edges.push({ id: 9, parent_id: 4, child_id: 1, alias: 1 });
  const info = TR.deleteInfo(t.ix(), 3, new Map([[1, 3]]));
  assert.deepStrictEqual([info.lists, info.folders, info.items, info.shortcuts], [2, 1, 3, ['C']]);
});
test('markdown: links to lists and folders', () => {
  assert.ok(MD.render('[Royal Park](nh://node/5)').includes('data-node="5"'));
});
test('tags are one lowercase word', () => {
  assert.strictEqual(U.normalizeTag('  #Permits '), 'permits');
  assert.ok(U.validTag('big-news_2'));
  assert.ok(!U.validTag('two words'));
  assert.ok(!U.validTag(''));
});
test('repeat: next due dates', () => {
  assert.strictEqual(U.nextDue({ freq: 'daily', interval: 2 }, '2026-01-30'), '2026-02-01');
  assert.strictEqual(U.nextDue({ freq: 'weekly', interval: 1 }, '2026-10-24'), '2026-10-31');
  assert.strictEqual(U.nextDue({ freq: 'weekly', interval: 1, days: [1, 3] }, '2026-10-26'), '2026-10-28');
  assert.strictEqual(U.nextDue({ freq: 'weekly', interval: 1, days: [1, 3] }, '2026-10-28'), '2026-11-02');
  assert.strictEqual(U.nextDue({ freq: 'weekly', interval: 2, days: [1] }, '2026-10-26'), '2026-11-09');
  assert.strictEqual(U.nextDue({ freq: 'monthly', interval: 1, anchor: 31 }, '2026-01-31'), '2026-02-28');
  assert.strictEqual(U.nextDue({ freq: 'monthly', interval: 1, anchor: 31 }, '2026-02-28'), '2026-03-31');
  assert.strictEqual(U.nextDue({ freq: 'yearly', interval: 1, anchor: 29, month: 1 }, '2028-02-29'), '2029-02-28');
  assert.strictEqual(U.nextDue({ freq: 'daily', interval: 1, end: { date: '2026-01-05' } }, '2026-01-05'), null);
});
test('repeat: rule text', () => {
  assert.strictEqual(U.ruleText({ freq: 'daily', interval: 1 }), 'Every day');
  assert.strictEqual(U.ruleText({ freq: 'weekly', interval: 2, days: [3, 1] }), 'Every 2 weeks on Mon, Wed');
  assert.strictEqual(
    U.ruleText({ freq: 'monthly', interval: 1, anchor: 1, end: { count: 6 } }),
    'Every month on the 1st, 6 times'
  );
});
test('tag colors: 20 defaults and readable ink', () => {
  assert.strictEqual(U.TAG_COLORS.length, 20);
  assert.strictEqual(U.inkOn('#ffffff'), '#1a1a1a');
  assert.strictEqual(U.inkOn('#000000'), '#ffffff');
  assert.strictEqual(U.inkOn('#3e63dd'), '#ffffff');
});
const DEP = require('../src/shared/deps');
test('dependencies: loops are refused, graph columns follow the order', () => {
  const edges = [
    { task_id: 2, target_id: 1 },
    { task_id: 3, target_id: 2 }
  ];
  assert.ok(DEP.wouldLoop(edges, 1, 3), 'closing the chain');
  assert.ok(DEP.wouldLoop(edges, 1, 2), 'direct reverse');
  assert.ok(DEP.wouldLoop(edges, 4, 4), 'itself');
  assert.ok(!DEP.wouldLoop(edges, 3, 1), 'a shortcut across the chain is fine');
  assert.ok(!DEP.wouldLoop(edges, 4, 1));
  const lv = DEP.levels(
    [1, 2, 3],
    [
      { from: 1, to: 2 },
      { from: 2, to: 3 }
    ]
  );
  assert.deepStrictEqual([lv[1], lv[2], lv[3]], [0, 1, 2]);
});
test('markdown: diagram metadata is escaped and file syntax is explicit', () => {
  for (const kind of MD.DIAGRAM_KINDS) {
    const html = MD.render('```' + kind + ' file="sub/diagram.json"\n<script>alert(1)</script>\n```');
    assert.ok(html.includes('data-engine="' + kind + '"'));
    assert.ok(html.includes('data-diagram-file="sub/diagram.json"'));
    assert.ok(html.includes('data-source-start="0"') && html.includes('data-source-end="3"'));
    assert.ok(!html.includes('<script>'));
    assert.deepStrictEqual(MD.diagramInfo(kind + ' file="sub/diagram.json"'), { kind, file: 'sub/diagram.json', error: '' });
  }
  assert.strictEqual(MD.diagramInfo('graphwiz'), null);
  assert.strictEqual(MD.diagramInfo('puml').kind, 'plantuml');
  assert.ok(MD.diagramInfo('graphviz file=bad.dot').error);
  assert.ok(MD.diagramInfo('graphviz file="a.dot" onclick="evil"').error);
});
test('markdown: mermaid blocks keep their source, other fences are unchanged', () => {
  const h = MD.render('```mermaid\nflowchart LR\n  A --> B\n```');
  assert.ok(h.includes('mermaid-block"') && h.includes('data-mermaid="flowchart LR'));
  assert.ok(h.includes('A --&gt; B'));
  const plain = MD.render('```js\nlet a = 1;\n```');
  assert.ok(plain.includes('<pre><code') && !plain.includes('mermaid-block'));
});
const FMT = require('../src/shared/frontmatter');
test('item files: the fields and the markdown body survive a round trip', () => {
  const body = 'Line one\n\n---\n\n## Heading\n- [ ] a task\n';
  const f = FMT.format({ id: 7, type: 'note', title: 'A "quoted" title', tags: ['x'] }, body);
  const p = FMT.parse(f);
  assert.strictEqual(p.meta.id, 7);
  assert.strictEqual(p.meta.title, 'A "quoted" title');
  assert.strictEqual(p.body, body);
  assert.strictEqual(FMT.parse(f.replace(/\n/g, '\r\n')).body, body);
  assert.strictEqual(FMT.parse('no front matter'), null);
  assert.strictEqual(FMT.parse(FMT.format({ id: 1 }, '')).body, '');
});
const WK = require('../src/shared/wiki');
test('wiki: names follow file name rules, trees nest and order, renames keep other pages', () => {
  assert.ok(
    WK.invalidName('a/b') &&
      WK.invalidName('x:y') &&
      WK.invalidName(' pad') &&
      WK.invalidName('') &&
      WK.invalidName('Assets') &&
      WK.invalidName('end.')
  );
  assert.strictEqual(WK.invalidName('Onboarding 2'), null);
  const t = WK.tree(['B', 'A', 'A/Z', 'A/Y/Deep'], { A: ['Z', 'Y'] });
  assert.deepStrictEqual(
    t.map((n) => n.name),
    ['A', 'B']
  );
  assert.deepStrictEqual(
    t[0].children.map((n) => n.name),
    ['Z', 'Y']
  );
  assert.strictEqual(t[0].children[1].children[0].path, 'A/Y/Deep');
  assert.deepStrictEqual(WK.renamePaths(['A', 'A/B', 'AB'], 'A', 'C'), ['C', 'C/B', 'AB']);
  const l = WK.link('My wiki', 'Onboarding/Accounts 2', 'Accounts');
  assert.deepStrictEqual(WK.parseHref(l.slice(l.indexOf('(') + 1, -1)), {
    wiki: 'My wiki',
    path: 'Onboarding/Accounts 2'
  });
  const text =
    '[a](' +
    WK.href('w', 'Onboarding') +
    ') and [b](' +
    WK.href('w', 'Onboarding 2') +
    ') and [c](' +
    WK.href('w', 'Onboarding/Sub') +
    ')';
  assert.strictEqual(
    text.replace(WK.linkRe('w', 'Onboarding'), 'X'),
    '[a](X) and [b](' + WK.href('w', 'Onboarding 2') + ') and [c](X/Sub)'
  );
  assert.deepStrictEqual(WK.outline('# T\n```\n# not\n```\n## Two'), [
    { level: 1, text: 'T' },
    { level: 2, text: 'Two' }
  ]);
});
const GT = require('../src/shared/gantt');
test('gantt: phases summarise their tasks, repeats and done tasks are left out, dependencies become arrows', () => {
  const tree = {
    id: 1,
    name: 'Project',
    kind: 'folder',
    children: [
      { id: 2, name: 'Design', kind: 'list', children: [] },
      { id: 3, name: 'Build', kind: 'list', children: [{ id: 4, name: 'Sub', kind: 'list', children: [] }] },
      { id: 9, name: 'Shortcut', kind: 'list', alias: true, children: [] }
    ]
  };
  const tasks = {
    2: [
      { id: 10, title: 'Sketch', start_at: '2026-06-01', due_at: '2026-06-05' },
      { id: 11, title: 'Review', due_at: '2026-06-08' },
      { id: 12, title: 'Undated' }
    ],
    3: [
      { id: 13, title: 'Frame', start_at: '2026-06-09', due_at: '2026-06-20', checklist: { total: 4, done: 1 } },
      { id: 14, title: 'Daily', start_at: '2026-06-01', due_at: '2026-06-02', recur: { freq: 'daily' } },
      { id: 15, title: 'Old', start_at: '2026-05-01', due_at: '2026-05-02', done: 1 }
    ],
    4: [{ id: 16, title: 'Backwards', start_at: '2026-06-30', due_at: '2026-06-25' }]
  };
  const r = GT.build(
    tree,
    tasks,
    [
      { task: 13, blocker: 11 },
      { task: 13, blocker: 15 }
    ],
    {}
  );
  assert.strictEqual(r.repeats, 1);
  assert.deepStrictEqual(
    r.unscheduled.map((u) => u.title),
    ['Undated']
  );
  const g = r.rows.find((x) => x.id === 'g1');
  assert.strictEqual(g.start, '2026-06-01');
  assert.strictEqual(g.end, '2026-06-30');
  assert.ok(!r.rows.some((x) => x.itemId === 15 || x.itemId === 14), 'done and repeating are not drawn');
  assert.deepStrictEqual(r.rows.find((x) => x.itemId === 11).start, '2026-06-08');
  assert.deepStrictEqual(
    r.rows.find((x) => x.itemId === 16),
    {
      id: 't16',
      itemId: 16,
      name: 'Backwards',
      start: '2026-06-25',
      end: '2026-06-30',
      progress: 0,
      done: false,
      dependencies: [],
      custom_class: '',
      milestones: []
    }
  );
  // Milestones ride on the bar; unnamed ones are numbered by date, as on the task page.
  const withMs = GT.build(
    { id: 9, name: 'P', kind: 'list', children: [] },
    {
      9: [
        {
          id: 90,
          title: 'Launch',
          start_at: '2026-06-01',
          due_at: '2026-06-30',
          milestones: [{ date: '2026-06-10', label: '' }, { date: '2026-06-20', label: 'Freeze' }]
        }
      ]
    },
    []
  ).rows.find((x) => x.itemId === 90);
  assert.deepStrictEqual(withMs.milestones, [
    { date: '2026-06-10', label: 'Milestone 1' },
    { date: '2026-06-20', label: 'Freeze' }
  ]);
  assert.strictEqual(r.rows.find((x) => x.itemId === 13).progress, 25);
  assert.deepStrictEqual(r.rows.find((x) => x.itemId === 13).dependencies, ['t11']);
  const f = GT.build(tree, tasks, [], { folded: { 3: true } });
  assert.ok(
    !f.rows.some((x) => x.itemId === 13 || x.itemId === 16) && f.rows.some((x) => x.id === 'g3'),
    'a folded phase keeps only its summary row'
  );
  assert.strictEqual(
    GT.build(tree, tasks, [], { showDone: true }).rows.some((x) => x.itemId === 15),
    true
  );
});
test('gantt: phases are ordered by their start date', () => {
  const tree = {
    id: 1,
    name: 'P',
    kind: 'folder',
    children: [
      { id: 2, name: 'Build', kind: 'list', children: [] },
      { id: 3, name: 'Design', kind: 'list', children: [] }
    ]
  };
  const r = GT.build(
    tree,
    {
      2: [{ id: 1, title: 'b', start_at: '2026-07-01', due_at: '2026-07-02' }],
      3: [{ id: 2, title: 'd', start_at: '2026-06-01', due_at: '2026-06-02' }]
    },
    [],
    {}
  );
  assert.deepStrictEqual(
    r.rows.filter((x) => x.groupId).map((x) => x.groupId),
    [1, 3, 2]
  );
});
const XL = require('../src/shared/xlsx');
test('excel export: the workbook is a valid zip with the plan, gantt and unscheduled sheets', async () => {
  const tree = { id: 1, name: 'P', kind: 'folder', children: [{ id: 2, name: 'Build', kind: 'list', children: [] }] };
  const tasks = {
    2: [
      { id: 1, title: 'A & B', start_at: '2026-06-01', due_at: '2026-06-20', people: [{ name: 'Ann' }], tags: ['x'] },
      { id: 2, title: 'No dates' }
    ]
  };
  const r = GT.sheets(tree, tasks, [{ task: 1, blocker: 2 }], { today: '2026-06-10' });
  assert.deepStrictEqual(
    r.sheets.map((s) => s.name),
    ['Plan', 'Gantt', 'Unscheduled']
  );
  assert.strictEqual(r.sheets[0].rows.length, 4);
  assert.ok(r.sheets[0].rows[3][4].v.startsWith('In progress (blocked)'));
  assert.strictEqual(r.sheets[2].rows.length, 2);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await XL.build(r.sheets));
  assert.deepStrictEqual(workbook.worksheets.map((sheet) => sheet.name), ['Plan', 'Gantt', 'Unscheduled']);
  assert.ok(
    workbook.worksheets.some((sheet) =>
      sheet.getSheetValues().some((row) => row && row.some((value) => String(value || '').trim() === 'A & B'))
    )
  );
  assert.strictEqual(XL.col(0), 'A');
  assert.strictEqual(XL.col(27), 'AB');
});

test('image size and alignment live in the address', () => {
  const html = MD.render('![pic](nh://res/5#w=50p&a=center)');
  assert.ok(html.includes('data-res="5"'));
  assert.ok(html.includes('data-w="50p"') && html.includes('width:50%') && html.includes('mi-center'));
  assert.ok(MD.render('![pic](nh://res/5#w=320)').includes('width:320px'));
  const bad = MD.render('![pic](nh://res/5#w=99999&a=up)');
  assert.ok(!bad.includes('data-w') && !bad.includes('data-a'));
});
test('nh deep links and file links', () => {
  const a = MD.render('[x](nh://item/12#agenda-notes)');
  assert.ok(a.includes('class="itemlink"') && a.includes('data-item="12"') && a.includes('data-part="agenda-notes"'));
  assert.ok(MD.render('[x](nh://item/12)').includes('data-item="12"'));
  const f = MD.render('[plan](file:///C:/Docs/plan.pdf)');
  assert.ok(f.includes('class="filelink"') && f.includes('data-file="file:///C:/Docs/plan.pdf"'));
});
test('headings get slugs and outline matches them', () => {
  const src = '# Intro\n## Agenda notes\n## Agenda notes\ntext';
  const html = MD.render(src);
  assert.ok(html.includes('data-slug="agenda-notes"') && html.includes('data-slug="agenda-notes-2"'));
  assert.deepStrictEqual(
    MD.outline(src).map((x) => x.slug),
    ['intro', 'agenda-notes', 'agenda-notes-2']
  );
});
test('outline gives the source line of each heading, skipping code', () => {
  const src = '# Intro\n\n```\n# not a heading\n```\n\n## Next\ntext\n\nSetext\n---';
  assert.deepStrictEqual(
    MD.outline(src).map((x) => [x.slug, x.line]),
    [
      ['intro', 0],
      ['next', 6],
      ['setext', 9]
    ]
  );
});
test('custom document types take priority and can be removed', () => {
  const doc = (n) => ({ type: 'document', title: n, document: { file_name: n } });
  assert.strictEqual(U.resourceKind(doc('a.docx')), 'doc');
  U.setCustomKinds([
    { label: 'Contract', ext: 'docx, .pdf' },
    { label: '', ext: 'x' },
    { label: 'NoExt', ext: '' }
  ]);
  assert.strictEqual(U.resourceKind(doc('a.docx')), 'c_contract');
  assert.strictEqual(U.resourceKind(doc('a.PDF')), 'c_contract');
  assert.strictEqual(U.RESOURCE_KINDS.c_contract.one, 'Contract');
  assert.ok(!U.RESOURCE_KINDS.c_noext);
  U.setCustomKinds([]);
  assert.strictEqual(U.resourceKind(doc('a.docx')), 'doc');
  assert.ok(!U.RESOURCE_KINDS.c_contract);
});
test('file addresses are a link format', () => {
  assert.strictEqual(U.linkFormat({ url: 'file:///C:/a.pdf' }), 'file');
  assert.strictEqual(U.linkFormat({ url: 'https://x.com' }), 'web');
});

test('table: phone, color, month, week and slider values are checked', () => {
  const T = require('../src/shared/table');
  const f = (type, extra) => Object.assign({ key: 'x', label: 'X', type }, extra || {});
  assert.strictEqual(T.coerce(f('phone'), '+1 (555) 123-4567').v, '+1 (555) 123-4567');
  assert.ok(T.coerce(f('phone'), '12').err && T.coerce(f('phone'), 'call me').err);
  assert.strictEqual(T.coerce(f('color'), '3E63DD').v, '#3e63dd');
  assert.strictEqual(T.coerce(f('color'), '#abc').v, '#aabbcc');
  assert.ok(T.coerce(f('color'), 'blue').err);
  assert.strictEqual(T.coerce(f('month'), '2026-09').v, '2026-09');
  assert.ok(T.coerce(f('month'), '2026-13').err);
  assert.strictEqual(T.coerce(f('week'), '2026-w09').v, '2026-W09');
  assert.ok(T.coerce(f('week'), '2026-W60').err);
  assert.strictEqual(T.coerce(f('slider'), '40').v, 40);
  assert.ok(T.coerce(f('slider'), '140').err);
  assert.strictEqual(T.coerce(f('slider', { min: 0, max: 10 }), '7').v, 7);
  assert.ok(T.coerce(f('slider', { min: 0, max: 10 }), '11').err);
});
test('[[_TOC_]] lists the headings with the ids the headings get', () => {
  const html = MD.render('# Plan\n\n[[_TOC_]]\n\n## Next *steps*\n\n## Next steps\n\n#### Deep');
  assert.match(html, /<nav class="nh-pagelist nh-toc"/);
  assert.match(html, /class="nh-toc-l1"><a href="#" class="toclink" data-slug="plan">Plan</);
  assert.match(html, /class="nh-toc-l2"><a href="#" class="toclink" data-slug="next-steps">Next steps</);
  assert.match(html, /data-slug="next-steps-2"/);
  assert.match(html, /class="nh-toc-l4"/);
  assert.match(MD.render('[[_TOC_]]'), /Add headings to list them here/);
  // Only on a line of its own; inside text it stays a plain [[link]].
  assert.match(MD.render('see [[_TOC_]] here'), /class="wikilink" data-wiki="_TOC_"/);
  assert.match(MD.render('Intro\n[[_TOC_]]'), /<p>Intro<\/p>\n<nav/);
});
test('[[_TOSP_]](depth) lists what the host passes, to that depth', () => {
  const wiki = {
    pages: [
      {
        name: 'A b',
        kind: 'page',
        href: 'nh://wiki/Team%20wiki/Home/A%20b',
        children: [{ name: 'C', kind: 'page', href: 'nh://wiki/Team%20wiki/Home/A%20b/C', children: [] }]
      }
    ]
  };
  const one = MD.render('[[_TOSP_]]', { subPages: wiki }),
    two = MD.render('[[_TOSP_]](depth=2)', { subPages: wiki });
  assert.strictEqual(MD.render('[[_TOSP_]](2)', { subPages: wiki }), two, 'a bare number is still the depth');
  assert.strictEqual(MD.render('[[_TOSP_]](depth=2, later=yes)', { subPages: wiki }), two, 'unknown options are ignored');
  assert.strictEqual(MD.render('[[_TOSP_]](depth=0)', { subPages: wiki }), one, 'depth is at least 1');
  assert.deepStrictEqual(MD.pageListOptions(' depth = 3 , Sort=name, 2'), { depth: '2', sort: 'name' });
  assert.match(one, /<li class="nh-tosp-page"><a href="#" class="wikipage" data-wiki="Team wiki" data-path="Home\/A b">A b</);
  assert.doesNotMatch(one, /data-path="Home\/A b\/C"/);
  assert.match(two, /data-path="Home\/A b\/C">C</);
  // A list: sub-lists open in the tree, items open as items; names are escaped.
  const list = MD.render('[[_TOSP_]](depth=2)', {
    subPages: {
      pages: [
        { name: 'Sprint', kind: 'list', href: 'nh://node/4', children: [{ name: 'Fix <b>', kind: 'task', href: 'nh://item/9' }] },
        { name: 'Spec', kind: 'note', href: 'nh://item/3' }
      ]
    }
  });
  assert.match(list, /<li class="nh-tosp-list"><a href="#" class="nodelink" data-node="4">Sprint<\/a><ul><li class="nh-tosp-task"><a href="#" class="itemlink" data-item="9">Fix &lt;b&gt;</);
  assert.match(list, /class="itemlink" data-item="3">Spec</);
  assert.match(MD.render('[[_TOSP_]]'), /listed here on wiki pages and lists/);
  assert.match(MD.render('[[_TOSP_]]', { subPages: { pages: [], empty: 'Nothing <here>' } }), /Nothing &lt;here&gt;/);
  assert.match(MD.render('[[_TOC_]](depth=2)'), /<nav class="nh-pagelist nh-toc"/);
  assert.match(MD.render('[[_TOSP_]](depth=(2))'), /wikilink/);
});
test('/date dates render only for real days and known formats', () => {
  assert.match(MD.render('[2026-11-24|iso]'), /<time class="nh-date" datetime="2026-11-24"[^>]*data-format="iso">2026-11-24</);
  assert.match(MD.render('[2026-11-24|long]'), new RegExp('>' + MD.formatDate('2026-11-24', 'long') + '<'));
  assert.doesNotMatch(MD.render('[2026-02-31|iso]'), /nh-date/);
  assert.doesNotMatch(MD.render('[2026-11-24|weekday]'), /nh-date/);
  assert.strictEqual(MD.validDate('2024-02-29'), true);
  assert.strictEqual(MD.validDate('2026-13-01'), false);
});
test('@mentions start a word and match known names with spaces', () => {
  assert.match(MD.render('Ask @Bob.'), /<span class="nh-mention" data-mention="Bob">@Bob<\/span>\./);
  assert.match(MD.render('(@Ann)'), /data-mention="Ann"/);
  assert.match(MD.render('Ask @Editor Person now', { people: ['Editor', 'Editor Person'] }), /data-mention="Editor Person"/);
  assert.match(MD.render('Ask @Editor Personal', { people: ['Editor Person'] }), /data-mention="Editor"/);
  const mail = MD.render('Write to user@example.com');
  assert.doesNotMatch(mail, /nh-mention/);
  assert.match(mail, /href="mailto:user@example.com"/);
  assert.doesNotMatch(MD.render('`@code`'), /nh-mention/);
});
test('dateTokenAt finds the /date token around a position', () => {
  const line = 'Due [2026-03-04|short] and [2026-02-31|iso] then [2026-12-01|long]';
  assert.deepStrictEqual(MD.dateTokenAt(line, 6), { from: 4, to: 22, date: '2026-03-04', format: 'short' });
  assert.deepStrictEqual(MD.dateTokenAt(line, 22), MD.dateTokenAt(line, 4));
  assert.strictEqual(MD.dateTokenAt(line, 2), null);
  assert.strictEqual(MD.dateTokenAt(line, 30), null);
  assert.strictEqual(MD.dateTokenAt(line, line.length - 3).date, '2026-12-01');
});
