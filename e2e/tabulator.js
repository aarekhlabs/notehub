// Tabulator regression checks for Notehub's typed table data and repeating groups.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-tabulator-')),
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
    await page.waitForFunction(() => window.NHTabulator?.TabulatorFull && window.NH?.store?.state.settings);
    const id = await page.evaluate(async () => {
      const title = 'Tabulator regression';
      await window.NH.store.saveSettings({
        tablesEnabled: true,
        tableRowsPerPage: 10,
        tips: { enabled: false, asked: true, seen: {} }
      });
      const item = await window.NH.api.items.create({ type: 'table', title });
      await window.NH.api.tables.open(item.id, title);
      const def = window.NH.table.newDef(title),
        amount = window.NH.table.addField(def, [], { label: 'Amount', type: 'number' }),
        paid = window.NH.table.addField(def, [], { label: 'Paid', type: 'yesno' }),
        lines = window.NH.table.addField(def, [], { label: 'Lines', type: 'repeat' });
      window.NH.table.addField(def, [lines.key], { label: 'Description', type: 'text' });
      const data = window.NH.table.emptyData();

      for (let index = 1; index <= 25; index++)
        window.NH.table.addRow(data, {
          name: 'Row ' + String(index).padStart(2, '0'),
          [amount.key]: 26 - index,
          [paid.key]: index % 2 === 0,
          [lines.key]: [{ description: 'Line ' + index }]
        });

      await window.NH.api.tables.saveDef(item.id, def);
      await window.NH.api.tables.saveData(item.id, data);
      await window.NH.store.refreshMeta();
      window.NH.router.go('all', '', item.id);
      return item.id;
    });
    await page.locator('.tbl-card .tabulator').waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.tbl-card .tabulator .tabulator-row').length === 10);
    assert.equal(await page.locator('.tbl-card .tabulator .tabulator-row').count(), 10);

    await page.locator('.tbl-filter').fill('Row 03');
    await page.waitForFunction(() => document.querySelectorAll('.tbl-card .tabulator .tabulator-row').length === 1);
    assert.equal(await page.locator('.tbl-card .tabulator .tabulator-row input.tbl-in').first().inputValue(), 'Row 03');
    await page.locator('.tbl-filter').fill('');
    await page.waitForFunction(() => document.querySelectorAll('.tbl-card .tabulator .tabulator-row').length === 10);

    await page.locator('.tbl-card .tabulator .tbl-sort').filter({ hasText: 'Amount' }).click();
    await page.waitForFunction(() => document.querySelector('.tbl-card .tabulator .tabulator-row .tabulator-cell input.tbl-in')?.value === 'Row 25');
    assert.equal(await page.locator('.tbl-card .tabulator .tabulator-row input.tbl-in').first().inputValue(), 'Row 25');

    await page.locator('.tbl-pager').getByRole('button', { name: /Next/ }).click();
    await page.locator('.tbl-card .tabulator .tabulator-row').first().locator('.tabulator-cell input.tbl-in').first().fill('Edited row');
    await page.locator('.tbl-card .tabulator .tabulator-row').first().locator('.tabulator-cell input.tbl-in').first().press('Tab');
    await page.waitForFunction(async (itemId) => {
      const table = await window.NH.api.tables.open(itemId, 'Tabulator regression');
      return table.data.rows.some((row) => row.name === 'Edited row');
    }, id);

    await page.locator('.tbl-seg[aria-label="Look"] button').nth(1).click();
    await page.locator('.tbl-grid.sheet.tabulator').waitFor();
    assert.equal(
      await page.locator('.tbl-grid.sheet.tabulator .tabulator-col-group .tabulator-col-title').first().textContent(),
      'A'
    );
    const firstCell = page.locator('.tbl-grid.sheet.tabulator .tabulator-row').first().locator('.tabulator-cell').nth(1).locator('input.tbl-in'),
      nextCell = page.locator('.tbl-grid.sheet.tabulator .tabulator-row').nth(1).locator('.tabulator-cell').nth(1).locator('input.tbl-in');
    await firstCell.focus();
    await firstCell.press('ArrowDown');
    assert.equal(await nextCell.evaluate((element) => element === document.activeElement), true);

    await page.locator('.tbl-grid.sheet.tabulator .tabulator-row').first().locator('.tabulator-cell').first().click({ button: 'right' });
    await page.getByText('Duplicate row', { exact: true }).click();
    await page.waitForFunction(async (itemId) => {
      const table = await window.NH.api.tables.open(itemId, 'Tabulator regression');
      return table.data.rows.length === 26;
    }, id);

    const repeatButton = page.locator('.tbl-card .tabulator .tabulator-row').first().locator('.tbl-exp');
    await repeatButton.click();
    await page.locator('.tbl-card .tbl-row-detail .tabulator').waitFor();
    assert.ok(await page.locator('.tbl-card .tbl-row-detail').getByText('Description').count());

    // + Row shows the new row at once and puts the cursor in it, in every look and view, also while a filter is on.
    const addRow = page.locator('.tbl-bar button').first(),
      newRowHasFocus = (count) =>
        page.waitForFunction((expected) => {
          const row = document.activeElement?.closest('.tbl-card .tabulator-row'),
            input = row?.querySelector('input,select,textarea'),
            box = row?.getBoundingClientRect(),
            holder = row?.closest('.tabulator-tableholder').getBoundingClientRect();
          return (
            row?.querySelector('.tabulator-cell').textContent === String(expected) &&
            document.activeElement === input &&
            input.value === '' &&
            box.bottom <= Math.min(holder.bottom, window.innerHeight) + 1 &&
            box.top >= holder.top - 1 &&
            document.querySelector('.tbl-tab[data-tab="data"]').textContent.endsWith(' ' + expected)
          );
        }, count);
    await addRow.click();
    await newRowHasFocus(27);
    await page.keyboard.type('Typed at once');
    await page.locator('.tbl-seg[aria-label="Look"] button').nth(0).click();
    await page.locator('.tbl-filter').fill('Row 03');
    await page.waitForFunction(() => document.querySelectorAll('.tbl-card .tabulator .tabulator-row').length === 1);
    await addRow.click();
    await newRowHasFocus(28);
    assert.equal(await page.locator('.tbl-filter').inputValue(), '');
    await page.locator('.tbl-seg[aria-label="View"] button').nth(1).click();
    await page.locator('.tbl-sheettabs .tbl-tab').nth(1).click();
    await addRow.click();
    await newRowHasFocus(29);
    await page.waitForFunction(async (itemId) => {
      const table = await window.NH.api.tables.open(itemId, 'Tabulator regression');
      return table.data.rows.length === 29 && table.data.rows[26].name === 'Typed at once';
    }, id);
    assert.deepEqual(errors, []);
    console.log('Tabulator E2E passed: typed editors, paging, Notehub filter/sort, persistence, sheet navigation, row actions and repeat-row details.');
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});