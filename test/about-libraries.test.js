const test = require('node:test');
const assert = require('node:assert');
const libraries = require('../contrib/libraries.json');

test('every library in Settings > About links to its source code', () => {
  for (const library of libraries) {
    assert.match(library.repository || '', /^https:\/\/[^/]+\/[^/]+\/[^/]+$/, library.id);
    assert.match(library.url || '', /^https:\/\//, library.id);
  }
});

test('library ids and names are unique, so the sorted list has no repeats', () => {
  assert.equal(new Set(libraries.map((l) => l.id)).size, libraries.length);
  assert.equal(new Set(libraries.map((l) => l.name.toLowerCase())).size, libraries.length);
});
