const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const createLibraries = require('../src/main/repos/libraries');
const { skipWithoutSymlinks } = require('./symlinkSupport');

const rect = (id, x = 10, strokeColor = '#1e1e1e') => ({
  id,
  type: 'rectangle',
  x,
  y: 20,
  width: 100,
  height: 60,
  backgroundColor: 'transparent',
  strokeColor,
  isDeleted: false
});
const libraryFile = (name, id, strokeColor) =>
  JSON.stringify({
    type: 'excalidrawlib',
    version: 2,
    source: 'test',
    libraryItems: [{ id, status: 'published', created: 1, name, elements: [rect(id + '-shape', 10, strokeColor)] }]
  });

test('local library catalogs import, persist, rename, toggle, export and remove under the configured root', (t) => {
  const testRoot = fs.mkdtempSync(path.join(__dirname, '.libraries-'));
  t.after(() => fs.rmSync(testRoot, { recursive: true, force: true }));
  const rootDir = path.join(testRoot, 'custom-notehub-root');
  const importPath = path.join(testRoot, 'Shapes.excalidrawlib');
  fs.mkdirSync(rootDir, { recursive: true });
  fs.writeFileSync(importPath, libraryFile('Box', 'library-item-1', '#abc'));
  const repo = createLibraries({ config: { rootDir } });

  const imported = repo.importFile(importPath);
  const catalog = imported.catalogs[0];
  assert.equal(catalog.name, 'Shapes');
  assert.equal(catalog.enabled, true);
  assert.equal(catalog.libraryItems[0].elements[0].id, 'library-item-1-shape');
  assert.equal(catalog.libraryItems[0].elements[0].strokeColor, '#abc');

  const renamed = repo.rename(catalog.id, 'Reusable shapes', imported.version);
  assert.equal(renamed.catalogs[0].name, 'Reusable shapes');
  const disabled = repo.setEnabled(catalog.id, false, renamed.version);
  assert.equal(disabled.catalogs[0].enabled, false);
  const disabledExport = path.join(testRoot, 'disabled-library.excalidrawlib');
  repo.exportTo(catalog.id, disabledExport);
  assert.equal(JSON.parse(fs.readFileSync(disabledExport, 'utf8')).libraryItems.length, 1);

  const enabled = repo.setEnabled(catalog.id, true, disabled.version);
  const saved = repo.save({
    updates: [
      {
        id: catalog.id,
        libraryItems: [
          { ...catalog.libraryItems[0], name: 'Updated box', elements: [rect('library-item-1-shape', 35)] }
        ]
      }
    ],
    expectedVersion: enabled.version
  });
  assert.equal(saved.catalogs[0].libraryItems[0].name, 'Updated box');
  assert.equal(saved.catalogs[0].libraryItems[0].elements[0].x, 35);
  assert.throws(
    () => repo.rename(catalog.id, 'Stale update', enabled.version),
    /changed elsewhere/
  );

  const exportPath = path.join(testRoot, 'exported-library.excalidrawlib');
  assert.equal(repo.exportTo(catalog.id, exportPath).path, exportPath);
  assert.equal(JSON.parse(fs.readFileSync(exportPath, 'utf8')).type, 'excalidrawlib');

  const removed = repo.remove(catalog.id, saved.version);
  assert.deepEqual(removed.catalogs, []);
  assert.equal(fs.existsSync(path.join(rootDir, 'libraries', 'excalidraw', catalog.id + '.excalidrawlib')), false);
  assert.ok(fs.existsSync(path.join(rootDir, 'libraries', 'excalidraw', 'manifest.json')));
});

test('adding native library items creates an enabled default catalog', (t) => {
  const testRoot = fs.mkdtempSync(path.join(__dirname, '.libraries-'));
  t.after(() => fs.rmSync(testRoot, { recursive: true, force: true }));
  const rootDir = path.join(testRoot, 'root');
  const repo = createLibraries({ config: { rootDir } });
  const initial = repo.read();
  assert.ok(fs.existsSync(path.join(rootDir, 'libraries', 'excalidraw', 'manifest.json')));
  const saved = repo.save({
    newLibraryItems: [{ id: 'item-1', elements: [rect('shape-1')] }],
    expectedVersion: initial.version
  });
  assert.equal(saved.catalogs.length, 1);
  assert.equal(saved.catalogs[0].name, 'My library');
  assert.equal(saved.catalogs[0].enabled, true);
});

test('local library repository rejects unsafe imports, names and symlinked storage', { skip: skipWithoutSymlinks }, (t) => {
  const testRoot = fs.mkdtempSync(path.join(__dirname, '.libraries-'));
  t.after(() => fs.rmSync(testRoot, { recursive: true, force: true }));
  const rootDir = path.join(testRoot, 'root');
  fs.mkdirSync(rootDir, { recursive: true });
  const repo = createLibraries({ config: { rootDir } });
  const invalidPath = path.join(testRoot, 'not-a-library.json');
  fs.writeFileSync(invalidPath, '{}');
  assert.throws(() => repo.importFile(invalidPath), /\.excalidrawlib/);

  const importedPath = path.join(testRoot, 'Shapes.excalidrawlib');
  fs.writeFileSync(importedPath, libraryFile('Box', 'library-item-1'));
  const imported = repo.importFile(importedPath);
  assert.throws(() => repo.rename(imported.catalogs[0].id, '   ', imported.version), /1 to 80 characters/);

  const linkedRoot = path.join(testRoot, 'linked-root');
  fs.mkdirSync(linkedRoot);
  const outside = path.join(testRoot, 'outside');
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(linkedRoot, 'libraries'));
  const linkedRepo = createLibraries({ config: { rootDir: linkedRoot } });
  assert.throws(() => linkedRepo.read(), /symbolic link/);
});
