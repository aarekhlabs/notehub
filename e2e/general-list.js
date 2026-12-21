// Isolated desktop checks for "every item has a list": item files with no list move into General, Ctrl+N, Move to…, and that
// there is no Inbox, Quick capture or paste-to-capture.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-general-')),
    userData = path.join(temp, 'user-data'),
    root = path.join(temp, 'root'),
    ws = path.join(root, 'workspaces', 'default'),
    appRoot = path.resolve(__dirname, '..'),
    shots = process.env.NOTEHUB_SHOTS || '';
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(ws, 'items'), { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(ws, 'workspace.json'), JSON.stringify({ name: 'Default' }));
  // Item files written outside the app: a note and a task with no list, and a link (links never have one).
  const ts = '2026-12-01T10:00:00.000Z';
  const old = (id, type, title, extra) =>
    fs.writeFileSync(
      path.join(ws, 'items', id + '.md'),
      '---\n' +
        JSON.stringify({
          id,
          type,
          title,
          list_id: null,
          done: 0,
          recur_n: 1,
          spawned: 0,
          created_at: ts,
          updated_at: ts,
          ...extra
        }) +
        '\n---\n' +
        title +
        ' body\n'
    );
  old(1, 'note', 'Loose note');
  old(2, 'task', 'Loose task');
  old(3, 'link', 'Example site', { url: 'https://example.com' });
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
    await resizeWindow(app, page, 1400, 900);
    await page.waitForFunction(() => window.NH && window.NH.api && window.NH.store.state.settings);
    await page.evaluate(() =>
      window.NH.store.saveSettings({ showAllSections: true, tips: { enabled: false, asked: true, seen: {} } })
    );
    const route = () => page.evaluate(() => window.NH.router.parse());
    const general = () =>
      page.evaluate(() =>
        window.NH.store.state.lists.filter((l) => l.kind === 'list' && l.name === 'General' && l.parent_id == null)
      );
    const item = (id) => page.evaluate((x) => window.NH.api.items.get(x), id);

    // A new workspace starts on the dashboard.
    assert.equal(await page.evaluate(() => window.NH.store.state.settings.startView), 'dashboard');
    await page.waitForSelector('.content h1:has-text("Dashboard")');

    // The items with no list were moved into one top-level General list; the link stays out of lists.
    const home = await general();
    assert.equal(home.length, 1, 'one top-level General list');
    assert.equal((await item(1)).list_id, home[0].id);
    assert.equal((await item(2)).list_id, home[0].id);
    assert.equal((await item(3)).list_id, null);
    // ...and the move is written back to the item file.
    await page.waitForTimeout(2000);
    const meta = JSON.parse(/^---\n([\s\S]*?)\n---/.exec(fs.readFileSync(path.join(ws, 'items', '1.md'), 'utf8'))[1]);
    assert.equal(meta.list_id, home[0].id);

    // No Inbox, triage or capture anywhere on screen.
    const screenText = () => page.evaluate(() => document.body.innerText);
    assert.ok(!/\bInbox\b/.test(await screenText()), 'no Inbox on the dashboard or sidebar');
    assert.ok(!/Capture/.test(await page.locator('.topbar').innerText()), 'no Capture button in the top bar');
    assert.ok(await page.locator('.sidebar').getByText('General', { exact: true }).count(), 'General is in the sidebar');

    // Ctrl+N with no list open: a note in General, opened in its list.
    await page.locator('.content h1').click();
    await page.keyboard.press('Control+N');
    await page.waitForFunction(() => window.NH.router.parse().name === 'list' && window.NH.router.parse().sel);
    let r = await route();
    let made = await item(r.sel);
    assert.equal(made.type, 'note');
    assert.equal(made.list_id, home[0].id);
    assert.equal(Number(r.arg), home[0].id);

    // Ctrl+N with a list open: a note in that list.
    const work = await page.evaluate(async () => {
      const l = await window.NH.api.lists.create({ name: 'Work', kind: 'list' });
      await window.NH.store.refreshMeta();
      window.NH.router.go('list', l.id);
      return l.id;
    });
    await page.waitForSelector('.tree-title');
    await page.locator('.tree-title').first().click();
    await page.keyboard.press('Control+N');
    await page.waitForFunction((w) => {
      const p = window.NH.router.parse();
      return p.name === 'list' && Number(p.arg) === w && p.sel;
    }, work);
    r = await route();
    made = await item(r.sel);
    assert.equal(made.list_id, work);

    // A folder open: the note goes into General inside that folder, not the top-level one.
    const folder = await page.evaluate(async () => {
      const f = await window.NH.api.lists.create({ name: 'Projects', kind: 'folder' });
      await window.NH.store.refreshMeta();
      window.NH.router.go('list', f.id);
      return f.id;
    });
    await page.waitForFunction((f) => Number(window.NH.router.parse().arg) === f && !window.NH.router.parse().sel, folder);
    await page.waitForSelector('.tree-title');
    await page.locator('.tree-title').first().click();
    await page.keyboard.press('Control+N');
    await page.waitForFunction(() => window.NH.router.parse().sel);
    made = await item((await route()).sel);
    const inner = await page.evaluate(
      (id) => window.NH.store.state.lists.find((l) => l.id === id),
      made.list_id
    );
    assert.equal(inner.name, 'General');
    assert.equal(inner.parent_id, folder);

    // Right-click an item in General: Move to… is offered.
    await page.evaluate((id) => window.NH.router.go('list', id), home[0].id);
    await page.waitForSelector('.trow.item');
    const row = page.locator('.trow.item', { hasText: 'Loose task' });
    await row.click({ button: 'right' });
    const labels = await page.locator('.ctxmenu .mi').allTextContents();
    assert.ok(labels.some((l) => /^Move to/.test(l.trim())), 'Move to… is in the item menu');
    assert.ok(!labels.some((l) => /Inbox/.test(l)), 'no Send to Inbox');
    await page.locator('.ctxmenu .mi', { hasText: 'Move to' }).click();
    await page.locator('.modal .linkrow', { hasText: 'Work' }).first().click();
    await page.waitForFunction(async () => (await window.NH.api.items.get(2)).list_id !== null);
    assert.equal((await item(2)).list_id, work);

    // Pasting text outside a text box opens nothing (it used to open Quick capture).
    await page.evaluate(() => window.NH.router.go('dashboard'));
    await page.waitForSelector('.content h1:has-text("Dashboard")');
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData('text/plain', 'pasted words');
      document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.modal').count(), 0, 'no capture dialog');

    // Weekly review starts with open tasks; Settings has no Capture section and Documents holds the storage setting.
    await page.evaluate(() => window.NH.router.go('review'));
    await page.waitForSelector('.stepper .chip');
    const steps = await page.locator('.stepper .chip').allTextContents();
    assert.deepEqual(steps.map((s) => s.trim()), ['1 Open tasks', '2 Lists', '3 Waiting on', '4 Next week']);
    await page.evaluate(() => window.NH.router.go('settings', 'documents'));
    await page.waitForSelector('.set-sec h2');
    const navs = await page.locator('.set .nav').allTextContents();
    assert.ok(!navs.includes('Capture'), 'no Capture section');
    assert.ok(/Default storage for new documents/.test(await page.locator('.set-sec').textContent()));
    const general2 = await page.locator('.set .nav').allTextContents();
    assert.ok(general2.includes('Documents'));

    // An address for a page that does not exist opens Everything instead of failing.
    await page.evaluate(() => (location.hash = '#/no-such-page'));
    await page.waitForSelector('.ws-items');

    // General is an ordinary name for a list. Through the + menu: a folder named General is refused with a message;
    // a list named General is allowed only where none exists.
    const ask = async (kind, name) => {
      await page.evaluate((k) => {
        window.NH.nodeMenu.create(null, k, { onChange: () => {} });
      }, kind);
      await page.locator('.modal input').fill(name);
      await page.keyboard.press('Enter');
    };
    await ask('folder', 'General');
    await page.waitForSelector('.toast.err:has-text("A folder cannot be called General")');
    await ask('list', 'general');
    await page.waitForSelector('.toast.err:has-text("already exists")');
    // Rename the top-level General away: the next note makes a new one. Name your own list General: it becomes the home.
    await page.evaluate(async (id) => {
      await window.NH.api.lists.update(id, { name: 'Unsorted' });
      await window.NH.store.refreshMeta();
      window.NH.router.go('dashboard');
    }, home[0].id);
    await page.waitForSelector('.content h1:has-text("Dashboard")');
    await page.locator('.content h1').click();
    await page.keyboard.press('Control+N');
    await page.waitForFunction(() => window.NH.router.parse().sel);
    made = await item((await route()).sel);
    assert.notEqual(made.list_id, home[0].id);
    const second = await general();
    assert.equal(second.length, 1);
    assert.equal(made.list_id, second[0].id);
    await page.evaluate(async (id) => {
      await window.NH.api.lists.delete(id);
      await window.NH.store.refreshMeta();
    }, second[0].id);
    await page.evaluate(() => window.NH.router.go('dashboard'));
    await ask('list', 'General');
    await page.waitForFunction(() => window.NH.store.state.lists.some((l) => l.name === 'General' && l.parent_id == null));
    const own = await general();
    await page.locator('.content h1').click();
    await page.keyboard.press('Control+N');
    // (ids of deleted items are reused, so wait for the page to change rather than for a new id)
    await page.waitForFunction(() => window.NH.router.parse().name === 'list' && window.NH.router.parse().sel);
    assert.equal((await item((await route()).sel)).list_id, own[0].id);

    // The New submenu arrow on a list's right-click menu is the same 11 px fold triangle as the sidebar headings.
    await page.evaluate((id) => window.NH.router.go('list', id), home[0].id);
    // Right-click that list's row in the sidebar (the highlighted one).
    const navRow = page.locator('.nav.on').first();
    await navRow.waitFor();
    await navRow.click({ button: 'right' });
    const sub = page.locator('.ctxmenu .mi.sub', { hasText: 'New' }).first();
    await sub.waitFor();
    const arrows = await page.evaluate(() => {
      const box = (el, pseudo) => {
        const c = getComputedStyle(el, pseudo);
        return { w: c.width, h: c.height, clip: c.clipPath };
      };
      return {
        menu: box(document.querySelector('.ctxmenu .mi.sub'), '::after'),
        side: box(document.querySelector('.nav-sec .chev'))
      };
    });
    assert.deepEqual(arrows.menu, arrows.side, 'submenu arrow matches the sidebar fold triangle');
    assert.equal(arrows.menu.w, '11px');
    await sub.hover();
    await page.locator('.ctxmenu').nth(1).waitFor();
    if (shots) {
      fs.mkdirSync(shots, { recursive: true });
      await page.screenshot({ path: path.join(shots, 'submenu-arrow.png') });
    }
    await page.keyboard.press('Escape');

    if (shots) {
      fs.mkdirSync(shots, { recursive: true });
      await page.evaluate(() => window.NH.router.go('dashboard'));
      await page.waitForSelector('.content h1:has-text("Dashboard")');
      await page.screenshot({ path: path.join(shots, 'general-dashboard.png') });
      await page.evaluate((id) => window.NH.router.go('list', id), home[0].id);
      await page.waitForSelector('.trow.item');
      await page.screenshot({ path: path.join(shots, 'general-list.png') });
    }

    assert.deepEqual(errors, []);
    console.log('general-list e2e passed');
  } finally {
    if (app) await app.close();

    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
