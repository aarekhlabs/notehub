const test = require('node:test');
const assert = require('node:assert/strict');
const JSZip = require('../src/renderer/vendor/preview/jszip.min.js');
const ExcelJS = require('exceljs');
const XL = require('../src/shared/xlsx');

test('ZIP preserves nested paths, Unicode names, binary bytes and empty files without extra folders', async () => {
  const files = [
    { name: 'parent/日本語.csv', data: new TextEncoder().encode('\uFEFFName,Value\ncafé,3') },
    { name: 'binary.dat', data: Uint8Array.from([0, 255, 128, 1]) },
    { name: 'empty.txt', data: new Uint8Array() }
  ];
  const output = XL.zip(files);
  assert.ok(output instanceof Promise);
  const archive = await JSZip.loadAsync(await output, { checkCRC32: true });
  assert.deepEqual(Object.keys(archive.files), files.map((file) => file.name));
  for (const file of files) assert.deepEqual(await archive.file(file.name).async('uint8array'), file.data);
});

test('ZIP rejects duplicate names instead of overwriting an entry', async () => {
  await assert.rejects(XL.zip([
    { name: 'same.csv', data: new Uint8Array([1]) },
    { name: 'same.csv', data: new Uint8Array([2]) }
  ]), /unique/);
});

test('workbook preserves values, dates, styles, widths, frozen panes and grouped rows', async () => {
  const sheets = [{
    name: 'Dates & data',
    widths: [25, 15, 20, 12, 12, 12, 12, 12, 12, 12, 12], freeze: { rows: 1, cols: 1 },
    rows: [
      [{ v: 'Title', s: 'head' }, { d: '2026-11-01', s: 'headdate' }, { v: 'Bold', s: 'bold' }],
      [{ v: 'Grouped', s: 'grp' }, { d: '2026-11-02', s: 'grp' }, { v: 'Group date', s: 'grpdate' }],
      [
        { v: '2026-11-03', s: 'date' },
        { v: 'a\nb', s: 'wrap' },
        { v: '', s: 'bar' },
        { v: '', s: 'done' },
        { v: '', s: 'late' },
        { v: '', s: 'barg' },
        { d: '2026-11-04' }
      ]
    ]
  }];
  const output = XL.build(sheets);
  assert.ok(output instanceof Promise);
  const bytes = await output;
  assert.ok(bytes instanceof Uint8Array);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  const sheet = workbook.getWorksheet('Dates & data');

  assert.equal(sheet.getCell('A1').value, 'Title');
  assert.equal(sheet.getCell('A1').font.bold, true);
  assert.equal(sheet.getCell('A1').fill.fgColor.argb, 'FF222222');
  assert.equal(sheet.getCell('B1').value.toISOString(), '2026-11-01T00:00:00.000Z');
  assert.equal(sheet.getCell('B1').numFmt, 'yyyy-mm-dd');
  assert.equal(sheet.getCell('B1').alignment.horizontal, 'center');
  assert.equal(sheet.getCell('A2').fill.fgColor.argb, 'FFEEEEEE');
  assert.equal(sheet.getCell('B2').numFmt, 'yyyy-mm-dd');
  assert.equal(sheet.getCell('C1').font.bold, true);
  assert.equal(sheet.getCell('A3').numFmt, 'yyyy-mm-dd');
  assert.equal(sheet.getCell('B3').alignment.wrapText, true);
  assert.equal(sheet.getCell('B3').alignment.vertical, 'top');
  assert.equal(sheet.getCell('C3').fill.fgColor.argb, 'FF2F6FEB');
  assert.equal(sheet.getCell('D3').fill.fgColor.argb, 'FF2E9E5B');
  assert.equal(sheet.getCell('E3').fill.fgColor.argb, 'FFD64545');
  assert.equal(sheet.getCell('F3').fill.fgColor.argb, 'FF222222');
  assert.equal(sheet.getCell('G3').value.toISOString(), '2026-11-04T00:00:00.000Z');
  assert.equal(sheet.getColumn(1).width, 25);
  assert.equal(sheet.views[0].state, 'frozen');
  assert.equal(sheet.views[0].xSplit, 1);
  assert.equal(sheet.views[0].ySplit, 1);
  assert.equal(sheet.views[0].topLeftCell, 'B2');
});
