// Isolated desktop regression checks: mixed nested tasks, toolbar selection, persistence and checkbox alignment.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { fillSource, setSourceSelection, sourceText } = require('./editorHelpers');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-checkboxes-')),
    userData = path.join(temp, 'user-data'),
    root = path.join(temp, 'root'),
    appRoot = path.resolve(__dirname, '..'),
    mixed = '- [ ] Parent\n  - [ ] Child\n    - [x] Grandchild\n    - Ordinary sibling\n  - Ordinary child\n- Ordinary parent';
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
    assert.equal(path.resolve(await app.evaluate(({ app }) => app.getPath('userData'))), path.resolve(userData));
    const page = await app.firstWindow(),
      errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.waitForFunction(() => window.NH && window.NH.api && window.NH.store.state.settings);
    const ids = await page.evaluate(async (body) => {
      await window.NH.store.saveSettings({
        editorModes: 'both',
        editorText: { fontSize: 24, fontFace: 'default', lineHeight: 1.5, paraSpacing: 0.5 },
        tips: { enabled: false, asked: true, seen: {} }
      });
      const note = await window.NH.api.items.create({ type: 'note', title: 'Checkbox regression', body }),
        other = await window.NH.api.items.create({ type: 'note', title: 'Other page', body: 'Other content' });
      await window.NH.store.refreshMeta();
      window.NH.router.go('all', '', note.id);
      return { note: note.id, other: other.id };
    }, mixed);
    const visual = page.locator('.md-visual.ProseMirror');
    await visual.waitFor();
    assert.equal(await visual.locator('input[type=checkbox]').count(), 3);
    for (let pass = 0; pass < 3; pass++) {
      await page.getByRole('button', { name: 'Markdown', exact: true }).click();
      assert.equal(await sourceText(page), mixed);
      await page.getByRole('button', { name: 'Visual', exact: true }).click();
      assert.equal(await visual.locator('input[type=checkbox]').count(), 3);
    }
    await visual.locator('p', { hasText: /^Child$/ }).locator('../..').locator(':scope > label input').check();
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    const checked = mixed.replace('- [ ] Child', '- [x] Child');
    assert.equal(await sourceText(page), checked);
    await page.evaluate((id) => window.NH.router.go('all', '', id), ids.other);
    await page.waitForFunction(() => document.querySelector('.ttl-in')?.value === 'Other page');
    await page.evaluate((id) => window.NH.router.go('all', '', id), ids.note);
    await page.waitForFunction(() => document.querySelector('.ttl-in')?.value === 'Checkbox regression');
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    assert.equal(await sourceText(page), checked);
    assert.equal(await page.evaluate(async (id) => (await window.NH.api.items.get(id)).body, ids.note), checked);

    await fillSource(page, '- First\n  - Child\n  - Sibling\n- Second');
    await page.getByRole('button', { name: 'Visual', exact: true }).click();
    await visual.locator('p', { hasText: /^First$/ }).click();
    await page.getByRole('button', { name: 'Task list', exact: true }).click();
    assert.equal(await visual.locator('input[type=checkbox]').count(), 1);
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    assert.equal(await sourceText(page), '- [ ] First\n  - Child\n  - Sibling\n- Second');
    await page.getByRole('button', { name: 'Visual', exact: true }).click();
    await visual.locator('p', { hasText: /^Child$/ }).click();
    await page.getByRole('button', { name: 'Task list', exact: true }).click();
    assert.equal(await visual.locator('input[type=checkbox]').count(), 2);
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    const converted = '- [ ] First\n  - [ ] Child\n  - Sibling\n- Second';
    assert.equal(await sourceText(page), converted);
    await page.getByRole('button', { name: 'Visual', exact: true }).click();
    await visual.locator('p', { hasText: /^Child$/ }).evaluate((paragraph) => {
      paragraph.closest('.ProseMirror').focus();
      const range = document.createRange();
      range.selectNodeContents(paragraph);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await page.getByRole('button', { name: 'Task list', exact: true }).click();
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    assert.equal(await sourceText(page), '- [ ] First\n  - Child\n  - Sibling\n- Second');
    await fillSource(page, converted);
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.locator('.md-prev input[type=checkbox]').nth(1).check();
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    assert.equal(await sourceText(page), converted.replace('- [ ] Child', '- [x] Child'));
    await fillSource(page, converted);

    for (const [theme, fontSize, lineHeight, paraSpacing] of [
      ['light', 14, 1.2, 0],
      ['dark', 24, 1.5, 0.5],
      ['solarized', 18, 2, 1]
    ]) {
      await page.evaluate(async ({ theme, fontSize, lineHeight, paraSpacing }) => {
        document.documentElement.dataset.theme = theme;
        document.documentElement.classList.toggle('dark', theme === 'dark');
        await window.NH.store.saveSettings({ editorText: { fontSize, lineHeight, paraSpacing } });
        window.NH.applyAppearance();
      }, { theme, fontSize, lineHeight, paraSpacing });
      for (const mode of ['Visual', 'Preview']) {
        await page.getByRole('button', { name: mode, exact: true }).click();
        const offsets = await page.evaluate((mode) => {
          const root = document.querySelector(mode === 'Visual' ? '.md-visual.ProseMirror' : '.md-prev'),
            boxes = root.querySelectorAll('input[type=checkbox]');
          return [...boxes].map((box) => {
            const li = box.closest('li'),
              paragraph = mode === 'Visual' ? li.querySelector(':scope > div > p') : li,
              range = document.createRange(),
              text = [...paragraph.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
            range.setStart(text, 0);
            range.setEnd(text, Math.min(5, text.textContent.length));
            const rect = range.getBoundingClientRect(),
              checkbox = box.getBoundingClientRect();
            return Math.abs(checkbox.y + checkbox.height / 2 - rect.y - rect.height / 2);
          });
        }, mode);
        assert.equal(offsets.length, 2);
        assert.ok(offsets.every((offset) => offset < 4), mode + ' checkbox vertical offsets: ' + offsets);
      }
    }
    await resizeWindow(app, page, 620, 800);
    assert.equal(await page.locator('.md-prev input[type=checkbox]').count(), 2);
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    await fillSource(page, '- [ ]\n  - [ ] Nested\n- Normal');
    await page.getByRole('button', { name: 'Visual', exact: true }).click();
    assert.equal(await visual.locator('input[type=checkbox]').count(), 2);
    await visual.locator('input[type=checkbox]').first().check();
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    assert.equal(await sourceText(page), '- [x]\n  - [ ] Nested\n- Normal');
    const nested = '- Parent\n  - Child';
    await fillSource(page, nested);
    await setSourceSelection(page, nested.length);
    await page.getByRole('button', { name: 'Diagram', exact: true }).click();
    assert.match(await sourceText(page), /  - Child\n    ```mermaid\n    flowchart/);
    await fillSource(page, nested);
    await page.getByRole('button', { name: 'Visual', exact: true }).click();
    await visual.locator('p', { hasText: /^Child$/ }).click();
    await page.getByRole('button', { name: 'Diagram', exact: true }).click();
    assert.equal(await visual.locator('li li > .rich-embed').count(), 1);
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    assert.match(await sourceText(page), /  - Child\n\n    ```mermaid/);
    await fillSource(page, '- ```mermaid\n  flowchart LR\n    A --> B\n  ```');
    await page.getByRole('button', { name: 'Visual', exact: true }).click();
    assert.equal(await visual.locator('li > .rich-embed').count(), 1);
    assert.equal(await visual.locator('li > p:first-child').evaluate((p) => getComputedStyle(p).display), 'none');
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    await page.evaluate(async () => {
      await window.NH.api.people.create({ name: 'Editor Person' });
      await window.NH.store.refreshMeta();
    });
    await fillSource(page, '');
    await setSourceSelection(page, 0);
    await page.keyboard.type('@Edit');
    await page.locator('.cmd-row', { hasText: 'Editor Person' }).waitFor();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    assert.equal(await page.locator('.cmd-menu').count(), 0);
    assert.equal(await sourceText(page), '@Editor Person');
    await page.getByRole('button', { name: 'Switch to split view' }).click();
    assert.equal(await page.getByRole('button', { name: 'Switch to tabs view' }).count(), 1);
    await page.getByRole('button', { name: 'Switch to tabs view' }).click();
    await page.getByRole('button', { name: 'Visual', exact: true }).click();
    await visual.click();
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+a' : 'Control+a');
    await page.keyboard.type('@Edit');
    await page.locator('.cmd-row', { hasText: 'Editor Person' }).waitFor();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    assert.equal(await page.locator('.cmd-menu').count(), 0);
    assert.equal(await visual.textContent(), '@Editor Person');
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    const listAlignment = '- [ ] Task\n\n9. Nine\n10. [ ] Ordered task\n11. Eleven\n\nMarker check\n\n100. Hundred\n\n- Bullet\n  1. Nested number with words that wrap on a narrow editor\n  2. Second number\n  - Nested bullet with words that wrap on a narrow editor\n  - [ ] Nested task with words that wrap on a narrow editor';
    await fillSource(page, listAlignment);
    await page.getByRole('button', { name: 'Visual', exact: true }).click();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('DOM.enable');
    const rootNode = (await cdp.send('DOM.getDocument')).root.nodeId;
    const marker = async (selector) => {
      const nodeId = (await cdp.send('DOM.querySelector', { nodeId: rootNode, selector })).nodeId,
        node = (await cdp.send('DOM.describeNode', { nodeId, depth: 2 })).node,
        pseudo = node.pseudoElements.find((element) => element.pseudoType === 'marker'),
        box = (await cdp.send('DOM.getBoxModel', { nodeId: pseudo.nodeId })).model.content,
        accessible = (await cdp.send('Accessibility.getPartialAXTree',
          { nodeId: pseudo.nodeId, fetchRelatives: false })).nodes[0].name.value;
      return { left: box[0], right: box[2], accessible };
    };
    const ordered = '.md-visual.ProseMirror > ol[start="9"] > li:first-child',
      orderedTask = '.md-visual.ProseMirror > ol[start="9"] > li[data-checked]',
      hundred = '.md-visual.ProseMirror > ol[start="100"] > li:first-child',
      task = '.md-visual.ProseMirror > ul > li[data-checked]',
      bullet = '.md-visual.ProseMirror > ul:not([data-type]) > li',
      nestedOrdered = bullet + ' > ol > li:first-child',
      nestedBullet = bullet + ' > ul > li:not([data-checked]):first-child',
      nestedTask = bullet + ' > ul > li[data-checked]';
    for (const [theme, fontSize, fontFace] of [
      ['light', 14, 'default'], ['dark', 24, 'mono'], ['solarized', 18, 'default'], ['light', 24, 'georgia']
    ]) {
      await page.evaluate(async ({ theme, fontSize, fontFace }) => {
        document.documentElement.dataset.theme = theme;
        document.documentElement.classList.toggle('dark', theme === 'dark');
        await window.NH.store.saveSettings({ editorText: { fontSize, fontFace, lineHeight: 1.5 } });
        window.NH.applyAppearance();
      }, { theme, fontSize, fontFace });
      for (const selectors of [[task, ordered, orderedTask, hundred, bullet], [nestedOrdered, nestedBullet, nestedTask]]) {
        const textStarts = await Promise.all(selectors.map((selector) => page.locator(selector)
          .evaluate((item) => {
            const paragraph = item.querySelector(':scope > p, :scope > div > p'),
              range = document.createRange();
            range.selectNodeContents(paragraph);
            return range.getClientRects()[0].left;
          })));
        assert.ok(Math.max(...textStarts) - Math.min(...textStarts) < 1,
          `${theme} ${fontSize}px ${fontFace}: list text starts ${textStarts}`);
      }
      const hundredMarker = await marker(hundred);
      const editorLeft = await visual.evaluate((element) => element.getBoundingClientRect().left);
      assert.ok(hundredMarker.left >= editorLeft,
        `${theme} ${fontSize}px ${fontFace}: marker left ${hundredMarker.left}, editor left ${editorLeft}`);
      const taskAlignment = await visual.evaluate((root) => {
        const tasks = [...root.querySelectorAll('li[data-checked]')];
        return tasks.map((item) => {
          const box = item.querySelector('input').getBoundingClientRect(),
            paragraph = item.querySelector(':scope > div > p'),
            range = document.createRange();
          range.setStart(paragraph.firstChild, 0);
          range.setEnd(paragraph.firstChild, Math.min(5, paragraph.firstChild.textContent.length));
          const text = range.getBoundingClientRect();
          return { boxLeft: box.left, textLeft: text.left, vertical: Math.abs(box.y + box.height / 2 - text.y - text.height / 2) };
        });
      });
      assert.equal(taskAlignment.length, 3);
      assert.ok(Math.abs(taskAlignment[0].boxLeft - taskAlignment[1].boxLeft) < 2);
      assert.ok(Math.abs(taskAlignment[0].textLeft - taskAlignment[1].textLeft) < 2);
      assert.ok(taskAlignment.every((task) => task.vertical < 4));
      for (const selector of [nestedOrdered, nestedBullet, nestedTask]) {
        const lines = await page.locator(selector).evaluate((item) => {
          const paragraph = item.querySelector(':scope > p, :scope > div > p'),
            range = document.createRange();
          range.selectNodeContents(paragraph);
          return [...range.getClientRects()].filter((rect) => rect.height > 0).map((rect) => rect.left);
        });
        assert.ok(lines.length <= 1 || Math.max(...lines) - Math.min(...lines) < 1,
          `${theme} ${fontSize}px ${fontFace}: wrapped list text starts ${lines}`);
      }
    }
    assert.equal((await marker(ordered)).accessible.trim(), '9.');
    assert.equal((await marker('.md-visual.ProseMirror > ol[start="9"] > li:nth-child(3)')).accessible.trim(), '11.');
    assert.equal((await marker(hundred)).accessible.trim(), '100.');
    assert.equal((await marker(nestedOrdered)).accessible.trim(), '1.');
    await visual.locator(':scope > ol[start="9"] > li[data-checked] input[type=checkbox]').check();
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    assert.equal(await sourceText(page),
      listAlignment.replace('\n9. Nine', '\n 9. Nine').replace('10. [ ] Ordered task', '10. [x] Ordered task'));
    assert.deepEqual(errors, []);
    console.log('Checkbox E2E passed: mixed nesting, mode round trips, page reopening, toolbar scope and alignment.');
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
