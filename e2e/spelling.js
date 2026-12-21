// Controlled OS suggestion data, real Chromium right-click targets and replacement/undo.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { _electron } = require('playwright');
const { fillSource, sourceEditor, sourceText } = require('./editorHelpers');

async function main() {
  const appRoot = path.resolve(__dirname, '..');
  const fixture = path.join(appRoot, '.e2e-spelling-' + process.pid + '-' + Date.now());
  const userData = path.join(fixture, 'user-data'), root = path.join(fixture, 'root');
  let app;
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(root, 'workspaces', 'default'), { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(root, 'workspaces', 'default', 'workspace.json'), JSON.stringify({ name: 'Default' }));
  try {
    app = await _electron.launch({
      executablePath: process.env.NOTEHUB_TEST_EXECUTABLE || require('electron'),
      args: process.env.NOTEHUB_TEST_EXECUTABLE ? [] : [appRoot], cwd: appRoot,
      env: { ...process.env, NOTEHUB_TEST_USER_DATA_DIR: userData }
    });
    let page = await app.firstWindow();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.waitForFunction(() => window.NH?.store?.state.settings);
    await app.evaluate(({ Menu, BrowserWindow }) => {
      const contents = BrowserWindow.getAllWindows()[0].webContents;
      BrowserWindow.getAllWindows()[0].focus();
      contents.focus();
      const build = Menu.buildFromTemplate.bind(Menu);
      Menu.buildFromTemplate = (template) => {
        global.spellingTemplate = template;
        const menu = build(template);
        global.spellingMenu = menu;
        menu.popup = () => {};
        return menu;
      };
      contents.on('context-menu', (_event, params) => { global.spellingParams = params; });
    });
    await app.evaluate(({ app }) => app.focus({ steal: true }));
    const original = 'speling **speling** speling';
    const noteId = await page.evaluate(async (body) => {
      const NH = window.NH;
      await NH.store.saveSettings({ editorModes: 'both', tips: { enabled: false, asked: true, seen: {} } });
      const note = await NH.api.items.create({ type: 'note', title: 'Spelling regression', body });
      await NH.store.refreshMeta();
      NH.router.go('all', '', note.id);
      return note.id;
    }, original);
    await page.locator('.md-visual.ProseMirror strong').click({ button: 'right' });
    assert.equal(await app.evaluate(() => global.spellingParams.isEditable), true);
    assert.ok(await app.evaluate(() => global.spellingTemplate.some((item) => item.label === 'Undo')));
    // The OS checker is disabled in this controlled window only. Chromium still creates
    // real misspelling markers; the test provider avoids OS preferences and dictionary writes.
    const appPath = await app.evaluate(({ app }) => app.getAppPath());
    const preload = path.join(fixture, 'spelling-preload.js');
    fs.writeFileSync(preload, [
      'require(' + JSON.stringify(path.join(appPath, 'src/main/preload.js')) + ');',
      "require('electron').webFrame.setSpellCheckProvider('en-US', {",
      "  spellCheck(words, callback) { callback(words.filter((word) => word === 'speling')); }",
      '});'
    ].join('\n'));
    await app.evaluate(async ({ BrowserWindow, app, Menu }, preload) => {
      const previous = BrowserWindow.getAllWindows()[0];
      const window = new BrowserWindow({
        width: 1280, height: 820,
        webPreferences: { preload, sandbox: false, contextIsolation: true, nodeIntegration: false, spellcheck: false }
      });
      const contents = window.webContents;
      const contextMenu = process.mainModule.require(app.getAppPath() + '/src/main/contextMenu.js');
      contents.on('context-menu', (_event, params) => {
        global.spellingParams = params;
        if (params.misspelledWord === 'speling') params.dictionarySuggestions = ['spelling'];
        Menu.buildFromTemplate(contextMenu(contents, params, (message) => { throw new Error(message); }))
          .popup({ window });
      });
      await window.loadURL(previous.webContents.getURL());
      previous.hide();
      window.focus();
    }, preload);
    page = app.windows()[1];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.waitForFunction(() => window.NH?.store?.state.settings);
    await page.evaluate((id) => window.NH.router.go('all', '', id), noteId);
    const visual = page.locator('.md-visual.ProseMirror');
    await visual.waitFor();
    await visual.click();
    await visual.locator('strong').evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });
    await page.keyboard.type('speling ');
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(1500);
    await visual.locator('strong').click({ button: 'right' });
    const params = await app.evaluate(() => ({
      word: global.spellingParams?.misspelledWord,
      editable: global.spellingParams?.isEditable,
      enabled: global.spellingParams?.spellcheckEnabled,
      selection: global.spellingParams?.selectionText,
      suggestions: global.spellingParams?.dictionarySuggestions,
      labels: global.spellingTemplate?.map((item) => item.label || item.role || item.type)
    }));
    assert.equal(params.word, 'speling', JSON.stringify(params));
    assert.ok(params.suggestions.includes('spelling'), JSON.stringify(params));
    assert.ok(params.labels.includes('Add to dictionary'));
    await app.evaluate(() => global.spellingTemplate.find((item) => item.label === 'spelling').click());
    await page.waitForFunction(() => document.querySelector('.md-visual strong')?.textContent === 'spelling');
    assert.equal(await visual.textContent(), 'speling spelling speling');
    await app.evaluate(({ BrowserWindow }) => {
      const item = global.spellingMenu.items.find((item) => item.label === 'Undo');
      item.click(item, BrowserWindow.getFocusedWindow(), {});
    });
    await page.waitForFunction(() => document.querySelector('.md-visual strong')?.textContent === 'speling');
    assert.equal(await visual.textContent(), 'speling speling speling');
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    const source = sourceEditor(page);
    assert.equal(await sourceText(page), original);
    await fillSource(page, 'Markdown history');
    await source.click({ button: 'right' });
    await app.evaluate(() => global.spellingTemplate.find((item) => item.label === 'Undo').click());
    await page.waitForFunction((body) => {
      const content = document.querySelector('.md-src .cm-content'),
        view = content && window.NHCodeMirror.EditorView.findFromDOM(content);
      return view?.state.doc.toString() === body;
    }, original);
    assert.equal(await sourceText(page), original);
    await app.evaluate(() => global.spellingTemplate.find((item) => item.label === 'Redo').click());
    await page.waitForFunction(() => {
      const content = document.querySelector('.md-src .cm-content'),
        view = content && window.NHCodeMirror.EditorView.findFromDOM(content);
      return view?.state.doc.toString() === 'Markdown history';
    });
    await fillSource(page, '`speling`\n\n```text\nspeling\n```');
    await page.getByRole('button', { name: 'Visual', exact: true }).click();
    assert.equal(await visual.locator('p code').getAttribute('spellcheck'), 'false');
    assert.equal(await visual.locator('pre').getAttribute('spellcheck'), 'false');
    assert.deepEqual(errors, []);
    console.log('Spelling: controlled Visual suggestions, native clicked-word replacement, formatting, menu history in both modes and code exclusions passed. OS-generated suggestions require manual verification.');
  } finally {
    if (app) await app.close();
    fs.rmSync(fixture, { recursive: true, force: true });
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
