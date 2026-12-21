// Diagram file boundaries, persistence placement and optimistic source versions.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const createDiagramFiles = require('../src/main/services/diagramFiles');
const { skipWithoutSymlinks } = require('./symlinkSupport');

function setup(t, subfolders = {}) {
  const base = path.join(__dirname, '.diagram-files-' + crypto.randomUUID());
  fs.mkdirSync(base);
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const config = { baseDir: base, data: { subfolders }, dir() { throw new Error('Reads must not create folders'); } };
  const put = (relative, source = '') => {
    const file = path.join(config.baseDir, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, source);
    return file;
  };
  put(path.join(subfolders.items || 'items', '1.md'), '# Note');
  put(path.join(subfolders.wikis || 'wikis', 'Guide', 'Nested', 'Page.md'), '# Page');
  const items = { get: (id) => id === 1 ? { id, type: 'note', file_path: 'wrong/location.md' } : null };
  const service = createDiagramFiles({ config, items, wiki: {} });
  return { base, config, service, put, note: { itemId: 1 }, page: { wiki: 'Guide', path: 'Nested/Page' } };
}

test('sources use authoritative note/wiki folders and return reusable paths and sha256 versions', (t) => {
  const { service, note, page, base } = setup(t, { items: 'custom/notes', wikis: 'custom/wiki' });
  const created = service.create(note, 'graphs/network.dot', 'digraph { a -> b }');
  assert.deepEqual(created, {
    path: 'graphs/network.dot',
    source: 'digraph { a -> b }',
    version: crypto.createHash('sha256').update('digraph { a -> b }').digest('hex')
  });
  assert.equal(fs.readFileSync(path.join(base, 'custom/notes/graphs/network.dot'), 'utf8'), created.source);
  assert.deepEqual(service.read(note, created.path), created);
  service.create(page, 'assets/sequence.mmd', 'sequenceDiagram');
  assert.equal(fs.readFileSync(path.join(base, 'custom/wiki/Guide/Nested/assets/sequence.mmd'), 'utf8'),
    'sequenceDiagram');
});

test('create is exclusive and never overwrites a collision or creates unsupported sources', (t) => {
  const { service, note, base } = setup(t);
  service.create(note, 'new/folder/graph.gv', 'first');
  assert.throws(() => service.create(note, 'new/folder/graph.gv', 'second'), /already exists/);
  assert.equal(service.read(note, 'new/folder/graph.gv').source, 'first');
  assert.throws(() => service.create(note, 'unsafe/run.js', 'code'), /Unsupported/);
  assert.equal(fs.existsSync(path.join(base, 'items/unsafe')), false);
});

test('write requires the observed version and detects external edits, without leftover atomic files', (t) => {
  const { service, note, put, base } = setup(t);
  const first = service.create(note, 'graph.puml', '@startuml');
  const second = service.write(note, first.path, '@startuml\nA -> B\n@enduml', first.version);
  assert.notEqual(first.version, second.version);
  assert.deepEqual(service.read(note, first.path), second);
  assert.throws(() => service.write(note, first.path, 'stale', first.version), /conflict/);
  assert.throws(() => service.write(note, first.path, 'missing version'), /version/);
  put('items/graph.puml', 'external edit');
  assert.throws(() => service.write(note, first.path, 'overwrite', second.version), /conflict/);
  assert.equal(service.read(note, first.path).source, 'external edit');
  assert.equal(fs.readdirSync(path.join(base, 'items')).some((name) => name.endsWith('.tmp')), false);
});

