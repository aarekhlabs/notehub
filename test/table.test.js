const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/shared/table');

const mk = () => {
  const def = T.newDef('Expenses');
  T.addField(def, [], { label: 'Date', type: 'date' });
  T.addField(def, [], { label: 'Amount', type: 'currency', currency: 'CAD' });
  T.addField(def, [], { label: 'Category', type: 'choice', options: ['Travel', 'Meals'] });
  const g = T.addField(def, [], { label: 'Vendor', type: 'group' });
  T.addField(def, [g.key], { label: 'Name', type: 'text' });
  T.addField(def, [g.key], { label: 'City', type: 'text' });
  const r = T.addField(def, [], { label: 'Lines', type: 'repeat' });
  T.addField(def, [r.key], { label: 'What', type: 'text' });
  T.addField(def, [r.key], { label: 'Cost', type: 'number' });
  const data = T.emptyData();
  T.addRow(data, {
    date: '2026-10-20',
    amount: 182.5,
    category: 'Travel',
    vendor: { name: 'Air North', city: 'Whitehorse' },
    lines: [
      { what: 'Flight', cost: 150 },
      { what: 'Bag', cost: 32.5 }
    ]
  });
  T.addRow(data, { date: '2026-10-22', amount: 12, category: 'Meals', vendor: { name: 'Cafe' }, lines: [] });
  return { def, data };
};

test('keys, names and slugs', () => {
  assert.equal(T.keyFrom('Due Date', []), 'due_date');
  assert.equal(T.keyFrom('Name', [{ key: 'name' }]), 'name_2');
  assert.equal(T.keyFrom('1st', []), 'f_1st');
  assert.ok(T.badName('a/b'));
  assert.ok(T.badName(' '));
  assert.equal(T.badName('Expenses'), null);
  assert.equal(T.slug('My Expenses 2026'), 'my-expenses-2026');
});

test('definition validation', () => {
  const { def } = mk();
  assert.deepEqual(T.validateDef(def), []);
  assert.ok(
    T.validateDef({
      fields: [
        { key: 'a', label: 'A', type: 'text' },
        { key: 'a', label: 'B', type: 'text' }
      ]
    })[0].includes('twice')
  );
  assert.ok(T.validateDef({ fields: [{ key: 'c', label: 'C', type: 'choice', options: [] }] })[0].includes('option'));
  assert.throws(() => T.addField(def, [], { label: 'Bad', type: 'nope' }));
});

test('coerce values', () => {
  assert.equal(T.coerce({ type: 'number' }, '$1,234.50').v, 1234.5);
  assert.ok(T.coerce({ type: 'number' }, 'abc').err);
  assert.equal(T.coerce({ type: 'percent' }, '25%').v, 0.25);
  assert.equal(T.coerce({ type: 'date' }, '2026-02-30').err, 'Not a valid date');
  assert.equal(T.coerce({ type: 'yesno' }, 'Yes').v, true);
  assert.equal(T.coerce({ type: 'choice', options: ['Travel'] }, 'travel').v, 'Travel');
  assert.ok(T.coerce({ type: 'choice', options: ['Travel'] }, 'x').err);
  assert.deepEqual(T.coerce({ type: 'multichoice', options: ['a', 'b'] }, 'a; b').v, ['a', 'b']);
  assert.equal(T.coerce({ type: 'rating', max: 5 }, '6').err, '1 to 5');
  assert.equal(T.coerce({ type: 'text' }, '  ').v, null);
  assert.equal(T.coerce({ type: 'url' }, 'example.com/a').v, 'https://example.com/a');
});

test('csv round trip', () => {
  const rows = [
    ['a', 'b'],
    ['x,y', 'say "hi"'],
    ['line\nbreak', '']
  ];
  assert.deepEqual(T.parseCSV(T.toCSV(rows)), rows);
  assert.deepEqual(T.parseCSV('\uFEFFa,b\r\n1,2\r\n'), [
    ['a', 'b'],
    ['1', '2']
  ]);
});

test('type detection', () => {
  const rows = [
    ['2026-01-01', '12.5', 'yes', 'hello'],
    ['2026-01-02', '3', 'no', 'world']
  ];
  const d = T.detect(['Date', 'Amount', 'Paid', 'Note'], rows);
  assert.deepEqual(
    d.map((x) => x.type),
    ['date', 'number', 'yesno', 'text']
  );
  assert.equal(T.detect(['P'], [['$1'], ['$2.50']])[0].type, 'currency');
  const many = Array.from({ length: 30 }, (_, i) => [i % 2 ? 'A' : 'B']);
  assert.equal(T.detect(['C'], many)[0].type, 'choice');
});

test('refs reach groups and repeating groups', () => {
  const { def, data } = mk();
  assert.equal(T.refsAt(def, data, []).length, 2);
  assert.equal(T.refsAt(def, data, ['vendor']).length, 2);
  assert.equal(T.refsAt(def, data, ['lines']).length, 2);
  const g = T.refsAt(def, data, ['vendor'])[1];
  g.ensure().city = 'X';
  assert.equal(data.rows[1].vendor.city, 'X');
  T.addEntry(T.refsAt(def, data, [])[1], T.findField(def.fields, ['lines']));
  assert.equal(T.refsAt(def, data, ['lines']).length, 3);
  T.refsAt(def, data, ['lines'])[0].remove();
  assert.equal(data.rows[0].lines.length, 1);
});

