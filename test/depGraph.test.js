const test = require('node:test');
const assert = require('node:assert/strict');
const DepGraph = require('../src/renderer/js/components/depGraph');

const node = (id, title) => ({ id, title: title || String(id) });
const graphData = (nodes, edges) => ({ nodes, edges });
const point = (layout, id) => layout.positions.get(String(id));

function assertNoNodeOverlap(layout) {
  const positions = [...layout.positions.values()];
  positions.forEach((left, index) => {
    positions.slice(index + 1).forEach((right) => {
      const separated =
        left.x + left.width <= right.x ||
        right.x + right.width <= left.x ||
        left.y + left.height <= right.y ||
        right.y + right.height <= left.y;
      assert.ok(separated, 'nodes have separate boxes');
    });
  });
}

test('Dagre places a dependency chain left to right with uniform task boxes', () => {
  const layout = DepGraph.layout(graphData(
    [node('a', 'Start'), node('b', 'Middle'), node('c', 'Finish')],
    [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }]
  ));
  assert.ok(point(layout, 'a').x < point(layout, 'b').x);
  assert.ok(point(layout, 'b').x < point(layout, 'c').x);
  assert.deepEqual(
    [...layout.positions.values()].map(({ width, height }) => [width, height]),
    [[168, 34], [168, 34], [168, 34]]
  );
  assertNoNodeOverlap(layout);
  assert.ok(layout.edges.every((edge) => edge.points.length >= 2));
});

test('Dagre balances diamond branches and keeps their edges directed', () => {
  const layout = DepGraph.layout(graphData(
    [node('start'), node('upper'), node('lower'), node('finish')],
    [
      { from: 'start', to: 'upper' },
      { from: 'start', to: 'lower' },
      { from: 'upper', to: 'finish' },
      { from: 'lower', to: 'finish', kind: 'waiting_for' }
    ]
  ));
  assert.ok(point(layout, 'start').x < point(layout, 'upper').x);
  assert.ok(point(layout, 'start').x < point(layout, 'lower').x);
  assert.ok(point(layout, 'upper').x < point(layout, 'finish').x);
  assert.ok(point(layout, 'lower').x < point(layout, 'finish').x);
  assert.notEqual(point(layout, 'upper').y, point(layout, 'lower').y);
  assert.equal(layout.edges.find((edge) => edge.kind === 'waiting_for').to, 'finish');
  assertNoNodeOverlap(layout);
});

test('Dagre separates disconnected components and dense layered graphs', () => {
  const disconnected = DepGraph.layout(graphData(
    [node('a'), node('b'), node('c'), node('island')],
    [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }]
  ));
  assert.equal(disconnected.positions.size, 4);
  assertNoNodeOverlap(disconnected);

  const nodes = Array.from({ length: 20 }, (_, index) => node('dense-' + index, 'Task ' + index)),
    edges = [];
  for (let layer = 0; layer < 3; layer++) {
    for (let from = 0; from < 5; from++) {
      for (let to = 0; to < 5; to++) {
        edges.push({ from: 'dense-' + (layer * 5 + from), to: 'dense-' + ((layer + 1) * 5 + to) });
      }
    }
  }
  const dense = DepGraph.layout(graphData(nodes, edges));
  assert.equal(dense.positions.size, nodes.length);
  assert.equal(dense.edges.length, edges.length);
  edges.forEach((edge) => {
    assert.ok(point(dense, edge.from).x < point(dense, edge.to).x);
  });
  assertNoNodeOverlap(dense);
});

test('rendered dependency graphs keep local arrow IDs, classes, exports and keyboard navigation', () => {
  const originalDocument = global.document,
    opened = [];
  function element(tagName) {
    return {
      tagName,
      attributes: {},
      children: [],
      listeners: {},
      setAttribute(name, value) {
        this.attributes[name] = String(value);
      },
      append(child) {
        this.children.push(child);
      },
      addEventListener(name, callback) {
        this.listeners[name] = callback;
      },
      get firstChild() {
        return this.children[0];
      },
      set textContent(value) {
        this.text = value;
      }
    };
  }
  global.document = { createElementNS: (namespace, tagName) => element(tagName) };
  try {
    const data = graphData(
      [
        { ...node('done', 'Finished task'), done: true, center: true },
        { ...node('waiting', 'Waiting task'), blocked: true, overdue: true }
      ],
      [{ from: 'done', to: 'waiting', kind: 'waiting_for' }]
    );
    const first = DepGraph(data, { onOpen: (task) => opened.push(task.id) }),
      second = DepGraph(data, { onOpen: (task) => opened.push(task.id) }),
      markerId = first.children[0].children[0].attributes.id,
      arrow = first.children.find((child) => child.tagName === 'path'),
      done = first.children.find((child) => child.tagName === 'g' && child.attributes.class.includes('done')),
      waiting = second.children.find((child) => child.tagName === 'g' && child.attributes.class.includes('blocked'));
    assert.notEqual(first.attributes.id, second.attributes.id);
    assert.notEqual(markerId, second.children[0].children[0].attributes.id);
    assert.equal(arrow.attributes.class, 'dedge soft');
    assert.equal(arrow.attributes['marker-end'], 'url(#' + markerId + ')');
    assert.match(done.attributes.class, /done center/);
    assert.match(waiting.attributes.class, /blocked overdue/);
    assert.match(done.firstChild.text, /Finished task \(done\)/);
    done.listeners.click();
    waiting.listeners.keydown({ key: 'Enter' });
    assert.deepEqual(opened, ['done', 'waiting']);
  } finally {
    if (originalDocument === undefined) delete global.document;
    else global.document = originalDocument;
  }
});
