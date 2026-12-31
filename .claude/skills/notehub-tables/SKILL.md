---
name: notehub-tables
description: How Tables, forms and charts work in Note Hub: files, field types, nesting, tabs, sheet look, charts, embeds, export, tests. Read before changing the table editor, a field type, a chart type or the table channels.
---

# Tables, forms and charts

A table holds structured data edited in a grid, filled in with a form, and drawn as charts. Optional feature: `tablesEnabled` (off by default).

## Files and rules

- Data lives in `<workspace>/tables/<name>/`: `<name>.json` (names the files), `<name>-def.json` (fields), `<name>-data.json` (rows), an optional `<name>-form.json`, and `charts/<chart>-chart.json`. `main/repos/tables.js` reads and writes them (atomic write through a `.tmp` file; a table over 100 MB is refused, `T.LIM.bytes`). The table is also an item (type `table`) so it shows in lists and search; the database holds only the item.
- `shared/table.js` holds the **rules**: field types, checks, flattening of nested fields, filters, sort. It has no DOM and is covered by `test/table.test.js`. Any new rule goes here with a test, not in the editor.
- Charts are built from **dimensions and metrics** (like a report builder). `shared/chartSource.js` gives a chart its rows and fields: the table rows, or a repeating group's entries joined with their record (`source` = key path), plus system fields and calculated fields. `shared/formula.js` parses and evaluates formulas without `eval` (row formulas and aggregate formulas with SUM/AVG/COUNT/COUNT_DISTINCT/MIN/MAX/MEDIAN). `shared/chart.js` has `TYPES` (each type declares `dims`, `metrics`, `breakdown`, `stack`, `axis`, `mix`), `normalize()` (a full copy with defaults, for editing and computing) and `compute(def, data, chart)`, which returns the model every renderer draws. Tests: `test/chart.test.js`, `test/formula.test.js`, `test/chartTools.test.js`.
- A new chart type: add it to `TYPES` with its slot counts, handle its model in `compute`, draw it in `chartJs.js` and in `chartSvg.js` (export and fallback), or as HTML in `chartView.js`; add a test and a row in the docs table.
- Calculated fields live in the definition (`def.calculated`, referenced as `$key`), so every chart of the table can use them and templates carry them. Add a formula function in `formula.js` (`ROW_FUNCTIONS` or `AGGREGATES`, and `HELP`) with a test.
- Drawing: `components/chartView.js` (one entry for the Charts tab and note embeds), `components/chartJs.js` (Chart.js, vendored) and `components/chartSvg.js` (own SVG, export and fallback). The builder is `components/chartBuilder.js` with `components/chartCalc.js` (formula dialog); styles in `styles/charts.css`. Dimension chips use `--chart-3`, metrics `--chart-2`, calculated `--chart-1`.
- `shared/xlsx.js` writes Excel XML with the existing bundled JSZip for archive construction. Both `build(sheets)` and `zip(files)` return `Promise<Uint8Array>`: await before creating Blobs, report errors through `ui.fail`, and prevent overlapping exports. CSV import and export are in the editor. Preserve entry paths and bytes; duplicate archive names must fail rather than overwrite.

## The editor (`components/tableEditor.js`, `NH.TableEditor(item, { description, graph })`)

Tabs (`.tbl-tabs`): Data (Tabulator grid), Form (fill and design modes), Charts (`NH.ChartBuilder`), plus Description and Graph supplied by the host. The offline Tabulator bundle owns row/column rendering and virtualization; Notehub owns its typed cell editors and stored table model. Look: **Grid** or **Sheet** (`.tbl-seg`; sheet adds cell borders, row numbers, column letters and arrow-key movement). Nested fields (groups and repeating groups) show **Unnested** (one grid) or **Nested** (a tab per group). Filter box `.tbl-filter`, app-wide sortable headings `.tbl-sort`, pages of rows (Settings > General, default 100).

**+ Row** redraws the grid on the last page (first tab in the Nested view), scrolls to the new row and focuses its first control. Rows outside the viewport are not in the DOM, so scroll with Tabulator before focusing one. `e2e/tabulator.js` checks this.

Field types and options live in `shared/table.js` (text, number, currency, date, datetime, checkbox, select, color, slider, group, repeat ...). To add one:

1. Add the type and its checks to `shared/table.js`, with tests.
2. Add its cell and form control in `tableEditor.js` (follow the `tbl-chk`, `tbl-color`, `tbl-slider` controls) and its options in the field designer (`tbl-in` inputs).
3. Make flattening, filtering and sorting handle it; add it to Excel/CSV export.
4. Document it in `docs/public/reference/tables.md`.

## Embeds

A table, form or chart can sit inside a note as a fenced block ` ```table `, ` ```form ` or ` ```chart ` containing a reference (see `notehub-editor-embeds`). `components/dataEmbed.js` draws them read-only; in the Visual editor they are embed nodes with Edit and Delete on hover (`components/richEditor.js`).

## Looks

- All app-owned table classes start with `tbl-`; Tabulator's structural classes retain their upstream names. Style the grid with tokens (`--surface-sunken` header, `--border-color` lines), and keep row actions and spreadsheet navigation accessible. Use `ui.act` icon buttons in the toolbar (`addRow`, `importCsv`, `export`, `addField`, `addChart`, `lookGrid`, `lookSheet`, `viewNested`, `viewUnnested` ...).
- Markdown shown read-only (the form description, `.md-prev.tbl-desc`) is as tall as its text. `.md-prev` alone has no minimum height; only the note editor's preview pane (`.md .md-prev`) keeps one, so a description inside a note needs its own `min-height: 0`. `e2e/forms.js` checks this.
- Problems are shown in `.tbl-problems` (role `alert`) above the grid.
- A table must stay usable at 2,000 rows (paging) and at narrow widths (the grid scrolls inside `.tbl-wrap`, not the page).

## Checklist

Rule in `shared/` with a test, editor control, form control, chart handling (dimension or metric in `chartSource.js`, formula values in `formula.js`), export, mock data, docs, works with nested fields and in sheet look.
