// Capture the screenshots in docs/public/images from the current app, with fictional sample content, never real data.
// It builds a throwaway data folder, creates a workspace from the bundled "Product launch" template, adds a few
// documents, a shortcut and a wiki, then photographs one view per screenshot of the user guide (1280 x 820 pixels).
// The folder is deleted afterwards. Run from this folder: node scripts/capture-doc-screenshots.js [name ...]
// (close any running Note Hub first). Names limit the run to those screenshots.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const appRoot = path.resolve(__dirname, '..');
const { _electron } = require(path.join(appRoot, 'node_modules/playwright'));
const outDir = path.join(appRoot, 'docs/public/images');
const W = 1280, H = 820;

async function launch(userData) {
  const app = await _electron.launch({
    executablePath: require(path.join(appRoot, 'node_modules/electron')),
    args: [appRoot], cwd: appRoot,
    env: { ...process.env, NOTEHUB_TEST_USER_DATA_DIR: userData }
  });
  const page = await app.firstWindow();
  await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(size.W, size.H), { W, H });
  await page.setViewportSize({ width: W, height: H });
  await page.waitForFunction(() => window.NH?.store?.state.settings);
  return { app, page };
}

// One screenshot of the window at exactly W x H pixels, whatever the screen's scaling.
async function snap(page, file) {
  const cdp = await page.context().newCDPSession(page);
  let scale = 1 / (await page.evaluate(() => window.devicePixelRatio)), png;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W, height: H, scale } });
    png = Buffer.from(data, 'base64');
    const width = png.readUInt32BE(16);
    if (width === W) break;
    scale = scale * W / width;
  }
  await cdp.detach();
  if (png.readUInt32BE(16) !== W) throw new Error(file + ': could not capture at ' + W + ' pixels wide');
  fs.writeFileSync(path.join(outDir, file + '.png'), png);
  console.log('captured', file);
}

