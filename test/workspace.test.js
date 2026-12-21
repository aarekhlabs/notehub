const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const WS = require('../src/shared/workspace');
const { Config } = require('../src/main/config');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nh-ws-'));
const mk = (userData, root) => {
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  return new Config({ userDataDir: userData });
};

test('workspace names: reserved names and characters are refused on every system', () => {
  [
    '',
    '  ',
    'CON',
    'con',
    'Aux.txt',
    'NUL',
    'COM1',
    'lpt9',
    'a/b',
    'a\\b',
    'a:b',
    'a*b',
    'a?b',
    'a"b',
    'a<b',
    'a>b',
    'a|b',
    'a\u0001b',
    '.hidden',
    'trailing.',
    ' lead',
    'trail '
  ].forEach((n) => assert.ok(WS.invalidName(n), 'should refuse: ' + JSON.stringify(n)));
  assert.ok(WS.invalidName('x'.repeat(61)));
  ['Default', 'Project plan', 'Q3 budget 2026', 'Recherche \u00e9t\u00e9', 'COM10', 'console'].forEach((n) =>
    assert.strictEqual(WS.invalidName(n), null, 'should accept: ' + n)
  );
});
test('workspace folder names: short, simple, never reserved, never repeated', () => {
  assert.strictEqual(WS.slug('Project plan'), 'Project-plan');
  assert.ok(WS.slug('x'.repeat(60)).length <= 40);
  assert.strictEqual(WS.slug('CON'), 'workspace');
  assert.strictEqual(WS.slug('Project plan', ['project-plan']), 'Project-plan-2');
  assert.strictEqual(WS.slug('a/b?c'), 'a-b-c');
});
test('a first start makes a Default workspace and keeps app settings apart from workspace settings', () => {
  const ud = tmp(),
    root = tmp(),
    c = mk(ud, root);
  assert.strictEqual(c.workspace.name, 'Default');
  assert.ok(fs.existsSync(path.join(root, 'workspaces', c.workspaceId, 'workspace.json')));
  c.save({ theme: 'dark', wikiEnabled: true });
  const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')),
    own = JSON.parse(fs.readFileSync(c.file, 'utf8'));
  assert.strictEqual(app.theme, 'dark');
  assert.strictEqual(own.theme, undefined);
  assert.strictEqual(own.wikiEnabled, true);
  c.createWorkspace('Second');
  const d = mk(ud, root);
  d.switchWorkspace('Second');
  const e = mk(ud, root);
  assert.strictEqual(e.workspace.name, 'Second');
  assert.strictEqual(e.data.theme, 'dark');
  assert.strictEqual(e.data.wikiEnabled, false);
});
test('workspaces can be renamed, but not to a name in use', () => {
  const c = mk(tmp(), tmp());
  const id = c.createWorkspace('Alpha');
  c.createWorkspace('Beta');
  assert.throws(() => c.createWorkspace('alpha'), /already exists/);
  assert.throws(() => c.renameWorkspace(id, 'BETA'), /already exists/);
  assert.throws(() => c.renameWorkspace(id, 'NUL'), /reserved/);
  c.renameWorkspace(id, 'Gamma');
  assert.ok(c.listWorkspaces().some((w) => w.id === id && w.name === 'Gamma'));
});
