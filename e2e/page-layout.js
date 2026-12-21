// End-to-end: page layout shared by every page. The left pane's title and the page title sit on one line; every control
// in a page's title row is as tall as the top bar's (38px); Description has no card frame or fold and its editor runs
// the column's width; with Visual as the only editor mode the AI button sits in the toolbar's corner (no tab bar); the
// sidebar has the same room on both sides; a tree's fold triangle is as close to the icon as the icon is to the text;
// sections go in the right-hand pane by default; every Settings section lines up with its menu and keeps buttons and
// drop-downs at their own width. Checked in light, dark and Solarized, wide and narrow.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-layout-')),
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
    await resizeWindow(app, page, 1400, 860);
    await page.waitForFunction(() => window.NH && window.NH.api && window.NH.store.state.settings);
    const ids = await page.evaluate(async () => {
      const api = window.NH.api;
      await window.NH.store.saveSettings({ aiEnabled: true, wikiEnabled: true, tips: { enabled: false, asked: true, seen: {} } });
      const list = await api.lists.create({ name: 'Schedules', kind: 'list' });
      const task = await api.items.create({ type: 'task', title: 'New task', listId: list.id });
      const note = await api.items.create({ type: 'note', title: 'Plan', listId: list.id });
      await api.wiki.createWiki('Personal');
      await api.wiki.createPage('Personal', '', 'Home');
      await api.wiki.createPage('Personal', 'Home', 'Accounts');
      await api.wiki.createPage('Personal', '', 'Test page 1');
      await window.NH.store.refreshMeta();
      return { list: list.id, task: task.id, note: note.id };
    });

    const measure = () =>
      page.evaluate(() => {
        const box = (el) => el && el.getBoundingClientRect();
        const left = document.querySelector('.ws-list .tree-head > :first-child h2, .ws-list .ws-head > :first-child h2'),
          head = document.querySelector('.ws-detail .page-head');
        const kids = head
          ? [...head.querySelectorAll(':scope > .tb, :scope > input[type="checkbox"], :scope > .grow, :scope > h1, :scope > .btn, .page-acts > .btn')]
          : [];
        const ttl = head && head.querySelector('.ttl-in, .page-title');
        const ctrl = kids.map((e) => {
          const r = box(e.matches('.grow') ? e.querySelector('input, h1') || e : e);
          return { cls: e.className, acts: !!e.closest('.page-acts'), h: Math.round(r.height), mid: r.top + r.height / 2 };
        });
        const dg = document.querySelector('.ws-detail .dg-card');
        return {
          leftMid: left ? box(left).top + box(left).height / 2 : null,
          headMid: ttl ? box(ttl).top + box(ttl).height / 2 : null,
          ctrl,
          dgBorder: dg ? getComputedStyle(dg).borderTopWidth : null,
          dgFold: !!document.querySelector('.dg-arrow-btn'),
          mdBar: !!document.querySelector('.ws-detail .md-bar'),
          aiInTools: !!document.querySelector('.ws-detail .md-tools .md-tools-end .ai-refine-button'),
          toolsRows: (() => {
            const t = document.querySelector('.ws-detail .md-tools .md-tools-end');
            const ai = t && box(t), first = t && box(t.parentElement.querySelector('button.md-ib'));
            return ai && first ? Math.abs(ai.top - first.top) : null;
          })(),
          editorW: (() => {
            const md = document.querySelector('.ws-detail .dg-card > .md'), col = dg && dg.parentElement;
            if (!md || !col) return null;

            const cs = getComputedStyle(col);
            // clientWidth leaves out the column's scrollbar when its content is taller than the page.
            return Math.round(col.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - box(md).width);
          })()
        };
      });
    const checkPage = async (label) => {
      const m = await measure();
      assert.ok(Math.abs(m.leftMid - m.headMid) <= 1, label + ': titles on one line ' + JSON.stringify(m));
      // Everything is 38px; the icon and title share a line; the buttons share one line (beside the title, or below it
      // as a group when the pane is narrow).
      const acts = m.ctrl.filter((c) => c.acts);
      for (const c of m.ctrl) {
        if (/tb|btn|ttl-in|page-title|grow/.test(c.cls)) assert.equal(c.h, 38, label + ': ' + c.cls + ' is 38px ' + JSON.stringify(m.ctrl));
        if (!c.acts) assert.ok(Math.abs(c.mid - m.headMid) <= 1, label + ': ' + c.cls + ' centred');
      }
      assert.ok(acts.every((c) => Math.abs(c.mid - acts[0].mid) <= 1), label + ': buttons on one line ' + JSON.stringify(acts));
      return m;
    };

    // List page: Description has no frame, no fold, no tab bar; the AI button is in the toolbar's top row.
    await page.evaluate((i) => window.NH.router.go('list', String(i.list)), ids);
    await page.locator('.ws-detail .page-head').waitFor();
    await page.locator('.ws-detail .md-tools-end .ai-refine-button').waitFor();
    // Sections go in the right-hand pane by default (the setting is unset in a new workspace).
    assert.equal(await page.locator('.ws-detail .detail.sec-side').count(), 1, 'sections default to the right pane');
    let m = await checkPage('list page');
    assert.equal(m.dgBorder, '0px', 'Description has no card border');
    assert.equal(m.dgFold, false, 'Description does not fold');
    assert.equal(m.mdBar, false, 'no tab bar when Visual is the only mode');
    assert.equal(m.aiInTools, true, 'the AI button is in the Visual toolbar');
    assert.equal(m.toolsRows, 0, 'the AI button is on the toolbar top row');
    assert.equal(m.editorW, 0, 'the editor runs the column width');
    await page.locator('.ws-detail .md-tools .ai-refine-button').waitFor({ state: 'visible' });

    // Item page (a task: its checkbox takes the icon's place) and a note.
    await page.evaluate((i) => window.NH.router.go('list', String(i.list), i.task), ids);
    await page.locator('.ws-detail .page-head input[type="checkbox"]').waitFor();
    await checkPage('task page');
    const cb = await page.locator('.ws-detail .page-head input[type="checkbox"]').boundingBox();
    assert.ok(cb.width <= 26, 'the task checkbox is not stretched');
    await page.evaluate((i) => window.NH.router.go('list', String(i.list), i.note), ids);
    await page.waitForFunction(() => document.querySelector('.ws-detail .ttl-in') && document.querySelector('.ws-detail .ttl-in').value === 'Plan');
    await checkPage('note page');

    // With Markdown on, the tab bar comes back and holds the AI button.
    await page.evaluate(() => window.NH.store.saveSettings({ editorModes: 'both' }));
    await page.evaluate((i) => window.NH.router.go('list', String(i.list), i.note), ids);
    await page.locator('.ws-detail .md-bar .ai-refine-button').waitFor();
    assert.equal(await page.locator('.ws-detail .md-tools-end .ai-refine-button').count(), 0);
    await page.evaluate(() => window.NH.store.saveSettings({ editorModes: 'visual' }));

    // Wiki page: the same title row; the path is in the path row, not repeated above the title.
    await page.evaluate(() => window.NH.router.go('wiki', 'Personal', null, { page: 'Home' }));
    await page.locator('.ws-detail .page-head .page-title').waitFor();
    await checkPage('wiki page');
    assert.equal(await page.locator('.ws-detail .page-head .page-title').textContent(), 'Home');
    // Fold triangle: the gap to the icon equals the gap from the icon to the text (within 2px).
    const gaps = await page.evaluate(() => {
      const row = document.querySelector('.ws-list .wk-row'),
        chev = row.querySelector('.chev2'),
        icon = row.querySelector('.tb svg'),
        name = row.querySelector('.nm');
      const c = chev.getBoundingClientRect(),
        triRight = c.left + parseFloat(getComputedStyle(chev, '::before').left) + 6,
        i = icon.getBoundingClientRect(),
        range = document.createRange();
      range.selectNodeContents(name);
      return { before: i.left - triRight, after: range.getBoundingClientRect().left - i.right };
    });
    assert.ok(Math.abs(gaps.before - gaps.after) <= 2, 'fold triangle gap ' + JSON.stringify(gaps));

    // Sidebar: the selected row's highlight is as far from the right border as from the left.
    const side = await page.evaluate(() => {
      const sb = document.querySelector('.sidebar').getBoundingClientRect(),
        row = document.querySelector('.sidebar .nav.on').getBoundingClientRect();
      return { left: row.left - sb.left, right: sb.right - 1 - row.right };
    });
    assert.ok(Math.abs(side.left - side.right) <= 1, 'sidebar room ' + JSON.stringify(side));

    // Themes and a narrow window: the titles still line up.
    for (const theme of ['light', 'dark', 'solarized']) {
      await page.evaluate((t) => window.NH.store.saveSettings({ theme: t }), theme);
      await page.evaluate((i) => window.NH.router.go('list', String(i.list), i.task), ids);
      await page.locator('.ws-detail .page-head').waitFor();
      await page.waitForTimeout(300);
      await checkPage('task page, ' + theme);
      if (shots) await page.screenshot({ path: path.join(shots, 'page-layout-' + theme + '.png') });
    }
    // Wide window, sections in the right-hand pane: the editor fills the height and leaves the same room below it as
    // above the title (16px), on list, item and wiki pages. An empty "make tasks" row must not add a gap.
    await resizeWindow(app, page, 1900, 860);
    const bottomGap = () =>
      page.evaluate(() => {
        const pane = document.querySelector('.ws-detail').getBoundingClientRect(),
          eds = [...document.querySelectorAll('.ws-detail .sec-main .md')],
          ed = eds[eds.length - 1].getBoundingClientRect();
        return { side: !!document.querySelector('.ws-detail .detail.sec-side'), gap: Math.round(pane.bottom - ed.bottom) };
      });
    for (const [label, go] of [
      ['list', (i) => window.NH.router.go('list', String(i.list))],
      ['note', (i) => window.NH.router.go('list', String(i.list), i.note)],
      ['wiki', () => window.NH.router.go('wiki', 'Personal', null, { page: 'Home' })]
    ]) {
      await page.evaluate(go, ids);
      await page.locator('.ws-detail .sec-main .md').first().waitFor();
      await page.waitForTimeout(400);
      const g = await bottomGap();
      assert.equal(g.side, true, label + ': sections on the right');
      assert.ok(Math.abs(g.gap - 16) <= 1, label + ': room below the editor ' + JSON.stringify(g));
    }
    if (shots) await page.screenshot({ path: path.join(shots, 'page-layout-wide.png') });

    await resizeWindow(app, page, 1000, 760);
    await page.evaluate((i) => window.NH.router.go('list', String(i.list)), ids);
    await page.locator('.ws-detail .md-tools-end .ai-refine-button').waitFor();
    await page.waitForTimeout(300);
    m = await checkPage('list page, narrow');
    assert.equal(m.toolsRows, 0, 'narrow: the AI button stays on the toolbar top row');
    if (shots) await page.screenshot({ path: path.join(shots, 'page-layout-narrow.png') });

    // Narrow window, sections on the right: the panel stays a folded strip with its button on screen (it used to drop below
    // the editor, out of sight). The button opens the sections over the page; Escape or a click elsewhere closes them,
    // and the fold choice saved for wide windows is left alone. The editor still fills the height with 16px below it.
    const savedFold = await page.evaluate(() => localStorage.getItem('nh-sec-collapsed'));
    await page.evaluate((i) => window.NH.router.go('list', String(i.list), i.note), ids);
    await page.locator('.ws-detail .sec-main .md').first().waitFor();
    await page.waitForTimeout(400);
    const strip = await page.evaluate(() => {
      const d = document.querySelector('.ws-detail'),
        pane = d.getBoundingClientRect(),
        edge = document.querySelector('.sec-edge').getBoundingClientRect(),
        aside = document.querySelector('.sec-aside').getBoundingClientRect();
      return {
        cls: document.querySelector('.ws-detail .detail').className,
        edgeIn: edge.width > 0 && edge.left >= pane.left && edge.right <= pane.right,
        aside: Math.round(aside.width),
        scrolls: d.scrollHeight > d.clientHeight + 1
      };
    });
    assert.ok(/sec-narrow/.test(strip.cls) && /sec-collapsed/.test(strip.cls), 'narrow: sections fold to a strip ' + strip.cls);
    assert.ok(strip.edgeIn, 'narrow: the sections button is on screen');
    assert.ok(strip.aside <= 50, 'narrow: the strip is narrow ' + strip.aside);
    assert.equal(strip.scrolls, false, 'narrow: nothing is pushed below the page');
    const ng = await bottomGap();
    assert.ok(Math.abs(ng.gap - 16) <= 1, 'narrow: room below the editor ' + JSON.stringify(ng));
    const overlay = () =>
      page.evaluate(() => {
        const b = document.querySelector('.sec-body').getBoundingClientRect(),
          pane = document.querySelector('.ws-detail').getBoundingClientRect();
        return { open: b.width > 0, inside: b.left >= pane.left && b.right <= pane.right && b.bottom <= innerHeight, w: Math.round(b.width) };
      });
    await page.locator('.sec-edge').click();
    let o = await overlay();
    assert.ok(o.open && o.inside && o.w >= 280, 'narrow: the button opens the sections over the page ' + JSON.stringify(o));
    assert.ok(await page.locator('.sec-body .card').first().isVisible(), 'narrow: the sections show their cards');
    if (shots) await page.screenshot({ path: path.join(shots, 'page-layout-narrow-sections.png') });
    await page.keyboard.press('Escape');
    assert.equal((await overlay()).open, false, 'narrow: Escape closes the sections');
    await page.locator('.sec-edge').click();
    await page.locator('.ws-detail .sec-main .md').first().click({ position: { x: 40, y: 40 } });
    assert.equal((await overlay()).open, false, 'narrow: a click on the page closes the sections');
    assert.equal(await page.evaluate(() => localStorage.getItem('nh-sec-collapsed')), savedFold, 'narrow: the saved fold is unchanged');
    await resizeWindow(app, page, 1900, 860);
    await page.waitForTimeout(300);
    const wideAgain = await page.evaluate(() => ({
      cls: document.querySelector('.ws-detail .detail').className,
      aside: Math.round(document.querySelector('.sec-aside').getBoundingClientRect().width)
    }));
    assert.ok(!/sec-narrow/.test(wideAgain.cls) && wideAgain.aside >= 280, 'wide again: the panel is back ' + JSON.stringify(wideAgain));

    // Settings: every section starts in the same place, its title shares a line with the Settings title, the menu's
    // text lines up with the page title, rows keep their own height and buttons and drop-downs keep their own width.
    await resizeWindow(app, page, 1400, 860);
    const keys = await page.evaluate(() => [...document.querySelectorAll('.set .nav')].map((n) => n.dataset.k));
    const sections = keys.length ? keys : ['general', 'tips', 'language', 'appearance', 'storage', 'editor', 'ai', 'features', 'documents', 'calendar', 'fields', 'vault', 'backup', 'about'];
    let first = null;
    for (const k of sections) {
      await page.evaluate((key) => window.NH.router.go('settings', key), k);
      await page.locator('.set .nav.on[data-k="' + k + '"]').waitFor();
      await page.locator('.set-sec > h2').first().waitFor();
      await page.waitForTimeout(150);
      const s = await page.evaluate(() => {
        const text = (el) => {
          const g = document.createRange();
          g.selectNodeContents(el);
          const b = g.getBoundingClientRect();
          return { x: Math.round(b.left), mid: Math.round(b.top + b.height / 2) };
        };
        const sec = document.querySelector('.set-sec'),
          h2 = sec.querySelector(':scope > h2'),
          rows = [...sec.children].filter((c) => c !== h2),
          stretched = [...sec.querySelectorAll('.btn, select')]
            .filter((el) => el.offsetParent && el.getBoundingClientRect().width > sec.getBoundingClientRect().width - 2)
            .map((el) => el.textContent.trim().slice(0, 30));
        return {
          title: text(document.querySelector('.set-title')),
          nav: text(document.querySelector('.set .nav')),
          h2: text(h2),
          h2Top: Math.round(h2.getBoundingClientRect().top),
          firstRow: rows[0] ? Math.round(rows[0].getBoundingClientRect().top) : null,
          width: Math.round(sec.getBoundingClientRect().width),
          tallH2: Math.round(h2.getBoundingClientRect().height),
          stretched
        };
      });
      assert.equal(s.nav.x, s.title.x, k + ': menu text lines up with the page title ' + JSON.stringify(s));
      assert.ok(Math.abs(s.h2.mid - s.title.mid) <= 1, k + ': section title on the Settings title line ' + JSON.stringify(s));
      assert.ok(s.nav.mid > s.title.mid + 20, k + ': menu below the Settings title ' + JSON.stringify(s));
      assert.ok(s.tallH2 <= 40, k + ': title keeps its own height ' + JSON.stringify(s));
      assert.ok(s.width <= 720, k + ': section no wider than 720px ' + JSON.stringify(s));
      assert.deepEqual(s.stretched, [], k + ': buttons and drop-downs keep their own width');
      if (!first) first = s;
      assert.equal(s.h2Top, first.h2Top, k + ': title in the same place as every section');
      if (s.firstRow != null && first.firstRow != null) assert.ok(Math.abs(s.firstRow - first.firstRow) <= 1, k + ': first row in the same place ' + JSON.stringify(s));
    }
    if (shots) await page.screenshot({ path: path.join(shots, 'page-layout-settings.png') });
    // Narrow: one column, eyebrow, title, menu (wrapped) and the section in that order, nothing overlapping.
    await resizeWindow(app, page, 1000, 760);
    await page.evaluate(() => window.NH.router.go('settings', 'general'));
    await page.locator('.set .nav.on[data-k="general"]').waitFor();
    await page.waitForTimeout(200);
    const narrow = await page.evaluate(() => {
      const b = (sel) => document.querySelector(sel).getBoundingClientRect();
      return { eyebrow: b('.set-eyebrow'), title: b('.set-title'), menu: b('.set-menu'), sec: b('.set-sec') };
    });
    assert.ok(narrow.eyebrow.bottom <= narrow.title.top + 1, 'narrow Settings: eyebrow above the title');
    assert.ok(narrow.title.bottom <= narrow.menu.top + 1, 'narrow Settings: title above the menu');
    assert.ok(narrow.menu.bottom <= narrow.sec.top + 1, 'narrow Settings: menu above the section ' + JSON.stringify(narrow));
    assert.ok(Math.abs(narrow.sec.left - narrow.title.left) <= 1, 'narrow Settings: section lines up with the title');
    const menuGaps = await page.evaluate(() => {
      const n = [...document.querySelectorAll('.set-menu .nav')].map((e) => e.getBoundingClientRect()),
        out = [];
      for (let i = 1; i < n.length; i++) if (Math.abs(n[i].top - n[i - 1].top) < 2) out.push(Math.round(n[i].left - n[i - 1].right));
      return out;
    });
    assert.ok(menuGaps.length && menuGaps.every((g) => g >= 2 && g <= 6), 'narrow Settings: menu buttons sit close together ' + JSON.stringify(menuGaps));
    if (shots) await page.screenshot({ path: path.join(shots, 'page-layout-settings-narrow.png') });

    assert.deepEqual(errors, []);
    console.log('Page layout E2E passed: title line, 38px title rows, frameless Description, AI in the toolbar, sidebar room, tree gaps, room below the editor, themes, narrow, Settings sections.');
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
