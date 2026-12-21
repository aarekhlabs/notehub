// Tools for tables: create a table, add fields and rows, change and delete rows, add a chart or a calculated field.
// Table rules (types, checks, limits) live in shared/table.js; this file only translates what a model sends into them.
const { str, num, oneOf, arr, obj } = require('./schema');
const { clone, needItem } = require('./common');
const T = require('../../../../shared/table');
const CH = require('../../../../shared/chart');
const CS = require('../../../../shared/chartSource');
const F = require('../../../../shared/formula');

const MAX_ROWS_PER_CALL = 200;
const FIELD_TYPES = T.TYPES.map((t) => t.key);
const isComplex = (f) => f.type === 'group' || f.type === 'repeat';

module.exports = function tableTools({ repos, config }) {
  const { tables, items } = repos;
  const needOn = () => {
    if (!config.data.tablesEnabled)
      throw new Error('Tables are switched off. Switch them on with set_setting (tablesEnabled) if the user agrees.');
  };
  const load = (id) => {
    const it = needItem(repos, id);

    if (it.type !== 'table') throw new Error('Item ' + id + ' is not a table.');

    const t = tables.open(it.id, it.title);
    return { it, def: t.def, data: t.data };
  };
  // Restoring puts the definition and rows back exactly as they were before the change.
  const snapshot = (id) => {
    const { def, data } = load(id);
    return clone({ def, data });
  };
  const restore = (id, snap) => {
    tables.saveDef(id, snap.def);
    tables.saveData(id, snap.data);
    items.touch(id);
  };
  const save = (id, def, data) => {
    if (def) tables.saveDef(id, def);

    if (data) tables.saveData(id, data);

    items.touch(id);
  };

  // A field named by the model, by key or label. Case does not matter.
  const findField = (fields, name) => {
    const n = String(name).trim().toLowerCase();
    return fields.find((f) => f.key.toLowerCase() === n || String(f.label).toLowerCase() === n);
  };
  // { "Vendor": "Acme", "Amount": 12.5 } -> the stored row values, checked by the same rules as typing in the grid.
  const toValues = (fields, input, where) => {
    const out = {};

    for (const [name, raw] of Object.entries(input || {})) {
      const f = findField(fields, name);

      if (!f) throw new Error(where + 'There is no field "' + name + '". Fields: ' + fields.map((x) => x.label).join(', ') + '.');

      if (f.type === 'group') out[f.key] = toValues(f.fields || [], raw, where + f.label + ' / ');
      else if (f.type === 'repeat')
        out[f.key] = (Array.isArray(raw) ? raw : []).map((r) => toValues(f.fields || [], r, where + f.label + ' / '));
      else {
        const v = T.coerce(f, Array.isArray(raw) ? raw.join('; ') : raw);

        if (v.err) throw new Error(where + f.label + ': ' + v.err);

        if (v.v !== null && v.v !== undefined) out[f.key] = v.v;
      }
    }

    return out;
  };
  const addRows = (def, data, rows) => {
    if (rows.length > MAX_ROWS_PER_CALL) throw new Error('Add at most ' + MAX_ROWS_PER_CALL + ' rows per call.');

    rows.forEach((r, i) => {
      const row = T.addRow(data, toValues(def.fields, r, 'Row ' + (i + 1) + ': '));
      const problems = T.checkRow(def, row);

      if (problems.length) throw new Error('Row ' + (i + 1) + ': ' + problems[0]);
    });
  };
  // Adds the fields a model described, nested groups included.
  const addFields = (def, specs, parentPath) => {
    specs.forEach((s) => {
      const f = T.addField(def, parentPath, { label: s.label, type: s.type, options: s.options });

      if (isComplex(f) && s.fields) addFields(def, s.fields, parentPath.concat(f.key));
    });
  };

  const fieldSpec = obj(
    {
      label: str('Field name shown in the table.'),
      type: oneOf(FIELD_TYPES, 'Field type.'),
      options: arr(str('One option.'), 'For choice and multichoice: the allowed values.'),
      fields: arr(obj({ label: str('Name.'), type: oneOf(FIELD_TYPES, 'Type.'), options: arr(str('Option.'), 'Options.') }, ['label', 'type']), 'For group and repeat: the fields inside.')
    },
    ['label', 'type']
  );
  const rowsSpec = arr({ type: 'object', description: 'One row: field name (or key) to value. Dates YYYY-MM-DD, yes/no as true or false.' }, 'Rows.');

  return [
    {
      name: 'create_table',
      risk: 'write',
      description:
        'Creates a table with fields and, optionally, its first rows. Types: ' + FIELD_TYPES.join(', ') + '. Choose the type that fits the data (dates as date, money as currency, a fixed set of values as choice).',
      schema: obj(
        {
          title: str('Table name.'),
          listId: num('List to put it in. Leave out for the top-level General list.'),
          fields: arr(fieldSpec, 'The fields, in order.'),
          rows: rowsSpec
        },
        ['title', 'fields']
      ),
      summary: (a) => 'Create table "' + a.title + '"',
      run(a) {
        needOn();
        const it = items.create({ type: 'table', title: a.title, listId: a.listId });

        try {
          tables.ensure(it.id, a.title);
          const { def, data } = load(it.id);
          def.fields = [];
          addFields(def, a.fields, []);
          addRows(def, data, a.rows || []);
          save(it.id, def, data);
          return {
            result: { id: it.id, title: it.title, fields: def.fields.map((f) => f.key), rows: data.rows.length },
            undo: () => repos.removeItem(it.id)
          };
        } catch (e) {
          repos.removeItem(it.id);
          throw e;
        }
      }
    },
    {
      name: 'add_table_field',
      risk: 'write',
      description: 'Adds a field (column) to the end of a table.',
      schema: obj({ tableId: num('Table item id.'), ...fieldSpec.properties }, ['tableId', 'label', 'type']),
      summary: (a) => 'Add field "' + a.label + '" to table ' + a.tableId,
      run(a) {
        needOn();
        const snap = snapshot(a.tableId),
          { def, data } = load(a.tableId);
        addFields(def, [a], []);
        save(a.tableId, def, data);
        return { result: { added: a.label }, undo: () => restore(a.tableId, snap) };
      }
    },
    {
      name: 'add_rows',
      risk: 'write',
      description: 'Adds rows to a table. Values are checked against the field types and a wrong value is reported.',
      schema: obj({ tableId: num('Table item id.'), rows: rowsSpec }, ['tableId', 'rows']),
      summary: (a) => 'Add ' + a.rows.length + ' rows to table ' + a.tableId,
      run(a) {
        needOn();
        const snap = snapshot(a.tableId),
          { def, data } = load(a.tableId);
        addRows(def, data, a.rows);
        save(a.tableId, null, data);
        return { result: { added: a.rows.length, total: data.rows.length }, undo: () => restore(a.tableId, snap) };
      }
    },
    {
      name: 'update_rows',
      risk: 'write',
      description: 'Changes the same values in one or more rows, found by their row ids (the _id of read_table).',
      schema: obj({ tableId: num('Table item id.'), rowIds: arr(num('A row _id.'), 'Rows to change.'), values: { type: 'object', description: 'Field name to new value.' } }, ['tableId', 'rowIds', 'values']),
      summary: (a) => 'Change ' + a.rowIds.length + ' rows in table ' + a.tableId,
      run(a) {
        needOn();
        const snap = snapshot(a.tableId),
          { def, data } = load(a.tableId),
          vals = toValues(def.fields, a.values, ''),
          ids = new Set(a.rowIds);
        let n = 0;
        data.rows.forEach((r) => {
          if (!ids.has(r._id)) return;

          Object.assign(r, vals, { _updated: new Date().toISOString() });
          n++;
        });

        if (!n) throw new Error('No row has one of those ids.');

        save(a.tableId, null, data);
        return { result: { changed: n }, undo: () => restore(a.tableId, snap) };
      }
    },
    {
      name: 'delete_rows',
      risk: 'risky',
      description: 'Deletes rows from a table by row id. Only when the user asked for it.',
      schema: obj({ tableId: num('Table item id.'), rowIds: arr(num('A row _id.'), 'Rows to delete.') }, ['tableId', 'rowIds']),
      summary: (a) => 'Delete ' + a.rowIds.length + ' rows from table ' + a.tableId,
      run(a) {
        needOn();
        const snap = snapshot(a.tableId),
          { data } = load(a.tableId),
          ids = new Set(a.rowIds),
          before = data.rows.length;
        data.rows = data.rows.filter((r) => !ids.has(r._id));
        save(a.tableId, null, data);
        return { result: { deleted: before - data.rows.length }, undo: () => restore(a.tableId, snap) };
      }
    },
    {
      name: 'create_chart',
      risk: 'write',
      description:
        'Adds a chart to a table, built from dimensions (fields to group rows by) and metrics (numbers worked out for each group). ' +
        'Types: ' + CH.TYPES.map((t) => t.key + ' (' + t.hint + ')').join(', ') + '. ' +
        'Column, bar, line, area and combo take one dimension and up to six metrics; table takes up to three dimensions; scorecard takes no dimension; ' +
        'scatter needs two metrics (X, Y) and bubble three (X, Y, size), one point per dimension value. ' +
        'A metric is a field with an aggregate (count, distinct, sum, avg, min, max, median), or a calculated field. ' +
        'source picks the rows: leave it out for the table rows, or name a repeating group to chart its entries (with the fields of their row).',
      schema: obj(
        {
          tableId: num('Table item id.'),
          name: str('Chart name.'),
          type: oneOf(CH.TYPES.map((t) => t.key), 'Chart type. Default column.'),
          source: str('Optional repeating group whose entries are the rows, for example Lines.'),
          dimensions: arr(str('A field name.'), 'Fields to group rows by. For a date field, "by" sets day, week, month, quarter or year.'),
          by: oneOf(CH.BY.map((b) => b.key), 'For a date dimension: how to group it. Default month.'),
          breakdown: str('Optional field that splits each category into series.'),
          metrics: arr(
            obj(
              {
                field: str('Field name, or a calculated field. Leave out to count rows.'),
                aggregate: oneOf(CH.AGG.map((g) => g.key), 'What to calculate. Default sum for numbers, else count.'),
                show: oneOf(CH.SHOW.map((s) => s.key), 'Optional: percent of total, running total or change from previous.'),
                as: oneOf(['bar', 'line'], 'For combo: draw this metric as bars or a line.'),
                axis: oneOf(['left', 'right'], 'Optional: put this metric on the right axis.'),
                label: str('Optional name shown for the metric.')
              },
              []
            ),
            'The numbers to show. Default: count of rows.'
          ),
          stack: oneOf(['none', 'stack', 'percent'], 'For column, bar, area and combo with several series.'),
          filter: str('Optional filter, for example "Category = Travel; Amount >= 100".')
        },
        ['tableId', 'name']
      ),
      summary: (a) => 'Add chart "' + a.name + '" to table ' + a.tableId,
      run(a) {
        needOn();
        const { def, data } = load(a.tableId),
          chart = CH.newChart(def, a.name);
        const srcKey = a.source ? (CS.sources(def).find((s) => s.key === a.source || s.label.toLowerCase() === a.source.toLowerCase()) || {}).key : '';

        if (srcKey === undefined) throw new Error('There is no repeating group "' + a.source + '". Groups: ' + CS.sources(def).slice(1).map((s) => s.label).join(', ') + '.');

        const ctx = CS.open(def, data, srcKey);
        // A field named by the model: key path, label path or label, calculated fields included.
        const ref = (name) => {
          const n = String(name).trim().toLowerCase(),
            f = ctx.fields.find((x) => x.ref.toLowerCase() === n || x.label.toLowerCase() === n || String(x.field.label).toLowerCase() === n);

          if (!f) throw new Error('There is no field "' + name + '". Fields: ' + ctx.fields.map((x) => x.label).join(', ') + '.');

          return f.ref;
        };
        const dims = a.dimensions,
          mets = a.metrics;
        chart.source = srcKey;

        if (a.type) chart.type = a.type;

        if (dims) chart.dimensions = dims.map((d) => ({ field: ref(d), by: a.by || 'month' }));
        else if (a.type === 'scorecard') chart.dimensions = [];

        if (mets)
          chart.metrics = mets.map((m) => {
            const out = {};

            if (m.field) out.field = ref(m.field);

            if (m.aggregate) out.aggregate = m.aggregate;
            else if (!m.field) out.aggregate = 'count';

            ['show', 'as', 'label'].forEach((k) => m[k] && (out[k] = m[k]));

            if (m.axis === 'right') out.axis = 'right';

            return out;
          });

        if (a.breakdown) chart.breakdown = { field: ref(a.breakdown), by: a.by || 'month' };

        if (a.stack && a.stack !== 'none') chart.style = { stack: a.stack };

        if (a.filter) chart.filter = a.filter;

        const model = CH.compute(def, data, chart);

        if (model && model.error) throw new Error(model.error);

        const file = tables.saveChart(a.tableId, chart, null);
        return { result: { chart: a.name }, undo: () => tables.deleteChart(a.tableId, file) };
      }
    },
    {
      name: 'add_calculated_field',
      risk: 'write',
      description:
        'Adds a calculated field to a table, for its charts. The formula names fields in brackets, for example "[Amount] - [Cost]", ' +
        '"IF([Score] >= 50, \\"Pass\\", \\"Fail\\")" or "SUM([Amount]) / SUM([Budget])". Functions: ' +
        F.HELP.map((x) => x[0]).join(', ') +
        '. A formula with SUM, AVG, COUNT, COUNT_DISTINCT, MIN, MAX or MEDIAN adds up rows and is a metric only.',
      schema: obj(
        {
          tableId: num('Table item id.'),
          label: str('Name of the calculated field.'),
          formula: str('The formula.'),
          format: oneOf(['number', 'currency', 'percent'], 'Optional number format. Percent values are fractions (0.25 is 25%).'),
          source: str('Optional repeating group the formula is checked against, when it uses its fields.')
        },
        ['tableId', 'label', 'formula']
      ),
      summary: (a) => 'Add calculated field "' + a.label + '" to table ' + a.tableId,
      run(a) {
        needOn();
        const snap = snapshot(a.tableId),
          { def, data } = load(a.tableId);
        const srcKey = a.source ? (CS.sources(def).find((s) => s.key === a.source || s.label.toLowerCase() === a.source.toLowerCase()) || {}).key || '' : '';
        const calc = { key: CS.calcKey(a.label, def.calculated), label: a.label.trim(), formula: a.formula };

        if (a.format) calc.format = a.format;

        const problem = CS.checkCalc(def, data, calc, srcKey);

        if (problem) throw new Error(problem);

        def.calculated = (def.calculated || []).concat(calc);
        save(a.tableId, def, null);
        return { result: { added: calc.label, ref: CS.CALC + calc.key }, undo: () => restore(a.tableId, snap) };
      }
    }
  ];
};
