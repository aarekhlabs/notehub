// Chart builder checks in the real app: a saved chart opens, dimensions and metrics by drag and by menu, combo with
// a right axis, calculated fields (row and aggregate, with a wrong formula refused), table and scorecard types, a repeating
// group as the data source, style options, unused fields kept across type changes, and chart blocks in a note.
// NOTEHUB_EXE runs it against a packaged build; NOTEHUB_SHOTS=<folder> saves screenshots.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-charts-')),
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
    app = await _electron.launch({
      executablePath: process.env.NOTEHUB_EXE || require('electron'),
      args: process.env.NOTEHUB_EXE ? [] : [appRoot],
      cwd: appRoot,
      env: { ...process.env, NOTEHUB_TEST_USER_DATA_DIR: userData }
    });
    const page = await app.firstWindow(),
      errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
    await resizeWindow(app, page, 1600, 1000);
    await page.waitForFunction(() => window.NH && window.NH.api && window.NH.store.state.settings);
    const shot = async (name) => shots && (await page.screenshot({ path: path.join(shots, name + '.png') }));
    const ids = await page.evaluate(async () => {
      const NH = window.NH,
        T = NH.table,
        title = 'Spending';
      await NH.store.saveSettings({ tablesEnabled: true, tips: { enabled: false, asked: true, seen: {} } });
      const item = await NH.api.items.create({ type: 'table', title });
      await NH.api.tables.open(item.id, title);
      const def = T.newDef(title);
      def.fields = [];
      T.addField(def, [], { label: 'Date', type: 'date' });
      T.addField(def, [], { label: 'Category', type: 'choice', options: ['Travel', 'Meals', 'Software'] });
      T.addField(def, [], { label: 'Amount', type: 'currency' });
      T.addField(def, [], { label: 'Budget', type: 'number' });
      T.addField(def, [], { label: 'Lines', type: 'repeat' });
      T.addField(def, ['lines'], { label: 'Product', type: 'text' });
      T.addField(def, ['lines'], { label: 'Qty', type: 'number' });
      const data = T.emptyData();
      [
        ['2026-08-03', 'Travel', 100, 120, [['Train', 2], ['Taxi', 1]]],
        ['2026-08-20', 'Meals', 50, 40, [['Lunch', 3]]],
        ['2026-09-11', 'Software', 80, 100, [['Editor', 1]]],
        ['2026-10-05', 'Travel', 200, 150, [['Flight', 1], ['Hotel', 2]]],
        ['2026-10-09', 'Software', 30, 30, []]
      ].forEach(([date, category, amount, budget, lines]) =>
        T.addRow(data, { date, category, amount, budget, lines: lines.map(([product, qty]) => ({ product, qty })) })
      );
      await NH.api.tables.saveDef(item.id, def);
      await NH.api.tables.saveData(item.id, data);
      // A saved chart, as a file on disk.
      await NH.api.tables.saveChart(item.id, { version: 1, name: 'Category totals', type: 'column', dimensions: [{ field: 'category' }], metrics: [{ field: 'amount', aggregate: 'sum' }] });
      await NH.store.refreshMeta();
      NH.router.go('all', '', item.id);
      return { table: item.id };
    });
    const open = () => page.evaluate((id) => window.NH.api.tables.open(id, 'Spending'), ids.table);
    const chartNamed = async (name) => (await open()).charts.find((c) => c.chart.name === name).chart;
    const instance = () =>
      page.evaluate(() => {
        const c = document.querySelector('.chb-view')._chart;
        return c
          ? {
              type: c.config.type,
              datasets: c.data.datasets.map((d) => ({ label: d.label, type: d.type, data: d.data, axis: d.yAxisID, color: d.borderColor })),
              labels: c.data.labels,
              scales: Object.keys(c.options.scales || {}),
              legend: c.options.plugins.legend.position,
              max: c.options.scales && c.options.scales.y ? c.options.scales.y.max : null
            }
          : null;
      });
    const settle = () => page.waitForTimeout(450);

    // ---- a saved chart opens ----
    await page.locator('.tbl-tabs button', { hasText: 'Charts' }).click();
    await page.locator('.chb').waitFor();
    await page.waitForFunction(() => document.querySelector('.chb-view')?._chart);
    let ch = await instance();
    assert.deepEqual(ch.labels, ['Travel', 'Meals', 'Software']);
    assert.deepEqual(ch.datasets[0].data, [300, 50, 110]);
    assert.equal(await page.locator('.chb-slot[aria-label="Dimension"] .chb-pick').textContent(), 'Category');
    assert.equal(await page.locator('.chb-slot[aria-label="Metrics"] .chb-pick').textContent(), 'Amount');
    await shot('01-saved-chart');

    // ---- a new chart: combo, drag a metric in, right axis ----
    await page.locator('.tbl-chlist > button').first().click();
    await page.locator('.modal input').fill('Plan vs actual');
    await page.locator('.modal input').press('Enter');
    await page.locator('.chb-name').waitFor();
    await page.waitForFunction(() => document.querySelector('.chb-name')?.value === 'Plan vs actual');
    await page.locator('.tbl-chtypes button', { hasText: 'Combo' }).click();
    await page.locator('.chb-slot[aria-label="Dimension"] .chb-pick').click();
    await page.locator('.ctxmenu .mi', { hasText: /^Date$/ }).click();
    // Replace Row count by Sum of Amount with the menu, then drag Budget in.
    await page.locator('.chb-slot[aria-label="Metrics"] .chb-pick').click();
    await page.locator('.ctxmenu .mi', { hasText: /^Amount$/ }).click();
    await page.locator('.chb-chip', { hasText: 'Budget' }).dragTo(page.locator('.chb-slot[aria-label="Metrics"]'));
    await page.waitForFunction(() => document.querySelectorAll('.chb-slot[aria-label="Metrics"] .chb-metric').length === 2);
    await page.locator('.chb-slot[aria-label="Metrics"] .chb-metric').nth(1).locator('summary').click();
    await page.locator('.chb-slot[aria-label="Metrics"] .chb-metric').nth(1).locator('.field', { hasText: 'Axis' }).locator('select').selectOption('right');
    await page.waitForFunction(() => document.querySelector('.chb-view')?._chart?.options.scales.y1);
    ch = await instance();
    assert.deepEqual(ch.labels, ['Aug 2026', 'Sep 2026', 'Oct 2026']);
    assert.deepEqual(ch.datasets.map((d) => d.type), ['bar', 'line']);
    assert.deepEqual(ch.datasets.map((d) => d.data), [[150, 80, 230], [160, 100, 180]]);
    assert.equal(ch.datasets[1].axis, 'y1');
    await settle();
    let saved = await chartNamed('Plan vs actual');
    assert.equal(saved.version, 1);
    assert.equal(saved.metrics[1].axis, 'right');
    await shot('02-combo');

    // ---- calculated fields ----
    await page.getByRole('button', { name: '+ Calculated field' }).click();
    await page.locator('.modal input[aria-label="Name"]').fill('Bad');
    await page.locator('.modal .chc-formula').fill('[Nope] * 2');
    assert.match(await page.locator('.modal .chc-status').textContent(), /no field \[Nope\]/);
    await page.locator('.modal').getByRole('button', { name: 'Save' }).click();
    assert.equal(await page.locator('.modal').count(), 1, 'a wrong formula keeps the dialog open');
    await page.locator('.modal input[aria-label="Name"]').fill('Over budget');
    await page.locator('.modal .chc-formula').fill('');
    await page.locator('.modal .chc-fn', { hasText: 'IFNULL' }).click();
    assert.equal(await page.locator('.modal .chc-formula').inputValue(), 'IFNULL([Discount], 0)');
    await page.locator('.modal .chc-formula').fill('[Amount] - [Budget]');
    assert.match(await page.locator('.modal .chc-status').textContent(), /Gives number, for example: -20/);
    await shot('03-calc-dialog');
    await page.locator('.modal').getByRole('button', { name: 'Save' }).click();
    await page.locator('.chb-chip', { hasText: 'Over budget' }).waitFor();
    await page.locator('.chb-chip', { hasText: 'Over budget' }).click();
    await page.locator('.ctxmenu .mi', { hasText: 'Add as metric' }).click();
    await page.waitForFunction(() => document.querySelector('.chb-view')?._chart?.data.datasets.length === 3);
    assert.deepEqual((await instance()).datasets[2].data, [-10, -20, 50]);
    // An aggregate formula, as a percent.
    await page.getByRole('button', { name: '+ Calculated field' }).click();
    await page.locator('.modal input[aria-label="Name"]').fill('Budget used');
    await page.locator('.modal .chc-formula').fill('SUM([Amount]) / SUM([Budget])');
    await page.locator('.modal select').nth(1).selectOption('percent');
    assert.match(await page.locator('.modal .chc-status').textContent(), /Adds up rows/);
    await page.locator('.modal').getByRole('button', { name: 'Save' }).click();
    await page.locator('.chb-chip.metric', { hasText: 'Budget used' }).waitFor();
    await settle();
    const def = (await open()).def;
    assert.deepEqual(def.calculated.map((c) => c.key), ['over_budget', 'budget_used']);

    // ---- table type with two dimensions and totals; scorecard ----
    await page.locator('.tbl-chtypes button', { hasText: /^Table$/ }).click();
    await page.locator('.chv-table').waitFor();
    await page.locator('.chb-chip', { hasText: 'Category' }).click();
    await page.locator('.ctxmenu .mi', { hasText: 'Add as dimension' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.chv-table thead th').length === 5);
    const head = await page.locator('.chv-table thead th').allTextContents();
    assert.deepEqual(head, ['Date', 'Category', 'Sum of Amount', 'Sum of Budget', 'Sum of Over budget']);
    assert.equal(await page.locator('.chv-table tbody tr').count(), 5);
    // Currency text follows the computer's language ("$460.00", "US$460.00"), so only the number is compared.
    const totals = await page.locator('.chv-table tfoot tr > *').allTextContents();
    assert.deepEqual([totals[0], totals[1], totals[3], totals[4]], ['Total', '', '440', '20']);
    assert.match(totals[2], /460\.00/);
    await shot('04-table');
    await page.locator('.tbl-chtypes button', { hasText: 'Scorecard' }).click();
    await page.locator('.chv-tile').first().waitFor();
    const tiles = await page.locator('.chv-tile-value').allTextContents();
    assert.deepEqual(tiles.slice(1), ['440', '20']);
    assert.match(tiles[0], /460\.00/);
    assert.equal(await page.locator('.chb-slot[aria-label="Dimensions"] .chb-item.unused, .chb-slot[aria-label="Dimension"] .chb-item.unused').count(), 2, 'unused dimensions are kept, greyed');
    // Back to Table: both dimensions return.
    await page.locator('.tbl-chtypes button', { hasText: /^Table$/ }).click();
    await page.waitForFunction(() => document.querySelectorAll('.chv-table thead th').length === 5);

    // ---- a repeating group as the data source ----
    await page.locator('.chb-panel .field', { hasText: 'Data source' }).locator('select').selectOption('lines');
    await page.waitForFunction(() => document.querySelectorAll('.chb-slot[aria-label="Metrics"] .chb-metric').length === 0 || true);
    // Amount, Budget and the calculated fields belong to the order, so they stay; add Qty.
    await page.locator('.chb-chip', { hasText: 'Lines / Qty' }).click();
    await page.locator('.ctxmenu .mi', { hasText: 'Add as metric' }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('.chv-table thead th')].some((th) => th.textContent === 'Sum of Lines / Qty'));
    const qtyCol = (await page.locator('.chv-table thead th').allTextContents()).indexOf('Sum of Lines / Qty');
    const rows = await page.locator('.chv-table tbody tr').evaluateAll((trs, i) => trs.map((tr) => [tr.children[1].textContent, tr.children[i].textContent]), qtyCol);
    assert.deepEqual(rows, [['Travel', '3'], ['Meals', '3'], ['Software', '1'], ['Travel', '3']]);
    await shot('05-source-lines');
    await page.locator('.chb-panel .field', { hasText: 'Data source' }).locator('select').selectOption('');
    await page.locator('.chv-table').waitFor();

    // ---- style: column with a breakdown, 100% stacked, a color and a target line ----
    await page.locator('.tbl-chtypes button', { hasText: /^Column$/ }).click();
    await page.waitForFunction(() => document.querySelector('.chb-view')?._chart);
    // Keep one metric: remove all but Sum of Amount.
    while ((await page.locator('.chb-slot[aria-label="Metrics"] .chb-metric').count()) > 1)
      await page.locator('.chb-slot[aria-label="Metrics"] .chb-metric').last().locator('.chb-x').click();
    await page.locator('.chb-chip', { hasText: 'Category' }).click();
    await page.locator('.ctxmenu .mi', { hasText: 'Use as breakdown' }).click();
    await page.waitForFunction(() => document.querySelector('.chb-view')?._chart?.data.datasets.length === 3);
    await page.locator('.chb-tab', { hasText: 'Style' }).click();
    await page.locator('.chb-panel .field', { hasText: 'Stacking' }).locator('select').selectOption('percent');
    await page.waitForFunction(() => document.querySelector('.chb-view')?._chart?.options.scales.y.max === 1);
    ch = await instance();
    assert.deepEqual(ch.datasets.map((d) => d.label), ['Travel', 'Meals', 'Software']);
    assert.deepEqual(ch.datasets[0].data.map((v) => Math.round(v * 100)), [67, 0, 87]);
    await page.locator('.chb-color input[type="color"]').first().evaluate((el) => {
      el.value = '#aa3355';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForFunction(() => document.querySelector('.chb-view')?._chart?.data.datasets[0].borderColor === '#aa3355');
    await page.locator('.chb-panel .field', { hasText: 'Legend' }).locator('select').selectOption('top');
    await page.locator('.chb-panel .field', { hasText: 'Target line at' }).locator('input').fill('0.5');
    await page.locator('.chb-panel .field', { hasText: 'Target line at' }).locator('input').press('Enter');
    await page.locator('.chb-panel .field', { hasText: 'Target line at' }).locator('input').blur();
    await page.waitForFunction(() => document.querySelector('.chb-view')?._chart?.options.plugins.legend.position === 'top');
    await settle();
    saved = await chartNamed('Plan vs actual');
    assert.equal(saved.style.stack, 'percent');
    assert.equal(saved.style.colors[0], '#aa3355');
    assert.equal(saved.style.target, '0.5');
    await shot('06-style');
    await page.locator('.chb-tab', { hasText: 'Setup' }).click();

    // ---- a second chart as a table, for the note ----
    await page.locator('.chb').getByRole('button', { name: 'Duplicate' }).click();
    await page.waitForFunction(() => document.querySelector('.chb-name')?.value === 'Plan vs actual copy');
    await page.locator('.tbl-chtypes button', { hasText: /^Table$/ }).click();
    await page.locator('.chv-table').waitFor();
    await settle();

    // ---- chart blocks in a note: column, combo and table ----
    const note = await page.evaluate(async () => {
      const it = await window.NH.api.items.create({
        type: 'note',
        title: 'Report',
        body: '```chart\ntable: Spending\nchart: Category totals\nsize: fit\n```\n\n```chart\ntable: Spending\nchart: Plan vs actual\nsize: 100%\n```\n\n```chart\ntable: Spending\nchart: Plan vs actual copy\nsize: fit\n```\n'
      });
      await window.NH.store.refreshMeta();
      window.NH.router.go('all', '', it.id);
      return it.id;
    });
    assert.ok(note);
    await page.waitForFunction(() => document.querySelectorAll('.de-chart').length === 3, null, { timeout: 15000 });
    await page.waitForFunction(() => [...document.querySelectorAll('.de-chart')].filter((d) => d._chart).length === 2, null, { timeout: 15000 });
    assert.equal(await page.locator('.de-chart .chv-table').count(), 1);
    await shot('07-note-embeds');

    // ---- narrow window and dark theme ----
    await page.evaluate((id) => window.NH.router.go('all', '', id), ids.table);
    await page.locator('.chb').waitFor();
    await resizeWindow(app, page, 900, 900);
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => {
      const b = document.querySelector('.chb').getBoundingClientRect(),
        f = document.querySelector('.chb-fields').getBoundingClientRect(),
        v = document.querySelector('.chb-view').getBoundingClientRect();
      return { builderRight: b.right, width: window.innerWidth, fieldsBelow: f.top > v.bottom };
    });
    assert.ok(overflow.builderRight <= overflow.width + 1, 'the builder fits a narrow window');
    assert.ok(overflow.fieldsBelow, 'panels stack under the chart in a narrow window');
    await shot('08-narrow');
    await resizeWindow(app, page, 1600, 1000);
    await page.evaluate(() => window.NH.store.saveSettings({ theme: 'dark' }));
    await page.waitForTimeout(400);
    await page.evaluate((id) => window.NH.router.go('all', '', id), ids.table);
    await page.locator('.chb').waitFor();
    await page.waitForTimeout(500);
    await shot('09-dark');

    assert.deepEqual(errors, []);
    console.log('Charts E2E passed: saved chart, combo with right axis, drag and menu, calculated fields, table, scorecard, repeating group source, style, unused fields kept, note embeds, narrow and dark.');
  } catch (e) {
    if (app && shots) await (await app.firstWindow()).screenshot({ path: path.join(shots, 'fail.png') }).catch(() => {});
    throw e;
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
