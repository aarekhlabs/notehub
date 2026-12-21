// Tags, people and linked items of wiki pages. Page files stay plain Markdown; this lives in one `.meta.json` per wiki,
// beside `.order.json`: { "pages": { "<page path>": { "tags": [], "people": [], "links": [] } } }. Keys this code does not
// know (at the top or on a page) are kept on every write, so later fields need no format change. Used by repos/wiki.js
// and the browser mock, so both follow the same rules.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.wikiMeta = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  var TAG = /^[\p{L}\p{N}_-]+$/u;

  function uniq(a) {
    var seen = {},
      out = [];
    a.forEach(function (x) {
      var k = typeof x + ':' + x;

      if (!seen[k]) {
        seen[k] = 1;
        out.push(x);
      }
    });
    return out;
  }
  function tagName(t) {
    var n = String(t == null ? '' : t)
      .trim()
      .replace(/^#+/, '')
      .toLowerCase();
    return TAG.test(n) && n.length <= 40 ? n : '';
  }
  var ids = function (a) {
    return uniq(
      (Array.isArray(a) ? a : [])
        .map(Number)
        .filter(function (n) {
          return Number.isInteger(n) && n > 0;
        })
    );
  };

  // A page entry with clean tags (one word, lower case), person ids and item ids; other keys are kept as they are.
  function entry(raw) {
    var e = raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.assign({}, raw) : {};
    e.tags = uniq((Array.isArray(e.tags) ? e.tags : []).map(tagName).filter(Boolean));
    e.people = ids(e.people);
    e.links = ids(e.links);
    return e;
  }
  var empty = function (e) {
    return (
      !e.tags.length &&
      !e.people.length &&
      !e.links.length &&
      Object.keys(e).every(function (k) {
        return k === 'tags' || k === 'people' || k === 'links';
      })
    );
  };
  // The whole file, read leniently: anything that is not an object becomes an empty one.
  function file(raw) {
    var m = raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.assign({}, raw) : {};
    m.pages = m.pages && typeof m.pages === 'object' && !Array.isArray(m.pages) ? Object.assign({}, m.pages) : {};
    return m;
  }
  function get(meta, p) {
    return entry(file(meta).pages[p]);
  }
  // Changes one page's tags, people or links (whatever the patch holds). An entry left empty is removed.
  function set(meta, p, patch) {
    var m = file(meta),
      e = entry(Object.assign({}, m.pages[p], patch || {}));

    if (empty(e)) delete m.pages[p];
    else m.pages[p] = e;

    return m;
  }
  var under = function (k, p) {
    return k === p || k.indexOf(p + '/') === 0;
  };
  // A page renamed or moved, with its sub-pages: their entries go with them.
  function move(meta, from, to) {
    var m = file(meta),
      out = {};
    Object.keys(m.pages).forEach(function (k) {
      out[under(k, from) ? to + k.slice(from.length) : k] = m.pages[k];
    });
    m.pages = out;
    return m;
  }
  // A page deleted, with its sub-pages.
  function drop(meta, p) {
    var m = file(meta);
    Object.keys(m.pages).forEach(function (k) {
      if (under(k, p)) delete m.pages[k];
    });
    return m;
  }
  function each(meta, fn) {
    var m = file(meta);
    Object.keys(m.pages).forEach(function (k) {
      var e = fn(entry(m.pages[k]));

      if (empty(e)) delete m.pages[k];
      else m.pages[k] = e;
    });
    return m;
  }
  // A tag renamed (or merged) everywhere, a tag deleted, a person deleted, an item deleted.
  function renameTag(meta, from, to) {
    var a = tagName(from),
      b = tagName(to);
    return each(meta, function (e) {
      e.tags = uniq(
        e.tags.map(function (t) {
          return t === a ? b : t;
        })
      ).filter(Boolean);
      return e;
    });
  }
  function dropTag(meta, name) {
    var a = tagName(name);
    return each(meta, function (e) {
      e.tags = e.tags.filter(function (t) {
        return t !== a;
      });
      return e;
    });
  }
  function dropPerson(meta, id) {
    return each(meta, function (e) {
      e.people = e.people.filter(function (x) {
        return x !== Number(id);
      });
      return e;
    });
  }
  function dropLink(meta, id) {
    return each(meta, function (e) {
      e.links = e.links.filter(function (x) {
        return x !== Number(id);
      });
      return e;
    });
  }
  // Pages that have a tag, a person or a linked item, as [path].
  function pagesWith(meta, key, value) {
    var m = file(meta);
    return Object.keys(m.pages)
      .filter(function (k) {
        return entry(m.pages[k])[key].indexOf(key === 'tags' ? tagName(value) : Number(value)) >= 0;
      })
      .sort();
  }
  // How many pages use each tag: { name: n }.
  function tagCounts(meta, into) {
    var out = into || {},
      m = file(meta);
    Object.keys(m.pages).forEach(function (k) {
      entry(m.pages[k]).tags.forEach(function (t) {
        out[t] = (out[t] || 0) + 1;
      });
    });
    return out;
  }

  return {
    tagName: tagName,
    entry: entry,
    file: file,
    get: get,
    set: set,
    move: move,
    drop: drop,
    renameTag: renameTag,
    dropTag: dropTag,
    dropPerson: dropPerson,
    dropLink: dropLink,
    pagesWith: pagesWith,
    tagCounts: tagCounts
  };
});