async function capture() {
  // The data folder's path appears in Settings > Storage and the Add files dialog, so it must not name the user who runs this.
  const fixture = process.platform === 'win32' ? 'C:\\NoteHub sample' : '/tmp/notehub-sample';
  fs.rmSync(fixture, { recursive: true, force: true });
  fs.mkdirSync(fixture);
  const userData = path.join(fixture, 'user-data'), root = path.join(fixture, 'root'), files = path.join(fixture, 'files');
  let app;
  fs.mkdirSync(userData);
  fs.mkdirSync(files);
  fs.mkdirSync(path.join(root, 'workspaces/default'), { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(root, 'workspaces/default/workspace.json'), JSON.stringify({ name: 'Scratch' }));
  // Files for the Add documents dialog.
  fs.writeFileSync(path.join(files, 'Supplier contract.pdf'), '%PDF-1.4\n%%EOF\n');
  fs.writeFileSync(path.join(files, 'Budget 2027.xlsx'), 'sample');
  try {
    let page;
    ({ app, page } = await launch(userData));
    const tpl = (await page.evaluate(() => window.NH.api.templates.list())).find((t) => t.file.startsWith('product-launch/'));
    const ws = await page.evaluate((file) => window.NH.api.templates.create({ file, name: 'Product launch', withData: true }), tpl.file);
    await app.close();
    const appJson = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
    fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ ...appJson, lastWorkspace: ws.id }));
    ({ app, page } = await launch(userData));

    // Add what the template lacks: links attached to notes, a shortcut, and a wiki.
    const ids = await page.evaluate(async () => {
      const NH = window.NH, api = NH.api;
      await NH.store.saveSettings({
        theme: 'light', wikiEnabled: true, editorModes: 'both', editorView: 'tabs', hintsDismissed: true,
        tips: { enabled: false, asked: true, seen: {} }
      });
      const items = await api.items.list({});
      const byTitle = (t) => items.find((i) => i.title === t).id;
      const list = (name) => NH.store.state.lists.find((l) => l.name === name);
      const review = byTitle('Design review: booking flow');
      const guidelines = await api.items.create({ type: 'link', title: 'App Store review guidelines', url: 'https://developer.apple.com/app-store/review/guidelines/' });
      const figma = await api.items.create({ type: 'link', title: 'Booking flow prototype', url: 'https://www.figma.com/proto/booking-flow' });
      for (const doc of [figma.id, guidelines.id, byTitle('Launch brief')]) if (doc) await api.links.add(review, doc).catch(() => {});
      await api.links.add(byTitle('Prepare store listings and screenshots'), guidelines.id).catch(() => {});
      await api.lists.addShortcut({ listId: list('3 Build').id, parentId: list('Meetings').id }).catch(() => {});
      // Tasks for today's reminders, the Overdue column and the weekly review's undated step.
      const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
      const launchList = list('5 Launch').id, testList = list('4 Test').id;
      await api.items.create({ type: 'task', title: 'Confirm payment sandbox access', listId: list('3 Build').id, due: day(0) });
      await api.items.create({ type: 'task', title: 'Send the beta invite list', listId: testList, due: day(-1) });
      await api.items.create({ type: 'task', title: 'Collect feedback from beta testers', listId: testList });
      await api.items.create({ type: 'task', title: 'Plan the next release', listId: launchList });
      await api.wiki.createWiki('Team handbook');
      await NH.store.refreshMeta();
      return {
        meeting: byTitle('Weekly launch sync'), review, link: guidelines.id, pdf: byTitle('Release one-pager.pdf'),
        folder: list('Mobile app launch').id, meetings: list('Meetings').id, design: list('2 Design').id
      };
    });
    await page.evaluate(() => window.NH.router.go('dashboard'));
    await page.waitForTimeout(800);
    const go = (...a) => page.evaluate((args) => window.NH.router.go(...args), a);
    const open = (id) => page.evaluate((x) => window.NH.openItem(x), id);
    // Fold or unfold a pane with its round edge button, so the page beside it is wide enough to show its sections.
    const toggle = (sel) => page.locator(sel).first().click();
    // Open a folded row of the list tree by its fold triangle.
    const expand = (name) => page.locator('main .trow').filter({ hasText: name }).first().locator('.chev2').click();

    const shots = [
      { name: 'dashboard', open: () => go('dashboard'), ready: 'text=Reminders' },
      { name: 'note-with-documents', open: async () => {
          await open(ids.review); await toggle('.list-toggle'); await page.waitForTimeout(400);
          for (const card of [/^Documents · /, /^Linked items · /]) await page.getByText(card).first().click();
        }, ready: 'text=App Store review guidelines', after: () => toggle('.list-toggle') },
      { name: 'meeting-note', open: () => open(ids.meeting), ready: '.md-visual.ProseMirror' },
      { name: 'calendar', open: () => go('calendar'), ready: 'main' },
      { name: 'board-view', open: async () => { await go('board'); await page.waitForTimeout(400); await toggle('.bv-toggle'); }, ready: 'text=This week', after: () => toggle('.bv-toggle') },
      { name: 'weekly-review', open: () => go('review'), ready: 'main h1, main h2' },
      { name: 'folder-tree', open: async () => { await go('list', ids.folder); await page.waitForTimeout(400); await expand('2 Design'); await expand('3 Build'); }, ready: 'text=1 Discovery' },
      {
        name: 'list-menu', open: async () => {
          await go('list', ids.folder);
          await page.locator('.sidebar, nav').getByText('Mobile app launch', { exact: true }).first().click({ button: 'right' });
        }, ready: 'text=Move to', wait: 500, keep: true
      },
      { name: 'shortcut', open: async () => { await go('list', ids.meetings); await page.waitForTimeout(400); await expand('3 Build'); }, ready: 'text=3 Build' },
      { name: 'documents', open: () => go('resource', 'all', ids.pdf), ready: 'text=1 page', wait: 1500 },
      { name: 'link-document', open: async () => { await go('resource', 'all', ids.link); await toggle('.list-toggle'); }, ready: 'text=Used in', after: () => toggle('.list-toggle') },
      {
        name: 'add-files', open: async () => {
          await go('list', ids.design);
          await page.evaluate((args) => window.NH.dialogs.addDocuments({ ...args, onDone: () => {} }), {
            paths: [path.join(files, 'Supplier contract.pdf'), path.join(files, 'Budget 2027.xlsx')], listId: ids.design
          });
        }, ready: '.modal, [role=dialog]', keep: true
      },
      {
        name: 'graph', open: async () => {
          await open(ids.meeting);
          await page.getByText('Graph', { exact: true }).first().click();
        }, ready: 'svg', wait: 1800
      },
      {
        name: 'markdown-split', open: async () => {
          await page.evaluate(() => window.NH.store.saveSettings({ editorView: 'split' }));
          await open(ids.meeting);
          await page.getByText('Markdown', { exact: true }).first().click().catch(() => {});
        }, ready: '.cm-editor, textarea', wait: 900,
        after: () => page.evaluate(() => window.NH.store.saveSettings({ editorView: 'tabs' }))
      },
      {
        name: 'name-pasted-image', open: async () => {
          await open(ids.review);
          await page.evaluate(() => {
            const NH = window.NH;
            NH.resources.nameDialog({ title: NH.tr('Save image'), name: 'Booking screen sketch', hint: NH.tr('This name is how you find it again. You can reuse it in other notes.') });
          });
        }, ready: '.modal, [role=dialog]', keep: true
      },
      { name: 'search', open: () => go('search', 'booking'), ready: 'text=Booking' , wait: 1200 },
      {
        name: 'vault', open: async () => {
          await go('settings', 'vault');
          await page.evaluate(() => { window.NH.dialogs.vault(); });
        }, ready: '.modal, [role=dialog]', keep: true
      },
      { name: 'settings-storage', open: () => go('settings', 'storage'), ready: 'text=Back up now' },
      { name: 'settings-editor', open: () => go('settings', 'editor'), ready: 'main h2' }
    ];
    const only = process.argv.slice(2);
    for (const shot of shots) {
      if (only.length && !only.includes(shot.name)) continue;
      await shot.open();
      await page.locator(shot.ready).first().waitFor({ state: 'attached', timeout: 20000 });
      await page.mouse.move(W - 5, H - 5);
      await page.waitForTimeout(shot.wait || 900);
      await snap(page, shot.name);
      // Close any dialog or menu the shot opened before the next one.
      for (let i = 0; i < 3; i++) await page.keyboard.press('Escape').catch(() => {});
      if (shot.after) await shot.after();
      await page.waitForTimeout(300);
    }
  } finally {
    if (app) await app.close();
    fs.rmSync(fixture, { recursive: true, force: true });
  }
}
capture().catch((error) => { console.error(error); process.exitCode = 1; });
