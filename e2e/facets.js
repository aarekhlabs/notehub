// Isolated desktop checks for People and Tags in the sidebar: a short top list (starred ones, the most used, the open one)
// with an "All tags" / "All people" row, and the All tags and All people pages (search, Enter, sort, star, breadcrumb).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-facets-')),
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
    await page.evaluate(() => window.NH.store.saveSettings({ tips: { enabled: false, asked: true, seen: {} } }));

    // 12 tags and 8 people, each used a different number of times (tag-07 on 7 items, Person 3 on 3), plus one person
    // on nothing.
    const ids = await page.evaluate(async () => {
      const NH = window.NH,
        pad = (n) => String(n).padStart(2, '0'),
        people = [];

      for (let k = 1; k <= 8; k++) people.push(await NH.api.people.create({ name: 'Person ' + k }));

      const zero = await NH.api.people.create({ name: 'Zed Zero' });

      for (let j = 1; j <= 12; j++) {
        const tags = [],
          personIds = [];

        for (let k = j; k <= 12; k++) tags.push('tag-' + pad(k));

        for (let k = j; k <= 8; k++) personIds.push(people[k - 1].id);

        await NH.api.items.create({ type: 'note', title: 'Facet note ' + j, tags, personIds });
      }

      await NH.store.refreshMeta();
      NH.router.go('dashboard');
      return { people: people.map((p) => p.id), zero: zero.id };
    });
    const route = () => page.evaluate(() => window.NH.router.parse());
    const until = (fn, arg) => page.waitForFunction(fn, arg);
    // Sidebar rows of one section: the rows between its heading and the next heading.
    const sidebarRows = (name) =>
      page.evaluate((name) => {
        const head = [...document.querySelectorAll('.sidebar .nav-sec')].find((x) => x.textContent.trim().startsWith(name));
        const out = [];

        for (let n = head && head.nextElementSibling; n && !n.classList.contains('nav-sec'); n = n.nextElementSibling)
          if (n.classList.contains('nav') && !n.classList.contains('more'))
            out.push(n.querySelector('.lbl').textContent + (n.classList.contains('on') ? ' (on)' : ''));

        return out;
      }, name);
    const crumbs = () => page.locator('.crumbs .crumb').allTextContents();

    // Sidebar: the five most used of each, then the All row with the total. A person on nothing is left out.
    await until(() => document.querySelector('.sidebar .all-tags'));
    assert.deepEqual(await sidebarRows('Tags'), ['#tag-12', '#tag-11', '#tag-10', '#tag-09', '#tag-08']);
    assert.deepEqual(await sidebarRows('People'), ['Person 8', 'Person 7', 'Person 6', 'Person 5', 'Person 4']);
    assert.equal(await page.locator('.sidebar .all-tags').innerText(), 'All tags\n12');
    assert.equal(await page.locator('.sidebar .all-people').innerText(), 'All people\n9');
    assert.equal(await page.locator('.sidebar .nav.more', { hasText: 'Show more' }).count(), 0, 'no Show more in People or Tags');

    // A starred tag always shows, first; it takes one of the five places.
    await page.evaluate(async () => {
      await window.NH.api.tags.update('tag-01', { favorite: true });
      await window.NH.store.refreshMeta();
    });
    await until(() => document.querySelector('.sidebar .nav .lbl')?.closest('.sidebar') && [...document.querySelectorAll('.sidebar .nav .lbl')].some((l) => l.textContent === '#tag-01'));
    assert.deepEqual(await sidebarRows('Tags'), ['#tag-01', '#tag-12', '#tag-11', '#tag-10', '#tag-09']);

    // The open tag shows even when it is outside the top list.
    await page.evaluate(() => window.NH.router.go('tag', 'tag-03'));
    await until(() => [...document.querySelectorAll('.crumbs .crumb')].some((c) => c.textContent === '#tag-03'));
    assert.deepEqual(await sidebarRows('Tags'), ['#tag-01', '#tag-12', '#tag-11', '#tag-10', '#tag-09', '#tag-03 (on)']);
    assert.deepEqual((await crumbs()).slice(0, 2), ['Tags', '#tag-03'], 'a tag sits under Tags in the path');

    // The Tags crumb opens All tags.
    await page.locator('.crumbs .crumb', { hasText: 'Tags' }).click();
    await until(() => location.hash.startsWith('#/tags'));
    await page.waitForSelector('.facet-row');
    assert.equal(await page.locator('.facet-row').count(), 12);
    assert.equal(await page.locator('.content h1').innerText(), 'All tags');
    assert.ok(await page.locator('.sidebar .all-tags.on').count(), 'the All tags row is marked while its page is open');
    await until(() => document.activeElement && document.activeElement.classList.contains('facet-q'));
    assert.deepEqual(await crumbs(), ['Tags']);

    // Search filters as you type; Enter opens the first match.
    await page.keyboard.type('tag-0');
    await until(() => document.querySelectorAll('.facet-row').length === 9);
    assert.equal(await page.locator('.facet-count').innerText(), '9 of 12 tags');
    const bar = await page.evaluate(() =>
      [...document.querySelectorAll('.facet-bar > *')].map((x) => Math.round(x.getBoundingClientRect().height))
    );
    assert.ok(bar.every((x) => x === bar[0]), 'the search box and buttons share one height: ' + bar);
    await page.locator('.facet-q').fill('ag-05');
    await until(() => document.querySelectorAll('.facet-row').length === 1);
    if (shots) await page.screenshot({ path: path.join(shots, 'facets-search.png') });
    await page.keyboard.press('Enter');
    await until(() => location.hash.startsWith('#/tag/tag-05'));
    const opened = await route();
    assert.equal(opened.name + ' ' + opened.arg, 'tag tag-05');

    // Back returns to All tags.
    await page.evaluate(() => history.back());
    await until(() => location.hash.startsWith('#/tags'));
    await page.waitForSelector('.facet-row');

    // A search with no match says so.
    await page.locator('.facet-q').fill('nothing like this');
    await until(() => document.querySelector('.facet-empty')?.textContent === 'No tags match.');
    await page.locator('.facet-q').fill('');
    await until(() => document.querySelectorAll('.facet-row').length === 12);

    // Sorting here sorts the sidebar too: by name, starred first.
    await page.locator('.facet-page .sort-btn').click();
    await page.locator('.ctxmenu .mi', { hasText: 'By name' }).click();
    await until(() => document.querySelector('.facet-page .sort-btn').textContent === 'Sort: Name');
    const names = await page.locator('.facet-row .lbl').allTextContents();
    assert.deepEqual(names.slice(0, 4), ['#tag-01', '#tag-02', '#tag-03', '#tag-04']);
    assert.deepEqual(await sidebarRows('Tags'), ['#tag-01', '#tag-02', '#tag-03', '#tag-04', '#tag-05']);

    // Right-click gives the same tag menu as the sidebar.
    await page.locator('.facet-row', { hasText: '#tag-02' }).click({ button: 'right' });
    await page.waitForSelector('.ctxmenu .mi:has-text("Set color")');
    await page.keyboard.press('Escape');

    // All people: every person, the one on nothing included; starring one here puts it in the sidebar.
    await page.locator('.sidebar .all-people').click();
    await until(() => location.hash.startsWith('#/people'));
    await page.waitForSelector('.facet-row');
    assert.equal(await page.locator('.facet-row').count(), 9);
    assert.equal(await page.locator('.facet-count').innerText(), '9 people');
    assert.equal(await page.locator('.facet-row', { hasText: 'Zed Zero' }).locator('.facet-n').innerText(), '0');
    await page.locator('.facet-row', { hasText: 'Person 1' }).locator('.star').click();
    await until(() => [...document.querySelectorAll('.sidebar .nav .lbl')].some((l) => l.textContent === 'Person 1'));
    assert.deepEqual(await sidebarRows('People'), ['Person 1', 'Person 8', 'Person 7', 'Person 6', 'Person 5']);
    assert.equal(await page.locator('.facet-row', { hasText: 'Person 1' }).locator('.star.on').count(), 1);
    if (shots) await page.screenshot({ path: path.join(shots, 'facets-people.png') });

    // Clicking a row opens the person, under People in the path.
    await page.locator('.facet-row', { hasText: 'Person 2' }).click();
    await until((id) => location.hash.startsWith('#/person/' + id), ids.people[1]);
    await until(() => [...document.querySelectorAll('.crumbs .crumb')].some((c) => c.textContent === 'Person 2'));
    assert.deepEqual((await crumbs()).slice(0, 2), ['People', 'Person 2']);
    assert.ok((await sidebarRows('People')).includes('Person 2 (on)'));

    // Fewer tags and people than the sidebar keeps: no All row.
    await page.evaluate(() => window.NH.store.saveSettings({ sidebarPageSize: 20 }));
    await until(() => !document.querySelector('.sidebar .all-tags'));
    assert.equal(await page.locator('.sidebar .all-people').count(), 0);
    assert.equal((await sidebarRows('Tags')).length, 12);

    assert.deepEqual(errors, []);
    console.log('facets e2e passed');
  } finally {
    if (app) await app.close();

    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
