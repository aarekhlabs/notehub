// Navigation: the Back and Next history of pages, and the breadcrumb trail for a route. Pure code, no DOM.
// A history key is a route hash such as "#/list/3?sel=12". The renderer's router owns the window; this only keeps the order.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.navigation = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  var LIMIT = 100;

  // Builds and reads route hashes. Query values: sel (item id), page (wiki page path), node (tree row key in a list).
  // An empty page ("?page=") is the wiki's home; no page at all lets the wiki reopen the page you had open last.
  function routeHash(route) {
    var r = route || {},
      q = [];

    if (r.sel) q.push('sel=' + encodeURIComponent(r.sel));

    if (typeof r.page === 'string') q.push('page=' + encodeURIComponent(r.page));

    if (r.node) q.push('node=' + encodeURIComponent(r.node));

    return '#/' + (r.name || '') + (r.arg ? '/' + encodeURIComponent(r.arg) : '') + (q.length ? '?' + q.join('&') : '');
  }
  function parseHash(hash) {
    var parts = String(hash || '').replace(/^#\/?/, '').split('?'),
      path = parts[0].split('/'),
      out = { name: path[0] || '', arg: path[1] ? safeDecode(path[1]) : '', sel: null, page: null, node: null };
    (parts[1] || '').split('&').forEach(function (pair) {
      var i = pair.indexOf('='),
        key = i < 0 ? pair : pair.slice(0, i),
        value = i < 0 ? '' : safeDecode(pair.slice(i + 1));

      if (key === 'sel' && value) out.sel = Number(value) || null;
      else if (key === 'page') out.page = value;
      else if (key === 'node' && value) out.node = value;
    });
    return out;
  }
  function safeDecode(text) {
    try {
      return decodeURIComponent(text);
    } catch (e) {
      return text;
    }
  }
  // "#", "#/" and "" all mean the start page, so they are one history entry.
  function normalize(hash) {
    var h = String(hash || '');
    return h === '' || h === '#' ? '#/' : h;
  }

  // The list of visited pages with a cursor, like a browser's. Visiting from the middle drops the pages ahead.
  function createHistory(limit) {
    var max = limit || LIMIT,
      entries = [],
      index = -1;
    var current = function () {
      return index >= 0 ? entries[index] : null;
    };
    return {
      // Returns true when a new entry was added (false when the key is the page already shown).
      visit: function (hash, label) {
        var key = normalize(hash);

        if (current() && current().key === key) {
          if (label) current().label = label;

          return false;
        }

        entries = entries.slice(0, index + 1);
        entries.push({ key: key, label: label || '' });

        if (entries.length > max) entries.splice(0, entries.length - max);

        index = entries.length - 1;
        return true;
      },
      // Swaps the current entry, for a page that picks its own selection when it opens.
      replace: function (hash, label) {
        if (index < 0) return this.visit(hash, label);

        entries[index] = { key: normalize(hash), label: label || '' };
        return true;
      },
      // Names an entry once its title is known (the breadcrumb loads item titles later).
      label: function (hash, label) {
        var key = normalize(hash);
        entries.forEach(function (e) {
          if (e.key === key) e.label = label;
        });
      },
      // Moves the cursor by offset (negative is back) and returns the key to show, or null when there is none.
      go: function (offset) {
        var to = index + offset;

        if (!offset || to < 0 || to >= entries.length) return null;

        index = to;
        return entries[index].key;
      },
      back: function () {
        return this.go(-1);
      },
      forward: function () {
        return this.go(1);
      },
      canBack: function () {
        return index > 0;
      },
      canForward: function () {
        return index >= 0 && index < entries.length - 1;
      },
      current: function () {
        var c = current();
        return c ? { key: c.key, label: c.label } : null;
      },
      // Entries behind (nearest first) or ahead (nearest first), each with the offset that reaches it.
      list: function (direction, count) {
        var out = [],
          n = count || 12,
          step = direction === 'forward' ? 1 : -1;

        for (var i = index + step; i >= 0 && i < entries.length && out.length < n; i += step)
          out.push({ key: entries[i].key, label: entries[i].label, offset: i - index });

        return out;
      },
      size: function () {
        return entries.length;
      }
    };
  }

  // Breadcrumb trail for a route. ctx gives the names: lists [{id, name, kind, parent_id}], people [{id, name}],
  // types {task: {plural}}, resourceLabel(kind), settingsLabel(key), itemTitle and itemListId (when known) and startView.
  // Each crumb is { label, route } where route is null for the page itself (the last crumb).
  function trail(route, ctx) {
    var c = ctx || {},
      r = route || {},
      name = r.name || c.startView || 'dashboard',
      out = [];
    var add = function (label, to) {
      out.push({ label: String(label || ''), route: to || null });
    };
    var listChain = function (id) {
      var byId = {},
        chain = [],
        seen = {};
      (c.lists || []).forEach(function (l) {
        byId[l.id] = l;
      });

      while (id != null && byId[id] && !seen[id]) {
        seen[id] = 1;
        chain.unshift(byId[id]);
        id = byId[id].parent_id;
      }

      return chain;
    };
    var nodeId = function (key) {
      var m = /n(\d+)$/.exec(String(key || ''));
      return m ? Number(m[1]) : null;
    };
    var SIMPLE = {
      dashboard: tr('Dashboard'),
      all: tr('Everything'),
      board: tr('Board view'),
      upcoming: tr('Upcoming'),
      calendar: tr('Calendar'),
      gantt: tr('Gantt'),
      review: tr('Weekly review')
    };

    if (name === 'list') {
      var target = (r.sel && c.itemListId) || (r.node && nodeId(r.node)) || Number(r.arg) || null,
        chain = listChain(target);

      if (!chain.length) add(tr('List'), { name: 'list', arg: r.arg });

      chain.forEach(function (l) {
        add(l.name, { name: 'list', arg: String(l.id) });
      });
    } else if (name === 'type') {
      add(((c.types || {})[r.arg] || {}).plural || r.arg, { name: 'type', arg: r.arg });
    } else if (name === 'tags' || name === 'people') {
      add(name === 'tags' ? tr('Tags') : tr('People'), { name: name });
    } else if (name === 'tag') {
      add(tr('Tags'), { name: 'tags' });
      add('#' + r.arg, { name: 'tag', arg: r.arg });
    } else if (name === 'person') {
      add(tr('People'), { name: 'people' });
      var person = (c.people || []).filter(function (p) {
        return String(p.id) === String(r.arg);
      })[0];
      add(person ? person.name : tr('Person'), { name: 'person', arg: r.arg });
    } else if (name === 'resource') {
      add(tr('Documents'), { name: 'resource', arg: 'all' });

      if (/^folder:/.test(r.arg || '')) {
        var folders = r.arg.slice(7).split('/').filter(Boolean);
        folders.forEach(function (part, i) {
          add(part, { name: 'resource', arg: 'folder:' + folders.slice(0, i + 1).join('/') });
        });
      } else if (r.arg && r.arg !== 'all') {
        add(c.resourceLabel ? c.resourceLabel(r.arg) : r.arg, { name: 'resource', arg: r.arg });
      }
    } else if (name === 'wiki') {
      add(tr('Wiki'), null);

      if (r.arg) add(r.arg, { name: 'wiki', arg: r.arg, page: '' });

      var pages = String(r.page || '').split('/').filter(Boolean);
      pages.forEach(function (part, i) {
        add(part, { name: 'wiki', arg: r.arg, page: pages.slice(0, i + 1).join('/') });
      });
    } else if (name === 'search') {
      add(tr('Search'), null);

      if (r.arg) add('\u201c' + r.arg + '\u201d', { name: 'search', arg: r.arg });
    } else if (name === 'settings') {
      add(tr('Settings'), { name: 'settings' });

      if (r.arg) add(c.settingsLabel ? c.settingsLabel(r.arg) : r.arg, { name: 'settings', arg: r.arg });
    } else {
      add(SIMPLE[name] || name, { name: name, arg: r.arg });
    }

    if (r.sel) add(c.itemTitle || tr('Item'), null);

    // The last crumb is the page you are on, so it is not a link. The Wiki heading is never a link.
    if (out.length) out[out.length - 1].route = null;

    return out;
  }

  return { createHistory: createHistory, trail: trail, routeHash: routeHash, parseHash: parseHash, LIMIT: LIMIT };
});
