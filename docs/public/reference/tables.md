# Tables

Needs Settings > Features > **Tables** (off by default). A table is an item like a note: it lives in a list, and has tags, people, links, custom fields and a description. All tables show under Types > Tables.

## What a table is

A **definition** (the fields) plus **data** (the rows). The table page has three tabs:

- **Data:** an editable grid. Click a cell and type. There is no raw data view.
- **Fields:** the definition.
- **Form:** one form per table, to fill rows one at a time.
- **Charts:** any number of charts per table, built from dimensions, metrics and calculated fields, from the table's rows or the entries of a repeating group.

Editing an existing row through the form is planned and not in the app yet.

## Files

Each table is a folder in `tables/`, named after the table:

```
tables/expenses/
  expenses.json        names the files below, used to check the folder when the table opens
  expenses-def.json    fields
  expenses-data.json   rows
  expenses-form.json   layout and description (only when a form exists)
  charts/              one <chart name>-chart.json per chart
```

Renaming the item renames the folder and the files. A name clash gets `-2`. Names follow the same rules as wiki names. Files are written to a temporary file and then renamed. They are included in backup and restore. Deleting the item deletes the folder.

## Field types

Text, Long text, Number, Currency, Percent, Date, Date and time, Time, Month, Week, Yes/No, Choice, Multiple choice, Rating, Slider, Color, URL, Email, Phone, Group (one nested record) and Repeating group (a list of nested records).

**Slider** is a number between a minimum and a maximum (default 0 to 100) in steps you set on the Fields tab. **Color** stores `#rrggbb`. **Month** stores `YYYY-MM` and **Week** stores `YYYY-Www` (for example `2026-W09`). **Phone** accepts 5 to 15 digits with an optional `+`, spaces, brackets, dots and dashes, and keeps what you typed. Date and time is the date-time-local input and Yes/No is a checkbox; Choice is a drop-down.

**Not supported:** radio buttons and checkbox groups as separate field types, file or image fields, formulas, links between tables, rich text.

Each field has a **label** (the column name you see and the CSV header) and a **key** (the stable name in the data file: letters, numbers and underscore, not starting with a number). Changing a label never touches data. Changing a key moves the values.

## Rules

| Thing | Rule |
| --- | --- |
| Fields per table | 200 |
| Nesting | 3 levels |
| Rows per table | 10,000 |
| Text / Long text | 5,000 / 50,000 characters |
| Choice options | 1 to 50, up to 60 characters each |
| Keys | unique among fields at the same level |
| Table file size | 100 MB |

- **Deleting a field deletes its values.** The confirmation says how many.
- **Changing a type** converts values where possible. If some do not fit, the app says how many and clears them only after you confirm. Groups cannot be converted to or from other types.
- **Required** fields must be filled in the form. The grid does not block a blank cell.
- Typed values are checked: a date must be a real date, a choice must be one of its options, a rating must be within its maximum. A rejected value is not stored.
- Percent is stored as a fraction (25% is 0.25).

## Nested and unnested view

With groups or repeating groups, the Data tab has a **Nested / Unnested** switch (remembered per table). **Unnested** is one grid: groups become columns named like `Vendor / City`, and a repeating group is a count you can expand under the row. **Nested** shows the root fields, plus a tab for each group and repeating group with that property's rows and a link back to its row. Both views edit the same data.

## The grid

- **Columns** are rendered by the local Tabulator grid. They start at a width that suits the field type (for example 90 px for numbers, 140 px for dates, 220 px for long text). Drag the right edge of a header to change it; double-click the heading to reset. Widths are remembered for each table. Headers wrap at spaces and at `/`, so `Vendor / City` can use two lines. When the columns are wider than the page, the grid scrolls sideways with the headers staying in place.
- **Add a row:** the add button puts a new row at the end, shows it and places the cursor in its first cell. It clears the filter and the sorting so the new row is in view.
- **Paging:** the grid shows one page of rows at a time, with Previous, page numbers and Next, and a line such as "Page 2 of 5, rows 101 to 200 of 436". The rows per page are set in Settings > General > **Rows per page in tables** (default 100).
- **Grid | Sheet:** Sheet adds a spreadsheet look: cell borders, a column letter row, a shaded row-number column, the selected cell outlined, and the arrow keys and Enter move between cells (Left and Right move at the edge of the text). The choice is remembered per table.
- **Sheet tabs:** in the Nested view, each group is a tab. The tabs sit at the bottom like Excel and Google Sheets, with the open one raised.

