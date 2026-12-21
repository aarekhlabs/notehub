const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const createWhiteboards = require('../src/main/repos/whiteboards');

test('whiteboard operations use versioned workspace state and restore one exact snapshot', (t) => {
  const root = fs.mkdtempSync(path.join(__dirname, '.whiteboards-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let baseDir = path.join(root, 'workspace-a');
  let workspaceId = 'workspace-a';
  const config = {
    get baseDir() {
      return baseDir;
    },
    get workspaceId() {
      return workspaceId;
    },
    dir(name) {
      const dir = path.join(baseDir, name);
      fs.mkdirSync(dir, { recursive: true });
      return dir;
    }
  };
  const repo = createWhiteboards({ config });
  const initial = repo.readState(42);
  assert.equal(initial.json, null);

  const applied = repo.applyOperation(42, {
    type: 'add',
    elements: [{
      id: 'shape-1',
      type: 'rectangle',
      x: 10,
      y: 20,
      width: 100,
      height: 60,
      backgroundColor: 'transparent',
      strokeColor: '#1e1e1e'
    }],
    source: { kind: 'ai', id: 'approved-operation-1' }
  }, initial);

  assert.notEqual(applied.version, initial.version);
  assert.equal(JSON.parse(applied.json).elements[0].customData.notehubSource.id, 'approved-operation-1');
  assert.throws(() => repo.writeState(42, initial.json || '{}', initial), /changed elsewhere/);

  const restored = repo.restore(42, applied.undo);
  assert.equal(restored.json, null);
  assert.equal(fs.existsSync(repo.path(42)), false);

  assert.throws(() => repo.applyOperation(42, {
    type: 'replace',
    scene: { elements: [] }
  }, restored), /explicit confirmation/);

  const changedWorkspaceState = repo.readState(42);
  workspaceId = 'workspace-b';
  baseDir = path.join(root, 'workspace-b');
  assert.throws(() => repo.writeState(42, '{}', changedWorkspaceState), /workspace changed/);
});

test('image insertion and refresh persist portable bytes and restore the prior image snapshot', (t) => {
  const root = fs.mkdtempSync(path.join(__dirname, '.whiteboard-image-state-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const config = {
    baseDir: root,
    workspaceId: 'image-workspace',
    dir(name) {
      const dir = path.join(root, name);
      fs.mkdirSync(dir, { recursive: true });
      return dir;
    }
  };
  const repo = createWhiteboards({ config });
  const dataURL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/4L8AAAAASUVORK5CYII=';
  const original = repo.readState(42);
  const inserted = repo.applyOperation(42, {
    type: 'add',
    elements: [
      { id: 'image-1', type: 'image', x: 0, y: 0, width: 1, height: 1, fileId: 'file-1' }
    ],
    files: { 'file-1': { id: 'file-1', mimeType: 'image/png', dataURL } },
    source: { kind: 'image', resourceId: 'image-source-1', url: 'https://images.example.com/photo.png' }
  }, original);

  const replacement = repo.applyOperation(42, {
    type: 'replaceImage',
    id: 'image-1',
    fileId: 'file-2',
    file: { id: 'file-2', mimeType: 'image/png', dataURL },
    source: { kind: 'image', resourceId: 'image-source-1', url: 'https://images.example.com/photo.png' }
  }, inserted);
  const saved = JSON.parse(repo.read(42));
  assert.equal(saved.elements[0].fileId, 'file-2');
  assert.equal(saved.files['file-1'].dataURL, dataURL);
  assert.equal(saved.files['file-2'].dataURL, dataURL);
  assert.equal(saved.elements[0].customData.notehubSource.resourceId, 'image-source-1');

  repo.restore(42, replacement.undo);
  const undone = JSON.parse(repo.read(42));
  assert.equal(undone.elements[0].fileId, 'file-1');
  assert.equal(undone.files['file-1'].dataURL, dataURL);
});
