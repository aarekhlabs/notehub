const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/shared/table');
const C = require('../src/shared/chart');

const mk = () => {
  const def = T.newDef('Expenses');
  def.fields = [];
  T.addField(def, [], { label: 'Date', type: 'date' });
  T.addField(def, [], { label: 'Amount', type: 'currency' });
  T.addField(def, [], { label: 'Category', type: 'choice', options: ['Travel', 'Meals', 'Software'] });
  T.addField(def, [], { label: 'Paid', type: 'yesno' });
  T.addField(def, [], { label: 'Budget', type: 'number' });
  const data = T.emptyData();
  [
    ['2026-08-03', 100, 'Travel', true, 120],
    ['2026-08-20', 50, 'Meals', true, 40],
    ['2026-10-05', 200, 'Travel', false, 150],
    ['2026-10-09', 30, 'Software', true, 30]
  ].forEach(([date, amount, category, paid, budget]) => T.addRow(data, { date, amount, category, paid, budget }));
  return { def, data };
};
const v2 = (type, dimensions, metrics, extra) => ({ version: 1, name: 'C', type, dimensions, metrics, ...extra });

test('buckets and labels', () => {
  assert.equal(C.bucket('2026-10-09', 'month'), '2026-10');
  assert.equal(C.bucket('2026-10-09', 'quarter'), '2026-Q4');
  assert.equal(C.bucket('2026-10-09', 'year'), '2026');
  assert.equal(C.bucket('2026-10-09', 'week'), '2026-10-05');
  assert.equal(C.labelOf('2026-10', 'month'), 'Oct 2026');
});

test('sum by category, in option order', () => {
  const { def, data } = mk();
  const m = C.compute(def, data, v2('column', [{ field: 'category' }], [{ field: 'amount', aggregate: 'sum' }]));
  assert.deepEqual(m.categories, ['Travel', 'Meals', 'Software']);
  assert.deepEqual(m.series[0].values, [300, 50, 30]);
  assert.equal(m.currency, 'USD');
});

test('count by month fills the empty month, a breakdown makes series', () => {
  const { def, data } = mk();
  const m = C.compute(def, data, v2('column', [{ field: 'date', by: 'month' }], [{ aggregate: 'count' }], { breakdown: { field: 'paid' } }));
  assert.deepEqual(m.categories, ['Aug 2026', 'Sep 2026', 'Oct 2026']);
  assert.deepEqual(m.series.map((s) => s.name), ['Yes', 'No']);
  assert.deepEqual(m.series[0].values, [2, 0, 1]);
});

test('filter, sort and top N with Others', () => {
  const { def, data } = mk();
  let m = C.compute(def, data, v2('bar', [{ field: 'category' }], [{ aggregate: 'count' }], { filter: 'paid = yes', sort: { by: 'metric', index: 0, desc: true } }));
  assert.equal(m.rows, 3);
  assert.equal(m.categories[0], 'Travel');
  m = C.compute(def, data, v2('pie', [{ field: 'category' }], [{ field: 'amount', aggregate: 'sum' }], { limit: 1 }));
  assert.deepEqual(m.categories, ['Travel', 'Others']);
  assert.deepEqual(m.series[0].values, [300, 80]);
  assert.equal(m.colors.length, 2);
});

test('average, median and errors', () => {
  const { def, data } = mk();
  const avg = C.compute(def, data, v2('column', [{ field: 'category' }], [{ field: 'amount', aggregate: 'avg' }]));
  assert.deepEqual(avg.series[0].values, [150, 50, 30]);
  const med = C.compute(def, data, v2('column', [{ field: 'paid' }], [{ field: 'amount', aggregate: 'median' }]));
  assert.deepEqual(med.series[0].values, [50, 200]);
  assert.ok(C.compute(def, data, v2('column', [{ field: 'category' }], [{ field: 'category', aggregate: 'sum' }])).error.includes('not a number'));
  assert.ok(C.compute(def, data, v2('column', [{ field: 'gone' }], [{ aggregate: 'count' }])).error.includes('no longer exists'));
  assert.ok(C.compute(def, data, v2('column', [], [{ aggregate: 'count' }])).error.includes('dimension'));
  assert.ok(C.compute(def, data, v2('column', [{ field: 'category' }], [])).error.includes('metric'));
});

