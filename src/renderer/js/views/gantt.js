// Gantt: pick a list or folder; its lists become phases and its tasks become bars (start date to due date). Simple on purpose.
// Drag a bar to change its dates. Click a phase to fold it, a task to open it. Repeating tasks are not shown.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api,
    G = NH.ganttLib;
  let loading = null;
  const loadLib = () => {
    if (window.Gantt) return Promise.resolve();

    if (!loading)
      loading = new Promise((res, rej) => {
        const l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = 'vendor/gantt/frappe-gantt.css';
        document.head.append(l);
        const s = document.createElement('script');
        s.src = 'vendor/gantt/frappe-gantt.umd.js';
        s.onload = res;
        s.onerror = () => {
          loading = null;
          rej(new Error(NH.tr('Could not load the chart library')));
        };
        document.head.append(s);
      });

    return loading;
  };
  // The chart hands back dates at midnight; an end at midnight is the start of the next day, so it is the day before.
  const dayOf = (d) => {
    const x = new Date(d);

    if (!x.getHours() && !x.getMinutes() && !x.getSeconds() && !x.getMilliseconds()) x.setMilliseconds(-1);

    return U.dayKey(x);
  };

  NH.views.gantt = function () {
    const S = () => NH.store.state.settings;
    const el = h('div', { class: 'page gantt-page' }),
      bar = h('div', { class: 'row wrap', style: { gap: '10px 14px', margin: '10px 0' } }),
      note = h('div', { class: 'm sm' }),
      holder = h('div', { class: 'gantt-holder' }),
      below = h('div', { style: { marginTop: '14px', display: 'grid', gap: '10px' } });
    const panel = NH.SidePanel({ onChanged: () => draw(), onSelect: () => mark() });
    el.append(
      h('div', { class: 'eyebrow' }, NH.tr('Plan')),
      h('h1', { style: { margin: 0 } }, NH.tr('Gantt')),
      bar,
      note,
      h('div', { class: 'split-body' }, panel.el, h('div', { class: 'split-main' }, holder, below))
    );
    let rows = [],
      seq = 0,
      inst = null;
    // While a bar is dragged, the selection glow and fading are switched off so the drag follows the mouse smoothly.
    const dragOn = (e) => {
      const c = holder.querySelector('.gantt-container');

      if (c && e.target.closest && e.target.closest('.bar-wrapper,.handle')) c.classList.add('dragging');
    };
    const dragOff = () => {
      if (!holder.isConnected) {
        document.removeEventListener('mouseup', dragOff, true);
        return;
      }

      const c = holder.querySelector('.gantt-container');

      if (c) c.classList.remove('dragging');
    };
    holder.addEventListener('mousedown', dragOn, true);
    document.addEventListener('mouseup', dragOff, true);
    // The bar of the task shown in the panel is outlined.
    const mark = () => {
      holder.querySelectorAll('.bar-wrapper.sel').forEach((b) => b.classList.remove('sel'));
      const s = panel.sel,
        r =
          s && s.kind === 'item'
            ? rows.find((x) => x.itemId === s.id)
            : s
              ? rows.find((x) => x.groupId === s.id)
              : null;
      const b = r && holder.querySelector('.bar-wrapper[data-id="' + String(r.id).replace(/"/g, '') + '"]');

      if (b) b.classList.add('sel');

      const cn = holder.querySelector('.gantt-container');

      if (cn) cn.classList.toggle('has-sel', !!b);

      milestones();
    };
    // Task milestones are diamonds on the top edge of their bar, placed by day; point at one for its name and date. They are redrawn
    // with the bars (after a draw or a drag) and hidden while a bar is dragged.
    const SVG = 'http://www.w3.org/2000/svg',
      dayNo = (d) => Math.round(Date.parse(String(d).slice(0, 10) + 'T00:00:00Z') / 864e5);
    function milestones() {
      holder.querySelectorAll('.ms-diamond').forEach((n) => n.remove());

      for (const r of rows) {
        if (!r.milestones || !r.milestones.length) continue;

        const wrap = holder.querySelector('.bar-wrapper[data-id="' + String(r.id).replace(/"/g, '') + '"]'),
          bar = wrap && wrap.querySelector('.bar');

        if (!bar) continue;

        const x = +bar.getAttribute('x'),
          y = +bar.getAttribute('y'),
          w = +bar.getAttribute('width'),
          bh = +bar.getAttribute('height'),
          first = dayNo(r.start),
          days = dayNo(r.end) - first + 1;
        r.milestones.forEach((m) => {
          const d = dayNo(m.date) - first;

          if (d < 0 || d >= days) return; // outside the bar: the task page flags it

          // On the bar's top edge (the row gap above always has room) and under its name, so the name stays readable.
          const cx = x + (w * (d + 0.5)) / days,
            cy = y,
            s = 5.5;
          const p = document.createElementNS(SVG, 'polygon');
          p.setAttribute('class', 'ms-diamond');
          p.setAttribute('points', [cx, cy - s, cx + s, cy, cx, cy + s, cx - s, cy].join(' '));
          p.dataset.date = m.date;
          const t = document.createElementNS(SVG, 'title');
          t.textContent = m.label + ' \u00b7 ' + U.fmtDate(m.date);
          p.append(t);
          bar.parentNode.insertBefore(p, bar.parentNode.querySelector('.bar-label'));
        });
      }
    }
    const folded = {};
    let mode = ['Day', 'Week', 'Month'].includes(S().ganttView) ? S().ganttView : 'Week'; // i18n-ignore

    function controls() {
      clear(bar);
      const opts = [
        { value: '', label: NH.tr('Choose a list or folder\u2026') },
        ...NH.store.state.lists
          .slice()
          .sort((a, b) => a.path.localeCompare(b.path))
          .map((l) => ({ value: l.id, label: (l.kind === 'folder' ? '\u25a4 ' : '') + l.path }))
      ];
      bar.append(
        ui.select(opts, S().ganttRoot || '', async (v) => {
          await NH.store.saveSettings({ ganttRoot: v ? Number(v) : null });
          draw();
        }),
        ui.select(
          [NH.trKey('Day'), NH.trKey('Week'), NH.trKey('Month')].map((m) => ({ value: m, label: NH.tr(m) })),
          mode,
          async (v) => {
            mode = v;
            await NH.store.saveSettings({ ganttView: v });
            draw();
          }
        ),
        h(
          'label',
          { class: 'row' },
          h('input', {
            type: 'checkbox',
            checked: !!S().ganttDone,
            onchange: async (e) => {
              await NH.store.saveSettings({ ganttDone: e.target.checked });
              draw();
            }
          }),
          NH.tr('Show completed')
        ),
        ui.btn(NH.tr('Export to Excel'), exportXlsx, { sm: true, title: NH.tr('Plan, Gantt and Unscheduled sheets') }),
        ui.btn(
          Object.keys(folded).length ? NH.tr('Expand phases') : NH.tr('Collapse phases'),
          () => {
            if (Object.keys(folded).length) Object.keys(folded).forEach((k) => delete folded[k]);
            else
              groupIds.forEach((g) => {
                folded[g] = true;
              });

            draw();
          },
          { sm: true }
        ),
        h('span', { class: 'm sm' }, NH.tr('Drag a bar to change its dates. Click a bar to edit it here.'))
      );
    }
    let groupIds = [],
      last = null;
    let exporting = false;
    async function exportXlsx() {
      if (!last) return ui.toast(NH.tr('Pick a list or folder first'));
      if (exporting) return;

      exporting = true;
      ui.toast(NH.tr('Preparing Excel export'));
      try {
        const name = (last.tree.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || NH.tr('Plan')) + ' ' + U.dayKey() + '.xlsx';
        const out = NH.ganttLib.sheets(last.tree, last.tasksOf, last.edges, {
          showDone: !!S().ganttDone,
          today: U.dayKey()
        });
        const blob = new Blob([await NH.xlsx.build(out.sheets)], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        });
        const a = h('a', {
          href: URL.createObjectURL(blob),
          download: name,
          style: { display: 'none' }
        });
        document.body.append(a);
        a.click();
        setTimeout(() => {
          a.remove();
          URL.revokeObjectURL(a.href);
        }, 1000);
        ui.toast(NH.tr('Exported {value} rows to Excel', { value: (out.sheets[0].rows.length - 1) }));
      } catch (error) {
        ui.fail(error);
      } finally {
        exporting = false;
      }
    }
    const openTask = (id) => panel.show('item', id);

    // After a drag the chart is updated in place (same instance, same scroll). Nothing is cleared, so there is no flash and dragging keeps working.
    function soft(id, start, due) {
      for (const k of Object.keys(last.tasksOf)) {
        const t = last.tasksOf[k].find((x) => x.id === id);

        if (t) {
          t.start_at = start;
          t.due_at = due;
        }
      }

      const res = G.build(last.tree, last.tasksOf, last.edges, { showDone: !!S().ganttDone, folded }),
        c = holder.querySelector('.gantt-container');

      if (!inst || !c || res.rows.length !== rows.length) {
        draw();
        return;
      }

      const l = c.scrollLeft,
        t = c.scrollTop;
      rows = res.rows;
      inst.setup_tasks(res.rows);
      inst.change_view_mode(undefined, true);
      c.scrollLeft = l;
      c.scrollTop = t;
      mark();
      const s = panel.sel;

      if (s && s.kind === 'item' && s.id === id) panel.show('item', id);
    }

    async function draw() {
      const my = ++seq;
      controls();
      const keep = holder.querySelector('.gantt-container'),
        pos = keep ? [keep.scrollLeft, keep.scrollTop] : null;
      clear(holder);
      clear(below);
      note.textContent = '';
      const rootId = S().ganttRoot,
        root = rootId ? NH.store.state.lists.find((l) => l.id === rootId) : null;

      if (!root) {
        holder.append(
          ui.empty(
            NH.tr('Pick a list or folder to see its tasks as a Gantt chart. Its lists become phases, and tasks need a start date and a due date.')
          ),
          h(
            'div',
            { style: { textAlign: 'center', paddingBottom: '16px' } },
            ui.btn(NH.tr('Create a sample project plan'), () => NH.sampleProject(), { kind: 'primary' })
          )
        );
        return;
      }

      const tree = await api.lists.tree(rootId);

      if (!tree) {
        holder.append(ui.empty(NH.tr('That list or folder no longer exists.')));
        return;
      }

      const ids = [];
      (function w(n) {
        if (n.kind === 'list' && !n.alias) ids.push(n.id);

        (n.children || []).forEach(w);
      })(tree);
      const tasksOf = {};
      await Promise.all(
        ids.map(async (id) => {
          tasksOf[id] = await api.items.list({ listId: id, type: 'task' });
        })
      );
      const tids = Object.values(tasksOf)
        .reduce((a, b) => a.concat(b), [])
        .map((t) => t.id);
      const edges = tids.length ? await api.deps.edges(tids) : [];

      if (my !== seq) return; // a newer redraw has started; only the latest one may draw

      last = { tree, tasksOf, edges };
      const res = G.build(tree, tasksOf, edges, { showDone: !!S().ganttDone, folded });
      rows = res.rows;
      groupIds = res.rows.filter((r) => r.groupId != null).map((r) => r.groupId);

      if (res.repeats)
        note.textContent =
          res.repeats === 1 ? NH.tr('1 repeating task is not shown.') : NH.tr('{n} repeating tasks are not shown.', { n: res.repeats });

      if (!res.rows.length)
        holder.append(
          ui.empty(NH.tr('No tasks with dates here yet. Give a task a start date and a due date, and it appears as a bar.'))
        );
      else {
        try {
          await loadLib();
        } catch (e) {
          holder.append(ui.empty(e.message));
          return;
        }

        if (my !== seq) return;

        const box = h('div', { class: 'gantt-box' });
        holder.append(box);
        const Ctor = window.Gantt.default || window.Gantt;
        inst = new Ctor(box, res.rows, {
          view_mode: mode,
          popup: false,
          readonly_progress: true,
          bar_height: 22,
          padding: 14,
          today_button: true,
          scroll_to: 'today',
          language: 'en',
          on_click: (t) => {
            if (t.groupId != null) panel.show('node', t.groupId);
            else openTask(t.itemId);
          },
          on_date_change: async (t, s, e) => {
            if (t.groupId != null) {
              draw();
              return;
            }

            try {
              const a = dayOf(s),
                b = dayOf(e);
              await api.items.update(t.itemId, { start: a, due: b });
              soft(t.itemId, a, b);
            } catch (err) {
              ui.fail(err);
              draw();
            }
          }
        });

        if (pos) {
          const c = holder.querySelector('.gantt-container');

          if (c) {
            c.scrollLeft = pos[0];
            c.scrollTop = pos[1];
          }
        }

        mark();
      }

      if (res.unscheduled.length)
        below.append(
          NH.collapsible(
            h(
              'div',
              { class: 'card' },
              h(
                'div',
                { class: 'row', style: { marginBottom: '8px' } },
                h('h3', { style: { margin: 0 } }, NH.tr('Unscheduled \u00b7 {n}', { n: res.unscheduled.length }))
              ),
              res.unscheduled.map((u) =>
                h(
                  'div',
                  { class: 'linkrow', onclick: () => openTask(u.id) },
                  ui.typeBadge('task'),
                  h('span', { class: 't' }, u.title),
                  h('span', { class: 'm sm' }, u.list)
                )
              )
            ),
            'unscheduled',
            true
          )
        );
    }
    draw();
    return el;
  };
})();