test('delete field removes its values; rename moves them', () => {
  const { def, data } = mk();
  assert.equal(T.countValues(def, data, ['category']), 2);
  assert.equal(T.removeField(def, data, ['category']), 2);
  assert.ok(!('category' in data.rows[0]));
  assert.ok(!T.findField(def.fields, ['category']));
  T.renameKey(def, data, ['vendor', 'city'], 'town');
  assert.equal(data.rows[0].vendor.town, 'Whitehorse');
  assert.throws(() => T.renameKey(def, data, ['vendor', 'town'], 'name'));
  assert.equal(T.removeField(def, data, ['lines', 'cost']), 2);
  assert.ok(!('cost' in data.rows[0].lines[0]));
});

test('change type reports what cannot convert', () => {
  const { def, data } = mk();
  const p = ['category'];
  assert.deepEqual(T.changeType(def, data, p, { type: 'number' }, false), { failed: 2, total: 2 });
  assert.equal(data.rows[0].category, 'Travel');
  T.changeType(def, data, ['amount'], { type: 'text' }, true);
  assert.equal(data.rows[0].amount, '182.5');
  assert.equal(T.findField(def.fields, ['amount']).type, 'text');
  assert.throws(() => T.changeType(def, data, ['vendor'], { type: 'text' }, true));
});

test('row checks', () => {
  const { def, data } = mk();
  T.findField(def.fields, ['date']).required = true;
  assert.deepEqual(T.checkRow(def, data.rows[0]), []);
  assert.ok(T.checkRow(def, { vendor: {}, lines: [] })[0].includes('Date is required'));
  assert.ok(T.checkRow(def, { date: '2026-10-20', category: 'Nope' })[0].includes('Category'));
});

test('unnested columns, tabs and export sheets', () => {
  const { def, data } = mk();
  const cols = T.flatColumns(def.fields);
  assert.deepEqual(
    cols.map((c) => c.label),
    ['Name', 'Date', 'Amount', 'Category', 'Vendor / Name', 'Vendor / City', 'Lines']
  );
  assert.equal(cols[cols.length - 1].repeat, true);
  const tabs = T.tabs(def);
  assert.deepEqual(
    tabs.map((t) => t.label),
    ['Expenses', 'Vendor', 'Lines']
  );
  assert.equal(tabs[0].fields.length, 4);
  const s = T.sheets(def, data);
  assert.equal(s.length, 2);
  assert.deepEqual(s[0].header, ['_id', 'Name', 'Date', 'Amount', 'Category', 'Vendor / Name', 'Vendor / City']);
  assert.deepEqual(s[1].header, ['_id (parent)', 'What', 'Cost']);
  assert.deepEqual(s[1].rows, [
    [1, 'Flight', 150],
    [1, 'Bag', 32.5]
  ]);
  assert.equal(T.xlsxSheets(def, data)[0].rows.length, 3);
});

test('manifest check and form order', () => {
  const { def } = mk();
  const man = T.newManifest('Expenses');
  assert.deepEqual(T.checkManifest(man, def, null, [], [man.definition, man.data]), []);
  assert.ok(T.checkManifest(man, def, null, [], [man.definition])[0].includes('Data file'));
  assert.ok(
    T.checkManifest(man, def, { order: ['gone'] }, [], [man.definition, man.data]).some((x) => x.includes('form'))
  );
  const o = T.formOrder(def, { order: ['amount', 'gone'] });
  assert.equal(o[0], 'amount');
  assert.equal(o.length, def.fields.length);
});

test('embed: refs, filters and exclusions', () => {
  const { def, data } = mk();
  assert.deepEqual(T.fieldByRef(def, 'vendor.city').path, ['vendor', 'city']);
  assert.deepEqual(T.fieldByRef(def, 'Vendor / City').path, ['vendor', 'city']);
  assert.deepEqual(T.fieldByRef(def, 'amount').path, ['amount']);
  assert.equal(T.fieldByRef(def, 'nope'), null);
  const ex = T.parseExclude(def, 'Amount, vendor, nope');
  assert.deepEqual(ex.bad, ['nope']);
  assert.ok(T.isExcluded(ex.set, ['vendor', 'city']));
  assert.ok(T.isExcluded(ex.set, ['amount']));
  assert.ok(!T.isExcluded(ex.set, ['date']));
  const f = (s) => data.rows.filter((r) => T.matchRow(r, T.parseFilter(def, s).clauses)).map((r) => r._id);
  assert.deepEqual(f('category = travel'), [1]);
  assert.deepEqual(f('amount >= 100'), [1]);
  assert.deepEqual(f('amount < 100; category != Travel'), [2]);
  assert.deepEqual(f('vendor.name ~ cafe'), [2]);
  assert.deepEqual(f('vendor.city = ""'), []);
  assert.deepEqual(f('date > 2026-10-21'), [2]);
  assert.equal(T.parseFilter(def, 'bogus = 1').errors.length, 1);
  assert.equal(T.parseFilter(def, 'vendor = 1').errors.length, 1);
});

test('display', () => {
  const { def, data } = mk();
  assert.equal(T.display(T.findField(def.fields, ['lines']), data.rows[0].lines), '2 entries');
  assert.equal(T.display(T.findField(def.fields, ['vendor']), data.rows[0].vendor), 'Air North \u00b7 Whitehorse');
  assert.equal(T.display({ type: 'yesno' }, true), 'Yes');
  assert.equal(T.display({ type: 'percent' }, 0.255), '25.5%');
});
