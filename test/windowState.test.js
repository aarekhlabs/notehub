const assert = require('node:assert');
const test = require('node:test');
const { getRestoreBounds, isValidBounds } = require('../src/main/windowState');

test('Window State Management', async (t) => {
  await t.test('validates bounds correctly', () => {
    assert.strictEqual(isValidBounds({ x: 0, y: 0, width: 100, height: 100 }), true);
    assert.strictEqual(isValidBounds({ x: 0, y: 0, width: 50, height: 100 }), false); // width too small
    assert.strictEqual(isValidBounds({ x: 0, y: 0, width: 100, height: 50 }), false); // height too small
    assert.strictEqual(isValidBounds(null), false);
    assert.strictEqual(isValidBounds({}), false);
    assert.strictEqual(isValidBounds({ x: 'a', y: 0, width: 100, height: 100 }), false);
  });

  await t.test('handles invalid bounds gracefully', () => {
    const restored = getRestoreBounds(null, null);
    assert.strictEqual(restored, null);

    const restored2 = getRestoreBounds({ x: 0, y: 0, width: 50, height: 50 }, null);
    assert.strictEqual(restored2, null);
  });
});
