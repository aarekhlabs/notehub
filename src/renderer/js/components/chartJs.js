// Charts drawn with the bundled Chart.js library (MIT), from a model made by shared/chart.js.
// Handles bars, lines and areas (mixed in a combo, on a left and a right axis), pies, scatter, bubble and histogram.
// Tables and scorecards are not drawn here (see chartView.js).
(function () {
  const NH = window.NH;
  let loading = null;
  const addScript = (src) =>
    new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => {
        s.remove();
        reject(new Error(NH.tr('Could not load {src}', { src: src })));
      };
      document.head.append(s);
    });
  function load() {
    if (window.Chart) return Promise.resolve(true);

    if (!loading)
      loading = addScript('vendor/chart.umd.js')
        .then(() => !!window.Chart)
        .catch(() => false)
        .then((ok) => {
          if (!ok) loading = null;

          return ok;
        });

    return loading;
  }
  const alpha = (hex, a) =>
    hex +
    Math.round(a * 255)
      .toString(16)
      .padStart(2, '0');
  const num = (v) => (v === '' || v == null || isNaN(Number(v)) ? undefined : Number(v));

  function config(model, o) {
    const CH = NH.chart,
      type = model.type,
      st = model.style || {},
      dark = !!o.dark,
      text = dark ? '#ecebe6' : '#1c1a17',
      muted = dark ? '#b0aca3' : '#5f5b53',
      grid = dark ? '#3a3833' : '#e6e3dc';
    const fmt = (v, f, compact) => CH.formatValue(v, f, compact);
    const pie = type === 'pie' || type === 'donut',
      horiz = type === 'bar',
      xy = type === 'scatter' || type === 'bubble',
      sets = xy ? model.points : model.series,
      many = sets.length > 1;
    const stacked = !!model.stack;
    const leftFormat = (model.series.find((s) => s.axis !== 'right') || model.series[0] || {}).format;
    const rightFormat = (model.series.find((s) => s.axis === 'right') || {}).format;
    const hasRight = !xy && !pie && model.series.some((s) => s.axis === 'right');
    const legend = st.legend || 'auto';
    const showValues = !!st.labels;
    const valueLabels = {
      id: 'valueLabels',
      afterDatasetsDraw(chart) {
        if (!showValues || xy) return;

        const ctx = chart.ctx;
        ctx.save();
        ctx.font = '11px system-ui, sans-serif';
        chart.data.datasets.forEach((ds, i) => {
          if (!chart.isDatasetVisible(i)) return;

          const meta = chart.getDatasetMeta(i);
          meta.data.forEach((el, j) => {
            const v = ds.data[j];

            if (v == null) return;

            if (pie) {
              const total = ds.data.reduce((a, b) => a + (b || 0), 0) || 1;

              if (v / total < 0.05) return;

              const p = el.tooltipPosition();
              ctx.fillStyle = '#fff';
              ctx.textAlign = 'center';
              ctx.fillText(Math.round((v / total) * 100) + '%', p.x, p.y + 4);
              return;
            }

            const s = fmt(v, ds._format, true);
            ctx.fillStyle = text;

            if (horiz) {
              ctx.textAlign = 'left';
              ctx.fillText(s, el.x + 4, el.y + 4);
            } else {
              ctx.textAlign = 'center';
              ctx.fillText(s, el.x, el.y - 6);
            }
          });
        });
        ctx.restore();
      }
    };
    // A dashed line at a target value on the left axis, with its name.
    const target = num(st.target);
    const targetLine = {
      id: 'targetLine',
      afterDatasetsDraw(chart) {
        if (target === undefined || pie || xy) return;

        const scale = chart.scales[horiz ? 'x' : 'y'],
          area = chart.chartArea,
          ctx = chart.ctx;

        if (!scale) return;

        const p = scale.getPixelForValue(target);
        ctx.save();
        ctx.strokeStyle = dark ? '#e0a05a' : '#b04a1c';
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();

        if (horiz) {
          ctx.moveTo(p, area.top);
          ctx.lineTo(p, area.bottom);
        } else {
          ctx.moveTo(area.left, p);
          ctx.lineTo(area.right, p);
        }

        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = ctx.strokeStyle;
        ctx.font = '11px system-ui, sans-serif';
        ctx.textAlign = 'right';
        const label = (st.targetLabel ? st.targetLabel + ' ' : '') + fmt(target, leftFormat, true);

        if (horiz) ctx.fillText(label, p - 4, area.top + 12);
        else ctx.fillText(label, area.right - 4, p - 5);

        ctx.restore();
      }
    };
    const options = {
      responsive: true,
      maintainAspectRatio: false,
      animation: o.animate === false ? false : { duration: 250 },
      devicePixelRatio: o.dpr || undefined,
      indexAxis: horiz ? 'y' : 'x',
      plugins: {
        title: { display: !!o.title, text: o.title || '', color: text, font: { size: 16, weight: 'bold' } },
        legend: {
          display: legend === 'none' ? false : legend === 'auto' ? pie || many : true,
          position: legend === 'auto' ? (pie ? 'right' : 'bottom') : legend,
          labels: { color: text, boxWidth: 12, sort: (a, b) => a.datasetIndex - b.datasetIndex }
        },
        tooltip: { callbacks: {} }
      }
    };
    const tips = options.plugins.tooltip.callbacks;
    let data,
      chartType;

    if (pie) {
      chartType = type === 'donut' ? 'doughnut' : 'pie';
      options.cutout = type === 'donut' ? '58%' : 0;
      const s = model.series[0];
      data = {
        labels: model.categories,
        datasets: [
          {
            label: s.name,
            data: s.values,
            _format: s.format,
            backgroundColor: model.colors || model.categories.map((_, i) => CH.PALETTE[i % CH.PALETTE.length]),
            borderColor: dark ? '#1c1a17' : '#fff',
            borderWidth: 1.5
          }
        ]
      };
      tips.label = (c) => {
        const t = c.dataset.data.reduce((a, b) => a + (b || 0), 0) || 1;
        return c.label + ': ' + fmt(c.parsed, s.format) + ' (' + Math.round((c.parsed / t) * 100) + '%)';
      };
    } else if (xy) {
      chartType = type;
      const sizes = model.points.flatMap((s) => s.points.map((p) => Math.abs(p.r || 0)));
      const biggest = Math.max(1, ...sizes);
      data = {
        datasets: model.points.map((s) => ({
          label: s.name,
          data: s.points.map((p) => ({ x: p.x, y: p.y, r: type === 'bubble' ? 4 + 20 * Math.sqrt(Math.abs(p.r || 0) / biggest) : undefined, _label: p.label, _size: p.r })),
          backgroundColor: alpha(s.color, type === 'bubble' ? 0.55 : 0.75),
          borderColor: s.color,
          pointRadius: 4.5
        }))
      };
      tips.label = (c) => {
        const raw = c.raw;
        return (
          (raw._label ? raw._label + ' \u00b7 ' : '') +
          model.xLabel +
          ': ' +
          fmt(c.parsed.x, model.xFormat) +
          ', ' +
          model.yLabel +
          ': ' +
          fmt(c.parsed.y, model.yFormat) +
          (type === 'bubble' ? ', ' + model.sizeLabel + ': ' + fmt(raw._size, model.sizeFormat) : '')
        );
      };
      options.scales = {
        x: {
          type: 'linear',
          ticks: { color: muted, callback: (v) => fmt(v, model.xFormat, true) },
          grid: { color: grid },
          title: { display: true, text: model.xLabel, color: muted }
        },
        y: {
          beginAtZero: num(st.yMin) === undefined,
          min: num(st.yMin),
          max: num(st.yMax),
          ticks: { color: muted, callback: (v) => fmt(v, model.yFormat, true) },
          grid: { color: grid },
          title: { display: true, text: model.yLabel, color: muted }
        }
      };
    } else {
      const lineType = type === 'line' || type === 'area';
      chartType = lineType ? 'line' : 'bar';
      data = {
        labels: model.categories,
        datasets: model.series.map((s) => {
          const c = s.color,
            asLine = s.as === 'line' || s.as === 'area' || (lineType && s.as !== 'bar'),
            area = s.as === 'area' || type === 'area';
          const d = {
            label: s.name,
            data: s.values,
            _format: s.format,
            backgroundColor: asLine ? alpha(c, area ? 0.28 : 1) : c,
            borderColor: c
          };

          if (hasRight && s.axis === 'right') d[horiz ? 'xAxisID' : 'yAxisID'] = horiz ? 'x1' : 'y1';

          if (type === 'combo') {
            d.type = asLine ? 'line' : 'bar';
            d.order = asLine ? 0 : 1;
          }

          if (stacked) d.stack = asLine && type === 'combo' ? 'lines' : 'all';

          if (asLine)
            Object.assign(d, {
              tension: st.smooth === false ? 0 : 0.25,
              pointRadius: 3.4,
              borderWidth: 2.2,
              spanGaps: false,
              fill: area ? 'origin' : false
            });

          if (type === 'histogram')
            Object.assign(d, {
              barPercentage: 1,
              categoryPercentage: 1,
              borderWidth: 1,
              borderColor: dark ? '#1c1a17' : '#fff'
            });

          return d;
        })
      };

      if (stacked && type === 'area') data.datasets.forEach((d, i) => (d.fill = i ? '-1' : 'origin'));

      tips.label = (c) => (c.dataset.label ? c.dataset.label + ': ' : '') + fmt(horiz ? c.parsed.x : c.parsed.y, c.dataset._format);
      const cat = {
        stacked,
        ticks: { color: muted, autoSkip: true, maxRotation: 50 },
        grid: { display: false },
        title: { display: o.axisTitles !== false && !!model.xLabel, text: model.xLabel, color: muted }
      };
      const valueAxis = (label, format, right) => ({
        stacked: stacked && !right,
        beginAtZero: right || num(st.yMin) === undefined,
        min: right ? undefined : model.stack === 'percent' ? 0 : num(st.yMin),
        max: right ? undefined : model.stack === 'percent' ? 1 : num(st.yMax),
        position: right ? (horiz ? 'top' : 'right') : undefined,
        ticks: { color: muted, callback: (v) => fmt(v, format, true) },
        grid: right ? { drawOnChartArea: false } : { color: grid },
        title: { display: o.axisTitles !== false && !!label, text: label, color: muted }
      });
      const left = valueAxis(model.yLabel, model.stack === 'percent' ? { kind: 'percent' } : leftFormat, false);
      options.scales = horiz ? { x: left, y: cat } : { x: cat, y: left };

      if (hasRight) options.scales[horiz ? 'x1' : 'y1'] = valueAxis(model.rightLabel, rightFormat, true);
    }

    return { type: chartType, data, options, plugins: [valueLabels, targetLine] };
  }
  const summary = (model, o) =>
    (o.title || NH.tr('Chart')) +
    '. ' +
    (model.points
      ? NH.tr('{n} groups of points', { n: model.points.length })
      : NH.tr('{categories} categories, {series} series', { categories: model.categories.length, series: model.series.length })) +
    '. ' +
    model.yLabel +
    '.';

  function destroy(host) {
    if (host._chart) {
      try {
        host._chart.destroy();
      } catch (e) {
        /* already gone */
      }

      host._chart = null;
    }
  }
  // Draws into host. Resolves false when Chart.js is not available so the caller can use the plain SVG drawing instead.
  async function draw(host, model, o = {}) {
    if (!(await load())) return false;

    destroy(host);
    const canvas = document.createElement('canvas'),
      wrap = document.createElement('div');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', summary(model, o));
    canvas.textContent = summary(model, o);
    wrap.className = 'chart-canvas';
    wrap.style.height = (o.height || 360) + 'px';
    wrap.append(canvas);
    host.replaceChildren(wrap);
    host._chart = new window.Chart(canvas, config(model, o));
    return true;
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
  // PNG on a white background, 960 x 540 at 1x, 2x or 3x.
  async function png(model, o, scale, name) {
    if (!(await load())) throw new Error(NH.tr('Chart.js is not available'));

    const holder = document.createElement('div'),
      canvas = document.createElement('canvas');
    holder.className = 'chart-offscreen';
    canvas.width = 960;
    canvas.height = 540;
    holder.append(canvas);
    document.body.append(holder);
    const cfg = config(model, Object.assign({}, o, { dark: false, animate: false, dpr: scale }));
    cfg.options.responsive = false;
    cfg.options.maintainAspectRatio = false;
    cfg.plugins.push({
      id: 'bg',
      beforeDraw(c) {
        const x = c.ctx;
        x.save();
        x.globalCompositeOperation = 'destination-over';
        x.fillStyle = '#ffffff';
        x.fillRect(0, 0, c.width, c.height);
        x.restore();
      }
    });
    const ch = new window.Chart(canvas, cfg);

    try {
      await new Promise((r) => requestAnimationFrame(r));
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));

      if (!blob) throw new Error(NH.tr('The image could not be made'));

      save(
        (String(name || 'chart')
          .replace(/[\\/:*?"<>|]+/g, ' ')
          .trim() || 'chart') +
          (scale > 1 ? '@' + scale + 'x' : '') +
          '.png',
        blob
      );
    } finally {
      ch.destroy();
      holder.remove();
    }
  }
  NH.chartJs = { load, draw, destroy, png };
})();