## Fields from another table

**Add from another table** lists the other table's fields that are not already here (matched by key). Fields are copied, so changing one table never changes the other.

## Import and export

- **Import CSV:** the first row is the headers. Columns that match a field label use that field. New columns get a type detected from the values (dates, numbers, currency, percent, Yes/No, URL, email, Choice for short repeated values, Long text); you can change each before importing. Values that do not fit their type are left empty and counted.
- **Export:** Excel (one sheet per level), CSV (one file per level, zipped when there are several), or JSON (definition and data).
- Groups are flattened into the main sheet with the label path as the header. Each repeating group becomes its own sheet, with the parent row's `_id` in the first column.
- Excel exports are styled workbooks with date cells, wrapped long text, readable group rows, column widths and a frozen header row.

## Form

- **Create form** on the Form tab. A table has at most one form. The form file holds only the description (markdown, no `/` commands), and the field order.
- **Fill:** Save adds one row and opens the Data tab. Save and add another stays on the form.
- **Design:** the description, field order, Add field, and Add from another table. The ✕ beside a field deletes the field from the table, with its values, after a confirmation.
- Forms can be shown in a note (view only), see Embedding.

## Embedding in notes (view only)

`/table`, `/form` and `/chart` in the editor list your tables (and charts). The note keeps a short block and the data is never copied into it. Nothing is edited in the note. The gear on the block opens its options; the title opens the table. A form block needs a table that has a form (but it also works without one, showing all fields in table order).

    ```form
    table: Expenses
    filter: Category = Travel; Amount >= 100
    exclude: Amount, Vendor.City
    row: 3
    ```

    ```table
    table: Expenses
    columns: Date, Amount, Category
    rows: 10
    sort: -amount
    ```

| Option | Applies to | Meaning |
| --- | --- | --- |
| `table` | both | the table's name |
| `filter` | both | clauses joined with `;`: field, operator (`= != > < >= <= ~`), value. `~` means contains. Fields can be named by label or key (`Vendor / City` or `vendor.city`) |
| `exclude` | both | fields to leave out, comma separated. Excluding a group excludes its fields |
| `columns` | table | root fields to show, in order |
| `rows` | table | how many rows, default 10, up to 50 |
| `sort` | table | a field, or `-field` for descending |
| `part` | table | a group or repeating group to show instead of the root, with a link to its row |
| `row` | form | the row number to start on |
| `chart` | chart | the chart's name inside that table |
| `size` | chart | `fit` (default, never wider than 720 px), `100%`, `50%` or `original` |

A form block shows one record at a time with Previous and Next, and the record count after the filter. It shows the form's description, then the fields in form order. Unknown field names are listed in a warning above the block. If the table is renamed or deleted the block says it was not found; embedded blocks use the table's name, so renaming a table means updating its blocks by hand.

## Charts

The Charts tab has a list of the table's charts on the left. For the selected chart it shows the chart itself, a **Setup** and a **Style** panel, and the list of **Fields**. Changes save as you make them. Charts always read the table's current rows, so they never go stale.

A chart is built like a report, from **dimensions** and **metrics**:

- A **dimension** is a field you group rows by: a category, a person, a Yes/No field or a date (grouped by day, week, month, quarter or year). In the field list, dimensions have a green edge.
- A **metric** is a number worked out for each group: the count of rows, or the sum, average, median, minimum or maximum of a number field, or the count of different values of any field. Metrics have a blue edge. **Row count** is always there.
- A **breakdown dimension** splits each bar or line into series, one per value (for example Amount by month, broken down by Category).

Drag a field from the list into the Dimension, Breakdown or Metrics slot, or click a field and choose **Add as dimension**, **Use as breakdown** or **Add as metric**. Click a field in a slot to swap it, and use the cross to remove it.

| Type | Dimensions | Metrics | Use |
| --- | --- | --- | --- |
| Column, Bar | 1, plus a breakdown | 1 to 6 | compare categories or periods; bars suit long names and rankings |
| Line, Area | 1 (a date works best), plus a breakdown | 1 to 6 | trends; empty periods are filled |
| Combo | 1 | 1 to 6 | bars and lines together, for example amount as bars and margin as a line on the right axis |
| Pie, Donut | 1 | 1 | share of a whole; the top 8 slices, the rest become Others |
| Table | 0 to 3 | 0 to 8 | the numbers in rows and columns, with a totals row |
| Scorecard | none | 1 to 4 | one big number for each metric |
| Scatter | 1 (one point each), plus a breakdown for colors | 2: X and Y | how two numbers relate; use Row # as the dimension for one point per row |
| Bubble | same as scatter | 3: X, Y and size | like scatter, with the size of each bubble from a third number |
| Histogram | 1 number field | none | spread of one number; Bars sets how many (default automatic) |

