// Tables and forms shown inside a note (view only), from ```table and ```form blocks:
//   table: Expenses     (the table's name)      filter: Category = Travel; Amount >= 100
//   columns: Date, Amount   rows: 10   sort: -amount   part: Lines   exclude: Notes, Vendor.City   row: 3 (form: first record)
// Nothing is edited here. The gear opens the block's options; the title opens the table.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    ui = NH.ui,
    api = NH.api,
    T = NH.table;
  const parse = (src) => {
    const o = {};
    String(src || '')
      .split(/\r?\n/)
      .forEach((l) => {
        const m = /^\s*([A-Za-z]+)\s*:\s*(.*?)\s*$/.exec(l);

        if (m) o[m[1].toLowerCase()] = m[2];
      });
    return o;
  };
  const fenceMd = (kind, name) =>
    '\n```' + kind + '\ntable: ' + name + '\n' + (kind === 'table' ? 'rows: 10\n' : '') + '```\n';
  const FIELDS = {
    table: [
      ['columns', NH.tr('Columns'), NH.tr('Date, Amount (default: all)')],
      ['rows', NH.tr('Rows'), NH.tr('10 (up to 50)')],
      ['filter', NH.tr('Filter'), NH.tr('Category = Travel; Amount >= 100')],
      ['sort', NH.tr('Sort'), NH.tr('amount, or -amount for descending')],
      ['part', NH.tr('Nested part'), NH.tr('A group or repeating group, for example Lines')],
      ['exclude', NH.tr('Leave out'), NH.tr('Notes, Vendor.City')]
    ],
    chart: [
      ['chart', NH.tr('Chart'), NH.tr('The chart\u2019s name')],
      ['size', NH.tr('Size'), NH.tr('fit (default), 100%, 50% or original')]
    ],
    form: [
      ['filter', NH.tr('Records'), NH.tr('Category = Travel; Paid = Yes (default: every record)')],
      ['exclude', NH.tr('Leave out'), NH.tr('Amount, Vendor.City')],
      ['row', NH.tr('Start at record'), NH.tr('A row number from the table (default: first)')]
    ]
  };
  const val = (f, v) => T.display(f, v) || '';
  const isNum = (f) => f && ['number', 'currency', 'percent'].includes(f.type);

  function formView(st, o, head) {
    const def = st.def,
      ex = T.parseExclude(def, o.exclude),
      fl = T.parseFilter(def, o.filter);
    const rows = st.data.rows.filter((r) => T.matchRow(r, fl.clauses));
    const warn = ex.bad.map((b) => NH.tr('Unknown field "{b}" in Leave out.', { b: b })).concat(fl.errors);
    let idx = Math.max(
      0,
      rows.findIndex((r) => String(r._id) === String(o.row))
    );
    const byKey = {};
    def.fields.forEach((f) => {
      byKey[f.key] = f;
    });
    const order = (st.form ? T.formOrder(def, st.form) : def.fields.map((f) => f.key)).map((k) => byKey[k]);
    const body = h('div', { class: 'de-form' }),
      nav = h('div', { class: 'row de-nav' });
    const view = (fields, obj, ppath) =>
      fields
        .filter((f) => !T.isExcluded(ex.set, ppath.concat(f.key)))
        .map((f) => {
          const p = ppath.concat(f.key),
            v = obj ? obj[f.key] : null;

          if (f.type === 'group')
            return h('fieldset', { class: 'tbl-fs' }, h('legend', null, f.label), view(f.fields || [], v || {}, p));

          if (f.type === 'repeat')
            return h(
              'fieldset',
              { class: 'tbl-fs' },
              h('legend', null, f.label),
              (v || []).length
                ? v.map((e) => h('div', { class: 'de-entry' }, view(f.fields || [], e, p)))
                : h('div', { class: 'm sm' }, NH.tr('None'))
            );

          const s = val(f, v);
          return h(
            'div',
            { class: 'de-field' },
            h('div', { class: 'de-label' }, f.label),
            h('div', { class: 'de-value' + (s ? '' : ' empty') }, s || '\u2014')
          );
        });
    const paint = () => {
      body.replaceChildren();
      nav.replaceChildren();
      nav.append(
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm',
            disabled: idx <= 0,
            'aria-label': NH.tr('Previous record'),
            onclick: () => {
              idx--;
              paint();
            }
          },
          NH.tr('\u2039 Previous')
        ),
        h(
          'span',
          { class: 'm sm', 'aria-live': 'polite' },
          rows.length
            ? NH.tr('Record {i} of {n} (row {row})', { i: idx + 1, n: rows.length, row: rows[idx]._id })
            : NH.tr('No records match.')
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm',
            disabled: idx >= rows.length - 1,
            'aria-label': NH.tr('Next record'),
            onclick: () => {
              idx++;
              paint();
            }
          },
          NH.tr('Next \u203a')
        )
      );

      if (st.form && st.form.description)
        body.append(h('div', { class: 'md-prev tbl-desc', html: NH.markdown.render(st.form.description, {}) }));

      if (!st.form)
        body.append(h('div', { class: 'm sm' }, NH.tr('This table has no form yet, so every field is shown in table order.')));

      if (rows.length) body.append(h('div', { class: 'tbl-fill' }, view(order, rows[idx], [])));
    };
    paint();
    return [
      head,
      warn.length
        ? h(
            'div',
            { class: 'tbl-problems' },
            warn.map((w) => h('div', null, w))
          )
        : null,
      nav,
      body
    ];
  }

  function tableView(st, o, head) {
    const def = st.def,
      ex = T.parseExclude(def, o.exclude),
      fl = T.parseFilter(def, o.filter),
      warn = ex.bad.map((b) => NH.tr('Unknown field "{b}" in Leave out.', { b: b })).concat(fl.errors);
    const max = Math.max(1, Math.min(50, parseInt(o.rows, 10) || 10));
    let refs, cols;
    const want = (o.part || '').toLowerCase();
    const tab = want
      ? T.tabs(def).find(
          (t) =>
            t.path.length &&
            (t.label.toLowerCase() === want ||
              t.path.join('.').toLowerCase() === want ||
              t.field.label.toLowerCase() === want)
        )
      : null;

    if (want && !tab) warn.push(NH.tr('Unknown part "{part}".', { part: o.part }));

    if (tab) {
      refs = T.refsAt(def, st.data, tab.path).filter((r) => T.matchRow(r.root, fl.clauses));
      cols = [{ label: NH.tr('Row'), get: (r) => '#' + r.root._id }].concat(
        tab.fields
          .filter((f) => !T.isExcluded(ex.set, tab.path.concat(f.key)))
          .map((f) => ({ label: f.label, f, get: (r) => val(f, r.obj ? r.obj[f.key] : null) }))
      );
    } else {
      refs = T.refsAt(def, st.data, []).filter((r) => T.matchRow(r.obj, fl.clauses));
      let fields = def.fields.filter((f) => !T.isExcluded(ex.set, [f.key]));

      if (o.columns) {
        const names = T.parseList(o.columns),
          found = names.map((c) => T.fieldByRef(def, c));
        names.forEach((n, i) => {
          if (!found[i] || found[i].path.length !== 1) warn.push(NH.tr('Unknown column "{n}".', { n: n }));
        });
        fields = found
          .filter((x) => x && x.path.length === 1)
          .map((x) => x.field)
          .filter((f) => !T.isExcluded(ex.set, [f.key]));
      }

      cols = fields.map((f) => ({ label: f.label, f, get: (r) => val(f, r.obj[f.key]) }));

      if (o.sort) {
        const desc = /^-/.test(o.sort),
          s = T.fieldByRef(def, o.sort.replace(/^-/, ''));

        if (s)
          refs = refs.slice().sort((a, b) => {
            const x = T.valueAt(a.obj, s.path),
              y = T.valueAt(b.obj, s.path);

            if (x == null) return 1;

            if (y == null) return -1;

            return (
              (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) *
              (desc ? -1 : 1)
            );
          });
        else warn.push(NH.tr('Unknown sort field "{sort}".', { sort: o.sort }));
      }
    }

    const total = refs.length;
    const grid = h(
      'div',
      { class: 'tbl-wrap' },
      h(
        'table',
        { class: 'tbl-grid' },
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            cols.map((c) => h('th', { class: isNum(c.f) ? 'r' : '', scope: 'col' }, c.label))
          )
        ),
        h(
          'tbody',
          null,
          refs.slice(0, max).map((r) =>
            h(
              'tr',
              null,
              cols.map((c) => h('td', { class: 'ro' + (isNum(c.f) ? ' r' : '') }, c.get(r)))
            )
          )
        )
      )
    );
    return [
      head,
      warn.length
        ? h(
            'div',
            { class: 'tbl-problems' },
            warn.map((w) => h('div', null, w))
          )
        : null,
      total ? grid : h('div', { class: 'm sm' }, NH.tr('No rows to show.')),
      h('div', { class: 'm sm' }, (tab ? NH.tr('Showing {n} of {total} entries', { n: Math.min(max, total), total }) : NH.tr('Showing {n} of {total} rows', { n: Math.min(max, total), total })))
    ];
  }

  function settings(block) {
    const kind = block.dataset.kind,
      o = parse(block.dataset.data),
      inputs = {};
    const body = h(
      'div',
      { style: { display: 'grid', gap: '10px' } },
      FIELDS[kind].map(([k, label, ph]) => {
        inputs[k] = h('input', { type: 'text', value: o[k] || '', placeholder: ph, style: { width: '100%' } });
        return ui.field(label, inputs[k]);
      }),
      h(
        'div',
        { class: 'm sm' },
        NH.tr('Use field names or keys. Separate several filters with ;. Operators: = != > < >= <= ~ (contains).')
      )
    );
    ui.modal({
      title: NH.tr('{value} options', { value: (kind === 'form' ? NH.tr('Form') : kind === 'chart' ? NH.tr('Chart') : NH.tr('Table')) }),
      body,
      width: 520,
      actions: [
        { label: NH.tr('Cancel') },
        {
          label: NH.tr('Save'),
          kind: 'primary',
          onClick: () => {
            const src = ['table: ' + (o.table || '')]
              .concat(
                FIELDS[kind]
                  .map(([k]) => (inputs[k].value.trim() ? k + ': ' + inputs[k].value.trim() : null))
                  .filter(Boolean)
              )
              .join('\n');
            block.dataset.data = src;
            draw(block);
            block.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }
      ]
    });
  }

  let seq = 0;
  async function draw(block) {
    const kind = block.dataset.kind,
      o = parse(block.dataset.data),
      my = ++seq;
    block.dataset.seq = my;
    const show = (...n) => {
      if (block.dataset.seq === String(my)) block.replaceChildren(...n.flat().filter(Boolean));
    };
    const err = (m) => show(h('div', { class: 'mmd-err' }, m));

    if (NH.store.state.settings.tablesEnabled !== true)
      return err(NH.tr('Tables are switched off. Turn them on in Settings > Features.'));

    if (!o.table) return err(NH.tr('The block needs a table: line.'));

    try {
      const it = (await api.tables.list()).find((t) => t.name.toLowerCase() === o.table.toLowerCase());

      if (!it) return err(NH.tr('Table "{table}" not found. It may have been renamed or deleted.', { table: o.table }));

      const st = await api.tables.open(it.item, it.name);
      const head = h(
        'div',
        { class: 'row de-head' },
        ui.typeBadge('table'),
        h(
          'button',
          {
            type: 'button',
            class: 'de-title',
            title: NH.tr('Open the table'),
            onclick: (e) => {
              e.stopPropagation();
              NH.openItem(it.item);
            }
          },
          it.name +
            (kind === 'form' ? ' \u00b7 form' : kind === 'chart' ? ' \u00b7 ' + (o.chart || 'chart') : '') +
            ' \u2197'
        ),
        h('span', { class: 'm sm grow' }, NH.tr('View only')),
        h(
          'button',
          {
            type: 'button',
            class: 'xbtn',
            title: NH.tr('Options'),
            'aria-label': NH.tr('Block options'),
            onclick: (e) => {
              e.stopPropagation();
              settings(block);
            }
          },
          '\u2699'
        )
      );

      if (kind === 'chart') {
        const c = (st.charts || []).find(
          (x) => x.chart && x.chart.name.toLowerCase() === String(o.chart || '').toLowerCase()
        );

        if (!c)
          return err(
            o.chart ? NH.tr('Chart "{chart}" not found in {name}.', { chart: o.chart, name: it.name }) : NH.tr('The block needs a chart: line.')
          );

        const m = NH.chart.compute(st.def, st.data, c.chart),
          size = ['fit', '100%', '50%', 'original'].includes(o.size) ? o.size : 'fit';
        const pic = m.error ? h('div', { class: 'mmd-err' }, m.error) : h('div', { class: 'de-chart ' + size });
        show(head, pic);

        // Same drawing as the table's Charts tab; the chart's own height applies, else 340 pixels.
        if (!m.error)
          NH.chartView.draw(pic, m, {
            title: c.chart.name,
            dark: NH.chartSvg.isDark(),
            height: Number(m.style && m.style.height) || 340
          });

        return;
      }

      show(kind === 'form' ? formView(st, o, head) : tableView(st, o, head));
    } catch (e) {
      err(NH.tr('Could not show the table: {value}', { value: (e && e.message ? e.message : e) }));
    }
  }

  NH.dataEmbed = {
    async options(kind, q) {
      const has = (s) => !q || s.toLowerCase().includes(q.toLowerCase());

      if (kind === 'chart')
        return (await api.tables.list())
          .flatMap((t) => t.charts.filter((c) => c.name).map((c) => ({ t, c })))
          .filter((x) => has(x.c.name) || has(x.t.name))
          .slice(0, 12)
          .map((x) => ({
            label: x.c.name,
            sub: NH.tr('{name} \u00b7 chart (view only)', { name: x.t.name }),
            badge: 'table',
            md: '\n```chart\ntable: ' + x.t.name + '\nchart: ' + x.c.name + '\nsize: fit\n```\n'
          }));

      return (await api.tables.list())
        .filter((t) => has(t.name) && (kind === 'table' || t.form))
        .slice(0, 12)
        .map((t) => ({
          label: t.name,
          sub: kind === 'form' ? NH.tr('Show form record (view only)') : NH.tr('Show table (view only)'),
          badge: 'table',
          md: fenceMd(kind, t.name)
        }));
    },
    mount(root) {
      root.querySelectorAll('.data-block').forEach((b) => {
        if (!b.dataset.deBound) {
          b.dataset.deBound = '1';
          b.setAttribute('tabindex', '0');
          b.setAttribute('role', 'group');
          b.setAttribute(
            'aria-label',
            (b.dataset.kind || 'data') +
              ' block. Escape or Arrow Down moves to the text after it, Arrow Up to the text before it.'
          );
          b.addEventListener('keydown', (e) => {
            const inField = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);

            if (!inField && (e.key === 'Escape' || e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              const to = e.key === 'ArrowUp' ? b.previousElementSibling : b.nextElementSibling,
                host = b.closest('[contenteditable="true"]');

              if (to && host) {
                e.preventDefault();
                e.stopPropagation();
                host.focus();
                const r = document.createRange();
                r.selectNodeContents(to);
                r.collapse(e.key === 'ArrowUp' ? false : true);
                const s = window.getSelection();
                s.removeAllRanges();
                s.addRange(r);
              }

              return;
            }

            if (['Backspace', 'Delete', ' '].includes(e.key)) e.stopPropagation(); // keep these from reaching the editor and removing the block
          });
        }

        if (!b.dataset.deDrawn) {
          b.dataset.deDrawn = '1';
          draw(b);
        }
      });
    }
  };
})();
