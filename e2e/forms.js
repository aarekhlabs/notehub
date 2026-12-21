// Form description checks in the real app: a short description is as tall as its text on the Form tab (fill and
// design) and in a form block in a note, while the note editor's preview pane keeps its writing-area height.
// NOTEHUB_EXE runs it against a packaged build; NOTEHUB_SHOTS=<folder> saves screenshots.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-forms-')),
    userData = path.join(temp, 'user-data'),
    root = path.join(temp, 'root'),
    appRoot = path.resolve(__dirname, '..'),
    shots = process.env.NOTEHUB_SHOTS || '';
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(root, 'workspaces', 'default'), { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(root, 'workspaces', 'default', 'workspace.json'), JSON.stringify({ name: 'Default' }));
  let app;

  try {
    app = await _electron.launch({
      executablePath: process.env.NOTEHUB_EXE || require('electron'),
      args: process.env.NOTEHUB_EXE ? [] : [appRoot],
      cwd: appRoot,
      env: { ...process.env, NOTEHUB_TEST_USER_DATA_DIR: userData }
    });
    const page = await app.firstWindow(),
      errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
    await resizeWindow(app, page, 1400, 900);
    await page.waitForFunction(() => window.NH && window.NH.api && window.NH.store.state.settings);
    const shot = async (name) => shots && (await page.screenshot({ path: path.join(shots, name + '.png') }));
    const height = (selector) => page.evaluate((s) => document.querySelector(s).getBoundingClientRect().height, selector);

    const ids = await page.evaluate(async () => {
      const NH = window.NH,
        T = NH.table,
        title = 'Visits';
      await NH.store.saveSettings({ tablesEnabled: true, tips: { enabled: false, asked: true, seen: {} } });
      const item = await NH.api.items.create({ type: 'table', title });
      await NH.api.tables.open(item.id, title);
      const def = T.newDef(title);
      def.fields = [];
      T.addField(def, [], { label: 'Name', type: 'text' });
      T.addField(def, [], { label: 'Date', type: 'date' });
      const data = T.emptyData();
      T.addRow(data, { name: 'Ana', date: '2026-12-01' });
      await NH.api.tables.saveDef(item.id, def);
      await NH.api.tables.saveData(item.id, data);
      await NH.api.tables.saveForm(item.id, { ...T.newForm(), description: 'Fill in one row per **visit**.' });
      const note = await NH.api.items.create({ type: 'note', title: 'Visit form', body: '```form\ntable: Visits\n```\n' });
      await NH.store.refreshMeta();
      NH.router.go('all', '', item.id);
      return { table: item.id, note: note.id };
    });

    // ---- the Form tab, fill mode ----
    await page.locator('.tbl-tabs button', { hasText: /^Form/ }).click();
    await page.locator('.tbl-desc').waitFor();
    const fill = await height('.tbl-desc');
    assert.ok(fill < 80, 'description in the form is as tall as its text, was ' + fill + 'px');
    assert.match(await page.locator('.tbl-desc').innerText(), /one row per visit/);
    await shot('01-form-fill');

    // ---- a form block in a note ----
    await page.evaluate((id) => window.NH.router.go('all', '', id), ids.note);
    await page.locator('.tbl-desc').waitFor({ timeout: 15000 });
    const embed = await height('.tbl-desc');
    assert.ok(embed < 80, 'description in a form block is as tall as its text, was ' + embed + 'px');
    await shot('02-form-embed');

    // ---- the markdown editor's preview pane keeps its height ----
    const pane = await page.evaluate(() => {
      const md = document.createElement('div'),
        prev = document.createElement('div'),
        bare = document.createElement('div');
      md.className = 'md';
      prev.className = 'md-prev';
      bare.className = 'md-prev';
      md.append(prev);
      document.body.append(md, bare);
      const out = { editor: parseFloat(getComputedStyle(prev).minHeight), other: getComputedStyle(bare).minHeight };
      md.remove();
      bare.remove();
      return out;
    });
    assert.ok(pane.editor >= 200, 'editor preview pane keeps its height, was ' + pane.editor + 'px');
    assert.ok(pane.other === '0px' || pane.other === 'auto', 'read-only text has no minimum height, was ' + pane.other);

    assert.deepEqual(errors, []);
    console.log('Forms E2E passed: description height on the Form tab and in a form block, editor preview height kept.');
  } catch (error) {
    if (app && shots) await (await app.firstWindow()).screenshot({ path: path.join(shots, 'fail.png') }).catch(() => {});
    throw error;
  } finally {
    if (app) await app.close().catch(() => {});
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