When you switch type, fields that the new type does not use stay in their slot, crossed out, so switching back brings them back.

### Setup

- **Data source** appears when the table has repeating groups. Choose the table's rows, or a repeating group such as **Lines**: then each entry is a row, and the fields of the record it belongs to (Customer, Date) can be used too. So "Qty by Customer" counts every line of every order.
- **Metric options** (under each metric): a **Name**; **Show as** the value, percent of total, running total, change from previous or percent change from previous; a **Number format** (automatic, number, currency or percent); for Combo, **Draw as** bars or a line; and the **Axis**, left or right.
- **Sort by** the natural order (dates in time order, choices in their option order), a dimension or a metric, descending or ascending.
- **Categories to show** (Rows to show for a table) keeps the first ones; **Group the rest as Others** adds them up in one more category when every metric is a count or a sum.
- **Filter** uses the same clauses as embedded blocks (`Category = Travel; Amount >= 100`).

### Style

**Stacking** (side by side, stacked, or stacked to 100%), **Show values on the chart**, **Smooth lines**, **Totals row** for tables, the **Legend** position, the axis range (**Axis from** and **Axis to**), a dashed **Target line** with a name, the **Height in pixels**, and a **color** for each series (or slice). **Reset colors** goes back to the standard colors.

### Calculated fields

**+ Calculated field** in the field list makes a new field from a formula. It belongs to the table, so every chart of the table can use it, and it appears in the field list marked **fx**. Click it to edit or delete it.

- Name fields in brackets: `[Amount] - [Cost]`, `[Vendor / City]`, `[Lines / Qty] * [Lines / Price]`. Another calculated field can be used by its name.
- Arithmetic `+ - * / %`, `&` to join text, tests `= != < > <= >=` with `AND`, `OR`, `NOT`, text in quotes.
- Functions: `IF`, `IFS`, `IFNULL`, `COALESCE`, `ISNULL`, `ROUND`, `ABS`, `FLOOR`, `CEIL`, `SQRT`, `POWER`, `LEAST`, `GREATEST`, `CONCAT`, `UPPER`, `LOWER`, `TRIM`, `LEN`, `LEFT`, `RIGHT`, `CONTAINS`, `NUMBER`, `TEXT`, `YEAR`, `MONTH`, `DAY`, `WEEKDAY`, `DATEDIFF` (days between two dates), `DATEADD` (a date some days later) and `TODAY`. The dialog lists them; click one to insert it.
- A formula that gives one value per row (`IF([Amount] > 100, "Large", "Small")`) can be a dimension or a metric. A formula with `SUM`, `AVG`, `COUNT`, `COUNT_DISTINCT`, `MIN`, `MAX` or `MEDIAN` adds up the rows of each group, so it is a metric only: `SUM([Amount]) / SUM([Budget])` gives the share of the budget used in each month, which an average of per-row ratios would get wrong.
- The dialog checks the formula as you type and shows a sample result or what is wrong. An empty value or a division by zero gives an empty result, not an error.

### Other rules

- Fields in groups can be used (`Vendor / City`). Created, Updated and Row # are always available.
- A chart that uses a field that was deleted shows what is missing, and the table page lists it as a problem. Nothing is deleted.
- **Export** gives PNG at 1x, 2x or 3x, or SVG, always on a white background, and CSV for a Table chart. PNG and SVG are drawn in slightly different ways, so they can look a little different.
- A table can have up to 50 charts and 50 calculated fields, and chart names are unique within the table. Deleting a chart does not change the table.

## Works offline

Charts are drawn on your computer. Nothing is loaded from the internet.

## Best practices

- One table per subject. Use Choice fields for categories instead of free text.
- Keep keys short. Change labels freely.
- Use a repeating group for line items instead of columns like item1, item2.
- Back up before changing a field's type.
- Use Choice fields for the categories you chart. Free text makes a separate bar for every spelling.

## Common mistakes

- Expecting a deleted field's values to come back.
- Editing the JSON files outside the app while the table is open. Invalid files show a warning and are not partly loaded.