test('write rechecks external edits before atomic replacement and cleans up a failed save', (t) => {
  const { service, note, base } = setup(t);
  const created = service.create(note, 'graph.dot', 'original');
  const originalSync = fs.fsyncSync;
  try {
    fs.fsyncSync = (descriptor) => {
      originalSync(descriptor);
      fs.writeFileSync(path.join(base, 'items/graph.dot'), 'edited during save');
    };
    assert.throws(() => service.write(note, created.path, 'new source', created.version), /conflict/);
  } finally {
    fs.fsyncSync = originalSync;
  }
  assert.equal(service.read(note, created.path).source, 'edited during save');
  assert.equal(fs.readdirSync(path.join(base, 'items')).some((name) => name.endsWith('.tmp')), false);
  fs.unlinkSync(path.join(base, 'items/graph.dot'));
  assert.throws(() => service.write(note, created.path, 'new source', created.version), /not found/);
});

test('relative parent paths can reach nested workspace data, but traversal and absolute/remote paths cannot escape', (t) => {
  const { service, note, put } = setup(t);
  put('datasets/nested/chart.csv', 'x,y\n1,2\n');
  assert.equal(service.data(note, '../datasets/nested/chart.csv'), 'x,y\n1,2\n');
  service.create(note, '../diagrams/shared.nomnoml', '[A]->[B]');
  assert.equal(service.read(note, '../diagrams/shared.nomnoml').source, '[A]->[B]');
  for (const unsafe of ['../../escape.dot', '/outside.dot', 'C:\\outside.dot', '//host/file.dot',
    'https://host/file.dot', '..\\escape.dot', 'file\u0000.dot']) {
    assert.throws(() => service.create(note, unsafe, ''), /workspace|relative/);
  }
  assert.throws(() => service.data(note, '../../outside.json'), /workspace/);
});

test('escaping and dangling symlinks are blocked; internal aliases remain safe', { skip: skipWithoutSymlinks }, (t) => {
  const { service, note, base, put } = setup(t);
  const outside = path.join(base, 'outside-workspace');
  fs.mkdirSync(outside);
  // Switch to a nested workspace so the external fixture still stays in this test-owned folder.
  const workspace = path.join(base, 'workspace');
  fs.mkdirSync(workspace);
  const config = { baseDir: workspace, data: { subfolders: {} } };
  fs.mkdirSync(path.join(workspace, 'items'));
  fs.writeFileSync(path.join(workspace, 'items/1.md'), '# Note');
  const isolated = createDiagramFiles({ config, items: { get: () => ({ id: 1 }) }, wiki: {} });
  fs.writeFileSync(path.join(outside, 'file.dot'), 'secret');
  fs.symlinkSync(outside, path.join(workspace, 'items/escape'), 'dir');
  fs.symlinkSync(path.join(outside, 'file.dot'), path.join(workspace, 'items/file.dot'));
  fs.symlinkSync(path.join(outside, 'missing'), path.join(workspace, 'items/dangling'), 'dir');
  assert.throws(() => isolated.read(note, 'file.dot'), /Symbolic link/);
  assert.throws(() => isolated.create(note, 'escape/new.dot', ''), /Symbolic link/);
  assert.throws(() => isolated.create(note, 'dangling/new.dot', ''), /symbolic link/);
  put('diagrams/inside.dot', 'inside');
  fs.symlinkSync(path.join(base, 'diagrams'), path.join(base, 'items/alias'), 'dir');
  const before = service.read(note, 'alias/inside.dot');
  service.write(note, before.path, 'changed', before.version);
  assert.equal(fs.readFileSync(path.join(base, 'diagrams/inside.dot'), 'utf8'), 'changed');
});

test('default/configured vault paths and symlink aliases are blocked for every operation', { skip: skipWithoutSymlinks }, (t) => {
  const { service, note, put, base } = setup(t, { vault: 'secrets/private' });
  put('secrets/private/private.json', '{}');
  put('vault/default.json', '{}');
  fs.symlinkSync(path.join(base, 'secrets/private'), path.join(base, 'items/alias'), 'dir');
  for (const file of ['../secrets/private/private.json', '../vault/default.json', 'alias/private.json']) {
    assert.throws(() => service.read(note, file), /Vault/);
    assert.throws(() => service.data(note, file), /Vault/);
    assert.throws(() => service.create(note, file, '{}'), /Vault/);
    assert.throws(() => service.write(note, file, '{}', '0'.repeat(64)), /Vault/);
  }
  assert.throws(() => service.create(note, '../secrets/private/new/nested.dot', ''), /Vault/);
  assert.equal(fs.existsSync(path.join(base, 'secrets/private/new')), false);
});

