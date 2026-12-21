// Real desktop regression: local Mermaid conversion, preview, fallback and one-step undo.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-whiteboard-mermaid-')),
    userData = path.join(temp, 'user-data'),
    root = path.join(temp, 'root'),
    appRoot = path.resolve(__dirname, '..');
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(root, 'workspaces', 'default'), { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(root, 'workspaces', 'default', 'workspace.json'), JSON.stringify({ name: 'Default' }));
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
    page.on('pageerror', (error) => errors.push(error.stack || error.message));
    await page.waitForFunction(() => window.NH && window.NH.api && window.NH.store.state.settings);
    const whiteboardId = await page.evaluate(async () => {
      await window.NH.store.saveSettings({ aiEnabled: true, tips: { enabled: false, asked: true, seen: {} } });
      const item = await window.NH.api.items.create({ type: 'whiteboard', title: 'Mermaid import' });
      await window.NH.store.refreshMeta();
      window.NH.router.go('all', '', item.id);
      return item.id;
    });
    await page.locator('.wb-mermaid-import').waitFor();
    const activeIds = (id) =>
      page.evaluate(async (itemId) => {
        const scene = JSON.parse((await window.NH.api.whiteboards.readState(itemId)).json || '{}');
        return (scene.elements || [])
          .filter((element) => !element.isDeleted)
          .map((element) => String(element.id))
          .sort();
      }, id);

    const mockAi = async (replies) =>
      page.evaluate((responses) => {
        const mock = { replies: [...responses], calls: [] };
        window.__whiteboardMermaidAi = mock;
        window.NH.api.ai.status = async () => ({ active: 'mock-local-provider' });
        window.NH.api.ai.refine = async (input) => {
          mock.calls.push({ ...input });
          const text = mock.replies.shift();
          if (text === undefined) throw new Error('The local mock ran out of responses.');
          return { text };
        };
      }, replies);

    await page.getByRole('button', { name: 'Import Mermaid diagram', exact: true }).click();
    await page.getByRole('button', { name: 'Create preview', exact: true }).click();
    await page.locator('.wb-mermaid-preview svg').waitFor();
    await page.getByText('Preview ready.', { exact: false }).waitFor();
    assert.equal(
      await page.evaluate(async (id) => {
        const scene = JSON.parse((await window.NH.api.whiteboards.readState(id)).json || '{}');
        return (scene.elements || []).filter((element) => !element.isDeleted).length;
      }, whiteboardId),
      0,
      'preview must not change the whiteboard'
    );
    await page.getByRole('button', { name: 'Insert diagram', exact: true }).click();
    await page.waitForFunction(async (id) => {
      const scene = JSON.parse((await window.NH.api.whiteboards.readState(id)).json || '{}');
      return (scene.elements || []).some((element) => !element.isDeleted);
    }, whiteboardId);
    const flowchart = await page.evaluate(async (id) => {
      const scene = JSON.parse((await window.NH.api.whiteboards.readState(id)).json);
      return scene.elements.filter((element) => !element.isDeleted);
    }, whiteboardId);
    assert(flowchart.some((element) => element.type === 'arrow' && (element.startBinding || element.endBinding)));
    const flowchartText = flowchart.map((element) => element.text || '').join('\n');
    assert.match(flowchartText, /Start/);
    assert.match(flowchartText, /Ready\?/);
    assert.match(flowchartText, /Yes/);
    assert.match(flowchartText, /Done/);
    assert.equal(new Set(flowchart.map((element) => element.id)).size, flowchart.length);

    await page.locator('.wb-board').click({ position: { x: 400, y: 300 } });
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Z' : 'Control+Z');
    await page.locator('.wb-board').evaluate((board) => board.flush());
    await page.waitForFunction(async (id) => {
      const scene = JSON.parse((await window.NH.api.whiteboards.readState(id)).json || '{}');
      return !(scene.elements || []).some((element) => !element.isDeleted);
    }, whiteboardId);
    const baselineIds = await activeIds(whiteboardId);

    await mockAi(['flowchart LR\n  A[Request] --> B[Review]']);
    await page.locator('.wb-mermaid-ai').click();
    await page.getByLabel('Diagram request').fill('Show a request moving to review');
    await page.locator('.modal .modal-actions button.primary').click();
    await page.locator('.wb-mermaid-preview svg').waitFor();
    assert.deepEqual(await activeIds(whiteboardId), baselineIds, 'AI generation must preview without inserting');
    const firstAiRequest = await page.evaluate(() => window.__whiteboardMermaidAi.calls[0]);
    assert.equal(firstAiRequest.text, 'Show a request moving to review');
    assert.equal(firstAiRequest.action, 'custom');
    assert.match(firstAiRequest.instruction, /Mermaid diagram/);
    await page.getByRole('button', { name: 'Insert diagram', exact: true }).click();
    await page.waitForFunction(({ id, count }) => {
      return window.NH.api.whiteboards.readState(id).then((state) => {
        const scene = JSON.parse(state.json || '{}');
        return (scene.elements || []).filter((element) => !element.isDeleted).length > count;
      });
    }, { id: whiteboardId, count: baselineIds.length });
    await page.locator('.wb-board').click({ position: { x: 400, y: 300 } });
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Z' : 'Control+Z');
    await page.locator('.wb-board').evaluate((board) => board.flush());
    await page.waitForFunction(({ id, expected }) => {
      return window.NH.api.whiteboards.readState(id).then((state) => {
        const scene = JSON.parse(state.json || '{}'),
          ids = (scene.elements || [])
            .filter((element) => !element.isDeleted)
            .map((element) => String(element.id))
            .sort();
        return JSON.stringify(ids) === JSON.stringify(expected);
      });
    }, { id: whiteboardId, expected: baselineIds });

    await mockAi(['flowchart LR\n  A -->', 'flowchart LR\n  A[Retry] --> B[Success]']);
    await page.locator('.wb-mermaid-ai').click();
    await page.getByLabel('Diagram request').fill('Retry an invalid first result');
    await page.locator('.modal .modal-actions button.primary').click();
    await page.locator('.wb-mermaid-preview svg').waitFor();
    const retryCalls = await page.evaluate(() => window.__whiteboardMermaidAi.calls);
    assert.equal(retryCalls.length, 2, 'AI generation must retry at most once');
    assert.ok(
      retryCalls[1].instruction.length > retryCalls[0].instruction.length,
      'the retry must include the converter error'
    );
    assert.deepEqual(await activeIds(whiteboardId), baselineIds, 'a successful retry must wait for explicit insertion');
    await page.getByRole('button', { name: 'Insert diagram', exact: true }).click();
    await page.waitForFunction(({ id, count }) => {
      return window.NH.api.whiteboards.readState(id).then((state) => {
        const scene = JSON.parse(state.json || '{}');
        return (scene.elements || []).filter((element) => !element.isDeleted).length > count;
      });
    }, { id: whiteboardId, count: baselineIds.length });
    await page.locator('.wb-board').click({ position: { x: 400, y: 300 } });
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Z' : 'Control+Z');
    await page.locator('.wb-board').evaluate((board) => board.flush());
    await page.waitForFunction(({ id, expected }) => {
      return window.NH.api.whiteboards.readState(id).then((state) => {
        const scene = JSON.parse(state.json || '{}'),
          ids = (scene.elements || [])
            .filter((element) => !element.isDeleted)
            .map((element) => String(element.id))
            .sort();
        return JSON.stringify(ids) === JSON.stringify(expected);
      });
    }, { id: whiteboardId, expected: baselineIds });

    await mockAi(['flowchart LR\n  A[New] --> B[Board]']);
    await page.locator('.wb-mermaid-ai').click();
    await page.getByLabel('Diagram request').fill('Create a new board diagram');
    await page.locator('.wb-mermaid-ai-target select').selectOption('new');
    await page.getByLabel('New whiteboard title').fill('AI generated board');
    await page.locator('.modal .modal-actions button.primary').click();
    await page.locator('.wb-mermaid-preview svg').waitFor();
    await page.getByRole('button', { name: 'Open new whiteboard', exact: true }).click();
    await page.locator('.wb-mermaid-preview svg').waitFor();
    const newWhiteboardId = await page.evaluate(() => window.NH.router.parse().sel);
    assert(newWhiteboardId && newWhiteboardId !== whiteboardId);
    assert.equal((await page.evaluate((id) => window.NH.api.items.get(id), newWhiteboardId)).title, 'AI generated board');
    await page.getByRole('button', { name: 'Insert diagram', exact: true }).click();
    await page.waitForFunction(async (id) => {
      const scene = JSON.parse((await window.NH.api.whiteboards.readState(id)).json || '{}');
      return (scene.elements || []).some((element) => !element.isDeleted);
    }, newWhiteboardId);
    assert.deepEqual(
      await activeIds(whiteboardId),
      baselineIds,
      'new-board generation must leave the original whiteboard unchanged'
    );

    await page.evaluate((id) => window.NH.router.go('all', '', id), whiteboardId);
    await page.waitForFunction((id) => window.NH.router.parse().sel === id, whiteboardId);
    await page.locator('.wb-mermaid-import').waitFor();
    await page.getByRole('button', { name: 'Import Mermaid diagram', exact: true }).click();
    await page.getByLabel('Mermaid source').fill(
      'pie title Pets\n  "Cats": 50\n  "Dogs": 50'
    );
    await page.getByRole('button', { name: 'Create preview', exact: true }).click();
    await page.locator('.wb-mermaid-preview svg').waitFor();
    await page.getByText('inserted as a labeled image', { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Insert diagram', exact: true }).click();
    await page.waitForFunction(async (id) => {
      const scene = JSON.parse((await window.NH.api.whiteboards.readState(id)).json || '{}');
      return (scene.elements || []).some((element) => element.type === 'image' && !element.isDeleted);
    }, whiteboardId);
    const fallback = await page.evaluate(async (id) => {
      const scene = JSON.parse((await window.NH.api.whiteboards.readState(id)).json);
      return {
        elements: scene.elements.filter((element) => !element.isDeleted),
        files: Object.keys(scene.files || {})
      };
    }, whiteboardId);
    assert(fallback.elements.some((element) => element.type === 'text' && element.text === 'Mermaid diagram image fallback'));
    assert(fallback.files.length > 0);

    await page.locator('.wb-board').click({ position: { x: 400, y: 300 } });
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Z' : 'Control+Z');
    await page.waitForFunction(({ id, expected }) => {
      return window.NH.api.whiteboards.readState(id).then((state) => {
        const scene = JSON.parse(state.json || '{}'),
          ids = (scene.elements || [])
            .filter((element) => !element.isDeleted)
            .map((element) => String(element.id))
            .sort();
        return JSON.stringify(ids) === JSON.stringify(expected);
      });
    }, { id: whiteboardId, expected: baselineIds });
    assert.deepEqual(errors, []);
    console.log('Whiteboard Mermaid import, AI preview/retry, new-board routing, image fallback and undo passed.');
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
