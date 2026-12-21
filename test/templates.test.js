const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Config } = require('../src/main/config');
const { openDb } = require('../src/main/db');
const { Vault } = require('../src/main/services/vault');
const createRepos = require('../src/main/repos');
const templates = require('../src/main/services/templates');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nh-templates-'));
const writeJson = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
};
const manifest = (id, name, description = '') => ({ format: 1, id, name, description, lists: [], items: [] });

test('template packages are seeded and listed from nested package manifests', () => {
  const root = temp(),
    bundled = temp();
  writeJson(path.join(bundled, 'workspaces', 'research', 'research.json'), manifest('research', 'Research starter'));
  fs.mkdirSync(path.join(bundled, 'workspaces', 'research', 'datasets'), { recursive: true });
  fs.writeFileSync(path.join(bundled, 'workspaces', 'research', 'datasets', 'papers.json'), '[{"title":"A paper"}]');

  templates.seed(root, bundled);

  assert.deepStrictEqual(
    templates.list(root).map((x) => x.file),
    ['research/research.json']
  );
  assert.strictEqual(templates.read(root, 'research/research.json').name, 'Research starter');
  assert.strictEqual(templates.directory(root, 'research/research.json'), path.join(root, 'templates', 'workspaces', 'research'));
  assert.strictEqual(
    fs.readFileSync(path.join(root, 'templates', 'workspaces', 'research', 'datasets', 'papers.json'), 'utf8'),
    '[{"title":"A paper"}]'
  );
});

test('template seeding adds bundled assets without overwriting user edits', () => {
  const root = temp(),
    bundled = temp();
  writeJson(path.join(root, 'templates', 'workspaces', 'starter', 'starter.json'), manifest('starter', 'Starter', 'User edit'));
  writeJson(path.join(bundled, 'workspaces', 'starter', 'starter.json'), manifest('starter', 'Starter', 'Bundled copy'));
  fs.mkdirSync(path.join(bundled, 'workspaces', 'starter', 'documents'), { recursive: true });
  fs.writeFileSync(path.join(bundled, 'workspaces', 'starter', 'documents', 'guide.md'), 'Guide');

  templates.seed(root, bundled);

  assert.deepStrictEqual(
    templates.list(root).map((x) => x.file),
    ['starter/starter.json']
  );
  assert.strictEqual(templates.read(root, 'starter/starter.json').description, 'User edit');
  assert.strictEqual(
    fs.readFileSync(path.join(root, 'templates', 'workspaces', 'starter', 'documents', 'guide.md'), 'utf8'),
    'Guide'
  );
});

test('a newer revision refreshes its built-in package and bundled assets', () => {
  const root = temp(),
    bundled = temp();
  writeJson(path.join(root, 'templates', 'workspaces', 'starter', 'starter.json'), {
    ...manifest('starter', 'Starter', 'Old'),
    revision: 1
  });
  fs.mkdirSync(path.join(root, 'templates', 'workspaces', 'starter', 'datasets'), { recursive: true });
  fs.writeFileSync(path.join(root, 'templates', 'workspaces', 'starter', 'datasets', 'rows.json'), '["old"]');
  writeJson(path.join(bundled, 'workspaces', 'starter', 'starter.json'), {
    ...manifest('starter', 'Starter', 'Expanded'),
    revision: 2
  });
  writeJson(path.join(bundled, 'workspaces', 'starter', 'datasets', 'rows.json'), ['new', 'records']);

  templates.seed(root, bundled);

  assert.strictEqual(templates.read(root, 'starter/starter.json').description, 'Expanded');
  assert.deepStrictEqual(
    JSON.parse(fs.readFileSync(path.join(root, 'templates', 'workspaces', 'starter', 'datasets', 'rows.json'), 'utf8')),
    ['new', 'records']
  );
});

test('template manifest paths cannot escape the template root', () => {
  const root = temp();
  assert.throws(() => templates.read(root, '../outside.json'), /Invalid template file/);
});

