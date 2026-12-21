// Tables: field types, definition and data rules, CSV, flattening and export. Pure code, shared by the app and the tests.
// A table is a definition ({ fields }) plus data ({ rows }). A field is { key, label, type, ... }; a group holds one nested record,
// a repeat holds a list of them. A path is the list of keys from the root, for example ['vendor', 'city'].
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.table = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  var I18N = typeof module === 'object' && module.exports ? require('./i18n') : self.NH.i18nCore;
  var TYPES = [
    { key: 'text', label: tr('Text') },
    { key: 'longtext', label: tr('Long text') },
    { key: 'number', label: tr('Number') },
    { key: 'currency', label: tr('Currency') },
    { key: 'percent', label: tr('Percent') },
    { key: 'date', label: tr('Date') },
    { key: 'datetime', label: tr('Date and time') },
    { key: 'time', label: tr('Time') },
    { key: 'yesno', label: tr('Yes/No') },
    { key: 'choice', label: tr('Choice') },
    { key: 'multichoice', label: tr('Multiple choice') },
    { key: 'rating', label: tr('Rating') },
    { key: 'url', label: 'URL' },
    { key: 'email', label: tr('Email') },
    { key: 'phone', label: tr('Phone') },
    { key: 'color', label: tr('Color') },
    { key: 'month', label: tr('Month') },
    { key: 'week', label: tr('Week') },
    { key: 'slider', label: tr('Slider') },
    { key: 'group', label: tr('Group') },
    { key: 'repeat', label: tr('Repeating group') }
  ];
  var LABEL = {};
  TYPES.forEach(function (t) {
    LABEL[t.key] = t.label;
  });
  var LIM = {
    fields: 200,
    depth: 3,
    rows: 10000,
    text: 5000,
    longtext: 50000,
    options: 50,
    optionLen: 60,
    charts: 50,
    bytes: 100 * 1024 * 1024
  };
  var BAD = /[\/\\:*?"<>|\u0000-\u001f]/;
  var KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

  function isComplex(f) {
    return f.type === 'group' || f.type === 'repeat';
  }
  function badName(n) {
    n = String(n == null ? '' : n).trim();

    if (!n) return tr('A table needs a name');

    if (n.length > 80) return tr('A table name can be up to 80 characters');

    if (BAD.test(n)) return tr('A table name cannot contain / \\ : * ? " < > |');

    if (/^[. ]|[. ]$/.test(n)) return tr('A table name cannot start or end with a dot or space');

    return null;
  }
  function slug(n) {
    return (
      String(n || '')
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}._-]+/gu, '-')
        .replace(/^[-.]+|[-.]+$/g, '') || 'table'
    );
  }
  function keyFrom(label, fields) {
    var k =
      String(label || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'field';

    if (/^[0-9]/.test(k)) k = 'f_' + k;

    var taken = {};
    (fields || []).forEach(function (x) {
      taken[x.key] = 1;
    });
    var base = k,
      i = 2;

    while (taken[k]) k = base + '_' + i++;

    return k;
  }
  function newDef(name) {
    return { version: 1, name: name, fields: [{ key: 'name', label: tr('Name'), type: 'text' }] };
  }
  function emptyData() {
    return { version: 1, nextId: 1, rows: [] };
  }
  function newForm() {
    return { version: 1, description: '', order: [] };
  }
  function newManifest(name) {
    var s = slug(name);
    return {
      type: 'table',
      version: 1,
      name: name,
      definition: s + '-def.json',
      data: s + '-data.json',
      form: null,
      charts: []
    };
  }

  function findField(fields, path) {
    var cur = fields,
      f = null,
      i;

    for (i = 0; i < path.length; i++) {
      f = (cur || []).filter(function (x) {
        return x.key === path[i];
      })[0];

      if (!f) return null;

      cur = f.fields;
    }

    return f;
  }
  function siblings(def, parentPath) {
    return parentPath.length ? (findField(def.fields, parentPath) || {}).fields : def.fields;
  }
  function countFields(fields) {
    var n = 0;
    (fields || []).forEach(function (f) {
      n += 1 + countFields(f.fields);
    });
    return n;
  }
  function depthOf(fields) {
    var d = 0;
    (fields || []).forEach(function (f) {
      if (isComplex(f)) d = Math.max(d, 1 + depthOf(f.fields));
    });
    return d;
  }

  function validateDef(def) {
    var out = [];

    if (!def || !Array.isArray(def.fields)) return [tr('The definition has no fields list')];

    if (countFields(def.fields) > LIM.fields) out.push(tr('A table can have up to {fields} fields', { fields: LIM.fields }));

    if (depthOf(def.fields) > LIM.depth) out.push(tr('Groups can be nested up to {depth} levels', { depth: LIM.depth }));

    (function walk(fields, where) {
      var seen = {};
      fields.forEach(function (f) {
        var at = where + (f.label || f.key || '?');

        if (!f.key || !KEY.test(f.key))
          out.push(tr('{at}: the key must be letters, numbers and underscore, not starting with a number', { at: at }));
        else if (seen[f.key]) out.push(tr('{at}: the key "{key}" is used twice', { at: at, key: f.key }));

        seen[f.key] = 1;

        if (!LABEL[f.type]) out.push(tr('{at}: unknown type "{type}"', { at: at, type: f.type }));

        if (!String(f.label || '').trim()) out.push(tr('{at}: a field needs a label', { at: at }));

        if (f.type === 'choice' || f.type === 'multichoice') {
          var o = f.options || [];

          if (!o.length) out.push(tr('{at}: a choice field needs at least one option', { at: at }));

          if (o.length > LIM.options) out.push(tr('{at}: up to {options} options', { at: at, options: LIM.options }));

          if (
            o.some(function (x) {
              return String(x).length > LIM.optionLen;
            })
          )
            out.push(tr('{at}: an option is longer than {optionLen} characters', { at: at, optionLen: LIM.optionLen }));
        }

        if (isComplex(f)) walk(f.fields || [], at + ' / ');
      });
    })(def.fields, '');
    return out;
  }

  // ---- values ----
  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }
  function toNumber(s) {
    var t = String(s)
      .replace(/[\s,$€£]/g, '')
      .replace(/%$/, '');

    if (t === '' || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return NaN;

    return Number(t);
  }
  // Text typed by a person -> { v, err }. Empty text is null.
  function coerce(f, raw) {
    var s = raw == null ? '' : typeof raw === 'string' ? raw.trim() : String(raw),
      n,
      d,
      parts,
      bad,
      ok;

    if (s === '') return { v: null };

    switch (f.type) {
      case 'text':
        return s.length > LIM.text ? { err: tr('Up to {text} characters', { text: LIM.text }) } : { v: s };
      case 'longtext':
        return s.length > LIM.longtext ? { err: tr('Up to {longtext} characters', { longtext: LIM.longtext }) } : { v: s };
      case 'number':
      case 'currency':
        n = toNumber(s);

        if (isNaN(n)) return { err: tr('Not a number') };

        if (f.min != null && f.min !== '' && n < Number(f.min)) return { err: tr('At least {min}', { min: f.min }) };

        if (f.max != null && f.max !== '' && n > Number(f.max)) return { err: tr('At most {max}', { max: f.max }) };

        return { v: n };
      case 'percent':
        n = toNumber(s);

        if (isNaN(n)) return { err: tr('Not a number') };

        return { v: /%\s*$/.test(s) || Math.abs(n) > 1 || !/\./.test(s) ? n / 100 : n };
      case 'date':
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
          d = new Date(s + 'T00:00:00');

          if (!isNaN(d) && pad(d.getMonth() + 1) === s.slice(5, 7)) return { v: s };

          return { err: tr('Not a valid date') };
        }

        d = new Date(s);

        if (isNaN(d)) return { err: tr('Use YYYY-MM-DD') };

        return { v: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) };
      case 'datetime':
        d = new Date(s);
        return isNaN(d)
          ? { err: tr('Not a valid date and time') }
          : { v: /Z$|[+-]\d{2}:\d{2}$/.test(s) ? s : d.toISOString() };
      case 'time':
        parts = /^(\d{1,2}):(\d{2})$/.exec(s);
        return parts && +parts[1] < 24 && +parts[2] < 60
          ? { v: pad(+parts[1]) + ':' + parts[2] }
          : { err: tr('Use HH:MM') };
      case 'yesno':
        s = s.toLowerCase();

        if (/^(yes|y|true|1|on)$/.test(s)) return { v: true };

        if (/^(no|n|false|0|off)$/.test(s)) return { v: false };

        return { err: tr('Yes or No') };
      case 'choice':
        ok = (f.options || []).filter(function (o) {
          return o.toLowerCase() === s.toLowerCase();
        })[0];
        return ok != null ? { v: ok } : { err: tr('Not one of the options') };
      case 'multichoice':
        parts = s.split(/\s*[;,]\s*/).filter(Boolean);
        bad = [];
        ok = [];
        parts.forEach(function (p) {
          var m = (f.options || []).filter(function (o) {
            return o.toLowerCase() === p.toLowerCase();
          })[0];

          if (m == null) bad.push(p);
          else if (ok.indexOf(m) < 0) ok.push(m);
        });
        return bad.length ? { err: tr('Not an option: {value}', { value: bad.join(', ') }) } : { v: ok };
      case 'rating':
        n = toNumber(s);
        return !isNaN(n) && n >= 1 && n <= (f.max || 5) && n === Math.round(n)
          ? { v: n }
          : { err: '1 to ' + (f.max || 5) };
      case 'phone': {
        var digits = s.replace(/\D/g, '');
        return /^\+?[\d\s().-]{5,25}$/.test(s) && digits.length >= 5 && digits.length <= 15
          ? { v: s }
          : { err: tr('Not a phone number') };
      }
      case 'color': {
        var m6 = /^#?([0-9a-f]{6})$/i.exec(s),
          m3 = !m6 && /^#?([0-9a-f]{3})$/i.exec(s);

        if (m3)
          m6 = [
            0,
            m3[1]
              .split('')
              .map(function (c) {
                return c + c;
              })
              .join('')
          ];

        return m6 ? { v: '#' + m6[1].toLowerCase() } : { err: tr('Use a color like #3e63dd') };
      }
      case 'month':
        return /^\d{4}-(0[1-9]|1[0-2])$/.test(s) ? { v: s } : { err: tr('Use YYYY-MM') };
      case 'week':
        return /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/i.test(s)
          ? { v: s.toUpperCase() }
          : { err: tr('Use YYYY-Www, for example 2026-W09') };
      case 'slider': {
        var lo = f.min != null && f.min !== '' ? Number(f.min) : 0,
          hi = f.max != null && f.max !== '' ? Number(f.max) : 100;
        n = toNumber(s);

        if (isNaN(n)) return { err: tr('Not a number') };

        return n < lo || n > hi ? { err: lo + ' to ' + hi } : { v: n };
      }
      case 'url':
        return /^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(s)
          ? { v: s }
          : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s)
            ? { v: 'https://' + s }
            : { err: tr('Not a web address') };
      case 'email':
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? { v: s } : { err: tr('Not an email address') };
    }

    return { err: tr('Unsupported type') };
  }
  // Value -> the text a person would type for it (round trip for editing and type changes).
  function raw(f, v) {
    if (v == null || v === '') return '';

    if (f.type === 'yesno') return v ? tr('Yes') : tr('No');

    if (f.type === 'multichoice') return (v || []).join('; ');

    if (f.type === 'percent') return String(Math.round(v * 1e6) / 1e4) + '%';

    if (f.type === 'datetime') {
      var d = new Date(v);
      return isNaN(d)
        ? String(v)
        : d.getFullYear() +
            '-' +
            pad(d.getMonth() + 1) +
            '-' +
            pad(d.getDate()) +
            ' ' +
            pad(d.getHours()) +
            ':' +
            pad(d.getMinutes());
    }

    return String(v);
  }
  function leaves(fields) {
    return (fields || []).filter(function (f) {
      return !isComplex(f);
    });
  }
  function display(f, v) {
    if (f.type === 'group')
      return leaves(f.fields)
        .map(function (x) {
          return display(x, (v || {})[x.key]);
        })
        .filter(Boolean)
        .join(' \u00b7 ');

    if (f.type === 'repeat') {
      var n = (v || []).length;
      return n ? n + (n === 1 ? ' entry' : ' entries') : '';
    }

    if (v == null || v === '') return '';

    if (f.type === 'currency') {
      try {
        return new Intl.NumberFormat(I18N.locale(), { style: 'currency', currency: f.currency || 'USD' }).format(v);
      } catch (e) {
        return String(v);
      }
    }

    if (f.type === 'number')
      return f.decimals != null && f.decimals !== '' ? Number(v).toFixed(Number(f.decimals)) : String(v);

    if (f.type === 'rating') return v + ' / ' + (f.max || 5);

    return raw(f, v);
  }

  // ---- CSV ----
  function parseCSV(text) {
    var rows = [],
      row = [],
      cur = '',
      q = false,
      i,
      c;
    text = String(text).replace(/^\uFEFF/, '');

    for (i = 0; i < text.length; i++) {
      c = text[i];

      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') {
            cur += '"';
            i++;
          } else q = false;
        } else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',' || (c === ';' && false)) {
        row.push(cur);
        cur = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;

        row.push(cur);
        cur = '';
        rows.push(row);
        row = [];
      } else cur += c;
    }

    if (cur !== '' || row.length) {
      row.push(cur);
      rows.push(row);
    }

    return rows.filter(function (r) {
      return r.some(function (x) {
        return x !== '';
      });
    });
  }
  function toCSV(rows) {
    return (
      rows
        .map(function (r) {
          return r
            .map(function (c) {
              var s = c == null ? '' : String(c);
              return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
            })
            .join(',');
        })
        .join('\r\n') + '\r\n'
    );
  }

  // Types from the values in each column (used when a CSV is imported). Returns [{ label, type, options? }].
  function detect(headers, rows) {
    return headers.map(function (h, ci) {
      var vals = rows
          .map(function (r) {
            return String(r[ci] == null ? '' : r[ci]).trim();
          })
          .filter(Boolean),
        out = { label: String(h).trim() || tr('Column {value}', { value: (ci + 1) }), type: 'text' };

      if (!vals.length) return out;

      var all = function (re) {
        return vals.every(function (v) {
          return re.test(v);
        });
      };

      if (all(/^\d{4}-\d{2}-\d{2}$/)) out.type = 'date';
      else if (all(/^\d{4}-\d{2}-\d{2}[T ]\d{1,2}:\d{2}/)) out.type = 'datetime';
      else if (all(/^\d{1,2}:\d{2}$/)) out.type = 'time';
      else if (all(/^(true|false|yes|no)$/i)) out.type = 'yesno';
      else if (
        all(/^-?[$€£]?\s*[\d,]*\.?\d+\s*%?$/) &&
        vals.every(function (v) {
          return !isNaN(toNumber(v));
        })
      )
        out.type = all(/^-?[$€£]/) ? 'currency' : all(/%$/) ? 'percent' : 'number';
      else if (all(/^https?:\/\/\S+$/i)) out.type = 'url';
      else if (all(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) out.type = 'email';
      else {
        var set = {};
        vals.forEach(function (v) {
          set[v] = 1;
        });
        var names = Object.keys(set);

        if (vals.length >= 20 && names.length < 10 && names.length < vals.length / 2) {
          out.type = 'choice';
          out.options = names.sort();
        } else if (
          vals.some(function (v) {
            return v.length > 200;
          })
        )
          out.type = 'longtext';
      }

      return out;
    });
  }

  // ---- records: reach nested objects ----
  // refs(def, data, path): one ref per record at that level. { obj (may be null), ensure(), root (the top-level row), index, remove() }
  function refsAt(def, data, path) {
    var refs = data.rows.map(function (r) {
      return {
        obj: r,
        root: r,
        ensure: function () {
          return r;
        }
      };
    });
    var fields = def.fields,
      i;

    for (i = 0; i < path.length; i++) {
      var f = fields.filter(function (x) {
        return x.key === path[i];
      })[0];

      if (!f) return [];

      refs = flat(
        refs.map(function (p) {
          return child(p, f);
        })
      );
      fields = f.fields || [];
    }

    return refs;
  }
  function flat(a) {
    return a.reduce(function (x, y) {
      return x.concat(y);
    }, []);
  }
  function child(p, f) {
    var k = f.key;

    if (f.type === 'group') {
      return [
        {
          obj: p.obj ? p.obj[k] || null : null,
          root: p.root,
          parent: p,
          ensure: function () {
            var o = p.ensure();

            if (!o[k]) o[k] = {};

            return o[k];
          },
          clear: function () {
            delete p.ensure()[k];
          }
        }
      ];
    }

    var list = p.obj && Array.isArray(p.obj[k]) ? p.obj[k] : [];
    return list.map(function (o, i) {
      return {
        obj: o,
        root: p.root,
        parent: p,
        index: i,
        ensure: function () {
          return o;
        },
        remove: function () {
          p.ensure()[k].splice(i, 1);
        },
        duplicate: function () {
          p.ensure()[k].splice(i + 1, 0, JSON.parse(JSON.stringify(o)));
        }
      };
    });
  }
  function addEntry(parentRef, f) {
    var o = parentRef.ensure();

    if (!Array.isArray(o[f.key])) o[f.key] = [];

    var e = {};
    o[f.key].push(e);
    return e;
  }

  function addRow(data, values) {
    var now = new Date().toISOString(),
      r = Object.assign({ _id: data.nextId, _created: now, _updated: now }, values || {});
    data.nextId += 1;
    data.rows.push(r);
    return r;
  }
  function touch(row) {
    row._updated = new Date().toISOString();
  }

  // Check one root row against the definition. Returns [message].
  function checkRow(def, row) {
    var out = [];
    (function walk(fields, obj, where) {
      fields.forEach(function (f) {
        var v = obj ? obj[f.key] : null,
          at = where + f.label;

        if (f.type === 'group') {
          walk(f.fields || [], v, at + ' / ');
          return;
        }

        if (f.type === 'repeat') {
          (v || []).forEach(function (e, i) {
            walk(f.fields || [], e, at + ' ' + (i + 1) + ' / ');
          });
          return;
        }

        if (f.required && (v == null || v === '' || (Array.isArray(v) && !v.length))) out.push(tr('{at} is required', { at: at }));
        else if (v != null && v !== '') {
          var r = coerce(f, raw(f, v));

          if (r.err) out.push(at + ': ' + r.err);
        }
      });
    })(def.fields, row, '');
    return out;
  }

  // ---- changing the definition (data is changed with it) ----
  function walkValues(def, data, path, fn) {
    var parent = path.slice(0, -1),
      key = path[path.length - 1];
    refsAt(def, data, parent).forEach(function (r) {
      if (r.obj) fn(r.obj, key);
    });
  }
  function countValues(def, data, path) {
    var n = 0;
    walkValues(def, data, path, function (o, k) {
      var v = o[k];

      if (v != null && v !== '' && !(Array.isArray(v) && !v.length)) n++;
    });
    return n;
  }
  function addField(def, parentPath, field) {
    var list = siblings(def, parentPath);

    if (!list) throw new Error(tr('That group no longer exists'));

    var f = Object.assign({}, field);
    f.key = keyFrom(f.key || f.label, list);

    if (isComplex(f) && !f.fields) f.fields = [];

    list.push(f);
    var errs = validateDef(def);

    if (errs.length) {
      list.pop();
      throw new Error(errs[0]);
    }

    return f;
  }
  function removeField(def, data, path) {
    var list = siblings(def, path.slice(0, -1)),
      key = path[path.length - 1],
      n = countValues(def, data, path);
    walkValues(def, data, path, function (o, k) {
      delete o[k];
    });
    var i = list.findIndex(function (f) {
      return f.key === key;
    });

    if (i >= 0) list.splice(i, 1);

    return n;
  }
  function renameKey(def, data, path, newKey) {
    newKey = String(newKey || '').trim();

    if (!KEY.test(newKey))
      throw new Error(tr('A key is letters, numbers and underscore, and does not start with a number'));

    var list = siblings(def, path.slice(0, -1)),
      key = path[path.length - 1];

    if (newKey === key) return;

    if (
      list.some(function (f) {
        return f.key === newKey;
      })
    )
      throw new Error(tr('The key "{newKey}" is already used here', { newKey: newKey }));

    walkValues(def, data, path, function (o, k) {
      if (k in o) {
        o[newKey] = o[k];
        delete o[k];
      }
    });
    list.filter(function (f) {
      return f.key === key;
    })[0].key = newKey;
  }
  function moveField(def, path, dir) {
    var list = siblings(def, path.slice(0, -1)),
      i = list.findIndex(function (f) {
        return f.key === path[path.length - 1];
      }),
      j = i + dir;

    if (i < 0 || j < 0 || j >= list.length) return false;

    var x = list[i];
    list[i] = list[j];
    list[j] = x;
    return true;
  }
  // Changing a leaf field's type. apply = false only counts the values that cannot convert.
  function changeType(def, data, path, patch, apply) {
    var field = findField(def.fields, path),
      next = Object.assign({}, field, patch),
      failed = 0,
      total = 0;

    if (isComplex(field) || isComplex(next)) throw new Error(tr('Groups cannot be converted to or from other types'));

    walkValues(def, data, path, function (o, k) {
      var v = o[k];

      if (v == null || v === '') return;

      total++;
      var r = coerce(next, raw(field, v));

      if (r.err) failed++;

      if (apply) o[k] = r.err ? null : r.v;
    });

    if (apply) {
      Object.keys(field).forEach(function (k) {
        delete field[k];
      });
      Object.assign(field, next);
    }

    return { failed: failed, total: total };
  }

  // ---- views and export ----
  // Unnested columns: groups flattened with the label path, a repeating group as one column.
  function flatColumns(fields, prefix, ppath) {
    var out = [];
    (fields || []).forEach(function (f) {
      var path = (ppath || []).concat(f.key),
        label = (prefix ? prefix + ' / ' : '') + f.label;

      if (f.type === 'group') out = out.concat(flatColumns(f.fields, label, path));
      else out.push({ path: path, label: label, field: f, repeat: f.type === 'repeat' });
    });
    return out;
  }
  function valueAt(obj, path) {
    var v = obj,
      i;

    for (i = 0; i < path.length; i++) {
      if (v == null) return null;

      v = v[path[i]];
    }

    return v == null ? null : v;
  }
  // Tabs for the nested view: the root, then one per group or repeating group.
  function tabs(def) {
    var out = [{ path: [], label: def.name || tr('Table'), kind: 'root', fields: leaves(def.fields) }];
    (function walk(fields, ppath, plabel) {
      fields.forEach(function (f) {
        if (!isComplex(f)) return;

        var p = ppath.concat(f.key),
          l = plabel ? plabel + ' / ' + f.label : f.label;
        out.push({ path: p, label: l, kind: f.type, field: f, fields: leaves(f.fields) });
        walk(f.fields || [], p, l);
      });
    })(def.fields, [], '');
    return out;
  }
  function cell(f, v) {
    if (v == null || v === '') return '';

    if (
      f.type === 'number' ||
      f.type === 'currency' ||
      f.type === 'percent' ||
      f.type === 'rating' ||
      f.type === 'slider'
    )
      return v;

    return raw(f, v);
  }
  // Sheets for export: the main sheet, and one sheet per repeating group (linked by the row's _id).
  function sheets(def, data) {
    var out = [],
      used = {};
    var nm = function (s) {
      s =
        String(s)
          .replace(/[\[\]:*?\/\\]/g, ' ')
          .trim()
          .slice(0, 31) || tr('Sheet');
      var b = s,
        i = 2;

      while (used[s.toLowerCase()]) s = b.slice(0, 28) + ' ' + i++;

      used[s.toLowerCase()] = 1;
      return s;
    };
    var cols = flatColumns(def.fields).filter(function (c) {
      return !c.repeat;
    });
    out.push({
      name: nm(def.name || tr('Table')),
      header: ['_id'].concat(
        cols.map(function (c) {
          return c.label;
        })
      ),
      rows: data.rows.map(function (r) {
        return [r._id].concat(
          cols.map(function (c) {
            return cell(c.field, valueAt(r, c.path));
          })
        );
      })
    });
    (function walk(fields, ppath, plabel) {
      fields.forEach(function (f) {
        if (f.type === 'group') {
          walk(f.fields || [], ppath.concat(f.key), plabel ? plabel + ' / ' + f.label : f.label);
          return;
        }

        if (f.type !== 'repeat') return;

        var path = ppath.concat(f.key),
          label = plabel ? plabel + ' / ' + f.label : f.label;
        var sub = flatColumns(f.fields).filter(function (c) {
          return !c.repeat;
        });
        var rows = [];
        refsAt(def, data, path).forEach(function (r) {
          rows.push(
            [r.root._id].concat(
              sub.map(function (c) {
                return cell(c.field, valueAt(r.obj, c.path));
              })
            )
          );
        });
        out.push({
          name: nm(label),
          header: ['_id (parent)'].concat(
            sub.map(function (c) {
              return c.label;
            })
          ),
          rows: rows
        });
        walk(f.fields || [], path, label);
      });
    })(def.fields, [], '');
    return out;
  }
  function xlsxSheets(def, data) {
    return sheets(def, data).map(function (s) {
      return {
        name: s.name,
        rows: [s.header].concat(s.rows),
        widths: s.header.map(function (h) {
          return Math.max(10, Math.min(40, String(h).length + 4));
        }),
        freeze: { rows: 1, cols: 0 }
      };
    });
  }

  // Problems found when a table is opened. files = names present in the folder, form/charts already parsed.
  function checkManifest(man, def, form, charts, files) {
    var out = [],
      has = function (n) {
        return files.indexOf(n) >= 0;
      };

    if (!man) return [tr('The table file is missing and will be rebuilt')];

    if (!has(man.definition)) out.push(tr('Definition file {definition} is missing', { definition: man.definition }));

    if (!has(man.data)) out.push(tr('Data file {data} is missing', { data: man.data }));

    if (man.form && !has(man.form)) out.push(tr('Form file {form} is missing', { form: man.form }));

    var keys = {};
    ((def && def.fields) || []).forEach(function (f) {
      keys[f.key] = 1;
    });

    if (
      form &&
      (form.order || []).some(function (k) {
        return !keys[k];
      })
    )
      out.push(tr('The form lists a field that no longer exists'));

    (charts || []).forEach(function (c) {
      if (!c.chart) {
        out.push(tr('Chart file {file} could not be read', { file: c.file }));
        return;
      }

      // Charts name fields by key path, also inside repeating groups (a chart's source); $name is a calculated field.
      var flat = {},
        ch = c.chart,
        used = [ch.breakdown && ch.breakdown.field];
      allFields((def && def.fields) || []).forEach(function (x) {
        flat[x.path.join('.')] = 1;
      });
      (ch.dimensions || []).concat(ch.metrics || []).forEach(function (x) {
        used.push(x && x.field);
      });
      used
        .filter(Boolean)
        .forEach(function (k) {
          if (!flat[k] && k.charAt(0) !== '$' && k !== '_id' && k !== '_created' && k !== '_updated')
            out.push(tr('Chart "{name}" uses a missing field: {k}', { name: c.chart.name, k: k }));
        });
    });
    return out;
  }
  function formOrder(def, form) {
    var keys = def.fields.map(function (f) {
        return f.key;
      }),
      o = ((form && form.order) || []).filter(function (k) {
        return keys.indexOf(k) >= 0;
      });
    keys.forEach(function (k) {
      if (o.indexOf(k) < 0) o.push(k);
    });
    return o;
  }

  // ---- embedding: find fields by name, filter rows, leave fields out ----
  function allFields(fields, ppath, plabels, out) {
    out = out || [];
    (fields || []).forEach(function (f) {
      var p = (ppath || []).concat(f.key),
        l = (plabels || []).concat(f.label);
      out.push({ field: f, path: p, labels: l });

      if (isComplex(f)) allFields(f.fields, p, l, out);
    });
    return out;
  }
  // A field by key path (vendor.city), label path (Vendor / City) or plain label.
  function fieldByRef(def, ref) {
    var r = String(ref == null ? '' : ref)
        .trim()
        .toLowerCase(),
      all = allFields(def.fields);

    if (!r) return null;

    return (
      all.filter(function (x) {
        return x.path.join('.').toLowerCase() === r;
      })[0] ||
      all.filter(function (x) {
        var l = x.labels.join(' / ').toLowerCase();
        return l === r || l.replace(/ \/ /g, '.') === r;
      })[0] ||
      all.filter(function (x) {
        return x.field.label.toLowerCase() === r;
      })[0] ||
      null
    );
  }
  function parseList(text) {
    return String(text || '')
      .split(/\s*,\s*/)
      .filter(Boolean);
  }
  function parseExclude(def, text) {
    var set = {},
      bad = [];
    parseList(text).forEach(function (t) {
      var f = fieldByRef(def, t);

      if (f) set[f.path.join('.')] = 1;
      else bad.push(t);
    });
    return { set: set, bad: bad };
  }
  function isExcluded(set, path) {
    for (var i = 1; i <= path.length; i++) if (set[path.slice(0, i).join('.')]) return true;

    return false;
  }
  // "Category = Travel; Amount >= 100; Notes ~ taxi" -> clauses. Operators: = != > < >= <= ~ (contains).
  function parseFilter(def, text) {
    var clauses = [],
      errors = [];
    String(text || '')
      .split(/\s*;\s*/)
      .filter(Boolean)
      .forEach(function (c) {
        var m = /^(.+?)\s*(>=|<=|!=|=|>|<|~)\s*(.*)$/.exec(c);

        if (!m) {
          errors.push(tr('Cannot read "{c}"', { c: c }));
          return;
        }

        var f = fieldByRef(def, m[1]);

        if (!f || isComplex(f.field)) {
          errors.push(tr('Unknown field "{value}"', { value: m[1].trim() }));
          return;
        }

        clauses.push({ path: f.path, field: f.field, op: m[2], val: m[3].trim() });
      });
    return { clauses: clauses, errors: errors };
  }
  function matchRow(row, clauses) {
    return clauses.every(function (c) {
      var v = valueAt(row, c.path),
        want = c.val.toLowerCase(),
        t,
        a,
        b;

      if (c.op === '~') return raw(c.field, v).toLowerCase().indexOf(want) >= 0;

      if (Array.isArray(v)) {
        var has = v.some(function (x) {
          return String(x).toLowerCase() === want;
        });
        return c.op === '=' ? has : c.op === '!=' ? !has : false;
      }

      if (v == null || v === '') return c.op === '!=' ? want !== '' : c.op === '=' && want === '';

      t = coerce(c.field, c.val);
      a = v;
      b = t.err || t.v == null ? c.val : t.v;

      if (typeof a === 'string') {
        a = a.toLowerCase();
        b = String(b).toLowerCase();
      }

      switch (c.op) {
        case '=':
          return a === b;
        case '!=':
          return a !== b;
        case '>':
          return a > b;
        case '<':
          return a < b;
        case '>=':
          return a >= b;
        case '<=':
          return a <= b;
      }

      return false;
    });
  }

  return {
    fieldByRef: fieldByRef,
    parseList: parseList,
    parseExclude: parseExclude,
    isExcluded: isExcluded,
    parseFilter: parseFilter,
    matchRow: matchRow,
    allFields: allFields,
    TYPES: TYPES,
    LABEL: LABEL,
    LIM: LIM,
    isComplex: isComplex,
    badName: badName,
    slug: slug,
    keyFrom: keyFrom,
    newDef: newDef,
    emptyData: emptyData,
    newForm: newForm,
    newManifest: newManifest,
    findField: findField,
    siblings: siblings,
    validateDef: validateDef,
    coerce: coerce,
    raw: raw,
    display: display,
    leaves: leaves,
    parseCSV: parseCSV,
    toCSV: toCSV,
    detect: detect,
    refsAt: refsAt,
    addEntry: addEntry,
    addRow: addRow,
    touch: touch,
    checkRow: checkRow,
    countValues: countValues,
    addField: addField,
    removeField: removeField,
    renameKey: renameKey,
    moveField: moveField,
    changeType: changeType,
    flatColumns: flatColumns,
    valueAt: valueAt,
    tabs: tabs,
    sheets: sheets,
    xlsxSheets: xlsxSheets,
    checkManifest: checkManifest,
    formOrder: formOrder
  };
});
