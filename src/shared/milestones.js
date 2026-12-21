// Task milestones: dates inside a task's span (start to due), each with an optional label. Stored on the item as JSON
// ([{ date: 'YYYY-MM-DD', label }]), so they travel in the task's file. Used by repos/items.js, the browser mock, the
// task page, the Gantt chart and the calendar.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.milestones = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  var DAY = /^\d{4}-\d{2}-\d{2}$/;
  var MAX = 50,
    MAX_LABEL = 80;

  function validDay(s) {
    if (typeof s !== 'string' || !DAY.test(s)) return false;

    var d = new Date(s + 'T00:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === s;
  }

  // Anything to a clean, date-ordered list: bad dates dropped, labels trimmed and shortened, at most 50 entries.
  // A JSON string (as stored) is accepted too.
  function normalize(list) {
    if (typeof list === 'string') {
      try {
        list = JSON.parse(list);
      } catch (e) {
        list = [];
      }
    }

    if (!Array.isArray(list)) return [];

    var out = [];

    for (var i = 0; i < list.length && out.length < MAX; i++) {
      var x = list[i] || {},
        date = typeof x.date === 'string' ? x.date.slice(0, 10) : '';

      if (!validDay(date)) continue;

      var label = typeof x.label === 'string' ? x.label.replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL) : '';
      out.push({ date: date, label: label });
    }

    return out.sort(function (a, b) {
      return a.date.localeCompare(b.date);
    });
  }

  // What is stored: null when there are none, so a task without milestones writes nothing extra.
  function serialize(list) {
    var n = normalize(list);
    return n.length ? JSON.stringify(n) : null;
  }

  // The name shown for a milestone: its label, or "Milestone N" by its place in date order.
  function labelOf(m, index) {
    return (m && m.label) || tr('Milestone {value}', { value: (index + 1) });
  }

  // Milestones that fall before the start or after the due date (either may be missing). Warned about, never blocked.
  function outside(list, start, due) {
    var s = start ? String(start).slice(0, 10) : '',
      e = due ? String(due).slice(0, 10) : '';
    return normalize(list).filter(function (m) {
      return (s && m.date < s) || (e && m.date > e);
    });
  }

  // A sensible date for a new milestone: halfway through the span, else the day after the last one, else today.
  function suggest(list, start, due, today) {
    var n = normalize(list),
      s = start ? String(start).slice(0, 10) : '',
      e = due ? String(due).slice(0, 10) : '';
    var add = function (day, k) {
      var d = new Date(day + 'T00:00:00Z');
      d.setUTCDate(d.getUTCDate() + k);
      return d.toISOString().slice(0, 10);
    };

    if (n.length) {
      var next = add(n[n.length - 1].date, 1);
      return e && next > e ? e : next;
    }

    if (s && e && s <= e) {
      var span = Math.round((Date.parse(e) - Date.parse(s)) / 864e5);
      return add(s, Math.floor(span / 2));
    }

    return s || e || today;
  }

  // Milestones of one task between from and to (inclusive), with their shown names.
  function inRange(list, from, to) {
    return normalize(list)
      .map(function (m, i) {
        return { date: m.date, label: labelOf(m, i) };
      })
      .filter(function (m) {
        return m.date >= from && m.date <= to;
      });
  }

  return { normalize: normalize, serialize: serialize, labelOf: labelOf, outside: outside, suggest: suggest, inRange: inRange, validDay: validDay };
});
