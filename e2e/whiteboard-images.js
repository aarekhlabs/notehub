// Real desktop regression: Excalidraw library compatibility and whiteboard image actions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-whiteboard-images-')),
    userData = path.join(temp, 'user-data'),
    root = path.join(temp, 'root'),
    appRoot = path.resolve(__dirname, '..');
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(root, 'workspaces', 'default'), { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(root, 'workspaces', 'default', 'workspace.json'), JSON.stringify({ name: 'Default' }));
  const libraryPath = path.join(temp, 'legacy-library.excalidrawlib');
  fs.writeFileSync(
    libraryPath,
    JSON.stringify({
      type: 'excalidrawlib',
      version: 2,
      libraryItems: [
        {
          id: 'legacy-draw-item',
          status: 'published',
          created: 1,
          name: 'Legacy pressure line',
          elements: [
            {
              id: 'legacy-draw-shape',
              type: 'draw',
              x: 0,
              y: 0,
              width: 40,
              height: 40,
              points: [[0, 0, 0.5], [40, 40, 1]],
              strokeColor: 'turquoise',
              backgroundColor: 'url(#b)',
              fillStyle: 'hachure',
              strokeWidth: 1,
              strokeStyle: 'solid',
              roughness: 1,
              opacity: 100,
              seed: 1,
              version: 1,
              versionNonce: 1,
              isDeleted: false,
              groupIds: [],
              frameId: null,
              boundElements: null,
              updated: 1,
              link: null,
              locked: false
            }
          ]
        }
      ]
    })
  );
  require('../src/main/repos/libraries')({ config: { rootDir: root } }).importFile(libraryPath);
  let app;

  try {
    app = await _electron.launch({
      executablePath: require('electron'),
      args: [appRoot],
      cwd: appRoot,
      env: { ...process.env, NOTEHUB_TEST_USER_DATA_DIR: userData }
    });
    const page = await app.firstWindow(),
      errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.waitForFunction(() => window.NH && window.NH.api && window.NH.store.state.settings);
    const imageId = await page.evaluate(async () => {
      await window.NH.store.saveSettings({ tips: { enabled: false, asked: true, seen: {} } });
      const fail = window.NH.ui.fail;
      window.NH.ui.fail = (error) => {
        window.__whiteboardImageFailure = String(error && error.message || error);
        return fail(error);
      };
      const item = await window.NH.api.items.create({ type: 'whiteboard', title: 'Image operations' });
      await window.NH.store.refreshMeta();
      window.NH.router.go('all', '', item.id);
      return item.id;
    });
    await page.locator('.wb-image-search').waitFor();
    const toolbarMetrics = await page.evaluate(() => {
      const block = document.querySelector('.wb-action-block'),
        action = block.querySelector('.wb-action'),
        actionIcon = action.querySelector('svg'),
        nativeIcon = Array.from(document.querySelectorAll('.excalidraw .ToolIcon__icon')).find(
          (icon) => getComputedStyle(icon).color === getComputedStyle(action).color
        ),
        nativeSvg = nativeIcon && nativeIcon.querySelector('svg'),
        // The thickness a line is drawn at: its stroke width times the icon's scale from its own grid.
        drawn = (svg) => {
          const line = svg.querySelector('path, rect, circle, line, polyline');
          return (parseFloat(getComputedStyle(line).strokeWidth) * svg.getBoundingClientRect().width) / svg.viewBox.baseVal.width;
        },
        size = (element) => {
          const rect = element.getBoundingClientRect();
          return { width: rect.width, height: rect.height };
        };
      return {
        block: size(block),
        toolbar: size(document.querySelector('.excalidraw .App-toolbar')),
        action: size(action),
        actionIcon: size(actionIcon),
        nativeIcon: size(nativeIcon),
        nativeSvg: size(nativeSvg),
        actionColor: getComputedStyle(action).color,
        nativeColor: getComputedStyle(nativeIcon).color,
        actionStroke: drawn(actionIcon),
        nativeStroke: drawn(nativeSvg)
      };
    });
    // The tools are an island as tall as Excalidraw's toolbar island, with buttons and icons the size of its tools.
    assert.equal(toolbarMetrics.block.height, toolbarMetrics.toolbar.height);
    assert.equal(toolbarMetrics.action.width, toolbarMetrics.nativeIcon.width);
    assert.equal(toolbarMetrics.action.height, toolbarMetrics.nativeIcon.height);
    assert.equal(toolbarMetrics.actionIcon.width, toolbarMetrics.nativeSvg.width);
    assert.equal(toolbarMetrics.actionIcon.height, toolbarMetrics.nativeSvg.height);
    assert.equal(toolbarMetrics.actionColor, toolbarMetrics.nativeColor);
    assert.ok(Math.abs(toolbarMetrics.actionStroke - toolbarMetrics.nativeStroke) < 0.2, JSON.stringify(toolbarMetrics));
    // At any board width the tools stay inside the board: on a second row when the toolbar leaves no room, and clear
    // of Excalidraw's own column of tools in its narrow layout.
    const startSize = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
    for (const width of [1400, 1000, 800]) {
      await resizeWindow(app, page, width, 860);
      await page.waitForTimeout(500);
      const fit = await page.evaluate(() => {
        const box = (selector) => {
            const el = document.querySelector(selector);
            return el && el.offsetParent ? el.getBoundingClientRect() : null;
          },
          board = box('.wb-board'),
          parts = [box('.wb-action-block'), box('.wb-action-toggle')],
          misc = box('.mobile-misc-tools-container'),
          overlaps = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        return {
          inside: parts.every((r) => r && r.left >= board.left - 1 && r.right <= board.right + 1),
          clear: !parts.some((r) => overlaps(r, misc)),
          board: Math.round(board.width),
          right: parts.map((r) => r && Math.round(r.right - board.right))
        };
      });
      assert.ok(fit.inside, 'whiteboard tools inside the board at ' + width + ': ' + JSON.stringify(fit));
      assert.ok(fit.clear, 'whiteboard tools clear of Excalidraw\'s own tools at ' + width + ': ' + JSON.stringify(fit));
    }
    await resizeWindow(app, page, startSize.width, startSize.height);
    await page.getByRole('button', { name: 'Manage Excalidraw libraries', exact: true }).click();
    await page.getByText('legacy-library', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    assert.equal(await page.evaluate(() => window.__whiteboardImageFailure), undefined);
    assert.equal(await page.locator('.wb-action-block .wb-action').count(), 4);
    await page.getByRole('button', { name: 'Collapse Notehub tools', exact: true }).click();
    assert.equal(await page.locator('.wb-action-block').isVisible(), false);
    await page.getByRole('button', { name: 'Expand Notehub tools', exact: true }).click();
    assert.equal(await page.locator('.wb-action-block .wb-action').count(), 4);
    await page.evaluate(() => {
      const dataURL =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/4L8AAAAASUVORK5CYII=';
      window.__whiteboardImageActions = [];
      window.__whiteboardImageSaves = 0;
      const listItems = window.NH.api.items.list;
      window.NH.api.items.list = async (filters) => filters?.resource === 'image'
        ? [
            { id: 21, title: 'Fruit photo', folder: 'Reference', document: { file_name: 'fruit.png' } },
            { id: 22, title: 'Team mark', folder: 'Brand', document: { file_name: 'team.png' } }
          ]
        : listItems(filters);
      window.NH.api.whiteboards.readImageDocument = async (id) => ({
        dataURL,
        mimeType: 'image/png',
        width: 1,
        height: 1,
        source: { kind: 'image', resourceId: 'e2e-image-' + id, path: '/chosen/image.png' }
      });
      window.NH.api.whiteboards.refreshImage = async (source) => ({
        dataURL,
        mimeType: 'image/png',
        width: 1,
        height: 1,
        source
      });
      window.NH.api.whiteboards.openImageSource = async (source) => window.__whiteboardImageActions.push(source);
      const write = window.NH.api.whiteboards.writeState;
      window.NH.api.whiteboards.writeState = async (...args) => {
        window.__whiteboardImageSaves++;
        return write(...args);
      };
    });

    await page.getByRole('button', { name: 'Search Notehub images', exact: true }).click();
    assert.equal(await page.locator('.wb-image-result').count(), 2);
    await page.getByRole('searchbox', { name: 'Search Notehub images' }).fill('fruit');
    assert.equal(await page.locator('.wb-image-result').count(), 1);
    await page.locator('.wb-image-result').click();
    await page.waitForFunction(async (id) => {
      const state = await window.NH.api.whiteboards.readState(id);
      return JSON.parse(state.json || '{}').elements?.some((element) => element.type === 'image');
    }, imageId);
    await page.locator('.wb-image-open-source').waitFor();
    await page.waitForFunction(() => window.__whiteboardImageSaves >= 1);
    const original = await page.evaluate(async (id) => {
      const scene = JSON.parse((await window.NH.api.whiteboards.readState(id)).json);
      return scene.elements.find((element) => element.type === 'image').fileId;
    }, imageId);
    await page.getByRole('button', { name: 'Open image source', exact: true }).click();
    assert.equal(await page.evaluate(() => window.__whiteboardImageActions[0].resourceId), 'e2e-image-21');

    await page.getByRole('button', { name: 'Refresh image', exact: true }).click();
    await page.waitForFunction(async ({ id, original }) => {
      const scene = JSON.parse((await window.NH.api.whiteboards.readState(id)).json);
      return scene.elements.find((element) => element.type === 'image').fileId !== original;
    }, { id: imageId, original });
    const refreshed = await page.evaluate(async (id) => {
      const scene = JSON.parse((await window.NH.api.whiteboards.readState(id)).json);
      return scene.elements.find((element) => element.type === 'image').fileId;
    }, imageId);
    assert.notEqual(refreshed, original);

    await page.locator('.wb-board').click({ position: { x: 400, y: 300 } });
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Z' : 'Control+Z');
    await page.waitForFunction(async ({ id, original, refreshed }) => {
      const scene = JSON.parse((await window.NH.api.whiteboards.readState(id)).json);
      const image = scene.elements.find((element) => element.type === 'image' && !element.isDeleted);
      return image && image.fileId === original && image.fileId !== refreshed;
    }, { id: imageId, original, refreshed });
    assert.equal(await page.evaluate(() => window.__whiteboardImageFailure), undefined);
    assert.deepEqual(errors, []);
    console.log('Whiteboard image insertion, source actions and refresh undo passed.');
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
