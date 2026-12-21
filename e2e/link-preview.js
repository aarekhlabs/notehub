// End-to-end: link hover cards (T2). Pointing at a document link in Visual or Preview shows its name, type, size and a
// picture preview, with Open and Show item. Web links show nothing while Settings > Editor > Link previews is off; when
// it is on, the main process reads the page, and refuses private addresses (checked here with 127.0.0.1, so the test
// needs no network).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { resizeWindow } = require('./windowHelpers');

// A 2 x 2 red PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==',
  'base64'
);

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-linkpreview-')),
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
    // NOTEHUB_EXE runs the same checks against a packaged build (for example dist/win-unpacked/Note Hub.exe).
    app = await _electron.launch({
      executablePath: process.env.NOTEHUB_EXE || require('electron'),
      args: process.env.NOTEHUB_EXE ? [] : [appRoot],
      cwd: appRoot,
      env: { ...process.env, NOTEHUB_TEST_USER_DATA_DIR: userData }
    });
    const page = await app.firstWindow(),
      errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await resizeWindow(app, page, 1400, 900);
    await page.waitForFunction(() => window.NH && window.NH.api && window.NH.store.state.settings);
    const ids = await page.evaluate(async (png) => {
      const api = window.NH.api;
      await window.NH.store.saveSettings({ editorModes: 'both', tips: { enabled: false, asked: true, seen: {} } });
      const list = await api.lists.create({ name: 'Research', kind: 'list' });
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const doc = await api.documents.addBytes({ bytes, name: 'chart.png', title: 'Sales chart' });
      const note = await api.items.create({
        type: 'note',
        title: 'Links',
        listId: list.id,
        body: 'See [the chart](nh://res/' + doc.id + ') and [the local site](http://127.0.0.1:9/page).\n'
      });
      await window.NH.store.refreshMeta();
      return { list: list.id, note: note.id, doc: doc.id };
    }, PNG.toString('base64'));
    const tab = (name) => page.getByRole('button', { name, exact: true }).click();
    const card = page.locator('.lp-card');
    const away = () => page.mouse.move(5, 5);

    await page.evaluate((i) => window.NH.router.go('list', i.list, i.note), ids);
    await page.locator('.md-visual a.reslink').waitFor();

    // Visual: a document link shows its card after a short pause; it names the file, type and size, and shows the picture.
    await page.locator('.md-visual a.reslink').hover();
    await card.waitFor({ timeout: 3000 });
    await page.locator('.lp-card .lp-thumb img.fp-img').waitFor({ timeout: 5000 });
    assert.equal(await card.locator('.lp-title').textContent(), 'Sales chart');
    assert.match(await card.locator('.lp-host').textContent(), /^PNG · \d+ B/);
    const pos = await page.evaluate(() => {
      const a = document.querySelector('.md-visual a.reslink').getBoundingClientRect(),
        c = document.querySelector('.lp-card').getBoundingClientRect();
      return { linkBottom: a.bottom, cardTop: c.top, right: c.right, width: window.innerWidth };
    });
    assert.ok(pos.cardTop >= pos.linkBottom, 'the card sits below the link: ' + JSON.stringify(pos));
    assert.ok(pos.right <= pos.width, 'the card stays inside the window');
    if (shots) await page.screenshot({ path: path.join(shots, 'link-preview-document.png') });

    // Moving onto the card keeps it open; its Show item button opens the document's item page.
    await card.hover();
    await page.waitForTimeout(400);
    assert.equal(await card.count(), 1, 'the card stays open while the pointer is on it');
    await card.getByRole('button', { name: 'Show item', exact: true }).click();
    await page.waitForFunction((id) => String(window.NH.router.parse().sel) === String(id), ids.doc, { polling: 50 });
    assert.equal(await card.count(), 0, 'the card closes after an action');

    // Leaving the link closes the card.
    await page.evaluate((i) => window.NH.router.go('list', i.list, i.note), ids);
    await page.locator('.md-visual a.reslink').waitFor();
    await page.locator('.md-visual a.reslink').hover();
    await card.waitFor({ timeout: 3000 });
    await away();
    await card.waitFor({ state: 'detached', timeout: 2000 });

    // Web links: nothing while Link previews is off.
    const web = page.locator('.md-visual a[href^="http://127.0.0.1"]');
    await web.hover();
    await page.waitForTimeout(900);
    assert.equal(await card.count(), 0, 'no web card while the setting is off');
    await away();

    // Turned on, the card asks the main process, which refuses a private address without contacting it.
    await page.evaluate(() => window.NH.store.saveSettings({ linkPreviews: true }));
    await web.hover();
    await card.waitFor({ timeout: 3000 });
    await page.locator('.lp-card .lp-desc', { hasText: 'public web addresses' }).waitFor({ timeout: 5000 });
    assert.equal(await card.locator('.lp-host').textContent(), '127.0.0.1');
    assert.equal(await card.getByRole('button', { name: 'Open in browser', exact: true }).count(), 1);
    assert.equal(await card.getByRole('button', { name: 'Copy address', exact: true }).count(), 1);
    // The main process refuses even when called directly.
    const direct = await page.evaluate(() => window.NH.api.resources.linkPreview('http://192.168.0.1/'));
    assert.match(direct.error, /public web addresses/);
    await page.keyboard.press('Escape');
    await card.waitFor({ state: 'detached', timeout: 2000 });

    // Preview: the same cards.
    await tab('Preview');
    const prevDoc = page.locator('.md-prev:not(.md-visual) a.reslink');
    await prevDoc.waitFor();
    await prevDoc.hover();
    await card.waitFor({ timeout: 3000 });
    assert.equal(await card.locator('.lp-title').textContent(), 'Sales chart');
    await card.getByRole('button', { name: 'Open', exact: true }).waitFor();
    await away();
    await card.waitFor({ state: 'detached', timeout: 2000 });

    // Settings > Editor has the switch, off by default in a new workspace (it was turned on above).
    await page.evaluate(() => window.NH.router.go('settings', 'editor'));
    const sw = page.locator('label.row', { hasText: 'Show the title, description and picture of web links on hover' });
    await sw.waitFor();
    assert.equal(await sw.locator('input').isChecked(), true);
    await sw.locator('input').uncheck();
    await page.waitForFunction(() => window.NH.store.state.settings.linkPreviews === false, null, { polling: 50 });

    assert.deepEqual(errors, []);
    console.log('link-preview: ok');
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
