const test = require('node:test');
const assert = require('node:assert/strict');
const library = require('../src/shared/excalidrawLibrary');

const rect = (id) => ({
  id,
  type: 'rectangle',
  x: 10,
  y: 20,
  width: 100,
  height: 60,
  backgroundColor: 'transparent',
  strokeColor: '#1e1e1e',
  isDeleted: false
});

test('Excalidraw library files round-trip v2 items with stable IDs and element data', () => {
  const items = [{ id: 'item-1', status: 'published', created: 10, name: 'Box', elements: [rect('shape-1')] }];
  const parsed = library.parse(library.serialize(items));
  assert.deepEqual(parsed.items, items);
  assert.equal(parsed.version, 2);
});

test('legacy element-array library items normalize to stable v2 records', () => {
  const legacy = { type: 'excalidrawlib', version: 1, library: [[rect('shape-1')]] };
  const first = library.parse(JSON.stringify(legacy));
  const second = library.parse(JSON.stringify(legacy));
  assert.equal(first.items[0].id, second.items[0].id);
  assert.equal(first.items[0].elements[0].id, 'shape-1');
});

test('library elements accept standard short and alpha hex colors', () => {
  for (const strokeColor of ['#abc', '#abcd', '#aabbcc', '#aabbccdd']) {
    const parsed = library.parse(
      JSON.stringify({
        type: 'excalidrawlib',
        version: 2,
        libraryItems: [{ id: 'item-' + strokeColor.length, elements: [{ ...rect('shape'), strokeColor }] }]
      })
    );
    assert.equal(parsed.items[0].elements[0].strokeColor, strokeColor);
  }
  assert.throws(() => library.serialize([{ id: 'unsafe', elements: [{ ...rect('shape'), strokeColor: 'url(javascript:1)' }] }]), /strokeColor is invalid/);
});

test('library elements preserve native color names, local paints, draw elements and pressure points', () => {
  const draw = {
    ...rect('draw-shape'),
    type: 'draw',
    strokeColor: '#000',
    backgroundColor: 'url(#b)',
    points: [[0, 0, 0.5], [10, 20, 1]]
  };
  const parsed = library.parse(
    JSON.stringify({
      type: 'excalidrawlib',
      version: 2,
      libraryItems: [{ id: 'item', elements: [draw, { ...rect('named-color'), strokeColor: 'turquoise' }] }]
    })
  );
  assert.equal(parsed.items[0].elements[0].type, 'draw');
  assert.equal(parsed.items[0].elements[0].backgroundColor, 'url(#b)');
  assert.deepEqual(parsed.items[0].elements[0].points[0], [0, 0, 0.5]);
  assert.equal(parsed.items[0].elements[1].strokeColor, 'turquoise');
});

test('library parser rejects unsafe, oversized and unsupported element data', () => {
  assert.throws(() => library.parse('[]'), /not an Excalidraw library/);
  assert.throws(() => library.serialize([{ id: 'empty', elements: [] }]), /1 to 1,000 elements/);
  const image = library.parse(
    JSON.stringify({
      type: 'excalidrawlib',
      version: 2,
      libraryItems: [{ id: 'image', elements: [{ ...rect('image'), type: 'image', fileId: 'library-image' }] }]
    })
  );
  assert.equal(image.items[0].elements[0].type, 'image');
  assert.throws(
    () => library.serialize([{ id: 'unsafe-link', elements: [{ ...rect('link'), link: 'javascript:alert(1)' }] }]),
    /link protocol is not allowed/
  );
  assert.throws(
    () => library.serialize([{ id: 'bad', elements: [{ ...rect('bad'), x: Infinity }] }]),
    /x is out of range/
  );
});
