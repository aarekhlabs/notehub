// Wiki pages: names, nesting and links. A page is a path like "Onboarding/Accounts"; the same code runs in the app and the browser preview.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.wikiLib = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  var BAD = /[\/\\:*?"<>|\u0000-\u001f]/;
  // Names become file names, so they follow file name rules.
  function invalidName(name) {
    var n = String(name == null ? '' : name);

    if (!n.trim()) return tr('Give it a name');

    if (n !== n.trim()) return tr('The name cannot start or end with a space');

    if (BAD.test(n)) return tr('Names cannot contain / \\ : * ? " < > |');

    if (/^\.|\.$/.test(n)) return tr('Names cannot start or end with a dot');

    if (n.length > 80) return tr('Names can be at most 80 characters');

    if (n.toLowerCase() === 'assets') return tr('"assets" is reserved');

    return null;
  }
  var enc = function (p) {
    return String(p).split('/').map(encodeURIComponent).join('/');
  };
  function href(wiki, path) {
    return 'nh://wiki/' + encodeURIComponent(wiki) + '/' + enc(path);
  }
  function link(wiki, path, title) {
    return '[' + String(title || path.split('/').pop()).replace(/[\[\]]/g, '') + '](' + href(wiki, path) + ')';
  }
  function parseHref(u) {
    var m = /^nh:\/\/wiki\/([^\/]+)\/(.+)$/.exec(String(u));
    return m ? { wiki: decodeURIComponent(m[1]), path: m[2].split('/').map(decodeURIComponent).join('/') } : null;
  }
  // Nested tree from a flat list of page paths ("A", "A/B"). order: { "": [names], "A": [names] } sets the order inside a parent.
  function tree(paths, order) {
    var kids = {},
      seen = {};
    paths.forEach(function (p) {
      var parts = p.split('/');

      for (var i = 0; i < parts.length; i++) {
        var par = parts.slice(0, i).join('/'),
          full = parts.slice(0, i + 1).join('/');

        if (seen[full]) continue;

        seen[full] = 1;
        (kids[par] = kids[par] || []).push(parts[i]);
      }
    });
    order = order || {};
    function level(par) {
      var o = order[par] || [],
        names = (kids[par] || []).slice().sort(function (a, b) {
          var x = o.indexOf(a),
            y = o.indexOf(b);

          if (x >= 0 && y >= 0) return x - y;

          if (x >= 0) return -1;

          if (y >= 0) return 1;

          return a.localeCompare(b);
        });
      return names.map(function (n) {
        var full = par ? par + '/' + n : n;
        return { name: n, path: full, children: level(full) };
      });
    }
    return level('');
  }
  function renamePaths(paths, from, to) {
    return paths.map(function (p) {
      return p === from || p.indexOf(from + '/') === 0 ? to + p.slice(from.length) : p;
    });
  }
  // A regular expression for links to a page (and to pages under it), so renaming "Onboarding" leaves "Onboarding 2" alone.
  function linkRe(wiki, path) {
    return new RegExp(href(wiki, path).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=[)/\\s"\\]]|$)', 'g');
  }
  function outline(text) {
    var out = [],
      fence = false;
    String(text)
      .split('\n')
      .forEach(function (l) {
        if (/^```/.test(l)) fence = !fence;

        var m = !fence && /^(#{1,3})\s+(.+?)\s*#*$/.exec(l);

        if (m) out.push({ level: m[1].length, text: m[2] });
      });
    return out;
  }
  return {
    invalidName: invalidName,
    href: href,
    link: link,
    parseHref: parseHref,
    tree: tree,
    renamePaths: renamePaths,
    linkRe: linkRe,
    outline: outline
  };
});
