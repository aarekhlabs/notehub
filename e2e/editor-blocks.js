// Isolated desktop checks for [[_TOC_]], [[_TOSP_]], the /date calendar and @mentions in the real app.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { sourceText } = require('./editorHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-editor-blocks-')),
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
    await page.waitForFunction(() => window.NH && window.NH.api && window.NH.store.state.settings);
    const filler = Array.from({ length: 60 }, (_, i) => 'Line ' + (i + 1)).join('\n\n'),
      body = '# Plan\n\n[[_TOC_]]\n\n## Goals\n\nAsk @Editor Person or write to user@example.com.\n\n' + filler + '\n\n## Risks\n\n' + filler + '\n\nEnd';
    const ids = await page.evaluate(async (body) => {
      await window.NH.store.saveSettings({
        editorModes: 'both',
        wikiEnabled: true,
        tips: { enabled: false, asked: true, seen: {} }
      });
      await window.NH.api.people.create({ name: 'Editor Person' });
      const note = await window.NH.api.items.create({ type: 'note', title: 'Blocks', body }),
        other = await window.NH.api.items.create({ type: 'note', title: 'Other page', body: 'Other' });
      await window.NH.store.refreshMeta();
      window.NH.router.go('all', '', note.id);
      return { note: note.id, other: other.id };
    }, body);
    const visual = page.locator('.md-visual.ProseMirror');
    await visual.waitFor();

    // Contents: drawn in Visual, follows new headings, a click goes to the heading.
    const toc = visual.locator('.rich-pagelist .nh-toc');
    await toc.waitFor();
    assert.deepEqual(await toc.locator('.toclink').allTextContents(), ['Plan', 'Goals', 'Risks']);
    const risksTop = () =>
      page.evaluate(() => [...document.querySelectorAll('.md-visual h2')].pop().getBoundingClientRect().top);
    assert.ok((await risksTop()) > 900, 'Risks starts below the fold');
    await toc.locator('.toclink', { hasText: 'Risks' }).click();
    // The heading lands at the top of whatever scrolls it: the editor when it fills the page, or the page itself.
    await page.waitForFunction(() => {
      const heading = [...document.querySelectorAll('.md-visual h2')].pop();
      let pane = heading.parentElement;

      while (pane && !(pane.scrollHeight > pane.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(pane).overflowY)))
        pane = pane.parentElement;

      const offset = pane && heading.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      return pane && pane.scrollTop > 0 && offset >= 0 && offset < 80;
    });
    await visual.locator('p', { hasText: /^End$/ }).click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('## Later');
    await page.waitForFunction(() => document.querySelectorAll('.md-visual .nh-toc .toclink').length === 4);

    // Mentions: a name with spaces is one mention, an e-mail address is a link.
    assert.deepEqual(await visual.locator('.nh-mention').allTextContents(), ['@Editor Person']);
    assert.equal(await visual.locator('a[href="mailto:user@example.com"]').count(), 1);

    // /date with the keyboard: tomorrow, Short format.
    await page.keyboard.press('Enter');
    await page.keyboard.type('Due ');
    await page.keyboard.type('/date');
    await page.locator('.cmd-menu .cmd-row.on', { hasText: '/date' }).waitFor();
    await page.keyboard.press('Enter');
    const picker = page.locator('.dp');
    await picker.waitFor();
    // The app's "today", not Node's: the two can sit in different time zones, which matters around midnight.
    const today = await page.evaluate(() => {
      const d = new Date();
      return [d.getFullYear(), d.getMonth(), d.getDate()];
    });
    const now = new Date(today[0], today[1], today[2]),
      next = new Date(today[0], today[1], today[2] + 1),
      tomorrow = [next.getFullYear(), String(next.getMonth() + 1).padStart(2, '0'), String(next.getDate()).padStart(2, '0')].join('-');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Tab');
    assert.equal(await picker.locator('.dp-formats .chip.on').textContent(), 'Short');
    await page.keyboard.press('Enter');
    await picker.waitFor({ state: 'detached' });
    await visual.locator('.nh-date[data-date="' + tomorrow + '"][data-format="short"]').waitFor();

    // Mouse: month buttons and formats keep it open, weekdays line up, Escape closes without inserting.
    await page.keyboard.type(' /date');
    await page.locator('.cmd-menu .cmd-row.on', { hasText: '/date' }).waitFor();
    await page.keyboard.press('Enter');
    await picker.waitFor();
    const month = await picker.locator('.dp-month').textContent();
    await picker.getByRole('button', { name: 'Next month' }).click();
    assert.notEqual(await picker.locator('.dp-month').textContent(), month);
    await picker.getByRole('button', { name: 'Previous month' }).click();
    assert.equal(await picker.locator('.dp-month').textContent(), month);
    await picker.getByRole('radio', { name: 'Long' }).click();
    assert.equal(await picker.locator('.dp-formats .chip.on').textContent(), 'Long');
    const firstIndex = await picker.locator('.dp-day').evaluateAll((days) => days.findIndex((d) => !d.classList.contains('other')));
    assert.equal(firstIndex, new Date(now.getFullYear(), now.getMonth(), 1).getDay());
    assert.equal(await picker.locator('.dp-day').count(), 42);
    await page.keyboard.press('Escape');
    await picker.waitFor({ state: 'detached' });
    assert.equal(await visual.locator('.nh-date').count(), 1);

    // A day of the next month shown at the end of the grid inserts that day.
    await page.keyboard.type('/date');
    await page.locator('.cmd-menu .cmd-row.on', { hasText: '/date' }).waitFor();
    await page.keyboard.press('Enter');
    await picker.waitFor();
    const trailing = picker.locator('.dp-day.other').last(),
      trailingLabel = await trailing.getAttribute('aria-label');
    await trailing.click();
    await picker.waitFor({ state: 'detached' });
    const lastDate = await visual.locator('.nh-date').last().getAttribute('data-date');
    const lastShown = new Date(lastDate + 'T00:00:00');
    assert.ok(lastShown > now, 'trailing day ' + lastDate + ' (' + trailingLabel + ') is after today');
    assert.equal(lastShown.getMonth(), (now.getMonth() + 1) % 12);

    // Clicking outside closes it, and so does leaving the page.
    await visual.locator('.nh-date').nth(1).waitFor();
    await page.keyboard.type(' /date');
    await page.locator('.cmd-menu .cmd-row.on', { hasText: '/date' }).waitFor();
    await page.keyboard.press('Enter');
    await picker.waitFor();
    await page.locator('.ttl-in').click();
    await picker.waitFor({ state: 'detached' });

    // Everything is written back as Markdown and survives a page switch and reopening.
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    const source = await sourceText(page);
    assert.match(source, /\n\[\[_TOC_\]\]\n/);
    assert.match(source, /## Later/);
    assert.ok(source.includes('Due [' + tomorrow + '|short]'), source);
    assert.ok(source.includes('Ask @Editor Person or write to '), source);
    await page.evaluate((id) => window.NH.router.go('all', '', id), ids.other);
    await page.waitForFunction(() => document.querySelector('.ttl-in')?.value === 'Other page');
    await page.evaluate((id) => window.NH.router.go('all', '', id), ids.note);
    await page.waitForFunction(() => document.querySelector('.ttl-in')?.value === 'Blocks');
    await page.getByRole('button', { name: 'Visual', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.md-visual .nh-toc .toclink').length === 4);
    assert.equal(await page.locator('.md-visual .nh-date').count(), 2);

    // Sub-pages on a wiki page, in Visual and in Preview; a click opens the sub-page.
    await page.evaluate(async () => {
      const api = window.NH.api;
      const wiki = await api.wiki.createWiki('Team');
      const home = await api.wiki.createPage(wiki, '', 'Home');
      const child = await api.wiki.createPage(wiki, home, 'Child');
      await api.wiki.createPage(wiki, child, 'Grandchild');
      await api.wiki.write(wiki, home, '# Home\n\n[[_TOSP_]](depth=1)\n');
      window.NH.wikiOpen(wiki, home);
    });
    const subPages = page.locator('.md-visual .nh-tosp');
    await subPages.waitFor();
    assert.deepEqual(await subPages.locator('.wikipage').allTextContents(), ['Child']);
    await subPages.locator('.wikipage', { hasText: 'Child' }).click();
    await page.waitForFunction(() => /Child/.test(document.querySelector('.ws-detail')?.textContent || '') &&
      !document.querySelector('.md-visual .nh-tosp'));

    // Sub-pages in a list's notes: its sub-lists (with their items one level down) and its items; a click opens them.
    const listIds = await page.evaluate(async () => {
      const api = window.NH.api;
      const sprint = await api.lists.create({ name: 'Sprint', kind: 'list' });
      const backlog = await api.lists.create({ name: 'Backlog', kind: 'list', parentId: sprint.id });
      // Created in reverse title order: the sub-pages block lists items by title, not by creation or change.
      await api.items.create({ type: 'note', title: 'Spec', listId: sprint.id });
      await api.items.create({ type: 'task', title: 'Fix login', listId: sprint.id });
      await api.items.create({ type: 'note', title: 'Later idea', listId: backlog.id });
      await api.lists.update(sprint.id, { notes: 'Overview\n\n[[_TOSP_]](depth=2)\n' });
      await window.NH.store.refreshMeta();
      window.NH.router.go('list', sprint.id);
      return { sprint: sprint.id, backlog: backlog.id };
    });
    const listPages = page.locator('.md-visual .nh-tosp');
    await listPages.waitFor();
    assert.deepEqual(await listPages.locator(':scope > ul > li > a').allTextContents(), ['Backlog', 'Fix login', 'Spec']);
    assert.deepEqual(await listPages.locator('.nh-tosp-list > ul a').allTextContents(), ['Later idea']);
    assert.equal(await listPages.locator('a.nodelink', { hasText: 'Backlog' }).getAttribute('data-node'), String(listIds.backlog));
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    assert.deepEqual(await page.locator('.md-prev:not(.md-visual) .nh-tosp a').allTextContents(),
      ['Backlog', 'Later idea', 'Fix login', 'Spec']);
    await page.getByRole('button', { name: 'Visual', exact: true }).click();
    await page.locator('.md-visual .nh-tosp a.itemlink', { hasText: 'Spec' }).click();
    await page.waitForFunction(() => document.querySelector('.ttl-in')?.value === 'Spec');

    assert.deepEqual(errors, []);
    console.log('editor blocks e2e passed');
  } finally {
    if (app) await app.close();

    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
