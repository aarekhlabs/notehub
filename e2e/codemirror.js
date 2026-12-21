// CodeMirror regression checks for source search, Markdown parsing and view cleanup.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { fillSource, sourceEditor, sourceText } = require('./editorHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-codemirror-')),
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
    page.on('pageerror', (error) => errors.push(error.message));
    await page.waitForFunction(() => window.NHCodeMirror?.EditorView && window.NH?.store?.state.settings);
    const source = '# Searchable note\n\nNeedle alpha\n\nNeedle beta\n\n```javascript\nconst syntaxMarker = 1;\n```';
    const id = await page.evaluate(async (body) => {
      await window.NH.store.saveSettings({
        editorModes: 'markdown',
        tips: { enabled: false, asked: true, seen: {} }
      });
      const note = await window.NH.api.items.create({ type: 'note', title: 'CodeMirror test', body });
      await window.NH.store.refreshMeta();
      window.NH.router.go('all', '', note.id);
      return note.id;
    }, source);
    await page.getByRole('button', { name: 'Markdown', exact: true }).waitFor();
    assert.equal(await sourceText(page), source);
    await sourceEditor(page).click();
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+f' : 'Control+f');
    const findPanel = page.locator('.md-src .cm-search');
    await findPanel.waitFor();
    await findPanel.getByRole('textbox', { name: 'Find' }).click();
    await page.keyboard.type('Needle');
    await page.waitForFunction(() => document.querySelectorAll('.md-src .cm-searchMatch').length === 2);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await findPanel.waitFor({ state: 'detached' });
    assert.equal(await sourceText(page), source);

    const folded = await sourceEditor(page).evaluate((content) => {
      const view = window.NHCodeMirror.EditorView.findFromDOM(content);
      const gutter = view.dom.querySelectorAll('.cm-foldGutter .cm-gutterElement').length;
      window.NHCodeMirror.foldAll(view);
      return { gutter, ranges: window.NHCodeMirror.foldedRanges(view.state).size };
    });
    assert.ok(folded.gutter > 0, 'fold gutter is available for Markdown and fenced code');
    assert.ok(folded.ranges > 0, 'foldAll folds at least one source range');
    await fillSource(page, '- First item\n  - Nested item\n\n```text\n- Not a list\n```');
    const wrapping = await sourceEditor(page).evaluate((content) => {
      const lines = [...content.querySelectorAll('.cm-line')];
      return lines.map((line) => ({ text: line.textContent, indent: line.style.textIndent }));
    });
    assert.equal(wrapping.find((line) => line.text === '- First item').indent, '-2ch');
    assert.equal(wrapping.find((line) => line.text === '  - Nested item').indent, '-4ch');
    assert.equal(wrapping.find((line) => line.text === '- Not a list').indent, '');
    await page.evaluate((noteId) => window.NH.router.go('all', '', noteId + 100000), id);
    await page.waitForFunction(() => window.NHCodeMirror.releaseDetached && !document.querySelector('.md-src .cm-editor'));
    assert.deepEqual(errors, []);
    console.log('CodeMirror E2E passed: source editing, Markdown/fence parsing, search, folding and detached-view cleanup.');
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});