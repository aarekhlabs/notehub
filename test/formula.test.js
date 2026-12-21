const test = require('node:test');
const assert = require('node:assert');
const F = require('../src/shared/formula');

const fields = { amount: 'amount', budget: 'budget', name: 'name', date: 'date', 'lines / qty': 'lines.qty' };
const resolve = (n) => fields[n.toLowerCase()] || null;
const run = (text, row) => {
  const c = F.compile(text, resolve);
  assert.ok(!c.error, c.error);
  return F.evaluate(c.tree, (ref) => row[ref]);
};

test('arithmetic, precedence and empty values', () => {
  assert.equal(run('1 + 2 * 3', {}), 7);
  assert.equal(run('(1 + 2) * 3', {}), 9);
  assert.equal(run('-[amount] + 10', { amount: 4 }), 6);
  assert.equal(run('[amount] / 0', { amount: 4 }), null);
  assert.equal(run('[amount] + 1', {}), null);
  assert.equal(run('IFNULL([amount], 0) + 1', {}), 1);
  assert.equal(run('10 % 4', {}), 2);
});

test('text, logic and comparisons', () => {
  assert.equal(run('CONCAT(UPPER([name]), "-", LEN([name]))', { name: 'ann' }), 'ANN-3');
  assert.equal(run('[name] & "!"', { name: 'Bo' }), 'Bo!');
  assert.equal(run('IF([amount] > 100 AND NOT [amount] = 150, "big", "small")', { amount: 200 }), 'big');
  assert.equal(run('IFS([amount] >= 90, "A", [amount] >= 75, "B", "C")', { amount: 80 }), 'B');
  assert.equal(run('CONTAINS([name], "AN")', { name: 'Hannah' }), true);
  assert.equal(run('[name] = "ann"', { name: 'Ann' }), true);
  assert.equal(run('LEFT([name], 2) & RIGHT([name], 1)', { name: 'Hello' }), 'Heo');
  assert.equal(run('ROUND(2.345, 2)', {}), 2.35);
  assert.equal(run('GREATEST(1, [amount], 3)', { amount: 7 }), 7);
});

test('dates', () => {
  assert.equal(run('YEAR([date])', { date: '2026-10-09' }), 2026);
  assert.equal(run('MONTH([date])', { date: '2026-10-09' }), 10);
  assert.equal(run('DATEDIFF([date], "2026-10-01")', { date: '2026-10-09' }), 8);
  assert.equal(run('DATEADD([date], 30)', { date: '2026-10-09' }), '2026-11-08');
  assert.equal(run('WEEKDAY([date])', { date: '2026-10-05' }), 1);
});

test('fields by label path', () => {
  assert.equal(run('[Lines / Qty] * 2', { 'lines.qty': 3 }), 6);
});

test('aggregates over a group of rows', () => {
  const c = F.compile('SUM([amount]) / SUM([budget])', resolve);
  assert.ok(c.aggregate);
  const rows = [{ amount: 50, budget: 100 }, { amount: 30, budget: 60 }];
  assert.equal(F.evaluate(c.tree, null, rows, (r, ref) => r[ref]), 0.5);
  const n = F.compile('COUNT() + COUNT_DISTINCT([name]) + MEDIAN([amount])', resolve);
  assert.equal(F.evaluate(n.tree, null, [{ name: 'a', amount: 1 }, { name: 'a', amount: 3 }, { name: 'b', amount: 10 }], (r, ref) => r[ref]), 3 + 2 + 3);
});

test('errors say what is wrong', () => {
  assert.match(F.compile('[Nope] + 1', resolve).error, /no field \[Nope\]/);
  assert.match(F.compile('SUM([amount]) + [budget]', resolve).error, /needs SUM/);
  assert.match(F.compile('SUM(SUM([amount]))', resolve).error, /inside another/);
  assert.match(F.compile('amount + 1', resolve).error, /brackets/);
  assert.match(F.compile('FOO(1)', resolve).error, /Unknown function/);
  assert.match(F.compile('1 +', resolve).error, /ends too early/);
  assert.match(F.compile('"open', resolve).error, /closing quote/);
  assert.match(F.compile('', resolve).error, /empty/);
  assert.match(F.compile('IF(1, 2)', resolve).error, /number of values/);
});

test('kind of result', () => {
  assert.equal(F.kindOf([1, null, 2]), 'number');
  assert.equal(F.kindOf([true, false]), 'yesno');
  assert.equal(F.kindOf(['2026-01-01']), 'date');
  assert.equal(F.kindOf(['a', 1]), 'text');
});
