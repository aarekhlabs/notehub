// Real-app editor refinement against a local, key-optional compatible provider. No external AI calls.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { _electron } = require('playwright');
const { fillSource, setSourceSelection, sourceEditor, sourceText } = require('./editorHelpers');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const appRoot = path.resolve(__dirname, '..'),
    fixture = path.join(appRoot, '.e2e-ai-refinement-' + process.pid + '-' + Date.now()),
    userData = path.join(fixture, 'user-data'),
    root = path.join(fixture, 'root'),
    requests = [];
  let app, responseText = 'Refined text', responseCode = 200, delayed = false, pending = null;
  const server = http.createServer((request, response) => {
    if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
      response.writeHead(404).end();
      return;
    }
    let raw = '';
    request.on('data', (part) => { raw += part; });
    request.on('end', () => {
      const body = JSON.parse(raw);
      requests.push(body);
      const answer = () => {
        response.writeHead(responseCode, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify(responseCode === 200
          ? { choices: [{ message: { role: 'assistant', content: responseText } }] }
          : { error: { message: 'Local provider failed' } }));
      };
      if (delayed) pending = answer;
      else answer();
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(root, 'workspaces', 'default'), { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(root, 'workspaces', 'default', 'workspace.json'), JSON.stringify({ name: 'Default' }));
  try {
    app = await _electron.launch({
      executablePath: require('electron'), args: [appRoot], cwd: appRoot,
      env: { ...process.env, NOTEHUB_TEST_USER_DATA_DIR: userData }
    });
    assert.equal(path.resolve(await app.evaluate(({ app }) => app.getPath('userData'))), path.resolve(userData));
    const page = await app.firstWindow(), errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.waitForFunction(() => window.NH?.api && window.NH.store.state.settings);
    const ids = await page.evaluate(async (port) => {
      const NH = window.NH;
      await NH.store.saveSettings({ aiEnabled: true, editorModes: 'both', tips: { enabled: false, asked: true, seen: {} } });
      await NH.api.ai.configure({
        active: 'compatible', providers: { compatible: { model: 'local-test', baseUrl: 'http://127.0.0.1:' + port + '/v1' } }
      });
      const note = await NH.api.items.create({ type: 'note', title: 'Refinement regression', body: 'repeat **repeat** repeat' });
      const other = await NH.api.items.create({ type: 'note', title: 'Other refinement page', body: 'Unrelated text' });
      await NH.store.refreshMeta();
      NH.router.go('all', '', note.id);
      return { note: note.id, other: other.id };
    }, port);
    const originalHistory = await page.evaluate(() => window.NH.api.ai.history());
    const modal = page.locator('.ai-refine-modal'), visual = page.locator('.md-visual.ProseMirror');
    const button = (name) => modal.getByRole('button', { name, exact: true });
    const open = async () => {
      await page.getByRole('button', { name: 'Refine text with AI', exact: true }).click();
      await modal.waitFor();
      await page.waitForFunction(() => ![...document.querySelectorAll('.ai-refine-modal button')]
        .find((button) => button.textContent === 'Refine')?.disabled);
    };
    const generate = async (proposal) => {
      responseText = proposal;
      await button('Refine').click();
      await page.waitForFunction(() => ![...document.querySelectorAll('.ai-refine-modal button')]
        .find((button) => button.textContent === 'Replace')?.disabled);
    };
    const source = async () => {
      await page.getByRole('button', { name: 'Markdown', exact: true }).click();
      return sourceEditor(page);
    };
    const undo = async (target) => {
      await target.focus();
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
    };

    await visual.waitFor();
    // Selection is scoped to the second repeated word and retains its Markdown mark.
    await visual.locator('strong').evaluate((element) => {
      element.closest('.ProseMirror').focus();
      const range = document.createRange();
      range.selectNodeContents(element);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });
    await open();
    assert.equal(await modal.locator('.ai-refine-source').first().textContent(), '**repeat**');
    await generate('**clear**');
    assert.equal(await visual.textContent(), 'repeat repeat repeat');
    await button('Replace').click();
    assert.equal(await visual.textContent(), 'repeat clear repeat');
    assert.equal(await visual.locator('strong').textContent(), 'clear');
    await undo(visual);
    await source();
    assert.equal(await sourceText(page), 'repeat **repeat** repeat');

    const textarea = sourceEditor(page);
    const special = '# Heading\n\n- [ ] **Task** with [link](https://example.invalid)\n  - Child `code`\n\n```js\nconst n = 1;\n```\n\n[[Reference]]';
    await fillSource(page, special);
    await setSourceSelection(page, 0);
    await open();
    assert.equal(await modal.locator('.ai-refine-source').first().textContent(), special);
    await generate(special.replace('Heading', 'Clear heading'));
    await button('Cancel').click();
    assert.equal(await sourceText(page), special);
    await open();
    await generate(special.replace('Heading', 'Clear heading'));
    await button('Replace').click();
    assert.equal(await sourceText(page), special.replace('Heading', 'Clear heading'));
    await undo(textarea);
    assert.equal(await sourceText(page), special);

    await fillSource(page, 'repeat repeat repeat');
    await setSourceSelection(page, 7, 13);
    await open();
    assert.equal(await modal.locator('.ai-refine-source').first().textContent(), 'repeat');
    await generate('clear');
    await button('Replace').click();
    assert.equal(await sourceText(page), 'repeat clear repeat');
    await undo(textarea);
    assert.equal(await sourceText(page), 'repeat repeat repeat');
    await fillSource(page, 'repeat **repeat** repeat');
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.locator('.md-prev strong').evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });
    await open();
    assert.equal(await modal.locator('.ai-refine-source').first().textContent(), '**repeat**');
    await generate('**clear**');
    await button('Replace').click();
    assert.equal(await page.locator('.md-prev strong').textContent(), 'clear');
    await source();
    await undo(textarea);
    assert.equal(await sourceText(page), 'repeat **repeat** repeat');

    // Visual whole-body replacement uses parsed nodes; native undo restores exact source bytes.
    await fillSource(page, special + '\n');
    await page.getByRole('button', { name: 'Visual', exact: true }).click();
    await visual.click();
    await page.keyboard.press('ArrowRight');
    await open();
    assert.equal(await modal.locator('.ai-refine-source').first().textContent(), special + '\n');
    await generate(special.replace('Heading', 'Clear heading'));
    await button('Replace').click();
    assert.equal(await visual.locator('h1').textContent(), 'Clear heading');
    await undo(visual);
    await source();
    assert.equal(await sourceText(page), special + '\n');
    for (const [selector, original, proposal, expected] of [
      ['h1', '# Heading', '# Selected heading', 'Selected heading'],
      ['pre code', '```js\nconst n = 1;\n```', '```js\nconst n = 2;\n```', 'const n = 2;']
    ]) {
      await fillSource(page, special);
      await page.getByRole('button', { name: 'Visual', exact: true }).click();
      await visual.locator(selector).evaluate((element) => {
        element.closest('.ProseMirror').focus();
        const range = document.createRange();
        range.selectNodeContents(element);
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
      });
      await open();
      assert.equal(await modal.locator('.ai-refine-source').first().textContent(), original);
      await generate(proposal);
      await button('Replace').click();
      assert.equal((await visual.locator(selector).textContent()).trim(), expected);
      await undo(visual);
      await source();
      assert.equal(await sourceText(page), special);
    }
    await fillSource(page, special + '\n');

    // Tab changes invalidate even if the underlying text did not change.
    await setSourceSelection(page, 0);
    await open();
    await generate('Must not replace');
    await page.evaluate(() => [...document.querySelectorAll('.md .tab')]
      .find((element) => element.textContent === 'Preview').click());
    assert.equal(await button('Replace').isDisabled(), true);
    await button('Cancel').click();
    await open();
    assert.equal(await modal.locator('.ai-refine-source').first().textContent(), special + '\n');
    await generate('Preview refinement');
    await button('Replace').click();
    assert.equal((await page.locator('.md-prev').textContent()).trim(), 'Preview refinement');
    await source();
    assert.equal(await sourceText(page), 'Preview refinement');
    await undo(textarea);
    assert.equal(await sourceText(page), special + '\n');

    // An edit made while the provider is delayed must survive the response.
    delayed = true;
    await open();
    const before = requests.length;
    await button('Refine').click();
    while (requests.length === before) await new Promise((resolve) => setTimeout(resolve, 20));
    await fillSource(page, special + '\n\nUnrelated edit');
    pending();
    pending = null;
    delayed = false;
    await modal.getByRole('alert').filter({ hasText: 'The editor changed' }).waitFor();
    assert.equal(await button('Replace').isDisabled(), true);
    await button('Cancel').click();
    assert.equal(await sourceText(page), special + '\n\nUnrelated edit');

    // Navigation invalidates the original editor and never affects the next note.
    delayed = true;
    await open();
    const navigationBefore = requests.length;
    await button('Refine').click();
    while (requests.length === navigationBefore) await new Promise((resolve) => setTimeout(resolve, 20));
    await page.evaluate((id) => window.NH.router.go('all', '', id), ids.other);
    pending();
    pending = null;
    delayed = false;
    await modal.getByRole('alert').filter({ hasText: 'The editor changed' }).waitFor();
    assert.equal(await button('Replace').isDisabled(), true);
    await button('Cancel').click();
    await page.waitForFunction(() => document.querySelector('.ttl-in')?.value === 'Other refinement page');
    await source();
    assert.equal(await sourceText(page), 'Unrelated text');

    // Close cancels only the refinement; failures are visible and do not mutate content.
    delayed = true;
    const independentBefore = requests.length;
    await page.evaluate(() => {
      window.refinementTestOther = window.NH.api.ai.refine({
        id: 'e2e-independent', text: 'Independent request', action: 'grammar', instruction: ''
      });
    });
    while (requests.length === independentBefore) await new Promise((resolve) => setTimeout(resolve, 20));
    const independentAnswer = pending;
    await setSourceSelection(page, 0);
    await open();
    const closeBefore = requests.length;
    await button('Refine').click();
    while (requests.length === closeBefore) await new Promise((resolve) => setTimeout(resolve, 20));
    await modal.getByRole('button', { name: 'Close', exact: true }).click();
    await page.waitForFunction(async () => (await window.NH.api.ai.status()).refining === 1);
    pending?.();
    independentAnswer();
    await page.evaluate(async () => { await window.refinementTestOther; delete window.refinementTestOther; });
    await page.waitForFunction(async () => (await window.NH.api.ai.status()).refining === 0);
    pending = null;
    delayed = false;
    responseCode = 500;
    await open();
    await button('Refine').click();
    await page.waitForFunction(() => document.querySelector('.ai-refine-error')?.textContent.length > 0);
    assert.equal(await button('Replace').isDisabled(), true);
    await button('Cancel').click();
    assert.equal(await sourceText(page), 'Unrelated text');
    responseCode = 200;
    for (const [action, parameter] of [['tone', 'Friendly'], ['translate', 'French'], ['custom', 'Keep the key facts']]) {
      await open();
      await modal.getByRole('combobox', { name: 'Action', exact: true }).selectOption(action);
      assert.equal(await button('Refine').isDisabled(), true);
      await modal.locator('.ai-refine-parameter').fill(parameter);
      await generate('Refined parameter text');
      const payload = JSON.parse(requests.at(-1).messages.at(-1).content);
      assert.equal(payload.instruction, parameter);
      assert.equal(payload.sourceText, 'Unrelated text');
      await button('Cancel').click();
    }
    await page.getByRole('button', { name: 'Switch to split view', exact: true }).click();
    await setSourceSelection(page, 0);
    await open();
    assert.equal(await modal.locator('.ai-refine-source').first().textContent(), 'Unrelated text');
    await generate('Split refinement');
    await button('Replace').click();
    assert.equal(await sourceText(page), 'Split refinement');
    assert.equal((await page.locator('.md-prev').textContent()).trim(), 'Split refinement');
    await undo(textarea);
    assert.equal(await sourceText(page), 'Unrelated text');
    assert.deepEqual(await page.evaluate(() => window.NH.api.ai.history()), originalHistory);
    responseText = '';
    await open();
    await button('Refine').click();
    await page.waitForFunction(() => document.querySelector('.ai-refine-error')?.textContent.length > 0);
    assert.equal(await button('Replace').isDisabled(), true);
    await button('Cancel').click();
    assert.equal(await sourceText(page), 'Unrelated text');
    // With no provider in use, Refine does not open a dialog that can only fail: a note at the button says why and
    // leads to Settings > AI assistant.
    const closeNote = () =>
      page.waitForFunction(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return !document.querySelector('.ctxmenu');
      });
    // Clearing the model leaves no provider set up, so none is in use (the only set-up provider would be chosen again).
    await page.evaluate(() => window.NH.api.ai.configure({ providers: { compatible: { model: '' } } }));
    await page.getByRole('button', { name: 'Refine text with AI', exact: true }).click();
    await page.locator('.ctxmenu .mi-note', { hasText: 'No AI provider is set up' }).waitFor();
    assert.equal(await page.locator('.ctxmenu .mi', { hasText: 'Set up AI' }).count(), 1);
    assert.equal(await modal.count(), 0);
    await closeNote();
    await page.evaluate(() => window.NH.api.ai.configure({ active: 'compatible', providers: { compatible: { model: 'local-test' } } }));
    // The browser preview has no provider transport: the note says so and nothing is sent.
    const browserBefore = requests.length;
    await page.evaluate(() => {
      window.__realStatus = window.NH.api.ai.status;
      window.NH.api.ai.status = async () => ({ unavailable: true });
    });
    await page.locator('.ai-refine-button').first().click();
    await page.locator('.ctxmenu .mi-note', { hasText: 'AI works in the desktop app' }).waitFor();
    await page.evaluate(() => { window.NH.api.ai.status = window.__realStatus; });
    await closeNote();
    assert.equal(await modal.count(), 0);
    assert.equal(requests.length, browserBefore);

    for (const request of requests) {
      assert.ok(!request.tools || request.tools.length === 0, 'Refinement must not enable tools');
      assert.ok(!JSON.stringify(request).includes('Other refinement page'), 'No route/title context');
    }
    for (const theme of ['light', 'dark', 'solarized']) {
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
        document.documentElement.classList.toggle('dark', theme === 'dark');
      }, theme);
      await resizeWindow(app, page, 620, 800);
      await open();
      assert.ok(await modal.evaluate((element) => element.getBoundingClientRect().width <= window.innerWidth));
      await button('Cancel').click();
    }
    assert.deepEqual(errors, []);
    console.log('AI refinement E2E passed: scoped selections, full body, formatting, Cancel, Undo, stale edits/navigation, failures, themes.');
  } finally {
    if (app) await app.close();
    pending?.();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(fixture, { recursive: true, force: true });
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