test('several metrics make several series, with their own axis and look', () => {
  const { def, data } = mk();
  const m = C.compute(
    def,
    data,
    v2('combo', [{ field: 'category' }], [
      { field: 'amount', aggregate: 'sum' },
      { field: 'budget', aggregate: 'sum', axis: 'right', label: 'Plan' }
    ])
  );
  assert.deepEqual(m.series.map((s) => s.name), ['Sum of Amount', 'Plan']);
  assert.deepEqual(m.series[1].values, [270, 40, 30]);
  assert.deepEqual(m.series.map((s) => s.as), ['bar', 'line']);
  assert.equal(m.series[1].axis, 'right');
  assert.equal(m.rightLabel, 'Plan');
  assert.equal(m.series[0].format.kind, 'currency');
});

test('metrics times breakdown, stacked to 100 percent', () => {
  const { def, data } = mk();
  const m = C.compute(
    def,
    data,
    v2('column', [{ field: 'date', by: 'month' }], [{ field: 'amount', aggregate: 'sum' }], {
      breakdown: { field: 'category' },
      style: { stack: 'percent' }
    })
  );
  assert.deepEqual(m.series.map((s) => s.name), ['Travel', 'Meals', 'Software']);
  assert.equal(m.stack, 'percent');
  assert.deepEqual(m.series.map((s) => s.values[0]), [100 / 150, 50 / 150, 0]);
  assert.equal(m.series[0].format.kind, 'percent');
});

test('show as percent of total, running total and change', () => {
  const { def, data } = mk();
  const at = (show) =>
    C.compute(def, data, v2('line', [{ field: 'date', by: 'month' }], [{ field: 'amount', aggregate: 'sum', show }])).series[0].values;
  assert.deepEqual(at('percent').map((v) => Math.round(v * 1000) / 1000), [0.395, 0, 0.605]);
  assert.deepEqual(at('running'), [150, 150, 380]);
  assert.deepEqual(at('change'), [null, -150, 230]);
});

test('sort by a metric or the dimension, and a limit without Others', () => {
  const { def, data } = mk();
  const m = C.compute(
    def,
    data,
    v2('column', [{ field: 'category' }], [{ field: 'amount', aggregate: 'sum' }], { sort: { by: 'metric', index: 0, desc: false }, limit: 2, others: false })
  );
  assert.deepEqual(m.categories, ['Software', 'Meals']);
  const d = C.compute(def, data, v2('column', [{ field: 'category' }], [{ aggregate: 'count' }], { sort: { by: 'dimension', index: 0, desc: true } }));
  assert.deepEqual(d.categories, ['Software', 'Meals', 'Travel']);
});

test('table: two dimensions, metrics and totals', () => {
  const { def, data } = mk();
  const m = C.compute(
    def,
    data,
    v2('table', [{ field: 'category' }, { field: 'paid' }], [{ aggregate: 'count' }, { field: 'amount', aggregate: 'sum' }])
  );
  assert.deepEqual(m.columns.map((c) => c.label), ['Category', 'Paid', 'Rows', 'Sum of Amount']);
  assert.deepEqual(m.table[0], ['Travel', 'Yes', 1, 100]);
  assert.equal(m.table.length, 4);
  assert.deepEqual(m.totals, [4, 380]);
});

test('scorecard: one number per metric', () => {
  const { def, data } = mk();
  const m = C.compute(def, data, v2('scorecard', [], [{ field: 'amount', aggregate: 'sum' }, { aggregate: 'count' }]));
  assert.deepEqual(m.tiles.map((t) => t.value), [380, 4]);
  assert.equal(m.tiles[0].format.kind, 'currency');
});

test('scatter and bubble: one point per group, colored by breakdown', () => {
  const { def, data } = mk();
  const s = C.compute(def, data, v2('scatter', [{ field: '_id' }], [{ field: 'date', aggregate: 'max' }, { field: 'amount', aggregate: 'sum' }], { breakdown: { field: 'category' } }));
  assert.equal(s.points.length, 3);
  assert.ok(s.xDate);
  assert.ok(C.compute(def, data, v2('scatter', [{ field: '_id' }], [{ field: 'category', aggregate: 'max' }, { field: 'amount' }])).error);
  const b = C.compute(
    def,
    data,
    v2('bubble', [{ field: 'category' }], [
      { field: 'budget', aggregate: 'sum' },
      { field: 'amount', aggregate: 'sum' },
      { aggregate: 'count' }
    ])
  );
  assert.deepEqual(b.points[0].points.find((p) => p.label === 'Travel'), { x: 270, y: 300, r: 2, label: 'Travel' });
});

test('histogram', () => {
  const { def, data } = mk();
  const h = C.compute(def, data, v2('histogram', [{ field: 'amount' }], [], { bins: 4 }));
  assert.equal(h.series[0].values.reduce((a, b) => a + b, 0), 4);
  assert.equal(h.categories.length, 4);
});

