// Excel workbook generation and the standalone ZIP helper used by CSV exports.
(function (g, f) {
  var excel = typeof module === 'object' && module.exports ? require('exceljs') : g.ExcelJS;
  var jszip =
    typeof module === 'object' && module.exports
      ? require('../renderer/vendor/preview/jszip.min.js')
      : g.JSZip;
  var api = f(excel, jszip);

  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    g.NH = g.NH || {};
    g.NH.xlsx = api;
  }
})(typeof self !== 'undefined' ? self : this, function (ExcelJS, JSZip) {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  var STYLES = {
    bold: { font: { bold: true } },
    head: { font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF222222' } } },
    date: { numFmt: 'yyyy-mm-dd' },
    grp: { font: { bold: true }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEEEEE' } } },
    grpdate: {
      font: { bold: true },
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEEEEE' } },
      numFmt: 'yyyy-mm-dd'
    },
    bar: { fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2F6FEB' } } },
    done: { fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2E9E5B' } } },
    late: { fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD64545' } } },
    barg: { fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF222222' } } },
    wrap: { alignment: { vertical: 'top', wrapText: true } },
    headdate: {
      font: { bold: true, color: { argb: 'FFFFFFFF' } },
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF222222' } },
      numFmt: 'yyyy-mm-dd',
      alignment: { horizontal: 'center' }
    }
  };

  function zip(files) {
    return Promise.resolve().then(function () {
      var archive = new JSZip();
      var names = new Set();
      files.forEach(function (file) {
        if (!file.name || names.has(file.name)) throw new Error(tr('Archive file names must be non-empty and unique.'));

        names.add(file.name);
        archive.file(file.name, file.data, {
          binary: true,
          createFolders: false,
          date: new Date(1980, 0, 1),
          compression: 'STORE'
        });
      });
      return archive.generateAsync({ type: 'uint8array', compression: 'STORE' });
    });
  }

  function dateValue(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
    if (!match) throw new Error(tr('Excel date values must start with YYYY-MM-DD.'));

    var date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    if (
      date.getUTCFullYear() !== Number(match[1]) ||
      date.getUTCMonth() !== Number(match[2]) - 1 ||
      date.getUTCDate() !== Number(match[3])
    )
      throw new Error(tr('Excel date value is invalid.'));

    return date;
  }

  function sheetName(value, index) {
    return (
      String(value)
        .replace(/[\[\]:*?\/\\]/g, ' ')
        .slice(0, 31) || 'Sheet' + (index + 1)
    );
  }

  function cellValue(cell) {
    if (cell === null || cell === undefined || cell === '') return null;

    var value = typeof cell === 'object' ? cell : { v: cell };
    if (value.d) return dateValue(value.d);
    if (value.v === null || value.v === undefined || value.v === '') return null;

    return typeof value.v === 'number' ? value.v : String(value.v);
  }

  // sheets: [{ name, rows: [[cell]], widths: [number], freeze: { rows, cols } }] -> Promise<Uint8Array>
  async function build(sheets) {
    if (!Array.isArray(sheets)) throw new TypeError(tr('Excel sheets must be an array.'));

    var workbook = new ExcelJS.Workbook();
    workbook.creator = 'Note Hub';
    sheets.forEach(function (sheet, sheetIndex) {
      var worksheet = workbook.addWorksheet(sheetName(sheet.name, sheetIndex));
      (sheet.widths || []).forEach(function (width, index) {
        worksheet.getColumn(index + 1).width = width;
      });
      worksheet.addRows(
        (sheet.rows || []).map(function (row) {
          return row.map(function (cell) {
            var value = cellValue(cell);
            return value === null ? null : value;
          });
        })
      );
      (sheet.rows || []).forEach(function (row, rowIndex) {
        row.forEach(function (cell, columnIndex) {
          if (!cell || typeof cell !== 'object') return;

          var styleName = cell.d ? (cell.s === 'grp' ? 'grpdate' : cell.s || 'date') : cell.s;
          if (!styleName || !STYLES[styleName]) return;

          var target = worksheet.getCell(rowIndex + 1, columnIndex + 1);
          Object.assign(target, STYLES[styleName]);
        });
      });

      var freeze = sheet.freeze || {};
      if (freeze.rows || freeze.cols) {
        worksheet.views = [
          {
            state: 'frozen',
            xSplit: freeze.cols || 0,
            ySplit: freeze.rows || 0,
            topLeftCell: columnName(freeze.cols || 0) + ((freeze.rows || 0) + 1)
          }
        ];
      }
    });

    var bytes = await workbook.xlsx.writeBuffer();
    return new Uint8Array(bytes);
  }

  function columnName(index) {
    var value = '';
    index++;
    while (index > 0) {
      var remainder = (index - 1) % 26;
      value = String.fromCharCode(65 + remainder) + value;
      index = Math.floor((index - 1) / 26);
    }
    return value;
  }

  function serial(value) {
    var parts = String(value).slice(0, 10).split('-');
    return Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])) / 86400000 + 25569;
  }

  return { build: build, zip: zip, col: columnName, serial: serial };
});
