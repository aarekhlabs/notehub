// Isolated desktop checks for Search: one ranked list with wiki pages, titles first, the query syntax, sort and date
// filters, table and whiteboard text, wiki pages edited outside the app, and "Did you mean".
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-search-')),
    userData = path.join(temp, 'user-data'),
    root = path.join(temp, 'root'),
    ws = path.join(root, 'workspaces', 'default'),
    appRoot = path.resolve(__dirname, '..'),
    shots = process.env.NOTEHUB_SHOTS || '';
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(ws, 'workspace.json'), JSON.stringify({ name: 'Default' }));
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
    const ids = await page.evaluate(async () => {
      const NH = window.NH,
        api = NH.api;
      await NH.store.saveSettings({ wikiEnabled: true, tips: { enabled: false, asked: true, seen: {} } });
      const ana = await api.people.create({ name: 'Ana Lee' });
      const home = await api.lists.create({ name: 'Home stuff', kind: 'list' });
      await api.items.create({ type: 'note', title: 'Weekly notes', body: 'budget budget budget and the budget again' });
      const budget = await api.items.create({ type: 'note', title: 'Budget', body: 'numbers' });
      await api.items.create({ type: 'note', title: 'Palak', body: 'spinach recipe', tags: ['food'], personIds: [ana.id], listId: home.id });
      await api.items.create({ type: 'note', title: 'Soup', body: 'tomato recipe', tags: ['food'] });
      await api.items.create({ type: 'task', title: 'Buy spinach', body: 'recipe shopping' });
      const table = await api.items.create({ type: 'table', title: 'Inventory' });
      await api.tables.open(table.id, 'Inventory');
      await api.tables.saveData(table.id, { version: 1, nextId: 2, rows: [{ id: 1, name: 'Quokka plush' }] });
      const wb = await api.items.create({ type: 'whiteboard', title: 'Sketch' });
      await api.whiteboards.write(
        wb.id,
        JSON.stringify({ type: 'excalidraw', version: 2, elements: [{ id: 'a', type: 'text', text: 'Zebra crossing' }], appState: {}, files: {} })
      );
      await api.wiki.createWiki('Eng');
      await api.wiki.createPage('Eng', '', 'Setup');
      await api.wiki.write('Eng', 'Setup', '# Setup\n\nInstall the budget tool with care.');
      await NH.store.refreshMeta();
      NH.router.go('search');
      return { budget: budget.id };
    });
    const input = page.locator('.search-page .search-q');
    await input.waitFor();
    const hits = () =>
      page.evaluate(() => [...document.querySelectorAll('.search-hit .row b')].map((b) => b.textContent));
    const search = async (q) => {
      await input.fill(q);
      await page.waitForFunction(
        (q) => document.querySelector('.search-count') && document.querySelector('.search-q').value === q,
        q
      );
      await page.waitForTimeout(450);
      return hits();
    };

    // The hint names the syntax; Wiki pages is a type choice once the Wiki is on.
    assert.match(await page.locator('.search-hint').innerText(), /#tag.*@person.*type:task/);
    assert.equal(await page.locator('.search-types .chip', { hasText: 'Wiki pages' }).count(), 1);

    // One list: the title match first, the wiki page among the items, the snippet marks the word.
    let r = await search('budget');
    assert.equal(r[0], 'Budget', 'a title match comes first: ' + r);
    assert.deepEqual(r.slice().sort(), ['Budget', 'Setup', 'Weekly notes']);
    assert.ok(await page.locator('.search-hit', { hasText: 'Setup' }).locator('.pill', { hasText: 'Wiki' }).count());
    assert.ok(await page.locator('.search-hit mark', { hasText: 'budget' }).count());

    // Syntax.
    assert.deepEqual((await search('recipe -spinach')), ['Soup']);
    assert.deepEqual((await search('tomato OR spinach')).sort(), ['Buy spinach', 'Palak', 'Soup']);
    assert.deepEqual((await search('#food')).sort(), ['Palak', 'Soup']);
    assert.deepEqual(await search('@"Ana Lee"'), ['Palak']);
    assert.deepEqual(await search('recipe type:task'), ['Buy spinach']);
    assert.deepEqual(await search('recipe in:home'), ['Palak']);
    assert.deepEqual(await search('"care budget"'), [], 'a phrase needs its words in order');
    assert.deepEqual(await search('"budget tool"'), ['Setup']);

    // Table cells and whiteboard text (indexed once the save settles).
    assert.deepEqual(await search('quokka'), ['Inventory']);
    await page.waitForTimeout(1600);
    assert.deepEqual(await search('zebra'), ['Sketch']);

    // Type chips: Wiki pages only.
    await search('budget');
    await page.locator('.search-types .chip', { hasText: 'Wiki pages' }).click();
    await page.waitForTimeout(450);
    assert.deepEqual(await hits(), ['Setup']);
    await page.locator('.search-types .chip', { hasText: 'All' }).click();
    await page.waitForTimeout(450);

    // Sort by recently changed: the note just edited comes first.
    await page.evaluate((id) => window.NH.api.items.update(id, { body: 'numbers and budget' }), ids.budget);
    await page.evaluate(() => window.NH.api.items.update(1, { body: 'budget budget budget and the budget again, edited' }));
    await page.locator('.search-sort').selectOption('recent');
    r = await search('budget ');
    assert.equal(r[0], 'Weekly notes', 'recently changed first: ' + r);
    await page.locator('.search-sort').selectOption('best');

    // A changed-since filter: nothing was changed before today, so "Past day" keeps everything.
    await page.locator('.search-since').selectOption('1');
    r = await search('budget');
    assert.equal(r.length, 3);
    await page.locator('.search-since').selectOption('');

    // A wiki page edited outside the app is found by its new text.
    const f = path.join(ws, 'wikis', 'Eng', 'Setup.md');
    fs.writeFileSync(f, '# Setup\n\nNow about kubernetes.');
    await page.waitForTimeout(2200);
    assert.deepEqual(await search('kubernetes'), ['Setup']);

    // Did you mean: a misspelt word offers the closest known one; clicking it searches again.
    await search('kuberbetes');
    await page.locator('.search-suggest button', { hasText: 'kubernetes' }).waitFor();
    if (shots) await page.screenshot({ path: path.join(shots, 'search-suggest.png') });
    await page.locator('.search-suggest button').click();
    await page.waitForFunction(() => document.querySelector('.search-q').value === 'kubernetes');
    await page.waitForTimeout(450);
    assert.deepEqual(await hits(), ['Setup']);

    // Opening hits: a wiki page and an item.
    await page.locator('.search-hit', { hasText: 'Setup' }).click();
    await page.waitForFunction(() => location.hash.startsWith('#/wiki/Eng'));
    await page.evaluate(() => window.NH.router.go('search'));
    await input.waitFor();
    await search('budget');
    if (shots) await page.screenshot({ path: path.join(shots, 'search-results.png') });
    await page.locator('.search-hit', { hasText: 'Budget' }).first().click();
    await page.waitForFunction((id) => location.hash.includes('sel=' + id), ids.budget);

    // Link pickers use the same index: a page by the start of a word.
    assert.deepEqual((await page.evaluate(() => window.NH.api.wiki.search('kuber'))).map((x) => x.title), ['Setup']);

    assert.deepEqual(errors, []);
    console.log('search e2e passed');
  } finally {
    if (app) await app.close();

    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
