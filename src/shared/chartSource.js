// Where a chart's rows come from. A table's main rows are one source; every repeating group is another, whose rows are
// its entries joined with the fields of the row (and groups) they sit in, so "Lines" can be charted by the parent's Date.
// Also the fields a source offers (table fields, system fields and calculated fields) and how to read them from a row.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.chartSource = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  var T = typeof module === 'object' && module.exports ? require('./table') : self.NH.table;
  var F = typeof module === 'object' && module.exports ? require('./formula') : self.NH.formula;
  var NUMERIC = { number: 1, currency: 1, percent: 1, rating: 1, slider: 1 };
  var SYSTEM = {
    _id: { type: 'number', label: tr('Row #') },
    _created: { type: 'datetime', label: tr('Created') },
    _updated: { type: 'datetime', label: tr('Updated') }
  };
  var CALC = '$';
  var LIM = { calculated: 50 };

  function isDate(f) {
    return !!f && (f.type === 'date' || f.type === 'datetime');
  }
  function isNumeric(f) {
    return !!f && !!NUMERIC[f.type];
  }

  // Every source: the main rows, then each repeating group (nested ones too). key is the dotted path ('' for the main rows).
  function sources(def) {
    var out = [{ key: '', label: def.name || tr('Table'), path: [] }];
    (function walk(fields, ppath, plabel) {
      (fields || []).forEach(function (f) {
        if (!T.isComplex(f)) return;

        var p = ppath.concat(f.key),
          l = plabel ? plabel + ' / ' + f.label : f.label;

        if (f.type === 'repeat') out.push({ key: p.join('.'), label: l, path: p });

        walk(f.fields, p, l);
      });
    })(def.fields, [], '');
    return out;
  }
  function sourceOf(def, key) {
    return (
      sources(def).filter(function (s) {
        return s.key === (key || '');
      })[0] || null
    );
  }
  // True when path is on the way to the source (so a repeating group there is opened, not skipped).
  function onPath(path, src) {
    if (path.length > src.length) return false;

    for (var i = 0; i < path.length; i++) if (path[i] !== src[i]) return false;

    return true;
  }

  // Plain table fields a source can use: groups are opened, repeating groups only on the source's path.
  function tableFields(def, src) {
    var out = [];
    (function walk(fields, ppath, plabel) {
      (fields || []).forEach(function (f) {
        var p = ppath.concat(f.key),
          l = plabel ? plabel + ' / ' + f.label : f.label;

        if (f.type === 'group') walk(f.fields, p, l);
        else if (f.type === 'repeat') {
          if (onPath(p, src.path)) walk(f.fields, p, l);
        } else out.push({ ref: p.join('.'), label: l, field: f, path: p });
      });
    })(def.fields, [], '');
    Object.keys(SYSTEM).forEach(function (k) {
      out.push({ ref: k, label: SYSTEM[k].label, field: Object.assign({ key: k }, SYSTEM[k]), path: [k], system: true });
    });
    return out;
  }

  // The rows of a source. For a repeating group each entry becomes a row that also carries its parents' values.
  function rows(def, data, src) {
    var out = [];
    (data.rows || []).forEach(function (row) {
      (function walk(obj, rec, fields, depth) {
        if (depth === src.path.length) {
          out.push(rec);
          return;
        }

        var key = src.path[depth],
          f = (fields || []).filter(function (x) {
            return x.key === key;
          })[0];

        if (!f) return;

        var v = obj ? obj[key] : null;
        var into = function (entry) {
          // A copy of the levels above, with this level's list replaced by the single entry.
          var copy = Object.assign({}, rec),
            cur = copy;

          for (var i = 0; i < depth; i++) {
            cur[src.path[i]] = Object.assign({}, cur[src.path[i]]);
            cur = cur[src.path[i]];
          }

          cur[key] = entry;
          return copy;
        };

        if (f.type === 'repeat') {
          (Array.isArray(v) ? v : []).forEach(function (entry) {
            walk(entry, into(entry), f.fields, depth + 1);
          });
        } else walk(v || {}, into(v || {}), f.fields, depth + 1);
      })(row, row, def.fields, 0);
    });
    return out;
  }

  // A source ready to read: its rows, its fields (calculated ones included) and get(row, ref).
  // Returns { error } when the source no longer exists.
  function open(def, data, key) {
    var src = sourceOf(def, key);

    if (!src) return { error: tr('The data source "{source}" no longer exists.', { source: key }) };

    var list = tableFields(def, src),
      byRef = {},
      problems = [];
    list.forEach(function (x) {
      byRef[x.ref] = x;
    });
    var recs = rows(def, data, src);
    var calcs = (def.calculated || []).slice(0, LIM.calculated);
    // A name in a formula: a calculated field by name, else a table field by key path, label path or label.
    var resolveName = function (name) {
      var n = String(name).trim().toLowerCase(),
        c = calcs.filter(function (x) {
          return String(x.label || '').toLowerCase() === n || String(x.key || '').toLowerCase() === n;
        })[0];

      if (c) return CALC + c.key;

      var hit =
        list.filter(function (x) {
          return x.ref.toLowerCase() === n;
        })[0] ||
        list.filter(function (x) {
          var l = x.label.toLowerCase();
          return l === n || l.replace(/ \/ /g, '.') === n;
        })[0] ||
        list.filter(function (x) {
          return String(x.field.label).toLowerCase() === n;
        })[0];
      return hit ? hit.ref : null;
    };
    var compiled = {};
    calcs.forEach(function (c) {
      compiled[c.key] = F.compile(c.formula, resolveName);
    });
    // A calculated field may use others, but not itself through a loop.
    var loops = {};
    calcs.forEach(function (c) {
      (function visit(k, seen) {
        var cc = compiled[k];

        if (!cc || cc.error) return;

        cc.refs.forEach(function (r) {
          if (r.charAt(0) !== CALC) return;

          var k2 = r.slice(1);

          if (k2 === c.key || seen[k2]) {
            loops[c.key] = 1;
            return;
          }

          seen[k2] = 1;
          visit(k2, seen);
        });
      })(c.key, {});
    });
    var calcError = function (c) {
      var cc = compiled[c.key];

      if (cc.error) return cc.error;

      if (loops[c.key]) return tr('The formula uses itself through another calculated field.');

      var bad = cc.refs.filter(function (r) {
        if (r.charAt(0) !== CALC) return false;

        var k2 = r.slice(1),
          other = compiled[k2];
        return !other || other.error || loops[k2] || other.aggregate;
      })[0];

      if (bad) return tr('It uses a calculated field that has a problem or adds up rows: {name}', { name: bad.slice(1) });

      return null;
    };

    // Worked-out values per row, for this reading only (the rows may be the table's own objects, which change).
    var cacheOf = new WeakMap();

    function get(rec, ref) {
      if (ref.charAt(0) !== CALC) {
        var x = byRef[ref];
        return x ? T.valueAt(rec, x.path) : null;
      }

      var k = ref.slice(1),
        cc = compiled[k];

      if (!cc || cc.error || cc.aggregate || loops[k]) return null;

      var cache = cacheOf.get(rec);

      if (!cache) {
        cache = {};
        cacheOf.set(rec, cache);
      }

      if (!(k in cache)) {
        cache[k] = null;
        cache[k] = F.evaluate(cc.tree, function (r) {
          return get(rec, r);
        });
      }

      return cache[k];
    }

    calcs.forEach(function (c) {
      var err = calcError(c),
        cc = compiled[c.key],
        ref = CALC + c.key;

      if (err) {
        problems.push(tr('Calculated field "{label}": {error}', { label: c.label, error: err }));
        byRef[ref] = { ref: ref, label: c.label, calc: c, error: err, field: { key: ref, label: c.label, type: 'text' } };
        list.push(byRef[ref]);
        return;
      }

      var type = 'number';

      if (!cc.aggregate)
        type = F.kindOf(
          recs.slice(0, 300).map(function (r) {
            return get(r, ref);
          })
        );

      var item = {
        ref: ref,
        label: c.label,
        calc: c,
        aggregate: cc.aggregate,
        field: { key: ref, label: c.label, type: type === 'number' && c.format === 'currency' ? 'currency' : type }
      };

      if (c.format === 'currency') item.field.currency = c.currency || 'USD';

      if (c.format === 'percent' && type === 'number') item.field.type = 'percent';

      list.push(item);
      byRef[ref] = item;
    });

    list.forEach(function (x) {
      x.kind = x.aggregate || isNumeric(x.field) ? 'metric' : 'dimension';
    });

    return {
      source: src,
      rows: recs,
      fields: list,
      byRef: byRef,
      problems: problems,
      get: get,
      // A formula that adds up rows, worked out over one group of them.
      aggregate: function (ref, group) {
        var cc = compiled[ref.slice(1)];
        return F.evaluate(cc.tree, null, group, get);
      }
    };
  }

  // A key for a new calculated field from its name, unique among the others.
  function calcKey(label, calcs) {
    var base =
        String(label || '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '') || 'calc',
      k = /^[a-z_]/.test(base) ? base : 'c_' + base,
      n = 2,
      used = {};
    (calcs || []).forEach(function (c) {
      used[c.key] = 1;
    });

    while (used[k]) k = base + '_' + n++;

    return k;
  }

  // Checks a calculated field before it is saved. Returns a problem or ''.
  function checkCalc(def, data, calc, sourceKey) {
    if (!String(calc.label || '').trim()) return tr('A calculated field needs a name.');

    var others = (def.calculated || []).filter(function (c) {
      return c.key !== calc.key;
    });

    if (
      others.some(function (c) {
        return String(c.label).toLowerCase() === String(calc.label).trim().toLowerCase();
      })
    )
      return tr('Another calculated field has that name.');

    if (others.length >= LIM.calculated) return tr('A table can have up to {n} calculated fields.', { n: LIM.calculated });

    var trial = Object.assign({}, def, { calculated: others.concat(calc) });
    var ctx = open(trial, data, sourceKey);

    if (ctx.error) return ctx.error;

    var x = ctx.fields.filter(function (f) {
      return f.calc && f.calc.key === calc.key;
    })[0];
    return x && x.error ? x.error : '';
  }

  return {
    SYSTEM: SYSTEM,
    NUMERIC: NUMERIC,
    CALC: CALC,
    LIM: LIM,
    isDate: isDate,
    isNumeric: isNumeric,
    sources: sources,
    sourceOf: sourceOf,
    open: open,
    calcKey: calcKey,
    checkCalc: checkCalc
  };
});
