const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/shared/table');
const CH = require('../src/shared/chart');
const tableTools = require('../src/main/services/ai/tools/tables');

// A table store in memory, shaped like repos.tables.
function setup() {
  const def = T.newDef('Orders');
  def.fields = [];
  T.addField(def, [], { label: 'Month', type: 'date' });
  T.addField(def, [], { label: 'Amount', type: 'currency' });
  T.addField(def, [], { label: 'Budget', type: 'number' });
  T.addField(def, [], { label: 'Lines', type: 'repeat' });
  T.addField(def, ['lines'], { label: 'Qty', type: 'number' });
  const data = T.emptyData();
  T.addRow(data, { month: '2026-01-10', amount: 100, budget: 80, lines: [{ qty: 2 }, { qty: 3 }] });
  T.addRow(data, { month: '2026-02-10', amount: 50, budget: 60, lines: [{ qty: 1 }] });
  const store = { def, data, charts: {} };
  const tables = {
    open: () => ({ def: JSON.parse(JSON.stringify(store.def)), data: JSON.parse(JSON.stringify(store.data)) }),
    saveDef: (id, d) => (store.def = JSON.parse(JSON.stringify(d))),
    saveData: (id, d) => (store.data = JSON.parse(JSON.stringify(d))),
    saveChart: (id, c) => {
      const file = T.slug(c.name) + '-chart.json';
      store.charts[file] = c;
      return file;
    },
    deleteChart: (id, file) => delete store.charts[file]
  };
  const repos = { tables, items: { get: () => ({ id: 1, type: 'table', title: 'Orders' }), touch: () => {} } };
  const tools = Object.fromEntries(tableTools({ repos, config: { data: { tablesEnabled: true } } }).map((t) => [t.name, t]));
  return { store, tools };
}

test('create_chart builds dimensions and metrics from field names', () => {
  const { store, tools } = setup();
  const r = tools.create_chart.run({
    tableId: 1,
    name: 'Plan vs actual',
    type: 'combo',
    dimensions: ['Month'],
    by: 'month',
    metrics: [{ field: 'Amount', aggregate: 'sum' }, { field: 'Budget', aggregate: 'sum', as: 'line', axis: 'right' }]
  });
  const chart = store.charts['plan-vs-actual-chart.json'];
  assert.equal(chart.version, 1);
  assert.deepEqual(chart.dimensions, [{ field: 'month', by: 'month' }]);
  assert.equal(chart.metrics[1].axis, 'right');
  const m = CH.compute(store.def, store.data, chart);
  assert.deepEqual(m.series.map((s) => s.values), [[100, 50], [80, 60]]);
  r.undo();
  assert.equal(Object.keys(store.charts).length, 0);
});

test('create_chart: a repeating group as source', () => {
  const { store, tools } = setup();
  tools.create_chart.run({ tableId: 1, name: 'Qty', type: 'table', source: 'Lines', dimensions: ['Month'], metrics: [{ field: 'Qty', aggregate: 'sum' }] });
  assert.deepEqual(CH.compute(store.def, store.data, store.charts['qty-chart.json']).table, [['Jan 2026', 5], ['Feb 2026', 1]]);
  assert.throws(() => tools.create_chart.run({ tableId: 1, name: 'Bad', dimensions: ['Nope'] }), /no field "Nope"/);
});

test('add_calculated_field checks the formula and can be undone', () => {
  const { store, tools } = setup();
  assert.throws(() => tools.add_calculated_field.run({ tableId: 1, label: 'Bad', formula: '[Nope] * 2' }), /no field/);
  const r = tools.add_calculated_field.run({ tableId: 1, label: 'Over budget', formula: '[Amount] - [Budget]' });
  assert.equal(r.result.ref, '$over_budget');
  tools.create_chart.run({ tableId: 1, name: 'Over', dimensions: ['Month'], metrics: [{ field: 'Over budget', aggregate: 'sum' }] });
  assert.deepEqual(CH.compute(store.def, store.data, store.charts['over-chart.json']).series[0].values, [20, -10]);
  r.undo();
  assert.equal((store.def.calculated || []).length, 0);
});
