// The Visual editor's Markdown conversion (shared/richSchema.js): every syntax the app writes must come back unchanged.
const test = require('node:test');
const assert = require('node:assert');
const MD = require('../src/shared/markdown');
const RS = require('../src/shared/richSchema');
const core = require('@tiptap/core');
const { EditorState, TextSelection } = require('@tiptap/pm/state');
const T = {
  ...core,
  ...require('@tiptap/starter-kit'),
  ...require('@tiptap/extension-table'),
  ...require('@tiptap/extension-list'),
  ...require('@tiptap/extension-subscript'),
  ...require('@tiptap/extension-superscript'),
  Link: require('@tiptap/extension-link').Link,
  ...require('prosemirror-markdown')
};
const schema = core.getSchema(
  RS.extensions(T, { cleanStyle: MD.cleanStyle, linkAttrs: MD.linkAttrs, formatDate: MD.formatDate })
);
const conv = RS.converter(T, schema, MD);
const round = (src) => conv.serialize(conv.parse(src));
const same = (src) => assert.strictEqual(round(src), src);

test('rich editor: plain blocks and inline formatting round-trip', () => {
  same('# Title\n\nSome **bold**, *italic*, ~~strike~~ and `code`.\n\n> A quote\n\n---\n\nEnd');
  same('## Heading 2\n\n### Heading 3');
  same('Line one\\\nline two');
});
test('rich editor: lists, nested lists and task lists round-trip', () => {
  same('- One\n  - Two\n    - Three\n  - Back1\n- Back0\n\nPara');
  same('1. First\n2. Second\n   1. Inner');
  same('- [ ] open\n- [x] done\n  - [ ] nested');
  same('- \\[ \\] Literal marker\n- [ ] Real task');
});
test('rich editor: diagrams remain inside list items', () => {
  for (const source of [
    '- ```mermaid\n  graph LR\n  ```',
    '- Parent\n  - Child\n\n    ```mermaid\n    graph LR\n    ```'
  ]) {
    const doc = conv.parse(source);
    doc.check();
    assert.strictEqual(conv.serialize(doc), source);
    const listItem = source.includes('Parent') ? doc.firstChild.firstChild.lastChild.firstChild : doc.firstChild.firstChild;
    assert.strictEqual(listItem.lastChild.type.name, 'embed');
  }
});
test('rich editor: checkboxes survive mixed lists at every depth and repeated reopening', () => {
  const sources = [
    '- [ ] Parent\n  - [ ] Child\n    - [x] Grandchild\n    - Ordinary sibling\n  - Ordinary child\n- Ordinary parent',
    '- Ordinary parent\n  - [ ] Child\n  - Ordinary sibling\n  - [x] Done child',
    '1. [ ] First\n2. Ordinary\n   - [x] Nested\n3. [x] Last',
    '- [ ]\n  - [ ] Nested\n- [x]',
    '- [ ] Parent\n  - [ ] Child with\n    continued text\n  - [ ] Another child\n  - **Heading**\n  - Ordinary child'
  ];

  for (const source of sources) {
    let current = source;

    for (let pass = 0; pass < 5; pass++) {
      const doc = conv.parse(current);
      doc.check();
      current = conv.serialize(doc);
      assert.strictEqual(current, source.replace('Child with\n    continued text', 'Child with continued text'));
      assert.strictEqual((MD.render(current).match(/type="checkbox"/g) || []).length, (source.match(/\[[ x]\]/g) || []).length);
      assert.ok(!current.includes('\\[ '));
    }
  }
});
test('rich editor: TODO targets current or selected item text, not enclosing lists or unselected children', () => {
  const command = RS.extensions(T).find((extension) => extension.name === 'todoItem')
    .config.addCommands().toggleTodoItem();
  const toggle = (source, first, last) => {
    const doc = conv.parse(source),
      positions = {};
    doc.descendants((node, pos) => {
      if (node.isText) positions[node.text] = { start: pos, end: pos + node.nodeSize };
    });
    const state = EditorState.create({
      doc,
      selection: TextSelection.create(doc, positions[first].start, last ? positions[last].end : positions[first].start)
    });
    const tr = state.tr;
    assert.strictEqual(command({ state, tr, dispatch: true }), true);
    tr.doc.check();
    const expected = conv.serialize(tr.doc);
    assert.strictEqual(round(expected), expected);
    const check = state.tr;
    assert.strictEqual(command({ state, tr: check, dispatch: undefined }), true);
    assert.strictEqual(check.docChanged, false, 'checking command availability must not mutate the document');
    return expected;
  };
  const plain = '- Parent\n  - Child\n    - Grandchild\n  - Sibling\n- Other';
  assert.strictEqual(toggle(plain, 'Parent'), plain.replace('- Parent', '- [ ] Parent'));
  assert.strictEqual(toggle(plain, 'Child'), plain.replace('- Child', '- [ ] Child'));
  assert.strictEqual(toggle(plain, 'Child', 'Child'), plain.replace('- Child', '- [ ] Child'));
  assert.strictEqual(toggle(plain, 'Parent', 'Parent'), plain.replace('- Parent', '- [ ] Parent'));
  assert.strictEqual(
    toggle(plain, 'Child', 'Sibling'),
    '- Parent\n  - [ ] Child\n    - [ ] Grandchild\n  - [ ] Sibling\n- Other'
  );
  assert.strictEqual(toggle('- [x] Parent\n  - [ ] Child\n- [ ] Other', 'Parent'), '- Parent\n  - [ ] Child\n- [ ] Other');
  assert.strictEqual(toggle('- [x] First\n- Second\n- Other', 'First', 'Second'), '- [x] First\n- [ ] Second\n- Other');
  assert.strictEqual(toggle('- [x] First\n- [ ] Second\n- Other', 'First', 'Second'), '- First\n- Second\n- Other');
});
test('rich editor: links, wiki links, images and bare addresses round-trip', () => {
  same('See [the spec](nh://res/9) and [[Other note]] and [site](https://example.com "Home").');
  same('Visit https://example.com/a now');
  same('![pic](nh://res/5#w=50p&a=center) and ![logo](https://x.com/a.png)');
  same('[Item part](nh://item/12#agenda) [List](nh://node/3) [Wiki](nh://wiki/Team/Home)');
});
test('rich editor: highlight, underline, superscript, subscript, text tags and styled text round-trip', () => {
  same('Some ==marked **bold**== and ++under++ text, x^2^ and H~2~O.');
  same('Press <kbd>Ctrl</kbd> and <abbr title="World Health">WHO</abbr> <q>q</q> <cite>c</cite> <dfn>d</dfn> <var>v</var> <samp>s</samp>.');
  same('A <span style="color: #e5484d; background-color: #fff3a3; font-size: 1.25em; font-family: Georgia, serif">styled</span> word.');
});
test('rich editor: alignment blocks, empty lines, tables and fenced blocks round-trip', () => {
  same('::: center\nCentered\n\n- list\n:::\n\n::: justify\nJustified\n:::\n\nEnd');
  same('::: center\n```js\nlet a = 1;\n```\n:::');
  same('First\n\n<br>\n\n<br>\n\nSecond');
  same('| a | b |\n| :---: | ---: |\n| 1 | 2 \\| 3 |');
  same('```js\nlet a = 1;\n```\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\n```diagram\ntype: excalidraw\nname: Plan\nfile: diagrams/d-1.excalidraw\n```');
  same('```table\nid: 4\nview: grid\n```');
});
test('rich editor: every text diagram and file option survive repeated mode switching', () => {
  for (const kind of MD.DIAGRAM_KINDS) {
    for (const suffix of ['', ' file="architecture source.json"', ' file="../docs/source.json"']) {
      const source = 'Before\n\n```' + kind + suffix + '\nsource <tag> "text"\n```\n\nAfter';
      let current = source;
      for (let i = 0; i < 4; i++) {
        current = round(current);
        assert.strictEqual(current, source);
        const doc = conv.parse(current);
        const embed = doc.child(1);
        assert.strictEqual(embed.type.name, 'embed');
        assert.strictEqual(embed.attrs.options, suffix);
      }
    }
    same('```' + kind + ' file="source.json"\n```');
  }
});
test('rich editor: an empty paragraph next to a block or at the ends is not written', () => {
  const doc = schema.nodeFromJSON({
    type: 'doc',
    content: [
      { type: 'paragraph' },
      { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
      { type: 'paragraph' },
      { type: 'horizontalRule' },
      { type: 'paragraph' }
    ]
  });
  assert.strictEqual(conv.serialize(doc), 'a\n\n---');
});
test('rich editor: page lists, dates and mentions round-trip as their own nodes', () => {
  const types = (src, env) => {
    const doc = conv.parse(src, env),
      out = [];
    doc.check();
    doc.descendants((n) => {
      out.push(n.type.name);
    });
    return out;
  };
  for (const src of [
    '# A\n\n[[_TOC_]]\n\n## B',
    '[[_TOSP_]]',
    '[[_TOSP_]](depth=2)',
    '[[_TOSP_]](depth=3, sort=name)',
    '[[_TOSP_]](2)',
    '[[_TOC_]](depth=2)',
    '- item\n\n  [[_TOC_]]'
  ])
    same(src);
  assert.ok(types('# A\n\n[[_TOC_]]').includes('toc'));
  assert.ok(types('[[_TOSP_]](depth=3)').includes('tosp'));
  assert.strictEqual(conv.parse('[[_TOSP_]](depth=3)').firstChild.attrs.options, 'depth=3');
  assert.strictEqual(conv.parse('[[_TOSP_]]').firstChild.attrs.options, null);
  same('Due [2026-11-24|short], from [2026-11-01|iso] to [2026-12-01|long].');
  assert.ok(types('Due [2026-11-24|short]').includes('dateChip'));
  same('Ask @Bob and @Editor Person today');
  assert.strictEqual(conv.serialize(conv.parse('Ask @Editor Person', { people: ['Editor Person'] })), 'Ask @Editor Person');
  assert.deepStrictEqual(
    types('Ask @Editor Person', { people: ['Editor Person'] }).filter((t) => t === 'mention'),
    ['mention']
  );
});
test('rich editor: a heading inside a list item opens as bold text and the schema refuses one', () => {
  for (const [source, expected] of [
    ['- ## Heading', '- **Heading**'],
    ['- Text\n\n  ## Sub', '- Text\n\n  **Sub**'],
    ['- [ ] Task\n\n  # Big *word*', '- [ ] Task\n\n  **Big *word***'],
    ['1. One\n   - ### Deep', '1. One\n   - **Deep**'],
    ['# Page heading\n\n- item', '# Page heading\n\n- item']
  ]) {
    const doc = conv.parse(source);
    doc.check();
    assert.strictEqual(conv.serialize(doc), expected);
  }

  const heading = schema.nodes.heading.create({ level: 2 }, schema.text('H'));
  const paragraph = schema.nodes.paragraph.create(null, schema.text('P'));
  assert.throws(() => schema.nodes.listItem.create(null, [paragraph, heading]).check());
  assert.throws(() => schema.nodes.taskItem.create(null, [paragraph, heading]).check());
  const doc = conv.parse('- item\n\n## outside');
  assert.ok(RS.inListItem(doc.resolve(3)));
  assert.ok(!RS.inListItem(doc.resolve(doc.content.size - 2)));
});
