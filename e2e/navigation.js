// Isolated desktop checks for Back and Next, the history menu, keys, mouse side buttons and the breadcrumb.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-navigation-')),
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
    const ids = await page.evaluate(async () => {
      const api = window.NH.api;
      await window.NH.store.saveSettings({ wikiEnabled: true, tips: { enabled: false, asked: true, seen: {} } });
      const work = await api.lists.create({ name: 'Work', kind: 'folder' }),
        website = await api.lists.create({ name: 'Website', kind: 'list', parentId: work.id }),
        launch = await api.lists.create({ name: 'Launch', kind: 'list', parentId: website.id }),
        alpha = await api.items.create({ type: 'note', title: 'Alpha plan', body: 'A', listId: launch.id }),
        beta = await api.items.create({ type: 'note', title: 'Beta plan', body: 'B', listId: launch.id });
      // A deep chain of long names, to make the path fold in a narrow window.
      let parent = work.id;
      const deep = [];

      for (let i = 1; i <= 5; i++) {
        const l = await api.lists.create({ name: 'Planning phase ' + i, kind: 'list', parentId: parent });
        deep.push(l.id);
        parent = l.id;
      }

      const far = await api.items.create({ type: 'note', title: 'Notes from the long review meeting', body: 'F', listId: parent });
      await api.wiki.createWiki('Eng');
      await api.wiki.createPage('Eng', '', 'Setup');
      await api.wiki.createPage('Eng', 'Setup', 'Install');
      await api.wiki.createPage('Eng', '', 'Style');
      await window.NH.store.refreshMeta();
      window.NH.router.go('dashboard');
      return { work: work.id, website: website.id, launch: launch.id, alpha: alpha.id, beta: beta.id, deep, far: far.id };
    });
    const route = () => page.evaluate(() => window.NH.router.parse());
    const crumbs = () => page.locator('.crumbs .crumb').allTextContents();
    const back = page.locator('.nav-hist .nav-back'),
      forward = page.locator('.nav-hist .nav-forward');
    // Poll on a timer: animation frames pause while the test window is covered or partly off-screen.
    const waitHash = (fn, arg) =>
      page.waitForFunction(fn, arg ?? null, { timeout: 5000, polling: 50 }).catch(async (err) => {
        const at = await page.evaluate(() => ({
          hash: location.hash,
          back: window.NH.router.entries('back').map((e) => e.key),
          forward: window.NH.router.entries('forward').map((e) => e.key)
        }));
        console.error('Router state when the wait timed out: ' + JSON.stringify(at));
        throw err;
      });

    // Back and Next sit right before the search box; the path is a full-width row under the top bar.
    const layout = await page.evaluate(() => {
      const top = document.querySelector('.topbar'),
        row = top.nextElementSibling;
      return {
        order: [...top.children].map((el) => el.className.split(' ')[0]),
        row: row.className,
        fullWidth: Math.abs(row.getBoundingClientRect().width - top.getBoundingClientRect().width) < 1,
        below: row.getBoundingClientRect().top >= top.getBoundingClientRect().bottom - 1
      };
    });
    assert.deepEqual(layout.order.slice(0, 2), ['nav-hist', 'search']);
    assert.equal(layout.row, 'crumbbar');
    assert.ok(layout.fullWidth && layout.below, 'the path row spans the width under the top bar');
    assert.equal(await back.getAttribute('aria-label'), process.platform === 'darwin' ? 'Back (Cmd+[)' : 'Back (Alt+Left)');

    // Open the list from the sidebar, then two items in turn.
    await page.evaluate((id) => window.NH.router.go('list', id), ids.launch);
    await page.locator('.trow.item', { hasText: 'Alpha plan' }).waitFor();
    assert.deepEqual(await crumbs(), ['Work', 'Website', 'Launch']);
    await page.locator('.trow.item', { hasText: 'Alpha plan' }).click();
    await waitHash(() => /sel=/.test(location.hash));
    await page.locator('.trow.item', { hasText: 'Beta plan' }).click();
    await waitHash(() => document.querySelector('.crumbs .crumb.here')?.textContent === 'Beta plan');
    assert.deepEqual(await crumbs(), ['Work', 'Website', 'Launch', 'Beta plan']);
    assert.equal(await back.isDisabled(), false);
    assert.equal(await forward.isDisabled(), true);

    // Back returns to the item, then the list page, then the dashboard; selection and highlight follow.
    await back.click();
    await waitHash(() => document.querySelector('.trow.item.sel')?.textContent.includes('Alpha plan'));
    assert.equal((await route()).sel, ids.alpha);
    await back.click();
    await waitHash(() => !/sel=/.test(location.hash) && location.hash.startsWith('#/list/'));
    await back.click();
    await waitHash(() => location.hash === '#/dashboard');
    assert.equal(await back.isDisabled(), false, 'the first page (start) is still behind');
    assert.equal(await forward.isDisabled(), false);

    // Alt+Right (Cmd+] on macOS) moves forward from anywhere outside a text field.
    const forwardKey = process.platform === 'darwin' ? 'Meta+BracketRight' : 'Alt+ArrowRight';
    await page.locator('.content').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press(forwardKey);
    await waitHash(() => location.hash.startsWith('#/list/') && !/sel=/.test(location.hash));
    await page.keyboard.press(forwardKey);
    await waitHash(() => /sel=/.test(location.hash));
    assert.equal((await route()).sel, ids.alpha);

    // Pressing quickly, before a page has finished loading, keeps the history intact: a page you already left
    // must not overwrite the step you moved to.
    const backKey = process.platform === 'darwin' ? 'Meta+BracketLeft' : 'Alt+ArrowLeft';
    await page.keyboard.press(backKey);
    await page.keyboard.press(backKey);
    await waitHash(() => location.hash === '#/dashboard');
    await page.keyboard.press(forwardKey);
    await page.keyboard.press(forwardKey);
    await waitHash(() => /sel=/.test(location.hash));
    await page.waitForTimeout(600);
    assert.equal((await route()).sel, ids.alpha, 'still on the item after the pages settled');
    const behind = await page.evaluate(() => window.NH.router.entries('back').map((e) => e.key));
    assert.ok(/^#\/list\/\d+$/.test(behind[0]) && behind[1] === '#/dashboard', 'history kept its order: ' + behind.join(' '));

    // The mouse's back side button.
    await page.evaluate(() => {
      const target = document.querySelector('.content');
      target.dispatchEvent(new MouseEvent('mousedown', { button: 3, bubbles: true, cancelable: true }));
      target.dispatchEvent(new MouseEvent('mouseup', { button: 3, bubbles: true, cancelable: true }));
    });
    await waitHash(() => location.hash.startsWith('#/list/') && !/sel=/.test(location.hash));

    // Right-click on Back lists the earlier pages by name and jumps straight to one.
    await page.keyboard.press(forwardKey);
    await waitHash(() => /sel=/.test(location.hash));
    await back.click({ button: 'right' });
    const menu = page.locator('.ctxmenu .mi');
    await menu.first().waitFor();
    const labels = await menu.allTextContents();
    assert.ok(labels.some((l) => l.includes('Launch')), 'the list page is named: ' + labels.join(' | '));
    assert.ok(labels.some((l) => l.includes('Dashboard')), 'the dashboard is named: ' + labels.join(' | '));
    await menu.filter({ hasText: 'Dashboard' }).first().click();
    await waitHash(() => location.hash === '#/dashboard');

    // A breadcrumb link goes straight to that list; the page itself is not a link.
    await page.evaluate((id) => window.NH.router.go('list', id), ids.launch);
    await page.locator('.trow.item', { hasText: 'Beta plan' }).click();
    await waitHash(() => document.querySelector('.crumbs .crumb.here')?.textContent === 'Beta plan');
    if (shots) await page.locator('.topbar').screenshot({ path: path.join(shots, 'nav-topbar-item.png') });
    assert.equal(await page.locator('.crumbs .crumb.here').evaluate((el) => el.tagName), 'SPAN');
    await page.locator('.crumbs button.crumb', { hasText: 'Website' }).click();
    await waitHash((id) => location.hash === '#/list/' + id, ids.website);
    await page.waitForFunction(
      (id) => location.hash === '#/list/' + id && [...document.querySelectorAll('.crumbs .crumb')].pop()?.textContent === 'Website',
      ids.website
    );
    assert.deepEqual(await crumbs(), ['Work', 'Website']);
    await back.click();
    await waitHash(() => /sel=/.test(location.hash));
    assert.equal((await route()).sel, ids.beta, 'Back from the breadcrumb returns to the item');

    // Wiki pages are steps too: open two pages, go back to the first, and the crumb for the wiki opens its home.
    await page.evaluate(() => window.NH.wikiOpen('Eng', 'Setup'));
    await page.locator('.wk-row.sel', { hasText: 'Setup' }).waitFor();
    assert.deepEqual(await crumbs(), ['Wiki', 'Eng', 'Setup']);
    await page.locator('.wk-row', { hasText: 'Style' }).click();
    await waitHash(() => /page=Style/.test(location.hash));
    await back.click();
    await page.locator('.wk-row.sel', { hasText: 'Setup' }).waitFor();
    assert.equal((await route()).page, 'Setup');
    await page.locator('.crumbs button.crumb', { hasText: 'Eng' }).click();
    await waitHash(() => /#\/wiki\/Eng\?page=$/.test(location.hash));
    // The hash changes before the wiki redraws, so wait for the redraw.
    await waitHash(() => document.querySelector('.wk-row') && !document.querySelector('.wk-row.sel'));
    if (shots) await page.locator('.topbar').screenshot({ path: path.join(shots, 'nav-topbar-wiki.png') });

    // Typing Alt+Left in a text field still moves back on Windows and Linux; on macOS Cmd+[ is left to the field.
    await page.evaluate(() => window.NH.router.go('settings', 'ai'));
    await page.waitForFunction(() => location.hash === '#/settings/ai');
    assert.deepEqual(await crumbs(), ['Settings', 'AI assistant']);
    if (shots) await page.screenshot({ path: path.join(shots, 'nav-settings.png') });
    await page.locator('.topbar .search').focus();
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+BracketLeft' : 'Alt+ArrowLeft');
    if (process.platform === 'darwin') assert.equal((await route()).name, 'settings');
    else await waitHash(() => /#\/wiki\/Eng/.test(location.hash));

    // A long path in a narrow window folds its middle into "…": the first crumb and the page stay, nothing overflows,
    // and the "…" menu lists the hidden levels and opens them.
    await page.evaluate((ids) => window.NH.router.go('list', ids.deep[4], ids.far), ids);
    await waitHash(() => document.querySelector('.crumbs .crumb.here')?.textContent === 'Notes from the long review meeting');
    assert.equal(await page.locator('.crumbs .crumb-more').count(), 0, 'a wide window shows the whole path');
    await resizeWindow(app, page, 820, 800);
    await page.locator('.crumbs .crumb-more').waitFor();
    const folded = await crumbs();
    assert.equal(folded[0], 'Work');
    assert.equal(folded[folded.length - 1], 'Notes from the long review meeting');
    assert.ok(folded.length < 7, 'some levels are folded: ' + folded.join(' | '));
    assert.ok(await page.locator('.crumbs').evaluate((el) => el.scrollWidth <= el.clientWidth), 'the path fits its row');
    assert.equal(await back.isVisible(), true);
    if (shots) {
      await page.locator('.topbar').screenshot({ path: path.join(shots, 'nav-topbar-narrow.png') });
      await page.screenshot({ path: path.join(shots, 'nav-narrow-folded.png'), clip: { x: 0, y: 0, width: 820, height: 120 } });
    }
    await page.locator('.crumbs .crumb-more').click();
    const hidden = await page.locator('.ctxmenu .mi').allTextContents();
    assert.ok(hidden.length >= 1 && hidden.every((t) => /^Planning phase \d$/.test(t)), hidden.join(' | '));
    if (shots) await page.screenshot({ path: path.join(shots, 'nav-more-menu.png'), clip: { x: 0, y: 0, width: 820, height: 320 } });
    await page.locator('.ctxmenu .mi').first().click();
    await waitHash((id) => location.hash === '#/list/' + id, ids.deep[0]);
    await back.click();
    await waitHash((id) => /sel=/.test(location.hash) && window.NH.router.parse().sel === id, ids.far);
    await resizeWindow(app, page, 1400, 900);
    await page.waitForFunction(() => !document.querySelector('.crumbs .crumb-more'));
    assert.equal((await crumbs()).length, 7, 'widening the window shows every level again');

    // With the sidebar folded, its round button must not cover Back.
    await resizeWindow(app, page, 1400, 900);
    await page.locator('.sb-toggle').click();
    await page.waitForFunction(() => document.querySelector('.app').classList.contains('sb-collapsed'));
    await page.waitForTimeout(300);
    const overlap = await page.evaluate(() => {
      const a = document.querySelector('.sb-toggle').getBoundingClientRect(),
        b = document.querySelector('.nav-hist').getBoundingClientRect();
      return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
    });
    assert.equal(overlap, false, 'the sidebar fold button overlaps Back');
    if (shots) await page.locator('.topbar').screenshot({ path: path.join(shots, 'nav-topbar-collapsed.png') });
    await page.locator('.sb-toggle').click();

    if (shots)
      for (const theme of ['dark', 'solarized']) {
        await page.evaluate((t) => window.NH.store.saveSettings({ theme: t }), theme);
        await page.waitForTimeout(200);
        await page.screenshot({ path: path.join(shots, 'nav-header-' + theme + '.png'), clip: { x: 0, y: 0, width: 1400, height: 110 } });
      }

    assert.deepEqual(errors, []);
    console.log('navigation e2e passed');
  } finally {
    if (app) await app.close();

    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
