const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { fillSource } = require('./editorHelpers');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-e2e-'));
  const userData = path.join(temp, 'user-data');
  const root = path.join(temp, 'root');
  const appRoot = path.resolve(__dirname, '..');
  const pointer = path.join(userData, 'location.json');
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(root, 'workspaces', 'default'), { recursive: true });
  fs.writeFileSync(pointer, JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(root, 'workspaces', 'default', 'workspace.json'), JSON.stringify({ name: 'Default' }));

  const template = JSON.parse(
    fs.readFileSync(path.join(appRoot, 'templates', 'workspaces', 'product-launch', 'product-launch.json'), 'utf8')
  );
  template.id = 'playwright-imported-template';
  template.name = 'Playwright imported template';
  const templatePath = path.join(temp, 'playwright-template.json');
  fs.writeFileSync(templatePath, JSON.stringify(template));
  const packageDir = path.join(temp, 'playwright-folder-template');
  fs.mkdirSync(path.join(packageDir, 'datasets'), { recursive: true });
  fs.writeFileSync(
    path.join(packageDir, 'playwright-folder-template.json'),
    JSON.stringify({
      format: 1,
      id: 'playwright-folder-template',
      name: 'Playwright folder template',
      lists: [],
      items: []
    })
  );
  fs.writeFileSync(path.join(packageDir, 'datasets', 'rows.json'), '[{"name":"One"}]');

  let electronApp;

  try {
    electronApp = await _electron.launch({
      executablePath: require('electron'),
      args: [appRoot],
      cwd: appRoot,
      env: { ...process.env, NOTEHUB_TEST_USER_DATA_DIR: userData },
      timeout: 30000
    });
    const actualUserData = await electronApp.evaluate(({ app }) => app.getPath('userData'));
    assert.equal(path.resolve(actualUserData), path.resolve(userData), 'E2E app must use isolated user data');

    await electronApp.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, templatePath);

    const page = await electronApp.firstWindow();
    await page.waitForFunction(() => window.NH && window.NH.api && window.NH.api.templates);
    await page.locator('.ws-switch').click();
    await page.getByRole('menuitem').filter({ hasText: 'Install a template from a file' }).click();

    await page.waitForFunction(async () =>
      (await window.NH.api.templates.list()).some((item) => item.name === 'Playwright imported template')
    );
    const templates = await page.evaluate(() => window.NH.api.templates.list());
    assert.ok(templates.some((item) => item.name === 'Playwright imported template'));

    await electronApp.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
    }, packageDir);
    await page.locator('.ws-switch').click();
    await page.getByRole('menuitem').filter({ hasText: 'Install a template from a folder' }).click();
    await page.waitForFunction(async () =>
      (await window.NH.api.templates.list()).some((item) => item.name === 'Playwright folder template')
    );
    const installed = await page.evaluate(() => window.NH.api.templates.list());
    assert.ok(installed.some((item) => item.file === 'playwright-folder-template/playwright-folder-template.json'));
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const noteId = await page.evaluate(async () => {
      await window.NH.store.saveSettings({ editorModes: 'both', tips: { enabled: false, asked: true, seen: {} } });
      const note = await window.NH.api.items.create({ type: 'note', title: 'Workflow test', body: 'Existing content' });
      await window.NH.store.refreshMeta();
      window.NH.router.go('all', '', note.id);
      return note.id;
    });
    await page.locator('.note-template').waitFor();
    await page.waitForFunction(() => !document.querySelector('.note-template').disabled);
    assert.equal(await page.locator('.note-template').inputValue(), '');
    await page.locator('.note-template').selectOption('meeting.json');
    await page.waitForFunction(async (id) => {
      const note = await window.NH.api.items.get(id);
      return note.body.startsWith('## Agenda') && note.body.endsWith('Existing content');
    }, noteId);
    assert.equal(await page.locator('.note-template').inputValue(), '');
    assert.equal(await page.locator('.note-task-action button').count(), 0);
    await page.evaluate(async (id) => {
      await window.NH.api.items.update(id, { body: '- [ ] First action\n- [ ] Second action\n```\n- [ ] Code only\n```' });
      window.NH.router.refresh();
    }, noteId);
    await page.getByRole('button', { name: 'Create tasks from unchecked items', exact: true }).click();
    await page.locator('.modal label').filter({ hasText: 'Second action' }).locator('input').uncheck();
    await page.getByRole('button', { name: 'Create selected tasks', exact: true }).click();
    await page.waitForFunction(async (id) => {
      const related = await window.NH.api.items.related(id);
      const note = await window.NH.api.items.get(id);
      // The source line becomes a link to its task once the task exists.
      return (
        related.out.some((item) => item.type === 'task' && item.title === 'First action') &&
        /^- \[ \] \[First action\]\(nh:\/\/item\/\d+\)/.test(note.body)
      );
    }, noteId);
    const result = await page.evaluate(async (id) => ({
      note: await window.NH.api.items.get(id),
      tasks: await window.NH.api.items.list({ type: 'task' })
    }), noteId);
    const firstTask = result.tasks.find((task) => task.title === 'First action');
    assert.ok(result.note.body.startsWith(`- [ ] [First action](nh://item/${firstTask.id})\n- [ ] Second action\n`));
    assert.equal(result.tasks.filter((task) => task.title === 'First action').length, 1);
    assert.equal(result.tasks.filter((task) => task.title === 'Second action' || task.title === 'Code only').length, 0);
    await page.getByRole('button', { name: 'Create tasks from unchecked items', exact: true }).click();
    // A linked line is not offered again; the unlinked one still is.
    await page.locator('.modal label').filter({ hasText: 'Second action' }).waitFor();
    assert.equal(await page.locator('.modal label').filter({ hasText: 'First action' }).count(), 0);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    for (const theme of ['light', 'dark', 'solarized']) {
      await page.evaluate((theme) => {
        document.documentElement.classList.toggle('dark', theme === 'dark');
        document.documentElement.dataset.theme = theme;
      }, theme);
      assert.equal(await page.locator('.note-template').isVisible(), true);
    }
    await resizeWindow(electronApp, page, 620, 800);
    assert.equal(await page.locator('.note-template').isVisible(), true);
    await resizeWindow(electronApp, page, 1200, 800);
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    await fillSource(page, '```\n- [ ] Code only\n```\n- [x] Done');
    assert.equal(await page.locator('.note-task-action button').count(), 0);
    await fillSource(page, '- [ ] Newly typed action');
    assert.equal(await page.locator('.note-task-action button').count(), 1);
    assert.ok(!await page.evaluate(() => window.NH.util.CONTENT_TYPES.includes('meeting')));
    assert.deepEqual(errors, []);
    console.log('Playwright Electron E2E passed: template installation, template insertion and selected checkbox-to-task creation.');
  } finally {
    if (electronApp) await electronApp.close();

    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