test('calculated fields as metric and dimension', () => {
  const { def, data } = mk();
  def.calculated = [
    { key: 'over', label: 'Over budget', formula: '[Amount] - [Budget]' },
    { key: 'size', label: 'Size', formula: 'IF([Amount] >= 100, "Large", "Small")' },
    { key: 'use', label: 'Budget used', formula: 'SUM([Amount]) / SUM([Budget])', format: 'percent' }
  ];
  const m = C.compute(def, data, v2('column', [{ field: '$size' }], [{ field: '$over', aggregate: 'sum' }, { field: '$use' }]));
  assert.deepEqual(m.categories, ['Large', 'Small']);
  assert.deepEqual(m.series[0].values, [30, 10]);
  assert.deepEqual(m.series[1].values, [300 / 270, 80 / 70].map((n) => Math.round(n * 1e9) / 1e9));
  assert.equal(m.series[1].format.kind, 'percent');
  assert.ok(C.compute(def, data, v2('column', [{ field: '$use' }], [{ aggregate: 'count' }])).error.includes('only be a metric'));
  def.calculated.push({ key: 'bad', label: 'Bad', formula: '[Nope] + 1' });
  assert.ok(C.compute(def, data, v2('column', [{ field: '$bad' }], [{ aggregate: 'count' }])).error.includes('Nope'));
});

test('a repeating group as the data source, joined with its row', () => {
  const def = T.newDef('Orders');
  def.fields = [];
  T.addField(def, [], { label: 'Customer', type: 'text' });
  const lines = T.addField(def, [], { label: 'Lines', type: 'repeat' });
  T.addField(def, ['lines'], { label: 'Product', type: 'text' });
  T.addField(def, ['lines'], { label: 'Qty', type: 'number' });
  T.addField(def, ['lines'], { label: 'Price', type: 'currency' });
  assert.equal(lines.key, 'lines');
  const data = T.emptyData();
  T.addRow(data, { customer: 'Ann', lines: [{ product: 'Pen', qty: 2, price: 3 }, { product: 'Ink', qty: 1, price: 10 }] });
  T.addRow(data, { customer: 'Bo', lines: [{ product: 'Pen', qty: 5, price: 3 }] });
  def.calculated = [{ key: 'total', label: 'Line total', formula: '[Qty] * [Price]' }];
  const m = C.compute(def, data, v2('table', [{ field: 'customer' }], [{ field: '$total', aggregate: 'sum' }, { aggregate: 'count' }], { source: 'lines' }));
  assert.deepEqual(m.table, [['Ann', 16, 2], ['Bo', 15, 1]]);
  assert.equal(m.rows, 3);
  assert.ok(C.compute(def, data, v2('table', [{ field: 'customer' }], [], { source: 'gone' })).error);
});

test('new chart and defaults', () => {
  const { def, data } = mk();
  const c = C.newChart(def, 'New');
  assert.equal(c.version, 1);
  assert.equal(c.dimensions[0].field, 'category');
  assert.ok(!C.compute(def, data, c).error);
  const n = C.normalize({ type: 'bar' });
  assert.deepEqual([n.dimensions, n.metrics, n.source, n.style.legend], [[], [], '', 'auto']);
});

test('values are formatted by kind', () => {
  assert.equal(C.formatValue(0.25, { kind: 'percent' }), '25%');
  assert.equal(C.formatValue(null, { kind: 'number' }), '');
  assert.ok(C.formatValue(12, { kind: 'currency', currency: 'USD' }).includes('12'));
});

test('every chart in the bundled templates uses fields its table has', () => {
  const fs = require('node:fs'),
    path = require('node:path'),
    dir = path.join(__dirname, '..', 'templates', 'workspaces');
  let count = 0;
  fs.readdirSync(dir).forEach((name) => {
    const file = path.join(dir, name, name + '.json');

    if (!fs.existsSync(file)) return;

    JSON.parse(fs.readFileSync(file, 'utf8')).tables.forEach((t) => {
      const def = { name: t.name, fields: t.fields, calculated: t.calculated },
        data = T.emptyData();
      T.addRow(data, {});
      (t.charts || []).forEach((c) => {
        count++;
        assert.equal(c.version, 1, name + ': ' + c.name);
        const m = C.compute(def, data, c);
        assert.ok(!m.error || !/no longer exists|Calculated field/.test(m.error), name + ': ' + c.name + ': ' + m.error);
      });
    });
  });
  assert.ok(count >= 9);
});
