// Draws a chart model (from shared/chart.js) as an SVG string, and exports it as SVG or PNG. No library: the drawing is plain SVG,
// so the exported file is the same picture. Colors are fixed so a pasted image stays readable. Tables and scorecards are
// drawn as simple pictures here too, for export.
(function () {
  const NH = window.NH;
  const PAL = NH.chart.PALETTE;
  const THEME = {
    light: { bg: '#ffffff', text: '#1c1a17', muted: '#5f5b53', grid: '#e6e3dc', axis: '#8f8a80', target: '#b04a1c' },
    dark: { bg: 'transparent', text: '#ecebe6', muted: '#b0aca3', grid: '#3a3833', axis: '#7a766d', target: '#e0a05a' }
  };
  const esc = (s) =>
    String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const cut = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '\u2026' : String(s));
  const r1 = (n) => Math.round(n * 10) / 10;
  const num = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
  function nice(min, max, n) {
    if (min === max) max = min + 1;

    const raw = (max - min) / n,
      mag = Math.pow(10, Math.floor(Math.log10(raw))),
      f = raw / mag,
      step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
    const lo = Math.floor(min / step) * step,
      hi = Math.ceil(max / step) * step,
      ticks = [];

    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(10));

    return { lo, hi, ticks };
  }
  const el = (tag, attrs, inner) =>
    '<' +
    tag +
    Object.keys(attrs)
      .filter((k) => attrs[k] != null)
      .map((k) => ' ' + k + '="' + (typeof attrs[k] === 'number' ? r1(attrs[k]) : esc(attrs[k])) + '"')
      .join('') +
    (inner == null ? '/>' : '>' + inner + '</' + tag + '>');

  function render(model, o = {}) {
    const th = THEME[o.dark ? 'dark' : 'light'],
      W = o.width || 720,
      type = model.type,
      st = model.style || {};
    const fmt = (v, f, compact) => NH.chart.formatValue(v, f, compact);
    const T0 = o.title ? 38 : 14;
    const txt = (x, y, s, a = {}) =>
      el(
        'text',
        {
          x,
          y,
          'font-size': a.size || 12,
          fill: a.fill || th.muted,
          'text-anchor': a.anchor,
          'font-weight': a.weight,
          transform: a.rot ? 'rotate(' + a.rot + ' ' + r1(x) + ' ' + r1(y) + ')' : null
        },
        esc(s)
      );
    const tip = (s) => '<title>' + esc(s) + '</title>';
    // legend: wraps onto rows under the plot
    const legendFor = (items, y0) => {
      let x = 16,
        y = y0,
        out = '';
      items.forEach((it) => {
        const w = it.name.length * 6.3 + 34;

        if (x + w > W - 8 && x > 16) {
          x = 16;
          y += 20;
        }

        out += el('rect', { x, y: y - 9, width: 11, height: 11, rx: 2, fill: it.color }) + txt(x + 16, y, cut(it.name, 28), { fill: th.text });
        x += w;
      });
      return { svg: out, height: y - y0 + 22 };
    };
    let H = o.height || num(st.height) || (type === 'pie' || type === 'donut' ? 340 : 360),
      body = '';

    if (type === 'table') ({ H, body } = tablePicture(model, W, T0, th, txt, fmt));
    else if (type === 'scorecard') ({ H, body } = scorecardPicture(model, W, T0, th, txt, fmt));
    else if (type === 'pie' || type === 'donut') {
      const s = model.series[0],
        colors = model.colors || model.categories.map((_, i) => PAL[i % PAL.length]),
        vals = s.values.map((v) => Math.max(0, v || 0)),
        tot = vals.reduce((a, b) => a + b, 0) || 1;
      const R = Math.min(H - T0 - 20, W * 0.42) / 2,
        cx = 16 + R + 10,
        cy = T0 + (H - T0) / 2,
        inner = type === 'donut' ? R * 0.58 : 0;
      const p = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
      let a0 = -Math.PI / 2;
      vals.forEach((v, i) => {
        const a1 = a0 + (v / tot) * Math.PI * 2,
          big = a1 - a0 > Math.PI ? 1 : 0;

        if (v > 0) {
          let d;

          if (v / tot > 0.9999) {
            const ring = (r, sweep) =>
              'M' + (cx - r) + ' ' + cy + 'a' + r + ' ' + r + ' 0 1 ' + sweep + ' ' + 2 * r + ' 0a' + r + ' ' + r + ' 0 1 ' + sweep + ' ' + -2 * r + ' 0';
            d = ring(R, 0) + (inner ? ring(inner, 1) : '') + 'z';
          } else {
            const [x0, y0] = p(R, a0),
              [x1, y1] = p(R, a1),
              [x2, y2] = p(inner, a1),
              [x3, y3] = p(inner, a0);
            d =
              'M' + r1(x0) + ' ' + r1(y0) + 'A' + R + ' ' + R + ' 0 ' + big + ' 1 ' + r1(x1) + ' ' + r1(y1) +
              (inner
                ? 'L' + r1(x2) + ' ' + r1(y2) + 'A' + inner + ' ' + inner + ' 0 ' + big + ' 0 ' + r1(x3) + ' ' + r1(y3) + 'z'
                : 'L' + cx + ' ' + cy + 'z');
          }

          body += el(
            'path',
            { d, fill: colors[i], 'fill-rule': 'evenodd', stroke: o.dark ? '#1c1a17' : '#fff', 'stroke-width': 1.5 },
            tip(model.categories[i] + ': ' + fmt(v, s.format) + ' (' + Math.round((v / tot) * 100) + '%)')
          );

          if (v / tot >= 0.06) {
            const [lx, ly] = p((R + inner) / 2 + (inner ? 0 : R * 0.15), (a0 + a1) / 2);
            body += txt(lx, ly + 4, Math.round((v / tot) * 100) + '%', { anchor: 'middle', fill: '#fff', weight: 600 });
          }
        }

        a0 = a1;
      });

      if (inner)
        body +=
          txt(cx, cy - 2, fmt(tot, s.format, true), { anchor: 'middle', size: 18, fill: th.text, weight: 600 }) +
          txt(cx, cy + 16, cut(model.yLabel, 24), { anchor: 'middle', size: 11 });

      const lx = cx + R + 36;
      model.categories.forEach((c, i) => {
        const y = T0 + 14 + i * 22;
        body +=
          el('rect', { x: lx, y: y - 10, width: 12, height: 12, rx: 2, fill: colors[i] }) +
          txt(lx + 18, y, cut(c, 26) + '  ' + fmt(vals[i], s.format, true) + ' (' + Math.round((vals[i] / tot) * 100) + '%)', {
            fill: th.text
          });
      });
      H = Math.max(H, T0 + 24 + model.categories.length * 22);
    } else body = plot();

    // Bars, lines, areas, histogram, scatter and bubble.
    function plot() {
      let out = '';
      const xy = type === 'scatter' || type === 'bubble',
        horiz = type === 'bar',
        cats = model.categories,
        n = cats.length,
        S = model.series,
        stack = !!model.stack;
      const isLine = (s) => s.as === 'line' || s.as === 'area';
      const bars = S.filter((s) => !isLine(s)),
        right = S.filter((s) => s.axis === 'right'),
        left = S.filter((s) => s.axis !== 'right');
      const leftF = model.stack === 'percent' ? { kind: 'percent' } : (left[0] || S[0] || {}).format;
      const rightF = (right[0] || {}).format;
      const range = (list, stacked) => {
        let lo = 0,
          hi = 0;

        for (let i = 0; i < n; i++) {
          let pos = 0,
            neg = 0;
          list.forEach((s) => {
            const v = s.values[i] || 0;

            if (stacked) {
              if (v >= 0) pos += v;
              else neg += v;
            } else {
              hi = Math.max(hi, v);
              lo = Math.min(lo, v);
            }
          });

          if (stacked) {
            hi = Math.max(hi, pos);
            lo = Math.min(lo, neg);
          }
        }

        return [lo, hi];
      };
      let sc, sc2, xs;

      if (xy) {
        const all = model.points.flatMap((s) => s.points);
        sc = nice(Math.min(0, ...all.map((p) => p.y)), Math.max(...all.map((p) => p.y)), 5);
        xs = nice(Math.min(...all.map((p) => p.x)), Math.max(...all.map((p) => p.x)), 6);
      } else {
        let [lo, hi] = range(left, stack);

        if (num(st.yMin) != null) lo = num(st.yMin);

        if (num(st.yMax) != null) hi = num(st.yMax);

        if (num(st.target) != null) hi = Math.max(hi, num(st.target));

        if (model.stack === 'percent') [lo, hi] = [0, 1];

        sc = nice(lo, hi, 5);

        if (right.length) sc2 = nice(...range(right, false), 5);
      }

      const items = (xy ? model.points : S).map((s) => ({ name: s.name, color: s.color })),
        showLegend = st.legend === 'none' ? false : st.legend && st.legend !== 'auto' ? true : items.length > 1;
      const tickW = Math.max(...sc.ticks.map((t) => fmt(t, xy ? model.yFormat : leftF, true).length)) * 7 + 16,
        longest = xy ? 0 : Math.max(...cats.map((c) => Math.min(18, String(c).length)));
      const rotate = !xy && !horiz && (n > 8 || longest > 9);
      const ml = horiz ? Math.min(180, longest * 6.6 + 18) : Math.max(46, tickW),
        mr = sc2 ? Math.max(46, Math.max(...sc2.ticks.map((t) => fmt(t, rightF, true).length)) * 7 + 16) : 18;
      const lg = showLegend ? legendFor(items, 0).height : 0;
      const mb = (horiz ? 30 : rotate ? 74 : 36) + lg + 18,
        mt = T0 + (sc2 && horiz ? 20 : 0),
        pw = W - ml - mr,
        ph = H - mt - mb;
      const vpos = (v, s = sc) =>
        horiz ? ml + ((v - s.lo) / (s.hi - s.lo)) * pw : mt + ph - ((v - s.lo) / (s.hi - s.lo)) * ph;
      const xpos = (v) => ml + ((v - xs.lo) / (xs.hi - xs.lo)) * pw;
      sc.ticks.forEach((t) => {
        const label = fmt(t, xy ? model.yFormat : leftF, true);
        out += horiz
          ? el('line', { x1: vpos(t), x2: vpos(t), y1: mt, y2: mt + ph, stroke: th.grid }) + txt(vpos(t), mt + ph + 16, label, { anchor: 'middle' })
          : el('line', { x1: ml, x2: ml + pw, y1: vpos(t), y2: vpos(t), stroke: th.grid }) + txt(ml - 8, vpos(t) + 4, label, { anchor: 'end' });
      });

      if (sc2)
        sc2.ticks.forEach((t) => {
          const label = fmt(t, rightF, true);
          out += horiz
            ? txt(vpos(t, sc2), mt - 6, label, { anchor: 'middle' })
            : txt(ml + pw + 8, vpos(t, sc2) + 4, label, {});
        });

      if (xy) {
        const big = Math.max(1, ...model.points.flatMap((s) => s.points.map((p) => Math.abs(p.r || 0))));
        xs.ticks.forEach((t) => {
          out += el('line', { x1: xpos(t), x2: xpos(t), y1: mt, y2: mt + ph, stroke: th.grid }) + txt(xpos(t), mt + ph + 16, fmt(t, model.xFormat, true), { anchor: 'middle' });
        });
        model.points.forEach((s) =>
          s.points.forEach((p) => {
            const r = type === 'bubble' ? 4 + 20 * Math.sqrt(Math.abs(p.r || 0) / big) : 4.5;
            out += el(
              'circle',
              { cx: xpos(p.x), cy: vpos(p.y), r, fill: s.color, 'fill-opacity': type === 'bubble' ? 0.55 : 0.75 },
              tip(p.label + ': ' + fmt(p.x, model.xFormat) + ', ' + fmt(p.y, model.yFormat) + (type === 'bubble' ? ', ' + fmt(p.r, model.sizeFormat) : ''))
            );
          })
        );
      } else {
        const band = (horiz ? ph : pw) / n;
        cats.forEach((c, i) => {
          const pos = (horiz ? mt : ml) + band * (i + 0.5),
            lab = cut(c, 18);

          if (horiz) out += txt(ml - 8, pos + 4, lab, { anchor: 'end' });
          else if (rotate) out += txt(pos, mt + ph + 14, lab, { anchor: 'end', rot: -35 });
          else out += txt(pos, mt + ph + 16, lab, { anchor: 'middle' });
        });
        const scaleOf = (s) => (s.axis === 'right' && sc2 ? sc2 : sc);

        if (bars.length) {
          const gap = type === 'histogram' ? 0.03 : 0.3,
            gw = band * (1 - gap),
            stackBars = stack && bars.every((s) => s.axis !== 'right'),
            bw = stackBars ? gw : gw / bars.length;
          cats.forEach((c, i) => {
            let pp = 0,
              nn = 0;
            bars.forEach((s, si) => {
              const v = s.values[i];

              if (v == null) return;

              let a = 0,
                b = v;
              const off = band * i + (band - gw) / 2 + (stackBars ? 0 : bw * si);

              if (stackBars) {
                if (v >= 0) {
                  a = pp;
                  pp += v;
                  b = pp;
                } else {
                  a = nn;
                  nn += v;
                  b = nn;
                }
              }

              const p1 = vpos(a, scaleOf(s)),
                p2 = vpos(b, scaleOf(s)),
                t = tip(c + (S.length > 1 ? ' \u00b7 ' + s.name : '') + ': ' + fmt(v, s.format));
              out += horiz
                ? el('rect', { x: Math.min(p1, p2), y: mt + off, width: Math.abs(p2 - p1), height: bw, fill: s.color }, t)
                : el('rect', { x: ml + off, y: Math.min(p1, p2), width: bw, height: Math.abs(p2 - p1), fill: s.color }, t);

              if (st.labels && !stackBars)
                out += horiz
                  ? txt(Math.max(p1, p2) + 4, mt + off + bw / 2 + 4, fmt(v, s.format, true), { fill: th.text, size: 11 })
                  : txt(ml + off + bw / 2, Math.min(p1, p2) - 4, fmt(v, s.format, true), { anchor: 'middle', fill: th.text, size: 11 });
            });
          });
        }

        const lines = S.filter(isLine),
          cum = [];
        lines.forEach((s, si) => {
          const area = s.as === 'area',
            stacked = area && stack,
            sScale = scaleOf(s),
            top = [],
            bot = [];
          cum[si] = [];
          cats.forEach((c, i) => {
            const v = s.values[i],
              below = stacked && si ? cum[si - 1][i] : 0;
            cum[si][i] = v == null ? below : below + v;
            top.push(v == null ? null : [ml + band * (i + 0.5), vpos(cum[si][i], sScale)]);
            bot.push([ml + band * (i + 0.5), vpos(below, sScale)]);
          });
          const segs = [];
          let seg = [];
          top.forEach((p, i) => {
            if (p) seg.push({ p, i });
            else if (seg.length) {
              segs.push(seg);
              seg = [];
            }
          });

          if (seg.length) segs.push(seg);

          segs.forEach((sg) => {
            const line = sg.map((q, k) => (k ? 'L' : 'M') + r1(q.p[0]) + ' ' + r1(q.p[1])).join('');

            if (area)
              out += el('path', {
                d: line + sg.slice().reverse().map((q) => 'L' + r1(q.p[0]) + ' ' + r1(stacked ? bot[q.i][1] : vpos(0, sScale))).join('') + 'z',
                fill: s.color,
                'fill-opacity': 0.28
              });

            out += el('path', { d: line, fill: 'none', stroke: s.color, 'stroke-width': 2.2, 'stroke-linejoin': 'round' });
            sg.forEach((q) => {
              out += el('circle', { cx: q.p[0], cy: q.p[1], r: 3.4, fill: s.color }, tip(cats[q.i] + (S.length > 1 ? ' \u00b7 ' + s.name : '') + ': ' + fmt(s.values[q.i], s.format)));

              if (st.labels) out += txt(q.p[0], q.p[1] - 8, fmt(s.values[q.i], s.format, true), { anchor: 'middle', fill: th.text, size: 11 });
            });
          });
        });

        out += horiz
          ? el('line', { x1: vpos(0), x2: vpos(0), y1: mt, y2: mt + ph, stroke: th.axis })
          : el('line', { x1: ml, x2: ml + pw, y1: vpos(0), y2: vpos(0), stroke: th.axis });
        const target = num(st.target);

        if (target != null) {
          const p = vpos(target),
            label = (st.targetLabel ? st.targetLabel + ' ' : '') + fmt(target, leftF, true);
          out += horiz
            ? el('line', { x1: p, x2: p, y1: mt, y2: mt + ph, stroke: th.target, 'stroke-dasharray': '6 4', 'stroke-width': 1.5 }) + txt(p - 4, mt + 12, label, { anchor: 'end', fill: th.target, size: 11 })
            : el('line', { x1: ml, x2: ml + pw, y1: p, y2: p, stroke: th.target, 'stroke-dasharray': '6 4', 'stroke-width': 1.5 }) + txt(ml + pw - 4, p - 5, label, { anchor: 'end', fill: th.target, size: 11 });
        }
      }

      const xTitle = xy ? model.xLabel : horiz ? model.yLabel : model.xLabel;

      if (xTitle) out += txt(ml + pw / 2, H - lg - 6 - (showLegend ? 4 : 0), xTitle, { anchor: 'middle', size: 12, fill: th.muted });

      if (showLegend) out += legendFor(items, H - lg + 14).svg;

      return out;
    }

    const title = o.title ? txt(W / 2, 24, o.title, { anchor: 'middle', size: 16, fill: th.text, weight: 700 }) : '';
    const desc =
      (o.title || NH.tr('Chart')) +
      '. ' +
      (model.points
        ? NH.tr('{n} groups of points', { n: model.points.length })
        : model.tiles
          ? NH.tr('{n} numbers', { n: model.tiles.length })
          : model.table
            ? NH.tr('{n} rows', { n: model.table.length })
            : NH.tr('{categories} categories, {series} series', { categories: model.categories.length, series: model.series.length })) +
      '.';
    const size = o.fixed ? ' width="' + W + '" height="' + H + '"' : '';
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      W +
      ' ' +
      H +
      '"' +
      size +
      ' font-family="system-ui, -apple-system, Segoe UI, sans-serif" role="img" aria-labelledby="cht cdsc" style="max-width:100%;height:auto;display:block"><title id="cht">' +
      esc(o.title || NH.tr('Chart')) +
      '</title><desc id="cdsc">' +
      esc(desc) +
      '</desc>' +
      (th.bg !== 'transparent' ? '<rect width="' + W + '" height="' + H + '" fill="' + th.bg + '"/>' : '') +
      title +
      body +
      '</svg>'
    );
  }

  // A table as a picture: header, rows (up to 40) and totals.
  function tablePicture(model, W, T0, th, txt, fmt) {
    const cols = model.columns,
      rows = model.table.slice(0, 40),
      RH = 24,
      cw = (W - 32) / Math.max(1, cols.length);
    let y = T0 + 18,
      body = '';
    const row = (cells, bold, fill) => {
      cells.forEach((v, i) => {
        const metric = cols[i].kind === 'metric',
          x = 16 + cw * i + (metric ? cw - 8 : 8),
          s = metric && typeof v === 'number' ? fmt(v, cols[i].format) : String(v == null ? '' : v);
        body += txt(x, y, cut(s, Math.max(6, Math.floor(cw / 7))), { anchor: metric ? 'end' : null, fill: fill || th.text, weight: bold ? 600 : null });
      });
      body += el('line', { x1: 16, x2: W - 16, y1: y + 8, y2: y + 8, stroke: th.grid });
      y += RH;
    };
    row(cols.map((c) => c.label), true, th.muted);
    rows.forEach((r) => row(r));

    if (model.table.length > rows.length) {
      body += txt(16, y, NH.tr('{n} more rows', { n: model.table.length - rows.length }), {});
      y += RH;
    }

    if (model.totals) row(cols.map((c, i) => (i === 0 ? NH.tr('Total') : c.kind === 'metric' ? model.totals[i - (cols.length - model.totals.length)] : '')), true);

    return { H: y + 8, body };
  }
  // Scorecards as a picture: one tile per metric, side by side.
  function scorecardPicture(model, W, T0, th, txt, fmt) {
    const n = model.tiles.length,
      tw = (W - 32 - (n - 1) * 12) / n;
    let body = '';
    model.tiles.forEach((t, i) => {
      const x = 16 + i * (tw + 12);
      body +=
        el('rect', { x, y: T0 + 8, width: tw, height: 110, rx: 8, fill: 'none', stroke: th.grid }) +
        txt(x + 14, T0 + 34, cut(t.label, Math.floor(tw / 7)), {}) +
        txt(x + 14, T0 + 84, fmt(t.value, t.format, false), { size: 30, fill: th.text, weight: 600 });
    });
    return { H: T0 + 130, body };
  }

  function save(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.style.display = 'none';
    document.body.append(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(a.href);
    }, 1000);
  }
  // The same drawing, always on a white background, for pasting into documents.
  function exportAs(model, o, fmt, scale, name) {
    const svg = render(model, Object.assign({}, o, { dark: false, fixed: true })),
      safe =
        String(name || 'chart')
          .replace(/[\\/:*?"<>|]+/g, ' ')
          .trim() || 'chart';

    if (fmt === 'svg') {
      save(safe + '.svg', new Blob([svg], { type: 'image/svg+xml' }));
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const img = new Image(),
        m = /viewBox="0 0 (\d+) (\d+)"/.exec(svg),
        w = +m[1],
        hgt = +m[2];
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = w * scale;
        c.height = hgt * scale;
        const g = c.getContext('2d');
        g.scale(scale, scale);
        g.drawImage(img, 0, 0, w, hgt);
        c.toBlob((b) => {
          if (!b) return reject(new Error(NH.tr('The image could not be made')));

          save(safe + (scale > 1 ? '@' + scale + 'x' : '') + '.png', b);
          resolve();
        }, 'image/png');
      };
      img.onerror = () => reject(new Error(NH.tr('The image could not be made')));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
  NH.chartSvg = { render, exportAs, PAL, isDark: () => document.documentElement.classList.contains('dark') };
})();
