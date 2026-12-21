// Calendar regression checks for FullCalendar views and Notehub task actions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-calendar-')),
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
    await page.waitForFunction(() => window.NH?.store?.state.settings && window.NHFullCalendar?.Calendar);
    const ids = await page.evaluate(async () => {
      await window.NH.store.saveSettings({
        calendarTypes: ['task', 'note', 'whiteboard'],
        projectsEnabled: true,
        tips: { enabled: false, asked: true, seen: {} }
      });
      const today = window.NH.util.dayKey(),
        due = window.NH.util.addDays(today, 3),
        span = await window.NH.api.items.create({ type: 'task', title: 'Calendar span task', due }),
        note = await window.NH.api.items.create({ type: 'note', title: 'Calendar note', body: 'Calendar note body' });
      await window.NH.api.items.update(span.id, { start: today });
      await window.NH.api.items.create({ type: 'task', title: 'Calendar overdue task', due: window.NH.util.addDays(today, -2) });
      const overflow = [];

      for (let i = 0; i < 5; i++)
        overflow.push(await window.NH.api.items.create({ type: 'task', title: 'Calendar overflow ' + i, due: today }));

      await window.NH.store.refreshMeta();
      window.NH.router.go('calendar');
      return { span: span.id, note: note.id };
    });
    await page.locator('.fc-calendar').waitFor();
    await page.waitForFunction(() => {
      const calendar = document.querySelector('.fc-calendar');
      return calendar?.querySelector('.cal-event.task') && calendar?.querySelector('.cal-event.note');
    });
    assert.equal(await page.locator('.fc-calendar .cal-event.note').count(), 1);

    // Look: one toolbar row of Note Hub controls above the grid, the legend below it, and visible lines between days
    // and between weeks (FullCalendar 7 draws only the layout; the classes come from the view).
    const look = await page.evaluate(() => {
      const top = (el) => el.getBoundingClientRect(),
        bar = document.querySelector('.cal-toolbar'),
        parts = [...bar.children].map((c) => Math.round(top(c).top + top(c).height / 2)),
        grid = top(document.querySelector('.fc-calendar')),
        legend = top(document.querySelector('.cal-legend')),
        days = [...document.querySelectorAll('.cal-week')],
        second = days[1].querySelector('.cal-day'),
        neighbour = days[0].querySelectorAll('.cal-day')[1];
      return {
        oneRow: Math.max(...parts) - Math.min(...parts) <= 2,
        barAbove: top(bar).bottom <= grid.top,
        legendBelow: legend.top >= grid.bottom,
        weekLine: getComputedStyle(second).boxShadow,
        dayLine: getComputedStyle(neighbour).borderLeftWidth,
        libraryToolbar: !!document.querySelector('.fc-calendar [role=toolbar], .fc-calendar .fc-toolbar'),
        title: document.querySelector('.cal-title').textContent,
        month: document.querySelector('.cal-views [aria-selected=true]').textContent
      };
    });
    assert.ok(look.oneRow && look.barAbove && look.legendBelow, JSON.stringify(look));
    assert.match(look.weekLine, /inset/, 'a line between weeks');
    assert.ok(parseFloat(look.dayLine) > 0, 'a line between days ' + look.dayLine);
    assert.equal(look.libraryToolbar, false, 'the toolbar is Note Hub\'s own');
    assert.match(look.title, /\d{4}/);
    assert.equal(look.month, 'Month');
    assert.ok(await page.locator('.fc-calendar').getByText('Calendar span task').count());

    // Weeks run Sunday to Saturday; Month shows as many weeks as the month spans (four to six), all on screen.
    const monthFits = () =>
      page.evaluate(() => {
        const title = document.querySelector('.cal-title').textContent,
          d = new Date(title + ' 1'),
          need = Math.ceil((new Date(d.getFullYear(), d.getMonth(), 1).getDay() + new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()) / 7),
          weeks = [...document.querySelectorAll('.cal-week')];
        return {
          title,
          need,
          shown: weeks.length,
          first: document.querySelector('.cal-dow').textContent,
          onScreen: weeks[weeks.length - 1].getBoundingClientRect().bottom <= window.innerHeight,
          legendOnScreen: document.querySelector('.cal-legend').getBoundingClientRect().bottom <= window.innerHeight
        };
      });
    for (let i = 0; i < 3; i++) {
      const m = await monthFits();
      assert.equal(m.shown, m.need, JSON.stringify(m));
      assert.match(m.first, /^Sun/, JSON.stringify(m));
      assert.ok(m.onScreen && m.legendOnScreen, 'every week and the legend fit: ' + JSON.stringify(m));
      await page.getByRole('button', { name: 'Next month' }).click();
      await page.waitForFunction((t) => document.querySelector('.cal-title').textContent !== t, m.title);
    }
    await page.getByRole('button', { name: 'Today' }).click();
    await page.waitForFunction(() => document.querySelector('.cal-day.is-today'));

    const overflowLink = page.locator('.fc-calendar [role=button]').filter({ hasText: /more/i }).first();
    await overflowLink.click();
    await page.locator('.cal-popover').getByText('Calendar overflow 4').waitFor();
    // The note is on the same busy day, so it is reached from the popover.
    await page.locator('.cal-popover .cal-event.note').click();
      await page.waitForFunction(() => document.querySelector('.side-panel .ttl-in')?.value === 'Calendar note');
      await page.keyboard.press('Escape');
      await page.locator('.fc-calendar .cal-event.task:visible').first().click({ button: 'right' });
      await page.getByText('Mark as completed', { exact: true }).waitFor();
      await page.keyboard.press('Escape');

    // A span that crosses a week boundary is drawn once per week row; any of its pieces completes the task.
    const spanCheckbox = page
      .locator('.fc-calendar .cal-event.task')
      .filter({ hasText: 'Calendar span task' })
      .locator('input[type=checkbox]')
      .first();
    await spanCheckbox.check();
    await page.waitForFunction(async (id) => (await window.NH.api.items.get(id)).done, ids.span);

    await page.evaluate(() => window.NH.store.saveSettings({ calendarTypes: ['task'] }));
    await page.evaluate(() => window.NH.router.refresh());
    await page.locator('.fc-calendar').waitFor();
    await page.waitForFunction(() => document.querySelector('.fc-calendar .cal-event.task'));
    assert.equal(await page.locator('.fc-calendar .cal-event.note').count(), 0);

    // Week: items have no times, so seven tall day columns, no hour grid, and every item shown (no "+N more").
    await page.getByRole('tab', { name: 'Week view' }).click();
    await page.waitForFunction(() => document.querySelector('.fc-calendar [role=table]')?.getAttribute('aria-colcount') === '7');
    await page.waitForFunction(() => document.querySelectorAll('.fc-calendar .cal-event').length >= 5);
    const week = await page.evaluate(() => ({
      overflowShown: [...document.querySelectorAll('.fc-calendar .cal-event')].filter((e) => /Calendar overflow/.test(e.textContent)).length,
      more: [...document.querySelectorAll('.fc-calendar [role=button]')].filter((e) => /more/i.test(e.textContent)).length,
      hours: document.querySelectorAll('.fc-calendar .cal-slot, .fc-calendar [class*="timegrid" i]').length,
      tall: Math.min(...[...document.querySelectorAll('.fc-calendar .cal-day')].map((d) => d.getBoundingClientRect().height)),
      header: document.querySelector('.fc-calendar .cal-dow').textContent
    }));
    assert.match(week.header, /Sun/, 'the week starts on Sunday');
    assert.equal(week.overflowShown, 5, JSON.stringify(week));
    assert.equal(week.more, 0, 'no "+N more" in a week');
    assert.equal(week.hours, 0, 'no hour grid');
    assert.ok(week.tall >= 300, 'tall day columns ' + week.tall);
    assert.match(week.header, /\d/, 'the header names the date');

    // Day (today): a grouped list instead of a one-column grid.
    await page.getByRole('tab', { name: 'Day view' }).click();
    await page.locator('.cal-daylist .cal-dgroup').first().waitFor();
    const groups = await page.evaluate(() => ({
      gridShown: !!document.querySelector('.fc-calendar').offsetParent,
      groups: Object.fromEntries(
        [...document.querySelectorAll('.cal-dgroup')].map((g) => [
          g.getAttribute('aria-label'),
          [...g.querySelectorAll('.cal-drow-title')].map((b) => b.textContent)
        ])
      )
    }));
    assert.equal(groups.gridShown, false, 'the grid is hidden in Day');
    assert.deepEqual(Object.keys(groups.groups), ['Overdue', 'Due', 'In progress'], JSON.stringify(groups));
    assert.deepEqual(groups.groups.Overdue, ['Calendar overdue task']);
    assert.equal(groups.groups.Due.length, 5);
    assert.deepEqual(groups.groups['In progress'], ['Calendar span task']);
    await page.locator('.cal-drow-title', { hasText: 'Calendar overdue task' }).click();
    await page.waitForFunction(() => document.querySelector('.side-panel .ttl-in')?.value === 'Calendar overdue task');
    await page.locator('.cal-drow', { hasText: 'Calendar overdue task' }).locator('input[type=checkbox]').check();
    await page.waitForFunction(() => !document.querySelector('.cal-dgroup[aria-label="Overdue"]'));

    // Tomorrow: no Overdue group (that is for today), the span is still in progress.
    await page.getByRole('button', { name: 'Next day' }).click();
    await page.waitForFunction(() => document.querySelector('.cal-dgroup')?.getAttribute('aria-label') === 'In progress');
    assert.equal(await page.locator('.cal-dgroup').count(), 1);
    await page.screenshot({ path: path.join(os.tmpdir(), 'notehub-calendar-day.png') });
    assert.deepEqual(errors, []);
    console.log('Calendar E2E passed: FullCalendar views, span tasks, overflow, completion and type filtering.');
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});