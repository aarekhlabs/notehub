// End-to-end: task milestones (K1). Added with + in the Planning card, labelled or numbered, flagged when outside the
// start and due dates, removed; drawn as diamonds on the Gantt bar; on the calendar only when Settings > Calendar shows them.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-milestones-')),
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
    await resizeWindow(app, page, 1500, 950);
    await page.waitForFunction(() => window.NH && window.NH.api && window.NH.store.state.settings);
    // Dates in the current month (the app's clock), so the calendar's first page shows them.
    const ids = await page.evaluate(async () => {
      const api = window.NH.api,
        now = new Date(),
        day = (d) =>
          [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(d).padStart(2, '0')].join('-');
      await window.NH.store.saveSettings({ projectsEnabled: true, tips: { enabled: false, asked: true, seen: {} } });
      localStorage.setItem('nh-planning-open', '1');
      const list = await api.lists.create({ name: 'Launch', kind: 'list' });
      const task = await api.items.create({ type: 'task', title: 'Ship v2', listId: list.id, due: day(21) });
      await api.items.update(task.id, { start: day(1) });
      await window.NH.store.refreshMeta();
      return { list: list.id, task: task.id, day1: day(1), day11: day(11), day12: day(12), day21: day(21), day25: day(25) };
    });
    const saved = () => page.evaluate(async (id) => (await window.NH.api.items.get(id)).milestones, ids.task);
    const waitSaved = (expected) =>
      page.waitForFunction(
        async ({ id, want }) => JSON.stringify((await window.NH.api.items.get(id)).milestones) === JSON.stringify(want),
        { id: ids.task, want: expected },
        { polling: 50, timeout: 5000 }
      );

    // Planning card: no milestone rows until + is pressed; the first goes halfway through the span, label ready to type.
    await page.evaluate(({ list, task }) => window.NH.router.go('list', String(list), task), ids);
    const add = page.locator('.ms-head button[aria-label="Add a milestone"]');
    await add.waitFor();
    assert.equal(await page.locator('.ms-row').count(), 0, 'no milestone rows by default');
    await add.click();
    await page.locator('.ms-row').waitFor();
    // The list page draws the item again after the save; the new row's label has the focus once that settles.
    await page.waitForTimeout(600);
    await page.waitForFunction(() => document.activeElement && document.activeElement.classList.contains('ms-label'));
    await page.keyboard.type('Code freeze');
    await page.keyboard.press('Tab');
    await waitSaved([{ date: ids.day11, label: 'Code freeze' }]);

    // The second goes the day after; unnamed, it is shown as Milestone 2.
    await add.click();
    await page.waitForFunction(() => document.querySelectorAll('.ms-row').length === 2);
    await waitSaved([
      { date: ids.day11, label: 'Code freeze' },
      { date: ids.day12, label: '' }
    ]);
    assert.equal(await page.locator('.ms-row').nth(1).locator('.ms-label').getAttribute('placeholder'), 'Milestone 2');

    // A date after the due date is kept but flagged, in the row and in the summary.
    await page.locator('.ms-row').nth(1).locator('input[type="date"]').fill(ids.day25);
    await page.locator('.ms-row').nth(1).locator('input[type="date"]').dispatchEvent('change');
    await page.locator('.ms-row.off .ms-warn').waitFor();
    assert.equal(await page.locator('.ms-warn').textContent(), 'Outside the start and due dates.');
    assert.equal(await page.locator('.plan-chip.late', { hasText: 'Milestones' }).count(), 1);
    if (shots) await page.locator('.card.plan').screenshot({ path: path.join(shots, 'milestones-planning.png') });

    // Moving the due date past it clears the flag; remove takes it away.
    await page.locator('.plan-fields .field', { hasText: 'Due' }).locator('input[type="date"]').fill(ids.day25);
    await page.locator('.plan-fields .field', { hasText: 'Due' }).locator('input[type="date"]').dispatchEvent('change');
    await page.waitForFunction(() => !document.querySelector('.ms-row.off'));
    await page.locator('.ms-row').nth(1).locator('button[aria-label="Remove this milestone"]').click();
    await waitSaved([{ date: ids.day11, label: 'Code freeze' }]);
    await add.click();
    await waitSaved([
      { date: ids.day11, label: 'Code freeze' },
      { date: ids.day12, label: '' }
    ]);
    assert.equal((await saved()).length, 2);

    // Gantt: two diamonds on the task's bar, inside it, named on hover.
    await page.evaluate((list) => window.NH.store.saveSettings({ ganttRoot: list }), ids.list);
    await page.evaluate(() => window.NH.router.go('gantt'));
    await page.waitForFunction(() => document.querySelectorAll('.gantt .ms-diamond').length === 2, null, { timeout: 15000 });
    const placed = await page.evaluate(() => {
      const d = [...document.querySelectorAll('.gantt .ms-diamond')],
        bar = d[0].closest('.bar-wrapper').querySelector('.bar'),
        b = bar.getBoundingClientRect();
      return {
        titles: d.map((x) => x.querySelector('title').textContent),
        inside: d.every((x) => {
          const r = x.getBoundingClientRect(),
            cx = r.left + r.width / 2;
          return cx > b.left && cx < b.right;
        }),
        ordered: d[0].getBoundingClientRect().left < d[1].getBoundingClientRect().left
      };
    });
    assert.ok(placed.titles[0].startsWith('Code freeze'), placed.titles[0]);
    assert.ok(placed.titles[1].startsWith('Milestone 2'), placed.titles[1]);
    assert.ok(placed.inside && placed.ordered, JSON.stringify(placed));
    // The chart's horizontal scrollbar never covers the last row: a chart that fits needs no scrolling, and every bar
    // ends above the scrollbar.
    const room = await page.evaluate(() => {
      const c = document.querySelector('.gantt-container');
      c.scrollTop = 0;
      const cr = c.getBoundingClientRect(),
        visible = cr.top + c.clientTop + c.clientHeight,
        last = Math.max(...[...c.querySelectorAll('.bar-wrapper .bar')].map((b) => b.getBoundingClientRect().bottom));
      return {
        capped: cr.height >= window.innerHeight * 0.75 - 2,
        scroll: c.scrollHeight,
        client: c.clientHeight,
        visible: Math.round(visible),
        last: Math.round(last)
      };
    });
    assert.ok(!room.capped, 'Gantt: the small test chart is not capped ' + JSON.stringify(room));
    assert.ok(room.scroll <= room.client, 'Gantt: a chart that fits needs no vertical scrolling ' + JSON.stringify(room));
    assert.ok(room.last <= room.visible, 'Gantt: last row clear of the scrollbar ' + JSON.stringify(room));
    if (shots) await page.waitForTimeout(1200); // the bars grow into place
    if (shots)
      for (const theme of ['light', 'dark', 'solarized']) {
        await page.evaluate((t) => {
          document.documentElement.classList.toggle('dark', t === 'dark');
          document.documentElement.dataset.theme = t;
        }, theme);
        await page.locator('.gantt-holder').screenshot({ path: path.join(shots, 'milestones-gantt-' + theme + '.png') });
      }
    await page.evaluate(() => {
      document.documentElement.classList.remove('dark');
      document.documentElement.dataset.theme = 'light';
    });

    // Calendar: off by default; on from Settings > Calendar, a chip per milestone that opens its task.
    await page.evaluate(() => window.NH.router.go('calendar'));
    await page.locator('.cal-chip.task', { hasText: 'Ship v2' }).first().waitFor();
    assert.equal(await page.locator('.cal-chip.milestone').count(), 0, 'milestones are off on the calendar at first');
    await page.evaluate(() => window.NH.router.go('settings', 'calendar'));
    const toggle = page.locator('label', { hasText: 'Task milestones' }).locator('input');
    await toggle.waitFor();
    assert.equal(await toggle.isChecked(), false);
    await toggle.check();
    await page.waitForFunction(() => (window.NH.store.state.settings.calendarTypes || []).includes('milestone'));
    await page.evaluate(() => window.NH.router.go('calendar'));
    await page.waitForFunction(() => document.querySelectorAll('.cal-chip.milestone').length === 2);
    assert.equal(
      await page.locator('.cal-chip.milestone').first().textContent(),
      'Code freeze · Ship v2'
    );
    await page.locator('.cal-chip.milestone').first().click();
    // The chip opens its task in the side panel.
    await page.waitForFunction(() => {
      const panel = document.querySelector('.side-panel');
      return panel && [...panel.querySelectorAll('input, h1, h2, .sp-head')].some((n) => (n.value || n.textContent).includes('Ship v2'));
    });
    if (shots) await page.screenshot({ path: path.join(shots, 'milestones-calendar.png') });

    assert.deepEqual(errors, []);
    console.log('Milestones E2E passed: Planning card add, label, flag, remove; Gantt diamonds; calendar setting.');
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
