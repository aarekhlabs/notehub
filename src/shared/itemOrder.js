// How item lists can be sorted (Sort in list and type pages). One definition for the SQLite query (repos/items.js), the
// browser preview (core/mock.js) and the page's Sort menu, so all three put items in the same order.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.itemOrder = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  // [value, menu label]. 'due' puts open items first, soonest due first, undated last ('tasks' is its older name).
  var CHOICES = [
    ['recent', tr('Recently changed')],
    ['title', tr('Title')],
    ['due', tr('Due date')],
    ['created', tr('Newest first')]
  ];

  function known(order) {
    if (order === 'tasks') return 'due';
    for (var i = 0; i < CHOICES.length; i++) if (CHOICES[i][0] === order) return order;
    return 'recent';
  }

  // The ORDER BY clause for items aliased as i. Ties fall back to the most recently changed, then the id, so the order is stable.
  function sql(order) {
    switch (known(order)) {
      case 'title':
        return "lower(trim(i.title)) ASC, i.updated_at DESC, i.id DESC";
      case 'due':
        return 'i.done ASC, i.due_at IS NULL, i.due_at ASC, i.updated_at DESC, i.id DESC';
      case 'created':
        return 'i.created_at DESC, i.id DESC';
      default:
        return 'i.updated_at DESC, i.id DESC';
    }
  }

  // The same order as a sort comparator over item rows.
  function compare(order) {
    var text = function (v) {
        return String(v == null ? '' : v);
      },
      desc = function (key) {
        return function (a, b) {
          return text(b[key]) < text(a[key]) ? -1 : text(b[key]) > text(a[key]) ? 1 : 0;
        };
      },
      recent = desc('updated_at'),
      byId = function (a, b) {
        return (b.id || 0) - (a.id || 0);
      };
    switch (known(order)) {
      case 'title':
        return function (a, b) {
          var x = text(a.title).trim().toLowerCase(),
            y = text(b.title).trim().toLowerCase();
          return (x < y ? -1 : x > y ? 1 : 0) || recent(a, b) || byId(a, b);
        };
      case 'due':
        return function (a, b) {
          var x = a.due_at || null,
            y = b.due_at || null;
          return (
            (a.done ? 1 : 0) - (b.done ? 1 : 0) ||
            (x === null) - (y === null) ||
            (x !== null && y !== null && x !== y ? (x < y ? -1 : 1) : 0) ||
            recent(a, b) ||
            byId(a, b)
          );
        };
      case 'created':
        return function (a, b) {
          return desc('created_at')(a, b) || byId(a, b);
        };
      default:
        return function (a, b) {
          return recent(a, b) || byId(a, b);
        };
    }
  }

  return { CHOICES: CHOICES, known: known, sql: sql, compare: compare };
});
