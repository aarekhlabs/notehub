// Real desktop viewport checks for cursor menus, submenus and anchored field pickers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { _electron } = require('playwright');

async function main() {
  const appRoot = path.resolve(__dirname, '..');
  const fixture = path.join(appRoot, '.e2e-floating-' + process.pid);
  const userData = path.join(fixture, 'user-data');
  const root = path.join(fixture, 'root');
  let app;
  fs.rmSync(fixture, { recursive: true, force: true });
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(root, 'workspaces', 'default'), { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(root, 'workspaces', 'default', 'workspace.json'), JSON.stringify({ name: 'Default' }));

  try {
    const executable = process.env.NOTEHUB_TEST_EXECUTABLE;
    app = await _electron.launch({
      executablePath: executable || require('electron'),
      args: executable ? [] : [appRoot],
      cwd: appRoot,
      env: { ...process.env, NOTEHUB_TEST_USER_DATA_DIR: userData }
    });
    const page = await app.firstWindow();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.waitForFunction(
      () => window.NHFloating?.computePosition && window.NH?.PickField && window.NH?.store?.state.settings
    );
    await page.evaluate(() =>
      window.NH.store.saveSettings({ tips: { enabled: false, asked: true, seen: {} } })
    );

    await page.evaluate(() => {
      window.NH.ui.menu(window.innerWidth - 2, window.innerHeight - 2, [
        { label: 'More', submenu: [{ label: 'Nested command' }] }
      ]);
    });
    const mainMenu = page.locator('.ctxmenu').first();
    await mainMenu.waitFor();
    await page.waitForFunction(() => {
      const menu = document.querySelector('.ctxmenu');
      return menu?.style.left && menu.style.top;
    });
    await assertViewportBounds(page, mainMenu);
    await mainMenu.locator('.mi.sub').hover();
    const submenu = page.locator('.ctxmenu').last();
    await submenu.waitFor();
    await page.waitForFunction(() => {
      const menus = document.querySelectorAll('.ctxmenu');
      const menu = menus[menus.length - 1];
      return menus.length > 1 && menu.style.left && menu.style.top;
    });
    await assertViewportBounds(page, submenu);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    await page.locator('.ctxmenu').waitFor({ state: 'detached' });

    await page.evaluate(() => {
      window.NH.ui.menu(1, 1, [{ label: 'Outside dismissal' }]);
    });
    await page.locator('.ctxmenu').waitFor();
    const initialViewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
    await page.mouse.click(initialViewport.width / 2, initialViewport.height / 2);
    await page.locator('.ctxmenu').waitFor({ state: 'detached' });

    await page.evaluate(() => {
      const host = document.createElement('div');
      host.id = 'floating-test-host';
      host.style.cssText = 'position:fixed;right:4px;bottom:4px;width:180px';
      const picker = window.NH.PickField({
        multi: false,
        options: [{ value: 'alpha', label: 'Alpha' }, { value: 'beta', label: 'Beta' }],
        selected: [],
        onChange: (selection) => { window.floatingPickerSelection = selection; }
      });
      picker.id = 'floating-test-picker';
      host.append(picker);
      document.body.append(host);
    });
    const picker = page.locator('#floating-test-picker');
    await picker.click();
    const popup = page.locator('.pick-pop');
    await popup.waitFor();
    await page.waitForFunction(() => {
      const popup = document.querySelector('.pick-pop');
      return popup?.style.left && popup.style.top;
    });
    const initial = await popup.boundingBox();
    const pickerBounds = await picker.boundingBox();
    const viewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
    assert.ok(initial.x >= 0 && initial.x + initial.width <= viewport.width);
    assert.ok(initial.y >= 0 && initial.y + initial.height <= viewport.height);
    assert.ok(initial.y + initial.height < pickerBounds.y, 'picker opens above when the lower edge has no room');

    await page.locator('.pick-q').fill('Alpha');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.floatingPickerSelection?.[0] === 'alpha');
    assert.equal(await popup.count(), 0);

    await picker.click();
    await popup.waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.pick-pop').waitFor({ state: 'detached' });
    assert.equal(await picker.evaluate((element) => document.activeElement === element), true);

    await picker.click();
    await popup.waitFor();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 600));
    await page.waitForFunction(() => window.innerWidth < 1000 && window.innerHeight < 700);
    await page.waitForFunction(() => {
      const popup = document.querySelector('.pick-pop');
      return popup && popup.getBoundingClientRect().right <= window.innerWidth - 7;
    });
    await assertViewportBounds(page, popup);
    const repositioned = await popup.boundingBox();
    assert.ok(repositioned.x < 800, 'picker repositions to fit after the viewport narrows');
    await page.mouse.click(10, 10);
    await page.locator('.pick-pop').waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
    console.log('Floating UI: cursor-edge menus, submenu collision handling, picker flipping, resize anchoring and dismissal passed.');
  } finally {
    if (app) await app.close();
    fs.rmSync(fixture, { recursive: true, force: true });
  }
}

async function assertViewportBounds(page, element) {
  const box = await element.boundingBox();
  const viewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
  assert.ok(box && box.x >= 0 && box.y >= 0, 'floating element starts inside the viewport: ' + JSON.stringify(box));
  assert.ok(box.x + box.width <= viewport.width + 1, 'floating element fits the viewport horizontally');
  assert.ok(box.y + box.height <= viewport.height + 1, 'floating element fits the viewport vertically');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