test('installing a template folder copies its manifest and package assets', () => {
  const dir = temp(),
    root = path.join(dir, 'app-data'),
    source = path.join(dir, 'portable-demo');
  writeJson(path.join(source, 'portable-demo.json'), manifest('portable-demo', 'Portable demo'));
  fs.mkdirSync(path.join(source, 'datasets'), { recursive: true });
  fs.writeFileSync(path.join(source, 'datasets', 'rows.json'), '[{"name":"One"}]');

  assert.deepStrictEqual(templates.installFolder(root, source), { name: 'Portable demo' });
  assert.deepStrictEqual(
    templates.list(root).map((x) => x.file),
    ['portable-demo/portable-demo.json']
  );
  assert.strictEqual(
    fs.readFileSync(path.join(root, 'templates', 'workspaces', 'portable-demo', 'datasets', 'rows.json'), 'utf8'),
    '[{"name":"One"}]'
  );
  assert.throws(
    () => templates.installFolder(root, path.join(dir, 'missing-manifest')),
    /This folder is not a Note Hub template/
  );
});

test('a list may be called General, a folder may not, and names stay unique in any case', (t) => {
  const dir = temp(),
    userData = path.join(dir, 'user-data'),
    root = path.join(dir, 'root');
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  const config = new Config({ userDataDir: userData }),
    db = openDb(config.dbFile());
  const repos = createRepos({
    db,
    config,
    vault: new Vault(
      () => config.dir('vault'),
      () => 10
    )
  });
  t.after(() => {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  assert.strictEqual(repos.tree.create({ name: 'General', kind: 'list' }).name, 'General');
  assert.throws(() => repos.tree.create({ name: 'general', kind: 'list' }), /already exists/);
  assert.throws(() => repos.tree.create({ name: ' general ', kind: 'folder' }), /folder cannot be called General/);
  const folder = repos.tree.create({ name: 'Projects', kind: 'folder' }),
    sub = repos.tree.create({ name: 'Archive', kind: 'folder', parentId: folder.id });
  assert.throws(() => repos.tree.update(sub.id, { name: 'GENERAL' }), /folder cannot be called General/);
  const list = repos.tree.create({ name: 'Notes', kind: 'list' });
  assert.throws(() => repos.tree.update(list.id, { name: 'GENERAL' }), /already exists/);
  assert.strictEqual(repos.tree.create({ name: 'General', kind: 'list', parentId: folder.id }).name, 'General');
});

test('built-in template packages include their expanded datasets and referenced assets', () => {
  const root = path.join(__dirname, '..', 'templates', 'workspaces');
  const expectedRows = {
    'freelance-consultant': { Clients: 12, Invoices: 72 },
    'graduate-research': { 'Reading list': 64 },
    'household-budget': { Expenses: 96, 'Monthly budget': 72 },
    'product-launch': { 'QA test runs': 80 },
    'team-operations': { 'Support tickets': 100 },
    'trip-planning': { 'Packing and budget': 60 }
  };
  const documentTypes = new Set();

  for (const [id, tableCounts] of Object.entries(expectedRows)) {
    const dir = path.join(root, id),
      file = path.join(dir, id + '.json');
    const template = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.strictEqual(template.format, 1);
    assert.strictEqual(template.id, id);

    for (const table of template.tables || []) {
      const rows = JSON.parse(fs.readFileSync(path.join(dir, table.rowsFile), 'utf8'));
      assert.strictEqual(rows.length, tableCounts[table.name], id + ': ' + table.name);
      delete tableCounts[table.name];
    }

    assert.deepStrictEqual(tableCounts, {}, id + ' tables');

    for (const document of template.documents || []) {
      const documentPath = path.join(dir, document.file);
      assert.ok(fs.statSync(documentPath).isFile(), document.file);
      documentTypes.add(path.extname(document.file));
    }

    for (const asset of [...(template.diagrams || []), ...(template.whiteboards || [])]) {
      const scene = JSON.parse(fs.readFileSync(path.join(dir, asset.file), 'utf8'));
      assert.strictEqual(scene.type, 'excalidraw', asset.file);
    }

    for (const image of Object.values(template.images || {})) {
      assert.ok(fs.statSync(path.join(dir, image.file)).isFile(), image.file);
    }
  }

  assert.deepStrictEqual([...documentTypes].sort(), ['.csv', '.md', '.pdf', '.txt']);
});

test('a package applies datasets, documents, Whiteboards, Excalidraw diagrams and editor examples', async (t) => {
  const dir = temp(),
    userData = path.join(dir, 'user-data'),
    root = path.join(dir, 'root');
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  const config = new Config({ userDataDir: userData }),
    db = openDb(config.dbFile());
  const repos = createRepos({
    db,
    config,
    vault: new Vault(
      () => config.dir('vault'),
      () => 10
    )
  });
  t.after(() => {
    repos.files.sync();
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const packageDir = path.join(root, 'templates', 'demo');
  writeJson(path.join(packageDir, 'datasets', 'records.json'), [
    { name: 'One', date: '-3' },
    { name: 'Two', date: '+4' }
  ]);
  fs.mkdirSync(path.join(packageDir, 'documents'), { recursive: true });
  fs.writeFileSync(path.join(packageDir, 'documents', 'guide.md'), '# Guide');
  const scene = JSON.stringify({ type: 'excalidraw', version: 2, elements: [], appState: {}, files: {} });
  writeJson(path.join(packageDir, 'drawings', 'board.excalidraw'), JSON.parse(scene));
  writeJson(path.join(packageDir, 'drawings', 'flow.excalidraw'), JSON.parse(scene));
  const template = {
    format: 1,
    id: 'demo',
    name: 'Demo',
    lists: ['Demo/Notes'],
    documents: [{ key: 'guide', file: 'documents/guide.md', title: 'Template guide', list: 'Demo/Notes' }],
    whiteboards: [{ key: 'board', title: 'Project board', list: 'Demo/Notes', file: 'drawings/board.excalidraw' }],
    diagrams: [{ key: 'flow', name: 'Flow', file: 'drawings/flow.excalidraw' }],
    items: [
      {
        key: 'summary',
        type: 'note',
        title: 'Start here',
        list: 'Demo/Notes',
        documents: ['guide'],
        body: '{{doc:guide}}\n{{diagram:flow}}\n{{whiteboard:board}}\n```mermaid\nflowchart TD\n A-->B\n```\n```plantuml\n@startuml\nAlice -> Bob: Hello\n@enduml\n```'
      }
    ],
    tables: [
      {
        name: 'Records',
        list: 'Demo/Notes',
        fields: [
          { key: 'name', label: 'Name', type: 'text' },
          { key: 'date', label: 'Date', type: 'date' }
        ],
        rowsFile: 'datasets/records.json'
      }
    ]
  };

  await templates.apply({ repos, config }, template, { templateDir: packageDir });

  const note = repos.items.list({ type: 'note' }).find((x) => x.title === 'Start here');
  assert.ok(note.body.includes('nh://res/'));
  assert.ok(note.body.includes('diagramFile: diagrams/diagram-flow.excalidraw'));
  assert.match(note.body, /whiteboardId: \d+/);
  assert.match(note.body, /```mermaid/);
  assert.match(note.body, /```plantuml/);
  assert.ok(repos.items.related(note.id).out.some((x) => x.type === 'document'));
  const board = repos.items.list({ type: 'whiteboard' })[0];
  assert.ok(board);
  assert.strictEqual(JSON.parse(repos.whiteboards.read(board.id)).type, 'excalidraw');
  assert.deepStrictEqual(JSON.parse(repos.diagrams.read('diagrams/diagram-flow.excalidraw')), JSON.parse(scene));
  assert.strictEqual(repos.tables.open(repos.tables.list()[0].item, 'Records').data.rows.length, 2);
});
