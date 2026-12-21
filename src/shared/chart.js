// Chart data from a table, built like a report: dimensions (what to group rows by), an optional breakdown (splits each
// group into series) and metrics (numbers worked out for each group). No drawing here (see chartJs.js, chartSvg.js and
// chartView.js). Rows come from a source (the main rows or a repeating group, see chartSource.js).
// A chart is { version: 1, name, type, source, dimensions: [{ field, by, label }], breakdown: { field, by },
// metrics: [{ field, aggregate, label, show, format, as, axis }], filter, sort: { by, index, desc }, limit, others, bins, style }.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.chart = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  var I18N = typeof module === 'object' && module.exports ? require('./i18n') : self.NH.i18nCore;
  var T = typeof module === 'object' && module.exports ? require('./table') : self.NH.table;
  var CS = typeof module === 'object' && module.exports ? require('./chartSource') : self.NH.chartSource;
  // dims and metrics: [fewest, most]. breakdown: a field may split series. stack: bars or areas can stack.
  // axis: a metric may use the right axis. mix: each metric is drawn as bars or a line.
  var TYPES = [
    { key: 'column', label: tr('Column'), hint: tr('Compare categories or periods'), dims: [1, 1], metrics: [1, 6], breakdown: true, stack: true, axis: true },
    { key: 'bar', label: tr('Bar'), hint: tr('Rankings, long labels'), dims: [1, 1], metrics: [1, 6], breakdown: true, stack: true, axis: true },
    { key: 'line', label: tr('Line'), hint: tr('Trend over time'), dims: [1, 1], metrics: [1, 6], breakdown: true, axis: true },
    { key: 'area', label: tr('Area'), hint: tr('Trend, parts of a total'), dims: [1, 1], metrics: [1, 6], breakdown: true, stack: true, axis: true },
    { key: 'combo', label: tr('Combo'), hint: tr('Bars and lines together, for example amount and margin'), dims: [1, 1], metrics: [1, 6], stack: true, axis: true, mix: true },
    { key: 'pie', label: tr('Pie'), hint: tr('Share of a whole'), dims: [1, 1], metrics: [1, 1] },
    { key: 'donut', label: tr('Donut'), hint: tr('Share with a total'), dims: [1, 1], metrics: [1, 1] },
    { key: 'table', label: tr('Table'), hint: tr('Numbers in rows and columns, with totals'), dims: [0, 3], metrics: [0, 8] },
    { key: 'scorecard', label: tr('Scorecard'), hint: tr('One big number for each metric'), dims: [0, 0], metrics: [1, 4] },
    { key: 'scatter', label: tr('Scatter'), hint: tr('Two numbers for each item'), dims: [1, 1], metrics: [2, 2], breakdown: true },
    { key: 'bubble', label: tr('Bubble'), hint: tr('Two numbers and a size for each item'), dims: [1, 1], metrics: [3, 3], breakdown: true },
    { key: 'histogram', label: tr('Histogram'), hint: tr('Spread of one number'), dims: [1, 1], metrics: [0, 0] }
  ];
  var AGG = [
    { key: 'count', label: tr('Count of rows') },
    { key: 'distinct', label: tr('Count of different values') },
    { key: 'sum', label: tr('Sum') },
    { key: 'avg', label: tr('Average') },
    { key: 'min', label: tr('Minimum') },
    { key: 'max', label: tr('Maximum') },
    { key: 'median', label: tr('Median') }
  ];
  // How a metric's values are shown across the categories.
  var SHOW = [
    { key: 'value', label: tr('Value') },
    { key: 'percent', label: tr('Percent of total') },
    { key: 'running', label: tr('Running total') },
    { key: 'change', label: tr('Change from previous') },
    { key: 'percentChange', label: tr('Percent change from previous') }
  ];
  var BY = [
    { key: 'day', label: tr('Day') },
    { key: 'week', label: tr('Week') },
    { key: 'month', label: tr('Month') },
    { key: 'quarter', label: tr('Quarter') },
    { key: 'year', label: tr('Year') }
  ];
  var LIM = { categories: 500, series: 12, tableRows: 500 };
  var PALETTE = ['#2f5d8a', '#b5731c', '#3f8f6b', '#b04a5a', '#7b5ea7', '#7d7d2b', '#2e8f9a', '#6b675f'];
  var MON = [tr('Jan'), tr('Feb'), tr('Mar'), tr('Apr'), tr('May'), tr('Jun'), tr('Jul'), tr('Aug'), tr('Sep'), tr('Oct'), tr('Nov'), tr('Dec')];
  var EMPTY = '\u0000';
  var NEEDS_NUMBER = { sum: 1, avg: 1, median: 1 };
  var SUMMABLE = { count: 1, sum: 1 };
  var DEFAULT_STYLE = {
    stack: '',
    labels: false,
    legend: 'auto',
    yMin: '',
    yMax: '',
    height: '',
    target: '',
    targetLabel: '',
    colors: [],
    smooth: true,
    totals: true
  };

  var isDate = CS.isDate,
    isNumeric = CS.isNumeric;
  function typeOf(key) {
    return (
      TYPES.filter(function (t) {
        return t.key === key;
      })[0] || TYPES[0]
    );
  }
  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  // ---- dates ----
  function parts(s) {
    var d,
      m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);

    if (m && s.length <= 10) return [+m[1], +m[2], +m[3]];

    d = new Date(s);
    return isNaN(d) ? null : [d.getFullYear(), d.getMonth() + 1, d.getDate()];
  }
  function bucket(s, by) {
    var p = parts(String(s));

    if (!p) return null;

    var y = p[0],
      mo = p[1],
      d = p[2];

    switch (by) {
      case 'year':
        return String(y);
      case 'quarter':
        return y + '-Q' + (Math.floor((mo - 1) / 3) + 1);
      case 'week': {
        var dt = new Date(y, mo - 1, d),
          dow = (dt.getDay() + 6) % 7;
        dt.setDate(dt.getDate() - dow);
        return dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate());
      }
      case 'day':
        return y + '-' + pad(mo) + '-' + pad(d);
      default:
        return y + '-' + pad(mo);
    }
  }
  function next(key, by) {
    var m;

    if (by === 'year') return String(+key + 1);

    if (by === 'quarter') {
      m = /^(\d{4})-Q(\d)$/.exec(key);
      return +m[2] === 4 ? +m[1] + 1 + '-Q1' : m[1] + '-Q' + (+m[2] + 1);
    }

    if (by === 'month') {
      m = /^(\d{4})-(\d{2})$/.exec(key);
      return +m[2] === 12 ? +m[1] + 1 + '-01' : m[1] + '-' + pad(+m[2] + 1);
    }

    m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
    var d = new Date(+m[1], +m[2] - 1, +m[3] + (by === 'week' ? 7 : 1));
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function labelOf(key, by) {
    var m;

    if (by === 'month' && (m = /^(\d{4})-(\d{2})$/.exec(key))) return MON[+m[2] - 1] + ' ' + m[1];

    if (by === 'week') return tr('Week of {key}', { key: key });

    return key;
  }

  // ---- numbers ----
  // fmt: { kind: number | currency | percent | date, currency }. Percent values are fractions (0.25 is 25%).
  function formatValue(v, fmt, compact) {
    if (v == null || v === '' || (typeof v === 'number' && isNaN(v))) return '';

    if (typeof v !== 'number') return String(v);

    var k = (fmt && fmt.kind) || 'number',
      loc = I18N.locale();

    if (k === 'date') return new Date(v).toISOString().slice(0, 10);

    var o =
      k === 'percent'
        ? { style: 'percent', maximumFractionDigits: 1 }
        : k === 'currency'
          ? { style: 'currency', currency: fmt.currency || 'USD' }
          : { maximumFractionDigits: 2 };

    if (compact && k !== 'percent') {
      o.notation = 'compact';
      o.maximumFractionDigits = 1;
    }

    try {
      return new Intl.NumberFormat(loc, o).format(v);
    } catch (e) {
      return String(v);
    }
  }
  function round(n) {
    return n == null ? n : Math.round(n * 1e9) / 1e9;
  }
  function toNumber(field, v) {
    if (v == null || v === '') return null;

    if (typeof v === 'number') return isFinite(v) ? v : null;

    if (typeof v === 'boolean') return v ? 1 : 0;

    if (isDate(field)) {
      var d = new Date(v);
      return isNaN(d) ? null : d.getTime();
    }

    var n = Number(v);
    return isNaN(n) ? null : n;
  }

  // A copy of a chart with every part present (empty lists, default style), ready to edit or compute.
  function normalize(input) {
    var out = JSON.parse(JSON.stringify(input || {}));
    out.version = 1;
    out.type = out.type || 'column';
    out.dimensions = Array.isArray(out.dimensions) ? out.dimensions.filter(Boolean) : [];
    out.metrics = Array.isArray(out.metrics) ? out.metrics.filter(Boolean) : [];
    out.source = out.source || '';
    out.style = Object.assign({}, DEFAULT_STYLE, out.style || {});
    out.style.colors = Array.isArray(out.style.colors) ? out.style.colors : [];
    return out;
  }

  function aggregateLabel(agg, label) {
    switch (agg) {
      case 'count':
        return label ? tr('Count of {field}', { field: label }) : tr('Rows');
      case 'distinct':
        return tr('Different values of {field}', { field: label });
      case 'sum':
        return tr('Sum of {field}', { field: label });
      case 'avg':
        return tr('Average of {field}', { field: label });
      case 'min':
        return tr('Minimum of {field}', { field: label });
      case 'max':
        return tr('Maximum of {field}', { field: label });
      case 'median':
        return tr('Median of {field}', { field: label });
      default:
        return label;
    }
  }
  // The aggregate a metric really uses: a formula that adds up rows has its own, a count needs no field.
  function aggregateOf(m, info) {
    if (info && info.aggregate) return 'auto';

    if (m.aggregate) return m.aggregate;

    return info && isNumeric(info.field) ? 'sum' : 'count';
  }
  function formatOf(m, info, agg) {
    if (m.show === 'percent' || m.show === 'percentChange' || m.format === 'percent') return { kind: 'percent' };

    if (m.format === 'currency')
      return { kind: 'currency', currency: m.currency || (info && info.field.currency) || 'USD' };

    if (m.format === 'number' || agg === 'count' || agg === 'distinct' || !info) return { kind: 'number' };

    if (info.field.type === 'currency') return { kind: 'currency', currency: info.field.currency || 'USD' };

    if (info.field.type === 'percent') return { kind: 'percent' };

    if (isDate(info.field) && (agg === 'min' || agg === 'max')) return { kind: 'date' };

    return { kind: 'number' };
  }

  // ---- the chart ----
  function compute(def, data, input) {
    var ch = normalize(input),
      type = typeOf(ch.type),
      style = ch.style;
    var ctx = CS.open(def, data, ch.source);

    if (ctx.error) return { error: ctx.error };

    var fl = T.parseFilter(def, ch.filter),
      rows = ctx.rows.filter(function (r) {
        return T.matchRow(r, fl.clauses);
      });
    var out = { type: type.key, warnings: fl.errors.slice(), rows: rows.length, style: style, name: ch.name };
    var problem = null;
    var lookup = function (ref, asDimension) {
      var x = ctx.byRef[ref];

      if (!x) {
        problem = problem || tr('The field "{field}" no longer exists.', { field: ref });
        return null;
      }

      if (x.error) {
        problem = problem || tr('Calculated field "{label}": {error}', { label: x.label, error: x.error });
        return null;
      }

      if (asDimension && x.aggregate) {
        problem = problem || tr('"{label}" adds up rows, so it can only be a metric.', { label: x.label });
        return null;
      }

      return x;
    };

    var D = ch.dimensions
      .slice(0, type.dims[1])
      .filter(function (d) {
        return d && d.field;
      })
      .map(function (d) {
        var x = lookup(d.field, true);
        return x && { info: x, by: d.by || 'month', label: d.label || x.label };
      });
    var B =
      type.breakdown && ch.breakdown && ch.breakdown.field
        ? (function () {
            var x = lookup(ch.breakdown.field, true);
            return x && { info: x, by: ch.breakdown.by || 'month', label: x.label };
          })()
        : null;
    var M = ch.metrics
      .slice(0, type.metrics[1])
      .filter(function (m) {
        return m && (m.field || m.aggregate === 'count');
      })
      .map(function (m, i) {
        var x = m.field ? lookup(m.field, false) : null;

        if (m.field && !x) return null;

        var agg = aggregateOf(m, x);

        if (NEEDS_NUMBER[agg] && !isNumeric(x.field))
          problem = problem || tr('"{label}" is not a number. Count it, or choose a number field.', { label: x.label });

        if ((agg === 'min' || agg === 'max') && !isNumeric(x.field) && !isDate(x.field))
          problem = problem || tr('"{label}" is not a number or a date. Count it, or choose another field.', { label: x.label });

        return {
          def: m,
          info: x,
          agg: agg,
          label: m.label || aggregateLabel(agg, x && x.label),
          format: formatOf(m, x, agg),
          show: m.show || 'value',
          as: type.mix ? (m.as === 'line' || m.as === 'bar' ? m.as : i ? 'line' : 'bar') : null,
          axis: type.axis && m.axis === 'right' ? 'right' : 'left'
        };
      });

    if (problem) return { error: problem };

    if (D.length < type.dims[0]) return { error: tr('Add a dimension.') };

    if (type.key === 'scatter' && M.length < 2) return { error: tr('A scatter chart needs a metric for X and one for Y.') };

    if (type.key === 'bubble' && M.length < 3) return { error: tr('A bubble chart needs metrics for X, Y and the bubble size.') };

    if (M.length < type.metrics[0]) return { error: tr('Add a metric.') };

    if (type.key === 'table' && !D.length && !M.length) return { error: tr('Add a dimension or a metric.') };

    if (type.key === 'histogram') return histogram(out, ctx, rows, D[0], ch);

    var needRows = M.some(function (m) {
      return m.agg === 'auto';
    });

    // ---- one cell per group and breakdown value ----
    var newCell = function () {
      return {
        n: 0,
        rows: needRows ? [] : null,
        m: M.map(function () {
          return { n: 0, nums: [], set: {} };
        })
      };
    };
    var addTo = function (cell, rec) {
      cell.n++;

      if (needRows) cell.rows.push(rec);

      M.forEach(function (m, i) {
        if (!m.info || m.agg === 'auto') return;

        var v = ctx.get(rec, m.info.ref),
          list = v == null || v === '' ? [] : Array.isArray(v) ? v : [v],
          c = cell.m[i];

        if (list.length) c.n++;

        list.forEach(function (x) {
          var n = toNumber(m.info.field, x);

          if (n != null) c.nums.push(n);

          c.set[T.raw(m.info.field, x)] = 1;
        });
      });
    };
    var valueOf = function (cell, i) {
      var m = M[i];

      if (!cell) return m.agg === 'count' || m.agg === 'sum' || m.agg === 'distinct' ? 0 : null;

      if (m.agg === 'auto') {
        var r = ctx.aggregate(m.info.ref, cell.rows);
        return typeof r === 'number' ? round(r) : r == null ? null : Number(r) || null;
      }

      var c = cell.m[i];

      if (m.agg === 'count') return m.info ? c.n : cell.n;

      if (m.agg === 'distinct') return Object.keys(c.set).length;

      if (!c.nums.length) return null;

      var s = 0;
      c.nums.forEach(function (n) {
        s += n;
      });

      if (m.agg === 'sum') return round(s);

      if (m.agg === 'avg') return round(s / c.nums.length);

      if (m.agg === 'min') return Math.min.apply(null, c.nums);

      if (m.agg === 'max') return Math.max.apply(null, c.nums);

      var sorted = c.nums.slice().sort(function (a, b) {
          return a - b;
        }),
        mid = Math.floor(sorted.length / 2);
      return round(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
    };
    var keysFor = function (rec, d) {
      var v = ctx.get(rec, d.info.ref),
        list = v == null || v === '' ? [] : Array.isArray(v) ? v : [v],
        keys = [];
      list.forEach(function (x) {
        var k = isDate(d.info.field) ? bucket(x, d.by) : T.raw(d.info.field, x);

        if (k != null && k !== '' && keys.indexOf(k) < 0) keys.push(k);
      });

      if (!keys.length && !isDate(d.info.field)) keys.push(EMPTY);

      return keys;
    };
    var labelFor = function (d, key) {
      if (key === EMPTY) return tr('(empty)');

      return isDate(d.info.field) ? labelOf(key, d.by) : key;
    };

    // Scorecard: each metric over all the rows.
    if (type.key === 'scorecard') {
      var all = newCell();
      rows.forEach(function (r) {
        addTo(all, r);
      });
      out.tiles = M.map(function (m, i) {
        return { label: m.label, value: valueOf(all, i), format: m.format };
      });
      return out;
    }

    var groups = {},
      order = [],
      bSeen = {},
      bOrder = [];
    rows.forEach(function (rec) {
      var combos = [[]];
      D.forEach(function (d) {
        var ks = keysFor(rec, d),
          grown = [];
        combos.forEach(function (c) {
          ks.forEach(function (k) {
            grown.push(c.concat(k));
          });
        });
        combos = grown;
      });
      var bs = B ? keysFor(rec, B) : [''];
      combos.forEach(function (c) {
        var gk = c.join('\u0001'),
          grp = groups[gk];

        if (!grp) {
          grp = groups[gk] = { keys: c, cells: {} };
          order.push(gk);
        }

        bs.forEach(function (b) {
          if (!bSeen[b]) {
            bSeen[b] = 1;
            bOrder.push(b);
          }

          addTo(grp.cells[b] || (grp.cells[b] = newCell()), rec);
        });
      });
    });

    if (!order.length && D.length) return { error: tr('No rows to chart.') };

    if (!D.length && !order.length) {
      order.push('');
      groups[''] = { keys: [], cells: {} };
    }

    // ---- natural order of the groups ----
    var compareKey = function (d, p, q) {
      if (p === q) return 0;

      if (p === EMPTY) return 1;

      if (q === EMPTY) return -1;

      var f = d.info.field;

      if (isDate(f)) return p < q ? -1 : 1;

      if (isNumeric(f)) return (parseFloat(p) || 0) - (parseFloat(q) || 0);

      if (f.type === 'choice' && f.options) {
        var i1 = f.options.indexOf(p),
          i2 = f.options.indexOf(q);
        return (i1 < 0 ? 999 : i1) - (i2 < 0 ? 999 : i2) || p.localeCompare(q);
      }

      if (f.type === 'yesno') return p === 'Yes' ? -1 : 1;

      return p.localeCompare(q, undefined, { numeric: true });
    };
    order.sort(function (a, b) {
      var ka = groups[a].keys,
        kb = groups[b].keys;

      for (var j = 0; j < D.length; j++) {
        var c = compareKey(D[j], ka[j], kb[j]);

        if (c) return c;
      }

      return 0;
    });

    // Empty periods between the first and last date are shown, so a trend has no hidden gaps.
    if (D.length === 1 && isDate(D[0].info.field) && /^(line|area|column|combo)$/.test(type.key) && order.length > 1) {
      var filled = [],
        cur = order[0],
        guard = 0;

      while (cur <= order[order.length - 1] && guard++ < LIM.categories) {
        filled.push(cur);

        if (!groups[cur]) groups[cur] = { keys: [cur], cells: {} };

        cur = next(cur, D[0].by);
      }

      if (filled.length <= LIM.categories) order = filled;
    }

    if (order.length > LIM.categories && type.key !== 'table') {
      out.warnings.push(tr('Showing the first {n} categories. Use a filter to narrow it.', { n: LIM.categories }));
      order = order.slice(0, LIM.categories);
    }

    bOrder.sort(function (p, q) {
      return B ? compareKey(B, p, q) : 0;
    });

    // ---- the series: one per metric, times each breakdown value ----
    var series = [];
    M.forEach(function (m, i) {
      bOrder.forEach(function (b) {
        var bl = B ? labelFor(B, b) : '';
        series.push({ metric: i, b: b, name: B ? (M.length > 1 ? m.label + ' \u00b7 ' + bl : bl) : m.label });
      });
    });

    if (series.length > LIM.series && type.key !== 'table') {
      out.warnings.push(
        tr('Showing the first {series} of {n} series. Use a filter to narrow it.', { series: LIM.series, n: series.length })
      );
      series = series.slice(0, LIM.series);
    }

    series.forEach(function (s) {
      s.raw = order.map(function (gk) {
        return valueOf(groups[gk].cells[s.b], s.metric);
      });
    });

    // ---- sort and limit ----
    var idx = order.map(function (_, i) {
      return i;
    });
    var metricTotal = function (mi, i) {
      return series.reduce(function (t, s) {
        return t + (s.metric === mi ? s.raw[i] || 0 : 0);
      }, 0);
    };
    var sort = ch.sort && ch.sort.by ? ch.sort : null,
      limit = parseInt(ch.limit, 10) || (type.key === 'pie' || type.key === 'donut' ? 8 : 0);

    if (!sort && limit && idx.length > limit && M.length) sort = { by: 'metric', index: 0, desc: true };

    if (sort) {
      var sign = sort.desc ? -1 : 1;

      if (sort.by === 'metric' && M[sort.index || 0])
        idx.sort(function (p, q) {
          return sign * (metricTotal(sort.index || 0, p) - metricTotal(sort.index || 0, q)) || p - q;
        });
      else if (sort.by === 'dimension' && D[sort.index || 0]) {
        var dj = sort.index || 0;
        idx.sort(function (p, q) {
          var a = groups[order[p]].keys[dj],
            b = groups[order[q]].keys[dj];
          return sign * compareKey(D[dj], a, b) || p - q;
        });
      }
    }

    var keep = idx,
      rest = [];

    if (limit && idx.length > limit) {
      keep = idx.slice(0, limit);
      rest = idx.slice(limit);
    }

    var withOthers =
      rest.length &&
      type.key !== 'table' &&
      ch.others !== false &&
      M.every(function (m) {
        return SUMMABLE[m.agg] && (m.show === 'value' || m.show === 'percent');
      });
    var categories = keep.map(function (i) {
      var k = groups[order[i]].keys;
      return D.map(function (d, j) {
        return labelFor(d, k[j]);
      }).join(' \u00b7 ');
    });

    if (withOthers) categories.push(tr('Others'));

    series.forEach(function (s) {
      var all = idx.map(function (i) {
        return s.raw[i];
      });
      s.values = keep.map(function (i) {
        return s.raw[i];
      });

      if (withOthers)
        s.values.push(
          round(
            rest.reduce(function (t, i) {
              return t + (s.raw[i] || 0);
            }, 0)
          )
        );

      s.values = showAs(s.values, M[s.metric].show, all);
    });

    if (limit && rest.length && !withOthers && type.key !== 'table')
      out.warnings.push(tr('Showing the top {n}. The rest is left out.', { n: limit }));

    if (type.key === 'table') return table(out, D, M, series, keep, order, groups, B, ch, rows, newCell, addTo, valueOf, labelFor);

    if (type.key === 'scatter' || type.key === 'bubble') return points(out, D, M, series, keep, order, groups, bOrder, B, labelFor, valueOf);

    // ---- cartesian and pie ----
    var stack = type.stack && style.stack && (series.length > 1 || style.stack === 'percent') ? style.stack : '';

    if (stack === 'percent')
      categories.forEach(function (_, i) {
        var tot = series.reduce(function (t, s) {
          return t + Math.abs(s.values[i] || 0);
        }, 0);
        series.forEach(function (s) {
          s.values[i] = s.values[i] == null ? null : tot ? s.values[i] / tot : 0;
        });
      });

    out.categories = categories;
    out.stack = stack;
    out.series = series.map(function (s, i) {
      var m = M[s.metric];
      return {
        name: s.name,
        values: s.values,
        metric: s.metric,
        as: m.as || type.key,
        axis: m.axis,
        format: stack === 'percent' ? { kind: 'percent' } : m.format,
        color: style.colors[i] || PALETTE[i % PALETTE.length]
      };
    });
    out.colors =
      type.key === 'pie' || type.key === 'donut'
        ? categories.map(function (_, i) {
            return style.colors[i] || PALETTE[i % PALETTE.length];
          })
        : null;
    out.xLabel = D.map(function (d) {
      return d.label;
    }).join(' \u00b7 ');
    out.yLabel = M.filter(function (m) {
      return m.axis === 'left';
    })
      .map(function (m) {
        return m.label;
      })
      .join(', ');
    out.rightLabel = M.filter(function (m) {
      return m.axis === 'right';
    })
      .map(function (m) {
        return m.label;
      })
      .join(', ');

    var first = out.series[0];

    if (first && first.format.kind === 'currency') out.currency = first.format.currency;

    return out;
  }

  // Values shown as a share of the total, a running total or a change from the previous category.
  function showAs(values, show, all) {
    if (show === 'percent') {
      var tot = all.reduce(function (t, v) {
        return t + (v || 0);
      }, 0);
      return values.map(function (v) {
        return v == null ? null : tot ? round(v / tot) : 0;
      });
    }

    if (show === 'running') {
      var run = 0;
      return values.map(function (v) {
        run += v || 0;
        return round(run);
      });
    }

    if (show === 'change' || show === 'percentChange')
      return values.map(function (v, i) {
        var p = i ? values[i - 1] : null;

        if (v == null || p == null) return null;

        return show === 'change' ? round(v - p) : p ? round((v - p) / Math.abs(p)) : null;
      });

    return values;
  }

  function table(out, D, M, series, keep, order, groups, B, ch, rows, newCell, addTo, valueOf, labelFor) {
    out.columns = D.map(function (d) {
      return { label: d.label, kind: 'dimension' };
    }).concat(
      M.map(function (m) {
        return { label: m.label, kind: 'metric', format: m.format };
      })
    );
    var shown = keep;

    if (shown.length > LIM.tableRows) {
      out.warnings.push(tr('Showing the first {n} rows. Use a filter or a row limit to narrow it.', { n: LIM.tableRows }));
      shown = shown.slice(0, LIM.tableRows);
    }

    out.table = shown.map(function (i, row) {
      var k = groups[order[i]].keys;
      return D.map(function (d, j) {
        return labelFor(d, k[j]);
      }).concat(
        M.map(function (_, mi) {
          return series[mi] ? series[mi].values[row] : null;
        })
      );
    });

    if (ch.style.totals !== false && M.length && D.length) {
      var all = newCell();
      rows.forEach(function (r) {
        addTo(all, r);
      });
      out.totals = M.map(function (m, i) {
        return m.show === 'percent' ? 1 : m.show === 'value' ? valueOf(all, i) : null;
      });
    }

    out.groups = keep.length;
    return out;
  }

  function points(out, D, M, series, keep, order, groups, bOrder, B, labelFor, valueOf) {
    var sets = bOrder.slice(0, LIM.series).map(function (b, si) {
      var pts = [];
      keep.forEach(function (i) {
        var grp = groups[order[i]],
          cell = grp.cells[b];

        if (!cell) return;

        var x = valueOf(cell, 0),
          y = valueOf(cell, 1),
          r = M[2] ? valueOf(cell, 2) : null;

        if (x == null || y == null) return;

        pts.push({ x: x, y: y, r: r, label: labelFor(D[0], grp.keys[0]) });
      });
      return {
        name: B ? labelFor(B, b) : M[1].label,
        color: out.style.colors[si] || PALETTE[si % PALETTE.length],
        points: pts
      };
    }).filter(function (s) {
      return s.points.length;
    });

    if (!sets.length) return { error: tr('No rows have both values.') };

    out.points = sets;
    out.xLabel = M[0].label;
    out.yLabel = M[1].label;
    out.sizeLabel = M[2] ? M[2].label : '';
    out.xFormat = M[0].format;
    out.yFormat = M[1].format;
    out.sizeFormat = M[2] ? M[2].format : null;
    out.xDate = M[0].format.kind === 'date';
    out.categories = [];
    out.series = [];
    return out;
  }

  function histogram(out, ctx, rows, d, ch) {
    var field = d.info.field;

    if (!isNumeric(field) && !isDate(field)) return { error: tr('A histogram needs a number field.') };

    var nums = [];
    rows.forEach(function (r) {
      var n = toNumber(field, ctx.get(r, d.info.ref));

      if (n != null) nums.push(n);
    });

    if (!nums.length) return { error: tr('No rows have a value in {label}.', { label: d.label }) };

    var lo = Math.min.apply(null, nums),
      hi = Math.max.apply(null, nums),
      k = Math.max(5, Math.min(20, Math.ceil(Math.log(nums.length) / Math.LN2 + 1)));

    if (ch.bins) k = Math.max(2, Math.min(50, parseInt(ch.bins, 10) || k));

    if (lo === hi) {
      k = 1;
      hi = lo + 1;
    }

    var w = (hi - lo) / k,
      counts = [];

    for (var i = 0; i < k; i++) counts.push(0);

    nums.forEach(function (n) {
      counts[Math.min(k - 1, Math.floor((n - lo) / w))]++;
    });
    var fmt = function (n) {
      return isDate(field) ? new Date(n).toISOString().slice(0, 10) : String(Math.round(n * 100) / 100);
    };
    out.categories = counts.map(function (c, j) {
      return tr('{from} to {to}', { from: fmt(lo + j * w), to: fmt(lo + (j + 1) * w) });
    });
    out.series = [
      { name: tr('Rows'), values: counts, as: 'histogram', axis: 'left', format: { kind: 'number' }, color: out.style.colors[0] || PALETTE[0] }
    ];
    out.xLabel = d.label;
    out.yLabel = tr('Rows');
    out.stack = '';
    return out;
  }

  // A first chart: rows counted by the first choice, Yes/No or date field (a line for a date).
  function newChart(def, name) {
    var u = CS.open(def, { rows: [] }, '').fields.filter(function (x) {
      return !x.calc && !x.system;
    });
    var pick =
      u.filter(function (x) {
        return x.field.type === 'choice';
      })[0] ||
      u.filter(function (x) {
        return x.field.type === 'yesno';
      })[0] ||
      u.filter(function (x) {
        return isDate(x.field);
      })[0] ||
      u[0];
    var c = {
      version: 1,
      name: name || tr('Chart'),
      type: pick && isDate(pick.field) ? 'line' : 'column',
      source: '',
      dimensions: [{ field: pick ? pick.ref : '_created', by: 'month' }],
      metrics: [{ aggregate: 'count' }],
      style: {}
    };
    return c;
  }

  return {
    TYPES: TYPES,
    AGG: AGG,
    SHOW: SHOW,
    BY: BY,
    LIM: LIM,
    PALETTE: PALETTE,
    typeOf: typeOf,
    normalize: normalize,
    aggregateLabel: aggregateLabel,
    formatValue: formatValue,
    compute: compute,
    newChart: newChart,
    bucket: bucket,
    labelOf: labelOf
  };
});
