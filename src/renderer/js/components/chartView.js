// Shows a chart model (from shared/chart.js) in a host element, the same way in the table page and in note embeds.
// Tables and scorecards are plain HTML; other types are drawn with Chart.js, or with the SVG drawing when it cannot load.
(function () {
  const NH = window.NH,
    { h } = NH.dom;
  const fmt = (v, f, compact) => NH.chart.formatValue(v, f, compact);

  function tableView(model, o) {
    const cols = model.columns;
    const cell = (v, i, tag = 'td') => {
      const metric = cols[i].kind === 'metric';
      return h(tag, { class: metric ? 'num' : null }, metric && typeof v === 'number' ? fmt(v, cols[i].format) : v == null ? '' : String(v));
    };
    const offset = cols.length - (model.totals ? model.totals.length : 0);
    return h(
      'div',
      { class: 'chv-table-wrap' },
      o.title ? h('div', { class: 'chv-title' }, o.title) : null,
      h(
        'table',
        { class: 'chv-table' },
        h('thead', null, h('tr', null, cols.map((c, i) => h('th', { class: c.kind === 'metric' ? 'num' : null, scope: 'col' }, c.label)))),
        h(
          'tbody',
          null,
          model.table.map((r) => h('tr', null, r.map((v, i) => cell(v, i))))
        ),
        model.totals
          ? h(
              'tfoot',
              null,
              h(
                'tr',
                null,
                cols.map((c, i) =>
                  i === 0 && c.kind !== 'metric' ? h('th', { scope: 'row' }, NH.tr('Total')) : cell(i >= offset ? model.totals[i - offset] : '', i)
                )
              )
            )
          : null
      )
    );
  }
  function scorecardView(model, o) {
    return h(
      'div',
      { class: 'chv-scorecards' },
      o.title ? h('div', { class: 'chv-title' }, o.title) : null,
      h(
        'div',
        { class: 'chv-tiles' },
        model.tiles.map((t) =>
          h('div', { class: 'chv-tile' }, h('span', { class: 'chv-tile-label' }, t.label), h('b', { class: 'chv-tile-value' }, fmt(t.value, t.format) || '\u2014'))
        )
      )
    );
  }

  // Draws model into host. o: { title, dark, height }. Resolves 'svg' when the plain drawing had to be used.
  async function draw(host, model, o = {}) {
    NH.chartJs.destroy(host);

    if (model.error) {
      host.replaceChildren(h('div', { class: 'empty' }, model.error));
      return 'error';
    }

    if (model.type === 'table') {
      host.replaceChildren(tableView(model, o));
      return 'html';
    }

    if (model.type === 'scorecard') {
      host.replaceChildren(scorecardView(model, o));
      return 'html';
    }

    const height = o.height || Number((model.style || {}).height) || 360;

    if (await NH.chartJs.draw(host, model, Object.assign({}, o, { height }))) return 'chart';

    host.innerHTML = NH.chartSvg.render(model, Object.assign({}, o, { height }));
    return 'svg';
  }

  // The rows of a table chart as CSV text.
  function csv(model) {
    const cols = model.columns,
      lines = [cols.map((c) => c.label)].concat(model.table);

    if (model.totals) {
      const offset = cols.length - model.totals.length;
      lines.push(cols.map((c, i) => (i === 0 ? NH.tr('Total') : i >= offset ? model.totals[i - offset] : '')));
    }

    return NH.table.toCSV(lines.map((r) => r.map((v) => (v == null ? '' : v))));
  }

  NH.chartView = { draw, csv };
})();
