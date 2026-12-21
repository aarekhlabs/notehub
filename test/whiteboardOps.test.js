const test = require('node:test');
const assert = require('node:assert/strict');
const ops = require('../src/shared/whiteboardOps');

const rect = (id, x = 10) => ({
  id,
  type: 'rectangle',
  x,
  y: 20,
  width: 120,
  height: 80,
  angle: 0,
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  fillStyle: 'solid',
  strokeWidth: 2,
  roughness: 1,
  opacity: 100,
  version: 1,
  versionNonce: 1,
  isDeleted: false,
  groupIds: [],
  frameId: null,
  boundElements: null,
  updated: 1,
  link: null,
  locked: false
});

test('add creates a separate scene and persists source metadata on each element', () => {
  const scene = { type: 'excalidraw', elements: [], appState: {}, files: {} };
  const result = ops.apply(scene, {
    type: 'add',
    elements: [rect('added-1'), rect('added-2')],
    source: { kind: 'mermaid', id: 'diagram-42' }
  });

  assert.equal(scene.elements.length, 0);
  assert.equal(result.scene.elements.length, 2);
  assert.deepEqual(result.scene.elements[0].customData.notehubSource, { kind: 'mermaid', id: 'diagram-42' });
  assert.deepEqual(result.undo, scene);
});

test('update and remove preserve element identity and produce one undo snapshot', () => {
  const scene = { type: 'excalidraw', elements: [rect('shape-1')], appState: {}, files: {} };
  const updated = ops.apply(scene, { type: 'update', updates: [{ id: 'shape-1', patch: { x: 90, locked: true } }] });
  assert.equal(updated.scene.elements[0].x, 90);
  assert.equal(updated.scene.elements[0].version, 2);
  assert.equal(updated.scene.elements[0].locked, true);
  assert.equal(scene.elements[0].x, 10);
  assert.throws(
    () => ops.apply(scene, { type: 'update', updates: [{ id: 'shape-1', patch: { id: 'other' } }] }),
    /property cannot be changed/
  );

  const removed = ops.apply(updated.scene, { type: 'remove', ids: ['shape-1'] });
  assert.equal(removed.scene.elements[0].isDeleted, true);
  assert.equal(removed.undo.elements[0].isDeleted, false);
});

test('replacement requires explicit confirmation and returns the previous scene for undo', () => {
  const original = { type: 'excalidraw', elements: [rect('before')], appState: {}, files: {} };
  const replacement = { type: 'excalidraw', elements: [rect('after')], appState: {}, files: {} };
  assert.throws(() => ops.apply(original, { type: 'replace', scene: replacement }), /explicit confirmation/);

  const result = ops.apply(original, { type: 'replace', scene: replacement }, { confirmedReplacement: true });
  assert.equal(result.scene.elements[0].id, 'after');
  assert.equal(result.undo.elements[0].id, 'before');
});

test('images require bounded embedded raster data and matching file IDs', () => {
  const dataURL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/4L8AAAAASUVORK5CYII=';
  const file = { id: 'file-1', mimeType: 'image/png', dataURL };
  const image = {
    id: 'image-1',
    type: 'image',
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    fileId: 'file-1'
  };
  const result = ops.apply({ elements: [], files: {} }, {
    type: 'add',
    elements: [image],
    files: { 'file-1': file },
    source: { kind: 'image', resourceId: 'resource-1' }
  });
  assert.equal(result.scene.files['file-1'].dataURL, dataURL);
  assert.equal(result.scene.elements[0].customData.notehubSource.resourceId, 'resource-1');

  assert.throws(
    () => ops.apply({ elements: [], files: {} }, {
      type: 'add',
      elements: [image],
      files: { 'file-1': { ...file, dataURL: 'https://example.test/image.png' } }
    }),
    /embedded/
  );
  assert.throws(
    () => ops.apply({ elements: [], files: {} }, { type: 'add', elements: [image] }),
    /embedded image data/
  );
});

test('refreshing a source image replaces its bytes in one versioned operation', () => {
  const first =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/4L8AAAAASUVORK5CYII=';
  const second =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/4L8AAAAASUVORK5CYII=';
  const scene = {
    elements: [{ id: 'image-1', type: 'image', x: 0, y: 0, width: 10, height: 10, fileId: 'file-1' }],
    files: { 'file-1': { id: 'file-1', mimeType: 'image/png', dataURL: first } }
  };
  const result = ops.apply(scene, {
    type: 'replaceImage',
    id: 'image-1',
    fileId: 'file-2',
    file: { id: 'file-2', mimeType: 'image/png', dataURL: second },
    source: { kind: 'image', resourceId: 'resource-1', path: '/chosen/image.png' }
  });
  assert.equal(result.scene.elements[0].fileId, 'file-2');
  assert.equal(result.scene.files['file-1'].dataURL, first);
  assert.equal(result.scene.files['file-2'].dataURL, second);
  assert.equal(result.scene.elements[0].customData.notehubSource.resourceId, 'resource-1');
  assert.equal(result.undo.elements[0].fileId, 'file-1');
  assert.throws(() => ops.apply(result.scene, {
    type: 'replaceImage',
    id: 'image-1',
    fileId: 'file-2',
    file: { id: 'file-2', mimeType: 'image/png', dataURL: second }
  }), /already in use/);
});
