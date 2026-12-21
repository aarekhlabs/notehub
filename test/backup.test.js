const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const createBackup = require('../src/main/services/backup');
const createDiagrams = require('../src/main/repos/diagrams');
const { skipWithoutSymlinks } = require('./symlinkSupport');

function setup() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-'));
  const config = {
    baseDir: base,
    file: path.join(base, 'config.json'),
    data: { backupKeep: 2 },
    dir(n) {
      const d = path.join(base, n);
      fs.mkdirSync(d, { recursive: true });
      return d;
    },
    save(p) {
      Object.assign(this.data, p);
    }
  };
  const files = {
    synced: 0,
    rebuilt: 0,
    sync() {
      this.synced++;
    },
    rebuild() {
      this.rebuilt++;
      return { items: 1, skipped: [] };
    }
  };
  return { base, config, files, backup: createBackup({ config, files, version: '0.1.0' }) };
}

test('backup copies the data folders and writes a manifest', () => {
  const { config, files, backup } = setup();
  fs.writeFileSync(path.join(config.dir('items'), '1.md'), 'one');
  fs.writeFileSync(path.join(config.dir('diagrams'), 'd.excalidraw'), '{}');
  fs.writeFileSync(path.join(config.dir('items'), '2.md.tmp'), 'half written');
  const r = backup.create();
  assert.ok(files.synced >= 1);
  assert.strictEqual(fs.readFileSync(path.join(r.path, 'items', '1.md'), 'utf8'), 'one');
  assert.ok(!fs.existsSync(path.join(r.path, 'items', '2.md.tmp')));
  assert.strictEqual(backup.info(r.path).counts.diagrams, 1);
});

test('restore replaces current data, keeps a safety copy and rebuilds the index', () => {
  const { config, files, backup } = setup();
  fs.writeFileSync(path.join(config.dir('items'), '1.md'), 'original');
  const b = backup.create();
  fs.writeFileSync(path.join(config.dir('items'), '1.md'), 'changed');
  fs.writeFileSync(path.join(config.dir('items'), '9.md'), 'new');
  const r = backup.restore(b.path);
  assert.strictEqual(fs.readFileSync(path.join(config.dir('items'), '1.md'), 'utf8'), 'original');
  assert.ok(!fs.existsSync(path.join(config.dir('items'), '9.md')));
  assert.strictEqual(fs.readFileSync(path.join(r.safety, 'items', '9.md'), 'utf8'), 'new');
  assert.strictEqual(files.rebuilt, 1);
});

test('restore refuses a folder that is not a backup', () => {
  const { base, backup } = setup();
  assert.throws(() => backup.restore(base), /not a Note Hub backup/);
});
test('backup restores saved workspace chat and images but excludes temporary attachments and keys', () => {
  const { base, backup } = setup();
  fs.writeFileSync(path.join(base, 'ai-chat.json'), '{"messages":[]}');
  fs.mkdirSync(path.join(base, 'ai-chat', 'files'), { recursive: true });
  fs.mkdirSync(path.join(base, 'ai-chat', 'temporary'), { recursive: true });
  fs.writeFileSync(path.join(base, 'ai-chat', 'files', 'saved.png'), 'image');
  fs.writeFileSync(path.join(base, 'ai-chat', 'temporary', 'unsent.png'), 'temporary');
  const result = backup.create();
  assert.ok(fs.existsSync(path.join(result.path, 'ai-chat.json')));
  assert.ok(fs.existsSync(path.join(result.path, 'ai-chat', 'files', 'saved.png')));
  assert.ok(!fs.existsSync(path.join(result.path, 'ai-chat', 'temporary')));
  fs.writeFileSync(path.join(base, 'ai-chat.json'), '{"messages":["changed"]}');
  fs.writeFileSync(path.join(base, 'ai-chat', 'files', 'saved.png'), 'changed');
  backup.restore(result.path);
  assert.strictEqual(fs.readFileSync(path.join(base, 'ai-chat.json'), 'utf8'), '{"messages":[]}');
  assert.strictEqual(fs.readFileSync(path.join(base, 'ai-chat', 'files', 'saved.png'), 'utf8'), 'image');
});
test('chat backup refuses symlinked attachment folders', { skip: skipWithoutSymlinks }, () => {
  const { base, backup } = setup();
  fs.writeFileSync(path.join(base, 'ai-chat.json'), '{"messages":[]}');
  fs.mkdirSync(path.join(base, 'outside'));
  fs.mkdirSync(path.join(base, 'ai-chat'));
  fs.symlinkSync(path.join(base, 'outside'), path.join(base, 'ai-chat', 'files'));
  assert.throws(() => backup.create(), /symbolic links/);
});

test('prune keeps the newest backups only', () => {
  const { base, backup } = setup();
  const d = path.join(base, 'out');
  ['20260101-000000', '20260102-000000', '20260103-000000'].forEach((s) =>
    fs.mkdirSync(path.join(d, 'notehub-backup-' + s), { recursive: true })
  );
  backup.prune(d, 2);
  assert.deepStrictEqual(backup.list(d), ['notehub-backup-20260103-000000', 'notehub-backup-20260102-000000']);
});

test('diagram paths cannot leave the diagrams folder', () => {
  const { config } = setup();
  const d = createDiagrams({ config });
  d.write('diagrams/ok.excalidraw', '{"elements":[]}');
  assert.strictEqual(d.read('diagrams/ok.excalidraw'), '{"elements":[]}');
  assert.throws(() => d.write('diagrams/../evil.excalidraw', '{}'));
  assert.throws(() => d.write('../diagrams/x.excalidraw', '{}'));
  assert.strictEqual(d.read('/etc/passwd'), null);
  assert.deepStrictEqual(
    d.list().map((x) => x.file),
    ['diagrams/ok.excalidraw']
  );
});
