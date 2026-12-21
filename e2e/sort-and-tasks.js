// End-to-end: Sort on type and list pages (W6), and checkbox lines made into tasks (W4): Make a task in Visual, the bulk
// "Create tasks from unchecked items", and the checkbox following its task when the task is ticked in the list.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { sourceText } = require('./editorHelpers');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-sort-tasks-')),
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
    await resizeWindow(app, page, 1600, 900);
    await page.waitForFunction(() => window.NH && window.NH.api && window.NH.store.state.settings);
    const ids = await page.evaluate(async () => {
      const api = window.NH.api;
      await window.NH.store.saveSettings({ editorModes: 'both', tips: { enabled: false, asked: true, seen: {} } });
      const work = await api.lists.create({ name: 'Work', kind: 'list' });
      // Made in this order, so "Recently changed" puts Cherry first; due dates and titles give other orders.
      const banana = await api.items.create({ type: 'task', title: 'Banana', listId: work.id, due: '2030-03-01' });
      const apple = await api.items.create({ type: 'task', title: 'apple', listId: work.id, due: '2030-01-01' });
      const cherry = await api.items.create({ type: 'task', title: 'Cherry', listId: work.id });
      const note = await api.items.create({
        type: 'note',
        title: 'Meeting',
        body: '- [ ] Book room\n- [ ] Send invite\n- [ ] Order lunch',
        listId: work.id
      });
      await window.NH.store.refreshMeta();
      return { work: work.id, banana: banana.id, apple: apple.id, cherry: cherry.id, note: note.id };
    });
    const sortTo = async (label) => {
      await page.locator('.sort-btn').click();
      await page.locator('.ctxmenu .mi', { hasText: label }).click();
    };
    const titles = (selector) => page.$$eval(selector, (rows) => rows.map((row) => row.textContent.trim()));

    // W6: the Tasks page sorts by due date by default; Title and Recently changed reorder it, and the pick is kept.
    await page.evaluate(() => window.NH.router.go('type', 'task'));
    await page.locator('.sort-btn').waitFor();
    assert.equal(await page.locator('.sort-btn').textContent(), 'Sort: Due date');
    assert.deepEqual(await titles('.ws-items .ri .ttl'), ['apple', 'Banana', 'Cherry']);
    await sortTo('Title');
    await page.waitForFunction(() => document.querySelector('.sort-btn').textContent === 'Sort: Title');
    assert.deepEqual(await titles('.ws-items .ri .ttl'), ['apple', 'Banana', 'Cherry']);
    await sortTo('Recently changed');
    await page.waitForFunction(() => document.querySelector('.ws-items .ri .ttl').textContent === 'Cherry');
    assert.deepEqual(await titles('.ws-items .ri .ttl'), ['Cherry', 'apple', 'Banana']);
    if (shots) await page.screenshot({ path: path.join(shots, 'sort-tasks-page.png') });
    await page.evaluate(() => window.NH.router.go('dashboard'));
    await page.evaluate(() => window.NH.router.go('type', 'task'));
    await page.locator('.sort-btn', { hasText: 'Recently changed' }).waitFor();
    assert.deepEqual(await titles('.ws-items .ri .ttl'), ['Cherry', 'apple', 'Banana']);

    // W6: the list page sorts the items inside each list; its pick is its own.
    await page.evaluate((i) => window.NH.router.go('list', i.work), ids);
    await page.locator('.sort-btn', { hasText: 'Due date' }).waitFor();
    await page.locator('.trow.item').first().waitFor();
    const before = await page.$$eval('.trow.item', (rows) => rows.map((row) => row.innerText.trim().split('\n')[0]));
    // Due date: dated tasks first, then undated items by most recently changed (the note was made after Cherry).
    assert.deepEqual(before, ['apple', 'Banana', 'Meeting', 'Cherry']);
    await sortTo('Title');
    await page.waitForFunction(
      () => [...document.querySelectorAll('.trow.item')].map((row) => row.innerText.trim().split('\n')[0])[2] === 'Cherry'
    );
    const byTitle = await page.$$eval('.trow.item', (rows) => rows.map((row) => row.innerText.trim().split('\n')[0]));
    assert.deepEqual(byTitle, ['apple', 'Banana', 'Cherry', 'Meeting']);

    // W4: Make a task on one line in Visual: the line becomes a link to a new task in the same list.
    await page.evaluate((i) => window.NH.router.go('list', i.work, i.note), ids);
    await page.getByRole('button', { name: 'Visual', exact: true }).click();
    const visual = page.locator('.md-visual.ProseMirror');
    await visual.locator('li', { hasText: 'Book room' }).click();
    const makeTask = page.getByRole('button', { name: 'Make a task', exact: true });
    await makeTask.waitFor();
    if (shots) await page.screenshot({ path: path.join(shots, 'make-a-task.png') });
    await makeTask.click();
    // Visual draws an item link as a.itemlink, its address in data-href.
    await visual.locator('li a.itemlink[data-href^="nh://item/"]', { hasText: 'Book room' }).waitFor();
    await makeTask.waitFor({ state: 'hidden' });
    const booked = await page.evaluate(async (i) => {
      const tasks = await window.NH.api.items.list({ listId: i.work, type: 'task' });
      return tasks.find((t) => t.title === 'Book room');
    }, ids);
    assert.ok(booked, 'the task is made in the note\'s list');
    // Saved as a link to the task, and linked to the note it came from.
    await page.waitForFunction(
      async ({ note, task }) => (await window.NH.api.items.get(note)).body.includes('- [ ] [Book room](nh://item/' + task + ')'),
      { note: ids.note, task: booked.id }
    );
    const related = await page.evaluate((i) => window.NH.api.items.related(i.note), ids);
    assert.ok([...related.out, ...related.in].some((item) => item.id === booked.id));
    // A linked line no longer offers Make a task.
    await visual.locator('li', { hasText: 'Book room' }).click({ position: { x: 300, y: 8 } });
    await page.waitForTimeout(200);
    assert.equal(await makeTask.isVisible(), false);

    // W4: the bulk action links every line it makes a task for (the already-linked line is not offered).
    await page.getByRole('button', { name: 'Create tasks from unchecked items' }).click();
    const modal = page.locator('.modal');
    await modal.waitFor();
    assert.deepEqual(await modal.locator('label.row').allInnerTexts(), ['Send invite', 'Order lunch']);
    await page.getByRole('button', { name: 'Create selected tasks' }).click();
    await page.waitForFunction(async (note) => {
      const body = (await window.NH.api.items.get(note)).body;
      return /\[Send invite\]\(nh:\/\/item\/\d+\)/.test(body) && /\[Order lunch\]\(nh:\/\/item\/\d+\)/.test(body);
    }, ids.note);

    // W4: ticking the task in the list ticks its line in the open note, and unticking clears it.
    await page.locator('.md-tabs, .md-bar').first().waitFor();
    const bookRow = page.locator('.trow.item', { hasText: 'Book room' });
    await bookRow.locator('input[type="checkbox"]').check();
    await page.waitForFunction(
      async ({ note, task }) => (await window.NH.api.items.get(note)).body.includes('- [x] [Book room](nh://item/' + task + ')'),
      { note: ids.note, task: booked.id }
    );
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    await page.waitForFunction((task) => {
      const text = document.querySelector('.md-src .cm-content');
      return text && text.textContent.includes('- [x] [Book room](nh://item/' + task + ')');
    }, booked.id);
    if (shots) await page.screenshot({ path: path.join(shots, 'task-ticks-line.png') });
    // Typing in the note after the tick keeps the tick.
    await page.locator('.md-src .cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\nNotes');
    await page.waitForTimeout(900);
    assert.match(await sourceText(page), /- \[x\] \[Book room\]/);
    await page.locator('.trow.item', { hasText: 'Book room' }).locator('input[type="checkbox"]').uncheck();
    await page.waitForFunction(
      async ({ note, task }) => (await window.NH.api.items.get(note)).body.includes('- [ ] [Book room](nh://item/' + task + ')'),
      { note: ids.note, task: booked.id }
    );

    assert.deepEqual(errors, []);
    console.log('Sort and task E2E passed: sort on type and list pages, Make a task, bulk tasks and checkbox sync.');
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
