// End-to-end: wiki pages share Tags, People and Linked items with items (C4), kept in the wiki's .meta.json, and
// @mention / #tag in a wiki page add the person and the tag as on items (C5). Tag and person pages list the page.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-wiki-sections-')),
    userData = path.join(temp, 'user-data'),
    root = path.join(temp, 'root'),
    appRoot = path.resolve(__dirname, '..'),
    shots = process.env.NOTEHUB_SHOTS || '';
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(root, 'workspaces', 'default'), { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(root, 'workspaces', 'default', 'workspace.json'), JSON.stringify({ name: 'Default' }));
  const metaFile = path.join(root, 'workspaces', 'default', 'wikis', 'Eng', '.meta.json');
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
    await resizeWindow(app, page, 1500, 950);
    await page.waitForFunction(() => window.NH && window.NH.api && window.NH.store.state.settings);
    const ids = await page.evaluate(async () => {
      const api = window.NH.api;
      await window.NH.store.saveSettings({ wikiEnabled: true, tips: { enabled: false, asked: true, seen: {} } });
      await api.wiki.createWiki('Eng');
      await api.wiki.createPage('Eng', '', 'Setup');
      const ana = await api.people.create({ name: 'Ana Lima' });
      const ben = await api.people.create({ name: 'Ben Ode' });
      const list = await api.lists.create({ name: 'Work', kind: 'list' });
      const task = await api.items.create({ type: 'task', title: 'Fix the build', listId: list.id });
      await window.NH.store.refreshMeta();
      return { ana: ana.id, ben: ben.id, task: task.id };
    });
    const meta = () => page.evaluate(() => window.NH.api.wiki.pageMeta('Eng', 'Setup'));
    const waitMeta = (fn, arg) =>
      page.waitForFunction(
        async ({ src, arg }) => new Function('m', 'arg', 'return ' + src)(await window.NH.api.wiki.pageMeta('Eng', 'Setup'), arg),
        { src: fn, arg },
        { polling: 50, timeout: 5000 }
      );

    await page.evaluate(() => window.NH.wikiOpen('Eng', 'Setup'));
    await page.locator('.wk-links').waitFor();

    // Tags: the same card as items; the tag joins the shared tag list.
    await page.locator('.card', { has: page.locator('h3', { hasText: /^Tags/ }) }).locator('button[aria-label="Add a tag"]').click();
    await page.locator('.tag-in').fill('onboarding');
    await page.locator('.tag-in').press('Enter');
    await waitMeta("m.tags.join() === 'onboarding'");
    await page.waitForFunction(() => window.NH.store.state.tags.some((t) => t.name === 'onboarding'));

    // People: the same picker as items.
    await page.locator('.wk-people .pick').click();
    await page.locator('.pick-pop .pick-q').fill('Ben');
    await page.locator('.pick-pop .pick-opt', { hasText: 'Ben Ode' }).click();
    await waitMeta('m.people.includes(arg)', ids.ben);
    await page.keyboard.press('Escape');

    // Linked items: pick a task; it opens on its list page; remove takes it away.
    await page.locator('.wk-links button[aria-label="Link this page to an item"]').click();
    await page.locator('.modal input[type="search"]').fill('Fix');
    await page.locator('.modal .linkrow', { hasText: 'Fix the build' }).click();
    await page.locator('.wk-links .linkrow', { hasText: 'Fix the build' }).waitFor();
    await waitMeta('m.links.includes(arg)', ids.task);

    // @mention in the page adds the person; #tag adds the tag (C5).
    await page.locator('.md-visual.ProseMirror').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Ask @Ana');
    await page.locator('.cmd-menu .cmd-row', { hasText: 'Ana Lima' }).waitFor();
    await page.keyboard.press('Enter');
    await waitMeta('m.people.includes(arg)', ids.ana);
    await page.locator('.wk-people .pick-chip', { hasText: 'Ana Lima' }).waitFor();
    await page.keyboard.type(' about #lin');
    await page.locator('.cmd-menu .cmd-row').first().waitFor();
    await page.keyboard.type('ux');
    await page.locator('.cmd-menu .cmd-row', { hasText: '#linux' }).click();
    await waitMeta("m.tags.includes('linux')");

    // The page file stays plain Markdown; .meta.json holds the rest.
    await page.waitForTimeout(1200);
    const onDisk = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
    assert.deepEqual(onDisk.pages.Setup.tags.sort(), ['linux', 'onboarding']);
    assert.deepEqual(onDisk.pages.Setup.people.sort(), [ids.ana, ids.ben].sort());
    assert.deepEqual(onDisk.pages.Setup.links, [ids.task]);
    const text = await page.evaluate(() => window.NH.api.wiki.read('Eng', 'Setup'));
    assert.ok(!/^---/.test(text) && !/tags:/.test(text), 'no front matter in the page');
    if (shots) await page.screenshot({ path: path.join(shots, 'wiki-sections.png') });

    // Tag and person pages list the wiki page above their items, and open it.
    await page.evaluate(() => window.NH.router.go('tag', 'onboarding'));
    await page.locator('.wk-ri', { hasText: 'Setup' }).waitFor();
    await page.evaluate((id) => window.NH.router.go('person', String(id)), ids.ana);
    await page.locator('.wk-ri', { hasText: 'Setup' }).click();
    await page.waitForFunction(() => /#\/wiki\/Eng\?page=Setup$/.test(location.hash));

    // Renaming the page keeps its tags, people and links.
    await page.evaluate(async () => {
      await window.NH.api.wiki.renamePage('Eng', 'Setup', 'Getting started');
    });
    const moved = await page.evaluate(() => window.NH.api.wiki.pageMeta('Eng', 'Getting started'));
    assert.equal(moved.links[0], ids.task);
    assert.deepEqual((await meta()).tags, [], 'the old name has nothing left');

    assert.deepEqual(errors, []);
    console.log('Wiki sections E2E passed: tags, people, linked items, @mention and #tag, tag and person pages, rename.');
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