test('wiki data stays page-relative and a vault alias cannot become a page context', { skip: skipWithoutSymlinks }, (t) => {
  const { service, page, note, base, put } = setup(t);
  put('wikis/Guide/Nested/data/chart.tsv', 'a\tb\n1\t2');
  assert.equal(service.data(page, 'data/chart.tsv'), 'a\tb\n1\t2');
  put('vault/Page.md', '# Private page');
  fs.symlinkSync(path.join(base, 'vault'), path.join(base, 'wikis/Private'), 'dir');
  assert.throws(() => service.create({ wiki: 'Private', path: 'Page' }, 'private.dot', ''), /Vault/);
  fs.unlinkSync(path.join(base, 'items/1.md'));
  fs.symlinkSync(path.join(base, 'vault/Page.md'), path.join(base, 'items/1.md'));
  assert.throws(() => service.read(note, 'a.dot'), /Vault/);
});

test('source methods protect administrative names and managed folders without blocking raw data reads', (t) => {
  const { service, note, base, put } = setup(t, { data: 'managed/index', tables: 'managed/grids' });
  const reserved = [
    'config.json', 'workspace.json', 'app.json', 'wikis/Guide/.order.json',
    'data/tags.json', 'tables/table.json', 'backups/snapshot.json',
    'managed/index/tags.json', 'managed/grids/table.json'
  ];
  const version = crypto.createHash('sha256').update('original').digest('hex');
  for (const relative of reserved) {
    const file = put(relative, 'original');
    const sourcePath = '../' + relative;
    assert.throws(() => service.read(note, sourcePath), /metadata/);
    assert.throws(() => service.create(note, sourcePath, 'replacement'), /metadata/);
    assert.throws(() => service.write(note, sourcePath, 'replacement', version), /metadata/);
    assert.equal(fs.readFileSync(file, 'utf8'), 'original');
    assert.equal(service.data(note, sourcePath), 'original');
  }
  assert.throws(() => service.create(note, '../data/new/nested.json', '{}'), /metadata/);
  assert.equal(fs.existsSync(path.join(base, 'data/new')), false);
  for (const relative of ['items/diagram.json', 'docs/chart.json', 'datasets/chart.json', 'diagrams/chart.json']) {
    const created = service.create(note, '../' + relative, 'original');
    service.write(note, created.path, 'updated', created.version);
    assert.equal(service.read(note, created.path).source, 'updated');
  }
});

test('source metadata protection follows aliases for files, folders and absent descendants', { skip: skipWithoutSymlinks }, (t) => {
  const { service, note, base, put } = setup(t);
  put('data/tags.json', 'metadata');
  put('config.json', 'metadata');
  fs.symlinkSync(path.join(base, 'data'), path.join(base, 'items/alias'), 'dir');
  fs.symlinkSync(path.join(base, 'config.json'), path.join(base, 'items/diagram.json'));
  const version = crypto.createHash('sha256').update('metadata').digest('hex');
  for (const sourcePath of ['alias/tags.json', 'diagram.json']) {
    assert.throws(() => service.read(note, sourcePath), /metadata/);
    assert.throws(() => service.write(note, sourcePath, 'replacement', version), /metadata/);
    assert.equal(service.data(note, sourcePath), 'metadata');
  }
  assert.throws(() => service.create(note, 'alias/new/nested.json', '{}'), /metadata/);
  assert.equal(fs.existsSync(path.join(base, 'data/new')), false);
});

