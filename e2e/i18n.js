// Isolated desktop checks for language packs: an old pack kept in the window's storage moves into <root>/languages,
// choosing it translates the pages (every text in the pack is marked «…», so untranslated text stands out), dates follow
// the pack's language, main-process messages follow it too, and removing it brings English back.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { resizeWindow } = require('./windowHelpers');

// Pages to measure, and the least share of their interface text that must come from the pack.
const PAGES = [
  ['dashboard'],
  ['calendar'],
  ['search'],
  ['settings', 'general'],
  ['settings', 'features'],
  ['settings', 'ai'],
  ['settings', 'storage'],
  ['settings', 'language']
];
const MIN_SHARE = 0.9;

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-i18n-')),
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
    let page = await app.firstWindow();
    const errors = [];
    const watch = (p) => p.on('pageerror', (error) => errors.push(error.message + ' @ ' + String(error.stack).split('\n').slice(1, 3).join(' | ')));
    watch(page);
    await resizeWindow(app, page, 1400, 900);
    const ready = () => page.waitForFunction(() => window.NH && window.NH.api && window.NH.store.state.settings && document.querySelector('.sidebar'));
    await ready();
    await page.evaluate(() => window.NH.store.saveSettings({ tips: { enabled: false, asked: true, seen: {} } }));

    // A test pack in French with every text marked, installed as a file in the languages folder.
    const total = await page.evaluate(async () => {
      const NH = window.NH,
        strings = {};
      Object.keys(NH.i18n.EN).forEach((k) => (strings[k] = '«' + NH.i18n.EN[k] + '»'));
      NH.i18nCatalog.forEach((text) => (strings[text] = '«' + text + '»'));
      await NH.api.languages.install({ code: 'fr', name: 'Français (test)', version: 1, strings });
      return Object.keys(strings).length;
    });
    assert.ok(total > 1500, 'the template covers the whole app (' + total + ' texts)');

    await page.evaluate(() => window.NH.store.saveSettings({ language: 'fr' }));
    await page.reload();
    await ready();
    // The start reloads once more when it picks up the pack; wait until the window speaks French.
    await page.waitForFunction(() => window.NH.i18n && window.NH.i18n.current() === 'fr' && document.documentElement.lang === 'fr');

    const file = path.join(root, 'languages', 'fr.json');
    assert.ok(fs.existsSync(file), 'the pack is a file in the languages folder');
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).name, 'Français (test)');

    // The share of visible interface text that came from the pack, page by page.
    const measure = () =>
      page.evaluate(() => {
        const skip = '.ProseMirror, .cm-editor, input, textarea, select, .fc-daygrid-day-number, .fc-col-header-cell, .cal-title, code, kbd, script, style';
        // Not interface text: the workspace's own name, the version, and dates, which are in the pack's language already.
        const names = [];
        for (let m = 0; m < 12; m++) names.push(new Intl.DateTimeFormat('fr', { month: 'long' }).format(new Date(2026, m, 1)));
        for (let d = 0; d < 7; d++)
          ['long', 'short'].forEach((weekday) => names.push(new Intl.DateTimeFormat('fr', { weekday }).format(new Date(2026, 0, 4 + d))));
        const notUi = (text) => text === 'Default' || /^v\d/.test(text) || names.some((n) => text.toLowerCase().includes(n));
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let all = 0,
          marked = 0;
        const plain = [];
        while (walker.nextNode()) {
          const n = walker.currentNode,
            text = n.nodeValue.trim(),
            el = n.parentElement;
          if (!/[A-Za-z]{2}/.test(text) || !el || el.closest(skip) || notUi(text)) continue;
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
          // Marks sit at the ends of a translated text; a sentence with a value inside keeps them too.
          all++;
          // A sentence with pieces inside (NH.trParts) is marked at its ends; the words between pieces count with it.
          if (/[«»]/.test(text) || /[«»]/.test(el.textContent)) marked++;
          else plain.push(text.slice(0, 60));
        }
        return { all, marked, plain };
      });
    const report = [],
      low = [];
    for (const [view, arg] of PAGES) {
      await page.evaluate(([v, a]) => window.NH.router.go(v, a), [view, arg]);
      await page.waitForTimeout(500);
      const m = await measure();
      const share = m.all ? m.marked / m.all : 1;
      report.push(view + (arg ? '/' + arg : '') + ': ' + m.marked + '/' + m.all);
      assert.ok(m.all > 5, view + ' shows text');
      if (share < MIN_SHARE) low.push(view + (arg ? '/' + arg : '') + ' is ' + Math.round(share * 100) + '% translated; still English: ' + JSON.stringify(m.plain));
      if (shots) await page.screenshot({ path: path.join(shots, 'i18n-' + view + (arg ? '-' + arg : '') + '.png') });
    }
    console.log('Translated: ' + report.join(', '));
    assert.deepEqual(low, [], 'pages with English left');

    // Dates follow the pack's language: the calendar's month is French.
    await page.evaluate(() => window.NH.router.go('calendar'));
    await page.waitForSelector('.cal-title');
    const month = await page.evaluate(() => ({
      title: document.querySelector('.cal-title').textContent.toLowerCase(),
      fr: new Intl.DateTimeFormat('fr', { month: 'long' }).format(new Date()).toLowerCase()
    }));
    assert.ok(month.title.includes(month.fr), 'the calendar month is French: ' + month.title);

    // The main process answers in the pack's language too.
    const message = await page.evaluate(async () => {
      try {
        await window.NH.api.languages.install({ code: 'en', name: 'English', strings: {} });
        return '';
      } catch (e) {
        return e.message;
      }
    });
    assert.match(message, /«English is built in\.»/);

    // Settings > Language lists the pack with how much of the app it covers, and removing it brings English back.
    await page.evaluate(() => window.NH.router.go('settings', 'language'));
    const count = page.locator('.lang-count');
    await count.waitFor();
    assert.match(await count.textContent(), new RegExp('fr · ' + total + ' .*' + total));
    await page.locator('.set button', { hasText: '«Remove»' }).click();
    await page.locator('.modal-actions button', { hasText: '«Remove»' }).click();
    await page.waitForLoadState('domcontentloaded');
    await page.waitForFunction(() => window.NH && window.NH.i18n && window.NH.i18n.current() === 'en' && document.querySelector('.sidebar'));
    assert.ok(!fs.existsSync(file), 'the pack file is removed');
    assert.equal(await page.evaluate(() => window.NH.store.state.settings.language), 'en');
    const after = await measure();
    assert.equal(after.marked, 0, 'no pack text is left after removing it');
    assert.equal(await page.evaluate(() => localStorage.getItem('nh-lang-active')), null);

    assert.deepEqual(errors, []);
    console.log('i18n e2e passed');
  } finally {
    if (app) await app.close().catch(() => {});
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
