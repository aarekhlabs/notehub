// The rebuild report in the real app: a workspace whose files include one Note Hub cannot load (an old meeting item) and a
// plain text file in items/. The start-up rebuild lists both, the files stay as they were after edits, and new items are
// numbered above them. A workspace whose files all load shows no report.
// NOTEHUB_EXE runs it against a packaged build; NOTEHUB_SHOTS=<folder> saves screenshots.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-rebuild-')),
    userData = path.join(temp, 'user-data'),
    root = path.join(temp, 'root'),
    ws = path.join(root, 'workspaces', 'default'),
    items = path.join(ws, 'items'),
    appRoot = path.resolve(__dirname, '..'),
    shots = process.env.NOTEHUB_SHOTS || '';
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(items, { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(ws, 'workspace.json'), JSON.stringify({ name: 'Default' }));
  const ts = '2026-10-01T10:00:00.000Z',
    file = (id, meta, body) => '---\n' + JSON.stringify({ id, done: 0, recur_n: 1, spawned: 0, created_at: ts, updated_at: ts, ...meta }, null, 2) + '\n---\n\n' + body;
  fs.writeFileSync(path.join(items, '1.md'), file(1, { type: 'note', title: 'A good note' }, 'Hello'));
  const meeting = file(99, { type: 'meeting', title: 'Old meeting', event_at: '2026-10-31' }, 'Agenda');
  fs.writeFileSync(path.join(items, '99.md'), meeting);
  fs.writeFileSync(path.join(items, '40.md'), 'Plain notes I typed myself.');
  let app;

  const launch = async () => {
    app = await _electron.launch({
      executablePath: process.env.NOTEHUB_EXE || require('electron'),
      args: process.env.NOTEHUB_EXE ? [] : [appRoot],
      cwd: appRoot,
      env: { ...process.env, NOTEHUB_TEST_USER_DATA_DIR: userData }
    });
    const page = await app.firstWindow();
    await resizeWindow(app, page, 1300, 900);
    await page.waitForFunction(() => window.NH && window.NH.api && window.NH.store.state.settings);
    return page;
  };

  try {
    let page = await launch();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.evaluate(() => window.NH.store.saveSettings({ tips: { enabled: false, asked: true, seen: {} } }));

    // ---- the report lists both files, with the reason ----
    const modal = page.locator('.modal', { hasText: 'Some files could not be loaded' });
    await modal.waitFor({ timeout: 15000 });
    const text = await modal.innerText();
    assert.match(text, /items\/99\.md/);
    assert.match(text, /item type "meeting"/);
    assert.match(text, /items\/40\.md/);
    assert.match(text, /not changed or deleted/);
    if (shots) await page.screenshot({ path: path.join(shots, '01-report.png') });
    await modal.getByRole('button', { name: 'Close' }).click();
    await modal.waitFor({ state: 'detached' });

    // ---- the good note loaded; a new item is numbered above the skipped file; the files are unchanged ----
    const made = await page.evaluate(async () => {
      const it = await window.NH.api.items.create({ type: 'note', title: 'New note' });
      return { id: it.id, good: (await window.NH.api.items.get(1)).title };
    });
    assert.equal(made.good, 'A good note');
    assert.ok(made.id > 99, 'new item ' + made.id + ' is numbered above 99');
    await page.waitForTimeout(2500);
    assert.equal(fs.readFileSync(path.join(items, '99.md'), 'utf8'), meeting);
    assert.equal(fs.readFileSync(path.join(items, '40.md'), 'utf8'), 'Plain notes I typed myself.');
    assert.ok(fs.existsSync(path.join(items, made.id + '.md')));
    await app.close();

    // ---- shown again at the next start; after the files are fixed and the index rebuilt, nothing is shown ----
    page = await launch();
    await page.locator('.modal', { hasText: 'Some files could not be loaded' }).waitFor({ timeout: 15000 });
    fs.unlinkSync(path.join(items, '99.md'));
    fs.unlinkSync(path.join(items, '40.md'));
    const r = await page.evaluate(() => window.NH.api.files.rebuild());
    assert.equal(r.skipped.length, 0);
    await app.close();
    page = await launch();
    await page.waitForSelector('.sidebar');
    await page.waitForTimeout(1500);
    assert.equal(await page.locator('.modal', { hasText: 'Some files could not be loaded' }).count(), 0, 'no report when everything loads');

    assert.deepEqual(errors, []);
    console.log('Rebuild report E2E passed: skipped files listed, left unchanged, ids kept free, shown until fixed, silent when clean.');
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