test('source input and existing files are bounded by UTF-8 bytes; data has an independent 5 MB limit', (t) => {
  const { service, note, put } = setup(t);
  const limit = 2 * 1024 * 1024;
  const exact = 'a'.repeat(limit);
  const created = service.create(note, 'large.bob', exact);
  assert.equal(service.read(note, created.path).source.length, limit);
  assert.throws(() => service.create(note, 'oversize.bob', exact + 'a'), /2 MB/);
  assert.throws(() => service.write(note, created.path, 'é'.repeat(limit), created.version), /2 MB/);
  assert.throws(() => service.create(note, 'invalid.bob', {}), /must be text/);
  put('items/oversize.bob', exact + 'a');
  assert.throws(() => service.read(note, 'oversize.bob'), /2 MB/);
  put('items/data.json', ' '.repeat(5 * 1024 * 1024));
  assert.equal(service.data(note, 'data.json').length, 5 * 1024 * 1024);
  assert.throws(() => service.read(note, 'data.json'), /2 MB/);
  put('items/too-large.csv', ' '.repeat(5 * 1024 * 1024 + 1));
  assert.throws(() => service.data(note, 'too-large.csv'), /5 MB/);
});

test('data is raw text, source extensions are allowlisted and reads never create files/folders', (t) => {
  const { service, note, put, base } = setup(t);
  for (const extension of ['dot', 'gv', 'json', 'nomnoml', 'bob', 'txt', 'edn', 'puml', 'plantuml', 'mmd', 'mermaid']) {
    service.create(note, 'source.' + extension, 'raw text');
    assert.equal(service.read(note, 'source.' + extension).source, 'raw text');
  }
  for (const extension of ['csv', 'tsv', 'json']) {
    put('items/raw.' + extension, 'not parsed or rewritten');
    assert.equal(service.data(note, 'raw.' + extension), 'not parsed or rewritten');
  }
  for (const extension of ['md', 'js', 'html', 'svg', 'exe', 'csv', 'tsv']) {
    assert.throws(() => service.read(note, 'unsafe.' + extension), /Unsupported/);
  }
  assert.throws(() => service.data(note, 'source.dot'), /Unsupported/);
  const before = fs.readdirSync(path.join(base, 'items'));
  assert.throws(() => service.read(note, 'missing/folder/file.dot'), /not found/);
  assert.throws(() => service.data(note, 'missing/folder/file.csv'), /not found/);
  assert.deepEqual(fs.readdirSync(path.join(base, 'items')), before);
  fs.mkdirSync(path.join(base, 'items/directory.dot'));
  assert.throws(() => service.read(note, 'directory.dot'), /regular file/);
});

test('context validation rejects missing notes/pages and mixed or unsafe wiki identifiers', (t) => {
  const { service, note, page } = setup(t);
  assert.throws(() => service.read({ itemId: 2 }, 'a.dot'), /Note not found/);
  assert.throws(() => service.read({ itemId: '../1' }, 'a.dot'), /Invalid/);
  assert.throws(() => service.read({ ...note, ...page }, 'a.dot'), /either/);
  assert.throws(() => service.read({}, 'a.dot'), /either/);
  assert.throws(() => service.read({ wiki: 'Guide', path: '../Page' }, 'a.dot'), /Invalid wiki/);
  assert.throws(() => service.read({ wiki: 'Guide', path: 'Absent' }, 'a.dot'), /not found/);
});

test('a retained service follows workspace/subfolder switches and refuses external configured folders', (t) => {
  const { service, note, config, put, base } = setup(t);
  service.create(note, 'graph.dot', 'first workspace');
  config.baseDir = path.join(base, 'second');
  config.data.subfolders.items = 'notes';
  put('notes/1.md', '# Second note');
  assert.throws(() => service.read(note, 'graph.dot'), /not found/);
  service.create(note, 'graph.dot', 'second workspace');
  assert.equal(service.read(note, 'graph.dot').source, 'second workspace');
  config.data.subfolders.items = path.join(base, 'items');
  assert.throws(() => service.read(note, 'graph.dot'), /workspace/);
});
