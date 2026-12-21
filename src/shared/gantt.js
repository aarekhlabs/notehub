// Gantt rows from a list/folder tree and its tasks. A phase (list or folder) is a group row with a summary bar; its tasks are bars under it.
// Repeating tasks are left out (counted), completed tasks are left out unless asked for, and tasks with no dates are listed as unscheduled.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.ganttLib = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  var day = function (s) {
    return s ? String(s).slice(0, 10) : '';
  };
  function progress(t) {
    if (t.done) return 100;

    var c = t.checklist;
    return c && c.total ? Math.round((c.done * 100) / c.total) : 0;
  }
  // Start and end of a task: both dates, or the one it has as a one-day bar. A start after the due date is swapped.
  function span(t) {
    var s = day(t.start_at),
      e = day(t.due_at);

    if (!s && !e) return null;

    if (!s) s = e;

    if (!e) e = s;

    if (s > e) {
      var x = s;
      s = e;
      e = x;
    }

    return { start: s, end: e };
  }
  // tree: { id, name, kind, alias, children }. tasksOf: { listId: [tasks] }. edges: [{ task, blocker }]. opts: { showDone, folded: { nodeId: true } }
  function build(tree, tasksOf, edges, opts) {
    opts = opts || {};
    var folded = opts.folded || {},
      seen = {},
      unscheduled = [],
      repeats = 0;
    function walk(node) {
      var own = [],
        lo = null,
        hi = null,
        n = 0,
        sum = 0,
        rows = [];
      var open = !folded[node.id];

      if (node.kind === 'list' && !node.alias) {
        (tasksOf[node.id] || []).forEach(function (t) {
          if (seen[t.id]) return;

          seen[t.id] = 1;

          if (t.recur) {
            repeats++;
            return;
          }

          if (t.done && !opts.showDone) return;

          var sp = span(t);

          if (!sp) {
            unscheduled.push({ id: t.id, title: t.title, list: node.name });
            return;
          }

          own.push({
            id: 't' + t.id,
            itemId: t.id,
            name: t.title,
            start: sp.start,
            end: sp.end,
            progress: progress(t),
            done: !!t.done,
            dependencies: [],
            custom_class: t.done ? 'bar-done' : '',
            // Drawn as diamonds on the bar; unnamed ones are numbered by date, as on the task page.
            milestones: (t.milestones || []).map(function (m, i) {
              return { date: m.date, label: m.label || tr('Milestone {value}', { value: (i + 1) }) };
            })
          });
        });
        own.sort(function (a, b) {
          return a.start.localeCompare(b.start) || a.name.localeCompare(b.name);
        });
        own.forEach(function (r) {
          if (lo === null || r.start < lo) lo = r.start;

          if (hi === null || r.end > hi) hi = r.end;

          n++;
          sum += r.progress;
        });
      }

      var found = [],
        kids = [];
      (node.children || []).forEach(function (c) {
        if (c.alias) return; // a shortcut shows the original's tasks, which are drawn once where the original is

        var r = walk(c);

        if (r) found.push({ name: c.name, r: r });
      });
      // Phases follow the calendar: the one that starts first comes first (then by name).
      found.sort(function (x, y) {
        return x.r.lo.localeCompare(y.r.lo) || x.name.localeCompare(y.name);
      });
      found.forEach(function (k) {
        kids = kids.concat(k.r.rows);

        if (lo === null || k.r.lo < lo) lo = k.r.lo;

        if (hi === null || k.r.hi > hi) hi = k.r.hi;

        n += k.r.n;
        sum += k.r.sum;
      });

      if (!n) return null;

      rows.push({
        id: 'g' + node.id,
        groupId: node.id,
        name: (open ? '\u25be ' : '\u25b8 ') + node.name,
        start: lo,
        end: hi,
        progress: Math.round(sum / n),
        dependencies: [],
        custom_class: 'bar-group'
      });

      if (open) rows = rows.concat(own, kids);

      return { rows: rows, lo: lo, hi: hi, n: n, sum: sum };
    }
    var res = walk(tree),
      rows = res ? res.rows : [],
      present = {};
    rows.forEach(function (r) {
      if (r.itemId != null) present[r.id] = r;
    });
    (edges || []).forEach(function (e) {
      var a = present['t' + e.task],
        b = present['t' + e.blocker];

      if (a && b) a.dependencies.push(b.id);
    });
    return { rows: rows, unscheduled: unscheduled, repeats: repeats };
  }
  // Sheets for an Excel export: the plan (one row per phase and task), the same rows as a weekly Gantt, and the tasks with no dates.
  function utc(s) {
    var p = s.split('-');
    return Date.UTC(+p[0], +p[1] - 1, +p[2]);
  }
  function key(ms) {
    return new Date(ms).toISOString().slice(0, 10);
  }
  function sheets(tree, tasksOf, edges, opts) {
    opts = opts || {};
    var today = opts.today || key(Date.now()),
      byId = {},
      repeats = 0,
      out = [],
      lost = [];
    Object.keys(tasksOf).forEach(function (k) {
      (tasksOf[k] || []).forEach(function (t) {
        byId[t.id] = t;
      });
    });
    var blockers = {};
    (edges || []).forEach(function (e) {
      (blockers[e.task] = blockers[e.task] || []).push(e.blocker);
    });
    function status(t, sp) {
      var b = (blockers[t.id] || []).some(function (id) {
        return byId[id] && !byId[id].done;
      });
      var s = t.done
        ? tr('Done')
        : !sp
          ? tr('No dates')
          : sp.end < today
            ? tr('Overdue')
            : sp.start > today
              ? tr('Not started')
              : tr('In progress');
      return b && !t.done ? s + ' (blocked)' : s;
    }
    var seen = {};
    function walk(node, depth, path) {
      var rows = [],
        lo = null,
        hi = null,
        prog = 0,
        n = 0;
      var here = path ? path + ' / ' + node.name : node.name;

      if (node.kind === 'list' && !node.alias) {
        (tasksOf[node.id] || []).forEach(function (t) {
          if (seen[t.id]) return;

          seen[t.id] = 1;

          if (t.recur) {
            repeats++;
            return;
          }

          if (t.done && !opts.showDone) return;

          var sp = span(t);

          if (!sp) {
            lost.push({ t: t, list: here });
            return;
          }

          var p = progress(t);
          rows.push({ kind: 'task', depth: depth + 1, t: t, sp: sp, p: p });

          if (lo === null || sp.start < lo) lo = sp.start;

          if (hi === null || sp.end > hi) hi = sp.end;

          prog += p;
          n++;
        });
      }

      var kids = [];
      (node.children || []).forEach(function (c) {
        if (c.alias) return;

        var r = walk(c, depth + 1, here);

        if (r) kids.push(r);
      });
      kids.sort(function (a, b) {
        return a.lo.localeCompare(b.lo) || a.name.localeCompare(b.name);
      });
      kids.forEach(function (k) {
        rows = rows.concat(k.rows);

        if (lo === null || k.lo < lo) lo = k.lo;

        if (hi === null || k.hi > hi) hi = k.hi;

        prog += k.prog;
        n += k.n;
      });

      if (!rows.length) return null;

      return {
        name: node.name,
        lo: lo,
        hi: hi,
        prog: prog,
        n: n,
        rows: [
          { kind: 'group', depth: depth, name: node.name, sp: { start: lo, end: hi }, p: n ? Math.round(prog / n) : 0 }
        ].concat(rows)
      };
    }
    var res = walk(tree, 0, ''),
      list = res ? res.rows : [];
    var pad = function (d, s) {
      return new Array(d + 1).join('    ') + s;
    };
    var names = function (ids) {
      return (ids || [])
        .map(function (id) {
          return byId[id] ? byId[id].title : tr('(outside this plan)');
        })
        .join(', ');
    };
    var plan = [
      [
        { v: tr('Phase / task'), s: 'head' },
        { v: tr('Start'), s: 'head' },
        { v: tr('Due'), s: 'head' },
        { v: tr('Days'), s: 'head' },
        { v: tr('Status'), s: 'head' },
        { v: tr('Progress %'), s: 'head' },
        { v: tr('People'), s: 'head' },
        { v: tr('Blocked by'), s: 'head' },
        { v: tr('Tags'), s: 'head' }
      ]
    ];
    list.forEach(function (r) {
      var g = r.kind === 'group',
        t = r.t,
        days = Math.round((utc(r.sp.end) - utc(r.sp.start)) / 86400000) + 1,
        s = g ? 'grp' : undefined;
      plan.push([
        { v: pad(r.depth, g ? r.name : t.title), s: g ? 'grp' : undefined },
        { d: r.sp.start, s: s },
        { d: r.sp.end, s: s },
        { v: days, s: s },
        { v: g ? '' : status(t, r.sp), s: s },
        { v: r.p, s: s },
        {
          v: g
            ? ''
            : (t.people || [])
                .map(function (p) {
                  return p.name;
                })
                .join(', '),
          s: s
        },
        { v: g ? '' : names(blockers[t.id]), s: s },
        { v: g ? '' : (t.tags || []).join(', '), s: s }
      ]);
    });
    out.push({ name: 'Plan', rows: plan, widths: [46, 12, 12, 7, 20, 11, 22, 30, 20], freeze: { rows: 1, cols: 1 } });

    // Gantt: one column per week, starting on a Monday
    if (list.length) {
      var min = list.reduce(function (m, r) {
          return r.sp.start < m ? r.sp.start : m;
        }, list[0].sp.start),
        max = list.reduce(function (m, r) {
          return r.sp.end > m ? r.sp.end : m;
        }, list[0].sp.end);
      var d0 = utc(min);
      d0 -= ((new Date(d0).getUTCDay() + 6) % 7) * 86400000;
      var weeks = [];

      for (var w = d0; w <= utc(max); w += 7 * 86400000) weeks.push(w);

      var MON = [tr('Jan'), tr('Feb'), tr('Mar'), tr('Apr'), tr('May'), tr('Jun'), tr('Jul'), tr('Aug'), tr('Sep'), tr('Oct'), tr('Nov'), tr('Dec')];
      var head = [
        { v: tr('Phase / task'), s: 'head' },
        { v: tr('Start'), s: 'head' },
        { v: tr('Due'), s: 'head' }
      ].concat(
        weeks.map(function (ms) {
          var d = new Date(ms);
          return { v: d.getUTCDate() + ' ' + MON[d.getUTCMonth()], s: 'head' };
        })
      );
      var rowsG = [head];
      list.forEach(function (r) {
        var g = r.kind === 'group',
          t = r.t,
          st = g ? '' : status(t, r.sp),
          style = g ? 'barg' : t.done ? 'done' : /^Overdue/.test(st) ? 'late' : 'bar';
        rowsG.push(
          [
            { v: pad(r.depth, g ? r.name : t.title), s: g ? 'grp' : undefined },
            { d: r.sp.start, s: g ? 'grp' : undefined },
            { d: r.sp.end, s: g ? 'grp' : undefined }
          ].concat(
            weeks.map(function (ms) {
              return ms + 6 * 86400000 >= utc(r.sp.start) && ms <= utc(r.sp.end) ? { v: '', s: style } : '';
            })
          )
        );
      });
      out.push({
        name: 'Gantt',
        rows: rowsG,
        widths: [46, 12, 12].concat(
          weeks.map(function () {
            return 7;
          })
        ),
        freeze: { rows: 1, cols: 3 }
      });
    }

    var un = [
      [
        { v: tr('Task'), s: 'head' },
        { v: tr('List'), s: 'head' },
        { v: tr('People'), s: 'head' },
        { v: tr('Tags'), s: 'head' }
      ]
    ];
    lost.forEach(function (u) {
      un.push([
        u.t.title,
        u.list,
        (u.t.people || [])
          .map(function (p) {
            return p.name;
          })
          .join(', '),
        (u.t.tags || []).join(', ')
      ]);
    });
    out.push({ name: 'Unscheduled', rows: un, widths: [46, 36, 22, 20] });
    return { sheets: out, repeats: repeats };
  }
  return { build: build, span: span, progress: progress, sheets: sheets };
});
