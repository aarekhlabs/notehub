// The chart builder in a table's Charts tab, built like a report editor: the chart on the left, a Setup and a Style panel,
// and the list of fields (dimensions in green, metrics in blue, calculated fields marked fx) to drag or click into the
// Dimension, Breakdown and Metric slots. Each chart type says how many of each it uses (shared/chart.js TYPES); fields
// beyond that stay in the chart, greyed, so switching back keeps them.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    ui = NH.ui;
  const DRAG = 'application/x-nh-chart-field';
  const ROWS = '#rows';
  const AGG_LABEL = {
    count: NH.trKey('Count'),
    distinct: NH.trKey('Count of different values'),
    sum: NH.trKey('Sum'),
    avg: NH.trKey('Average'),
    min: NH.trKey('Minimum'),
    max: NH.trKey('Maximum'),
    median: NH.trKey('Median')
  };
  const panelKey = 'nh-chart-panel';
  const storedPanel = () => {
    try {
      return localStorage.getItem(panelKey) === 'style' ? 'style' : 'setup';
    } catch (e) {
      return 'setup';
    }
  };

  // o: { entry: { file, chart }, table: { def, data, charts }, onChange(), onRename(), onDefChange(), duplicate(), remove() }
  NH.ChartBuilder = function (o) {
    const CH = NH.chart,
      CS = NH.chartSource,
      st = o.table,
      entry = o.entry;
    let ch = CH.normalize(entry.chart),
      panel = storedPanel(),
      fieldQuery = '';
    const root = h('div', { class: 'chb' });
    const view = h('div', { class: 'chb-view' }),
      notes = h('div', { class: 'm sm chb-notes' });

    const typeInfo = () => CH.typeOf(ch.type);
    const source = () => CS.open(st.def, st.data, ch.source);
    const model = () => CH.compute(st.def, st.data, ch);
    const changed = () => {
      entry.chart = ch;
      o.onChange();
      build();
    };

    // ---- fields ----
    const fieldsOf = (ctx) => (ctx.error ? [] : ctx.fields);
    const findField = (ctx, ref) => fieldsOf(ctx).find((f) => f.ref === ref);
    const fieldName = (ctx, ref) => {
      const f = findField(ctx, ref);
      return f ? f.label : ref;
    };
    const metricFor = (f) =>
      f.ref === ROWS ? { aggregate: 'count' } : f.aggregate ? { field: f.ref } : { field: f.ref, aggregate: CS.isNumeric(f.field) ? 'sum' : 'count' };
    const addAs = (kind, ref) => {
      const ctx = source(),
        f = ref === ROWS ? { ref: ROWS } : findField(ctx, ref),
        t = typeInfo();

      if (!f) return;

      if (kind === 'metric') {
        const m = metricFor(f);

        if (t.metrics[1] === 1 && ch.metrics.length) ch.metrics[0] = m;
        else ch.metrics.push(m);
      } else if (f.aggregate || f.ref === ROWS) return ui.toast(NH.tr('"{label}" adds up rows, so it can only be a metric.', { label: f.label || NH.tr('Rows') }), true);
      else if (kind === 'breakdown') ch.breakdown = { field: f.ref, by: 'month' };
      else if (t.dims[1] === 1 && ch.dimensions.length) ch.dimensions[0] = { field: f.ref, by: 'month' };
      else ch.dimensions.push({ field: f.ref, by: 'month' });

      changed();
    };
    // A menu of fields at an element; pick(ref) gets the choice.
    const chooseField = (anchor, kind, pick) => {
      const ctx = source(),
        list = fieldsOf(ctx).filter((f) => !f.error && (kind === 'metric' || !f.aggregate));
      const dims = list.filter((f) => f.kind === 'dimension'),
        mets = list.filter((f) => f.kind === 'metric');
      const entries = [];

      if (kind === 'metric') entries.push({ label: NH.tr('Row count'), onClick: () => pick(ROWS) });

      [
        [NH.tr('Dimensions'), dims],
        [NH.tr('Metrics'), mets]
      ].forEach(([title, items]) => {
        if (!items.length) return;

        if (entries.length) entries.push({ sep: true });

        entries.push({ note: title });
        items.forEach((f) => entries.push({ label: f.label + (f.calc ? ' (fx)' : ''), onClick: () => pick(f.ref) }));
      });
      ui.menu(anchor, null, entries);
    };

    // ---- slots ----
    const dropZone = (node, kind) => {
      node.addEventListener('dragover', (e) => {
        if (!e.dataTransfer.types.includes(DRAG)) return;

        e.preventDefault();
        node.classList.add('over');
      });
      node.addEventListener('dragleave', () => node.classList.remove('over'));
      node.addEventListener('drop', (e) => {
        node.classList.remove('over');
        const ref = e.dataTransfer.getData(DRAG);

        if (!ref) return;

        e.preventDefault();
        addAs(kind, ref);
      });
      return node;
    };
    const removeBtn = (label, fn) =>
      h('button', { type: 'button', class: 'chb-x', title: label, 'aria-label': label, html: ui.actIcon('close'), onclick: fn });
    const slot = (title, kind, items, max, addLabel, hint) => {
      const node = h(
        'section',
        { class: 'chb-slot', 'aria-label': title },
        h('div', { class: 'chb-slot-head' }, h('span', null, title), hint ? h('span', { class: 'm sm' }, hint) : null),
        items,
        items.length < max
          ? h(
              'button',
              { type: 'button', class: 'chb-add', onclick: (e) => chooseField(e.currentTarget, kind, (ref) => addAs(kind, ref)) },
              addLabel
            )
          : null
      );
      return dropZone(node, kind);
    };
    const unused = (node, isUnused) => {
      if (isUnused) {
        node.classList.add('unused');
        node.title = NH.tr('Not used by this chart type. It is kept for when you switch back.');
      }

      return node;
    };
    const fieldButton = (ctx, ref, kind, onPick) => {
      const f = ref === ROWS ? null : findField(ctx, ref);
      return h(
        'button',
        {
          type: 'button',
          class: 'chb-pick ' + (kind === 'metric' ? 'metric' : 'dim') + (f && f.error ? ' bad' : ''),
          title: f && f.error ? f.error : NH.tr('Change the field'),
          onclick: (e) => chooseField(e.currentTarget, kind, onPick)
        },
        ref === ROWS ? NH.tr('Row count') : fieldName(ctx, ref),
        f && f.calc ? h('span', { class: 'chb-fx' }, 'fx') : null // i18n-ignore
      );
    };

    function dimensionItem(ctx, d, i, isUnused, list, kind) {
      const f = findField(ctx, d.field);
      const row = h(
        'div',
        { class: 'chb-item' },
        fieldButton(ctx, d.field, 'dimension', (ref) => {
          if (ref === ROWS || (findField(ctx, ref) || {}).aggregate) return;

          d.field = ref;
          changed();
        }),
        f && CS.isDate(f.field)
          ? ui.select(
              CH.BY.map((b) => ({ value: b.key, label: b.label })),
              d.by || 'month',
              (v) => {
                d.by = v;
                changed();
              },
              { cls: 'chb-small' }
            )
          : null,
        removeBtn(NH.tr('Remove {name}', { name: fieldName(ctx, d.field) }), () => {
          if (kind === 'breakdown') delete ch.breakdown;
          else list.splice(i, 1);

          changed();
        })
      );
      return unused(row, isUnused);
    }

    function metricItem(ctx, m, i, isUnused) {
      const t = typeInfo(),
        f = m.field ? findField(ctx, m.field) : null;
      const aggs = !f
        ? ['count']
        : f.aggregate
          ? []
          : CS.isNumeric(f.field)
            ? Object.keys(AGG_LABEL)
            : CS.isDate(f.field)
              ? ['count', 'distinct', 'min', 'max']
              : ['count', 'distinct'];
      const agg = aggs.includes(m.aggregate) ? m.aggregate : aggs[0];
      const set = (k, v) => {
        if (v === '' || v == null) delete m[k];
        else m[k] = v;

        changed();
      };
      const slotName = t.key === 'scatter' || t.key === 'bubble' ? [NH.tr('X axis'), NH.tr('Y axis'), NH.tr('Bubble size')][i] : null;
      const options = h(
        'details',
        { class: 'chb-more' },
        h('summary', null, NH.tr('Options')),
        ui.field(
          NH.tr('Name'),
          h('input', {
            type: 'text',
            value: m.label || '',
            placeholder: CH.aggregateLabel(agg, f && f.label),
            onchange: (e) => set('label', e.target.value.trim())
          })
        ),
        /^(scatter|bubble|scorecard)$/.test(t.key)
          ? null
          : ui.field(
              NH.tr('Show as'),
              ui.select(
                CH.SHOW.map((s) => ({ value: s.key, label: s.label })),
                m.show || 'value',
                (v) => set('show', v === 'value' ? '' : v)
              )
            ),
        ui.field(
          NH.tr('Number format'),
          ui.select(
            [
              { value: '', label: NH.tr('Automatic') },
              { value: 'number', label: NH.tr('Number') },
              { value: 'currency', label: NH.tr('Currency') },
              { value: 'percent', label: NH.tr('Percent') }
            ],
            m.format || '',
            (v) => set('format', v)
          )
        ),
        m.format === 'currency'
          ? ui.field(
              NH.tr('Currency code'),
              h('input', { type: 'text', value: m.currency || '', placeholder: 'USD', maxlength: 3, onchange: (e) => set('currency', e.target.value.trim().toUpperCase()) }) // i18n-ignore
            )
          : null,
        t.mix
          ? ui.field(
              NH.tr('Draw as'),
              ui.select(
                [
                  { value: 'bar', label: NH.tr('Bars') },
                  { value: 'line', label: NH.tr('Line') }
                ],
                m.as || (i ? 'line' : 'bar'),
                (v) => set('as', v)
              )
            )
          : null,
        t.axis
          ? ui.field(
              NH.tr('Axis'),
              ui.select(
                [
                  { value: '', label: NH.tr('Left') },
                  { value: 'right', label: NH.tr('Right') }
                ],
                m.axis || '',
                (v) => set('axis', v)
              )
            )
          : null
      );
      const row = h(
        'div',
        { class: 'chb-item chb-metric' },
        h(
          'div',
          { class: 'chb-line' },
          slotName ? h('span', { class: 'chb-tag' }, slotName) : null,
          aggs.length > 1
            ? ui.select(
                aggs.map((a) => ({ value: a, label: NH.tr(AGG_LABEL[a]) })),
                agg,
                (v) => {
                  m.aggregate = v;
                  changed();
                },
                { cls: 'chb-small' }
              )
            : null,
          fieldButton(ctx, m.field || ROWS, 'metric', (ref) => {
            const fresh = metricFor(ref === ROWS ? { ref: ROWS } : findField(ctx, ref));
            Object.keys(m).forEach((k) => (k === 'field' || k === 'aggregate') && delete m[k]);
            Object.assign(m, fresh);
            changed();
          }),
          removeBtn(NH.tr('Remove {name}', { name: m.field ? fieldName(ctx, m.field) : NH.tr('Row count') }), () => {
            ch.metrics.splice(i, 1);
            changed();
          })
        ),
        options
      );
      return unused(row, isUnused);
    }

    // ---- Setup ----
    function setupPanel(ctx) {
      const t = typeInfo(),
        out = [];
      out.push(
        h(
          'div',
          { class: 'tbl-chtypes', role: 'group', 'aria-label': NH.tr('Chart type') },
          CH.TYPES.map((y) =>
            h(
              'button',
              {
                type: 'button',
                class: ch.type === y.key ? 'on' : '',
                'aria-pressed': String(ch.type === y.key),
                title: y.hint,
                onclick: () => switchType(y.key)
              },
              y.label
            )
          )
        )
      );
      const sources = CS.sources(st.def);

      if (sources.length > 1)
        out.push(
          ui.field(
            NH.tr('Data source'),
            ui.select(
              sources.map((s, i) => ({ value: s.key, label: i ? NH.tr('{name} (one row per entry)', { name: s.label }) : s.label })),
              ch.source,
              (v) => switchSource(v)
            )
          )
        );

      if (t.dims[1] > 0 || ch.dimensions.length)
        out.push(
          slot(
            t.key === 'scatter' || t.key === 'bubble' ? NH.tr('Points') : t.dims[1] > 1 ? NH.tr('Dimensions') : NH.tr('Dimension'),
            'dimension',
            ch.dimensions.map((d, i) => dimensionItem(ctx, d, i, i >= t.dims[1], ch.dimensions, 'dimension')),
            Math.max(t.dims[1], 0),
            NH.tr('+ Add dimension'),
            t.key === 'scatter' || t.key === 'bubble' ? NH.tr('One point for each') : null
          )
        );

      if (t.breakdown || (ch.breakdown && ch.breakdown.field))
        out.push(
          slot(
            NH.tr('Breakdown dimension'),
            'breakdown',
            ch.breakdown && ch.breakdown.field ? [dimensionItem(ctx, ch.breakdown, 0, !t.breakdown, null, 'breakdown')] : [],
            t.breakdown ? 1 : 0,
            NH.tr('+ Add breakdown'),
            NH.tr('Splits each bar or line into series')
          )
        );

      if (t.metrics[1] > 0 || ch.metrics.length)
        out.push(
          slot(
            t.metrics[1] > 1 ? NH.tr('Metrics') : NH.tr('Metric'),
            'metric',
            ch.metrics.map((m, i) => metricItem(ctx, m, i, i >= t.metrics[1])),
            t.metrics[1],
            NH.tr('+ Add metric')
          )
        );

      if (t.key === 'histogram')
        out.push(
          ui.field(
            NH.tr('Bars (2 to 50)'),
            h('input', {
              type: 'text',
              inputmode: 'numeric',
              value: ch.bins || '',
              placeholder: NH.tr('Automatic'),
              onchange: (e) => {
                const n = parseInt(e.target.value, 10);

                if (n) ch.bins = Math.max(2, Math.min(50, n));
                else delete ch.bins;

                changed();
              }
            })
          )
        );

      if (!/^(scorecard|histogram)$/.test(t.key)) out.push(sortAndLimit(ctx, t));

      out.push(
        ui.field(
          NH.tr('Filter'),
          h('input', {
            type: 'text',
            value: ch.filter || '',
            placeholder: NH.tr('Category = Travel; Amount >= 100'),
            onchange: (e) => {
              const v = e.target.value.trim();

              if (v) ch.filter = v;
              else delete ch.filter;

              changed();
            }
          })
        )
      );
      return out;
    }
    function sortAndLimit(ctx, t) {
      const choices = [{ value: '', label: NH.tr('Natural order') }]
        .concat(
          ch.dimensions.slice(0, t.dims[1]).map((d, i) => ({ value: 'dimension:' + i, label: fieldName(ctx, d.field) }))
        )
        .concat(
          ch.metrics.slice(0, t.metrics[1]).map((m, i) => ({
            value: 'metric:' + i,
            label: m.label || CH.aggregateLabel(m.aggregate || 'count', m.field && fieldName(ctx, m.field))
          }))
        );
      const cur = ch.sort && ch.sort.by ? ch.sort.by + ':' + (ch.sort.index || 0) : '';
      return h(
        'div',
        { class: 'chb-group' },
        h(
          'div',
          { class: 'row wrap' },
          ui.field(
            NH.tr('Sort by'),
            ui.select(choices, cur, (v) => {
              if (!v) delete ch.sort;
              else {
                const [by, index] = v.split(':');
                ch.sort = { by, index: +index, desc: ch.sort ? !!ch.sort.desc : by === 'metric' };
              }

              changed();
            })
          ),
          cur
            ? ui.field(
                NH.tr('Direction'),
                ui.select(
                  [
                    { value: 'desc', label: NH.tr('Descending') },
                    { value: 'asc', label: NH.tr('Ascending') }
                  ],
                  ch.sort.desc ? 'desc' : 'asc',
                  (v) => {
                    ch.sort.desc = v === 'desc';
                    changed();
                  }
                )
              )
            : null
        ),
        h(
          'div',
          { class: 'row wrap' },
          ui.field(
            t.key === 'table' ? NH.tr('Rows to show') : NH.tr('Categories to show'),
            h('input', {
              type: 'text',
              inputmode: 'numeric',
              value: ch.limit || '',
              placeholder: t.key === 'pie' || t.key === 'donut' ? '8' : NH.tr('All'),
              onchange: (e) => {
                const n = parseInt(e.target.value, 10);

                if (n > 0) ch.limit = n;
                else delete ch.limit;

                changed();
              }
            })
          ),
          t.key === 'table'
            ? null
            : h(
                'label',
                { class: 'row chb-check' },
                h('input', {
                  type: 'checkbox',
                  checked: ch.others !== false,
                  onchange: (e) => {
                    if (e.target.checked) delete ch.others;
                    else ch.others = false;

                    changed();
                  }
                }),
                NH.tr('Group the rest as Others')
              )
        )
      );
    }

    // ---- Style ----
    function stylePanel(m) {
      const t = typeInfo(),
        s = ch.style,
        out = [];
      const setStyle = (k, v) => {
        s[k] = v;
        changed();
      };
      const check = (label, k, on) =>
        h('label', { class: 'row chb-check' }, h('input', { type: 'checkbox', checked: on, onchange: (e) => setStyle(k, e.target.checked) }), label);
      const text = (label, k, placeholder) =>
        ui.field(label, h('input', { type: 'text', value: s[k] == null ? '' : s[k], placeholder: placeholder || '', onchange: (e) => setStyle(k, e.target.value.trim()) }));
      const html = /^(table|scorecard)$/.test(t.key),
        cart = !html && !/^(pie|donut)$/.test(t.key);

      if (t.stack)
        out.push(
          ui.field(
            NH.tr('Stacking'),
            ui.select(
              [
                { value: '', label: NH.tr('Side by side') },
                { value: 'stack', label: NH.tr('Stacked') },
                { value: 'percent', label: NH.tr('Stacked to 100%') }
              ],
              s.stack || '',
              (v) => setStyle('stack', v)
            )
          )
        );

      if (!html && !/^(scatter|bubble)$/.test(t.key)) out.push(check(NH.tr('Show values on the chart'), 'labels', !!s.labels));

      if (/^(line|area|combo)$/.test(t.key)) out.push(check(NH.tr('Smooth lines'), 'smooth', s.smooth !== false));

      if (t.key === 'table') out.push(check(NH.tr('Totals row'), 'totals', s.totals !== false));

      if (!html)
        out.push(
          ui.field(
            NH.tr('Legend'),
            ui.select(
              [
                { value: 'auto', label: NH.tr('Automatic') },
                { value: 'top', label: NH.tr('Top') },
                { value: 'bottom', label: NH.tr('Bottom') },
                { value: 'right', label: NH.tr('Right') },
                { value: 'none', label: NH.tr('Hidden') }
              ],
              s.legend || 'auto',
              (v) => setStyle('legend', v)
            )
          )
        );

      if (cart && t.key !== 'histogram')
        out.push(
          h('div', { class: 'row wrap' }, text(NH.tr('Axis from'), 'yMin', NH.tr('Automatic')), text(NH.tr('Axis to'), 'yMax', NH.tr('Automatic')))
        );

      if (cart && !/^(scatter|bubble)$/.test(t.key))
        out.push(h('div', { class: 'row wrap' }, text(NH.tr('Target line at'), 'target', ''), text(NH.tr('Target name'), 'targetLabel', NH.tr('Target'))));

      if (!html) out.push(text(NH.tr('Height in pixels'), 'height', '360'));

      const names =
        m.error || html
          ? []
          : m.points
            ? m.points.map((p) => p.name)
            : m.colors
              ? m.categories
              : m.series.map((x) => x.name);

      if (names.length) {
        const colorOf = (i) => (m.points ? m.points[i].color : m.colors ? m.colors[i] : m.series[i].color);
        out.push(
          h(
            'div',
            { class: 'chb-colors' },
            h('div', { class: 'chb-slot-head' }, h('span', null, NH.tr('Colors'))),
            names.slice(0, CH.LIM.series).map((n, i) =>
              h(
                'label',
                { class: 'row chb-color' },
                h('input', {
                  type: 'color',
                  value: colorOf(i),
                  onchange: (e) => {
                    const c = s.colors.slice();
                    c[i] = e.target.value;
                    setStyle('colors', c);
                  }
                }),
                h('span', null, n)
              )
            ),
            s.colors.length ? ui.btn(NH.tr('Reset colors'), () => setStyle('colors', []), { sm: true }) : null
          )
        );
      }

      return out;
    }

    // ---- type and source changes ----
    function switchType(key) {
      const ctx = source(),
        list = fieldsOf(ctx).filter((f) => !f.error);
      const numbers = list.filter((f) => CS.isNumeric(f.field) && !f.system && !f.aggregate);
      ch.type = key;

      if (key === 'histogram') {
        const d = ch.dimensions[0] && findField(ctx, ch.dimensions[0].field);

        if (!d || !(CS.isNumeric(d.field) || CS.isDate(d.field))) {
          const n = numbers[0];

          if (n) ch.dimensions.unshift({ field: n.ref });
        }
      }

      if (key === 'scatter' || key === 'bubble') {
        if (!ch.dimensions.length) ch.dimensions.push({ field: '_id' });

        const need = key === 'scatter' ? 2 : 3;
        numbers
          .filter((n) => !ch.metrics.some((x) => x.field === n.ref))
          .forEach((n) => {
            if (ch.metrics.length < need) ch.metrics.push({ field: n.ref, aggregate: 'sum' });
          });

        while (ch.metrics.length < need) ch.metrics.push({ aggregate: 'count' });
      }

      if (key === 'scorecard' && !ch.metrics.length) ch.metrics.push({ aggregate: 'count' });

      changed();
    }
    function switchSource(key) {
      ch.source = key;
      const ctx = source(),
        ok = (ref) => !ref || !!findField(ctx, ref);
      ch.dimensions = ch.dimensions.filter((d) => ok(d.field));
      ch.metrics = ch.metrics.filter((m) => ok(m.field));

      if (ch.breakdown && !ok(ch.breakdown.field)) delete ch.breakdown;

      changed();
    }

    // ---- calculated fields ----
    function editCalc(calc) {
      NH.chartCalc.edit({
        def: st.def,
        data: st.data,
        source: ch.source,
        calc,
        onSave: (d) => {
          const list = (st.def.calculated || []).slice(),
            at = list.findIndex((c) => c.key === d.key);

          if (at >= 0) list[at] = d;
          else list.push(d);

          st.def.calculated = list;
          o.onDefChange();
          build();
        }
      });
    }
    async function deleteCalc(calc) {
      const ref = CS.CALC + calc.key,
        users = st.charts.filter((c) => {
          const n = CH.normalize(c.chart);
          return n.dimensions.concat(n.metrics, n.breakdown ? [n.breakdown] : []).some((x) => x && x.field === ref);
        });
      const message = users.length
        ? NH.tr('Delete the calculated field "{label}"? These charts use it and will show a problem: {charts}', {
            label: calc.label,
            charts: users.map((c) => c.chart.name).join(', ')
          })
        : NH.tr('Delete the calculated field "{label}"?', { label: calc.label });

      if (!(await ui.confirm(message, NH.tr('Delete')))) return;

      st.def.calculated = (st.def.calculated || []).filter((c) => c.key !== calc.key);
      o.onDefChange();
      build();
    }

    // ---- the field list ----
    function fieldsPanel(ctx) {
      const t = typeInfo();
      const q = fieldQuery.toLowerCase();
      const list = fieldsOf(ctx).filter((f) => !q || f.label.toLowerCase().includes(q));
      const chip = (f) =>
        h(
          'button',
          {
            type: 'button',
            class: 'chb-chip ' + (f.kind === 'metric' ? 'metric' : 'dim') + (f.error ? ' bad' : ''),
            draggable: 'true',
            title: f.error || NH.tr('Drag into a slot, or click for choices'),
            ondragstart: (e) => {
              e.dataTransfer.setData(DRAG, f.ref);
              e.dataTransfer.setData('text/plain', f.label);
              e.dataTransfer.effectAllowed = 'copy';
            },
            onclick: (e) => {
              const entries = [];

              if (f.ref !== ROWS && !f.aggregate && !f.error) {
                if (t.dims[1] > 0) entries.push({ label: NH.tr('Add as dimension'), onClick: () => addAs('dimension', f.ref) });

                if (t.breakdown) entries.push({ label: NH.tr('Use as breakdown'), onClick: () => addAs('breakdown', f.ref) });
              }

              if (t.metrics[1] > 0 && !f.error) entries.push({ label: NH.tr('Add as metric'), onClick: () => addAs('metric', f.ref) });

              if (f.calc) {
                if (entries.length) entries.push({ sep: true });

                entries.push({ label: NH.tr('Edit formula\u2026'), onClick: () => editCalc(f.calc) });
                entries.push({ label: NH.tr('Delete calculated field'), danger: true, onClick: () => deleteCalc(f.calc) });
              }

              if (!entries.length) entries.push({ note: NH.tr('This chart type does not use more fields.') });

              ui.menu(e.currentTarget, null, entries);
            }
          },
          h('span', { class: 'chb-chip-label' }, f.label),
          f.calc ? h('span', { class: 'chb-fx' }, 'fx') : null // i18n-ignore
        );
      const rowCount = { ref: ROWS, label: NH.tr('Row count'), kind: 'metric' };
      const dims = list.filter((f) => f.kind === 'dimension'),
        mets = [rowCount].filter((f) => !q || f.label.toLowerCase().includes(q)).concat(list.filter((f) => f.kind === 'metric'));
      return h(
        'aside',
        { class: 'chb-fields', 'aria-label': NH.tr('Fields') },
        h(
          'div',
          { class: 'chb-fields-head' },
          h('b', null, NH.tr('Fields')),
          ui.btn(NH.tr('+ Calculated field'), () => editCalc(null), { sm: true, text: true })
        ),
        h('input', {
          type: 'search',
          class: 'chb-search',
          placeholder: NH.tr('Find a field'),
          'aria-label': NH.tr('Find a field'),
          value: fieldQuery,
          oninput: (e) => {
            fieldQuery = e.target.value;
            const fresh = fieldsPanel(source());
            e.target.closest('.chb-fields').replaceWith(fresh);
            const box = fresh.querySelector('.chb-search');
            box.focus();
            box.setSelectionRange(box.value.length, box.value.length);
          }
        }),
        h('div', { class: 'chb-fields-title m sm' }, NH.tr('Dimensions')),
        h('div', { class: 'chb-chips' }, dims.map(chip)),
        h('div', { class: 'chb-fields-title m sm' }, NH.tr('Metrics')),
        h('div', { class: 'chb-chips' }, mets.map(chip))
      );
    }

    // ---- export ----
    function exportMenu(e) {
      const m = model(),
        opts = { title: ch.name };

      if (m.error) return ui.toast(m.error, true);

      const html = m.type === 'table' || m.type === 'scorecard';
      const run = (fmt, scale) =>
        (fmt === 'png' && !html
          ? NH.chartJs.png(m, opts, scale, ch.name).catch(() => NH.chartSvg.exportAs(m, opts, 'png', scale, ch.name))
          : NH.chartSvg.exportAs(m, opts, fmt, scale, ch.name)
        )
          .then(() => ui.toast(NH.tr('Exported {name}', { name: ch.name })))
          .catch(ui.fail);
      const rc = e.currentTarget.getBoundingClientRect();
      ui.menu(rc.left, rc.bottom, [
        { label: 'PNG', onClick: () => run('png', 1) }, // i18n-ignore
        { label: NH.tr('PNG, 2x (sharper)'), onClick: () => run('png', 2) },
        { label: NH.tr('PNG, 3x'), onClick: () => run('png', 3) },
        { label: NH.tr('SVG (vector)'), onClick: () => run('svg', 1) },
        m.type === 'table'
          ? {
              label: NH.tr('CSV (the rows)'),
              onClick: () => {
                const a = h('a', {
                  href: URL.createObjectURL(new Blob([NH.chartView.csv(m)], { type: 'text/csv' })),
                  download: (String(ch.name).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'chart') + '.csv'
                });
                document.body.append(a);
                a.click();
                setTimeout(() => {
                  a.remove();
                  URL.revokeObjectURL(a.href);
                }, 1000);
              }
            }
          : null
      ]);
    }

    // ---- the whole builder ----
    function build() {
      const keepScroll = root.querySelector('.chb-panel-body'),
        top = keepScroll ? keepScroll.scrollTop : 0;
      const ctx = source(),
        m = model();
      const nameInput = h('input', {
        type: 'text',
        class: 'chb-name',
        value: ch.name,
        'aria-label': NH.tr('Chart name'),
        onchange: (e) => {
          const v = e.target.value.trim();

          if (!v) {
            e.target.value = ch.name;
            return;
          }

          ch.name = v;
          entry.chart = ch;
          o.onChange();
          o.onRename();
        }
      });
      const head = h(
        'div',
        { class: 'chb-head' },
        nameInput,
        h(
          'div',
          { class: 'row wrap' },
          ui.btn(NH.tr('Export \u25be'), exportMenu, { sm: true }),
          ui.btn(NH.tr('Duplicate'), o.duplicate, { sm: true }),
          ui.btn(NH.tr('Delete'), o.remove, { sm: true })
        )
      );
      const tabs = h(
        'div',
        { class: 'chb-tabs', role: 'tablist' },
        [
          ['setup', NH.tr('Setup')],
          ['style', NH.tr('Style')]
        ].map(([k, label]) =>
          h(
            'button',
            {
              type: 'button',
              role: 'tab',
              class: 'chb-tab' + (panel === k ? ' on' : ''),
              'aria-selected': String(panel === k),
              onclick: () => {
                panel = k;

                try {
                  localStorage.setItem(panelKey, k);
                } catch (err) {
                  /* kept for this visit only */
                }

                build();
              }
            },
            label
          )
        )
      );
      const body = h('div', { class: 'chb-panel-body', role: 'tabpanel' }, panel === 'style' ? stylePanel(m) : setupPanel(ctx));
      root.replaceChildren(
        h(
          'div',
          { class: 'chb-grid' },
          h('div', { class: 'chb-main' }, head, view, notes),
          h('div', { class: 'chb-panel' }, tabs, body),
          fieldsPanel(ctx)
        )
      );
      body.scrollTop = top;
      notes.replaceChildren();

      if (!m.error)
        NH.dom.add(notes, [
          m.warnings.map((w) => h('div', null, w)),
          h('div', null, m.rows === 1 ? NH.tr('1 row used') : NH.tr('{n} rows used', { n: m.rows }))
        ]);

      NH.chartView.draw(view, m, { title: ch.name, dark: NH.chartSvg.isDark() }).then((how) => {
        if (how === 'svg') notes.append(h('div', null, NH.tr('Chart.js could not be loaded (offline?), so a simple drawing is shown.')));
      });
    }

    build();
    return root;
  };
})();
