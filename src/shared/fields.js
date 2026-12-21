// Custom fields: definitions are global, and each one says where it applies (item types, people, lists, folders).
// New kinds are added here (KINDS and cleanValue); nothing else needs to change for storage.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.fields = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  var KINDS = {
    text: tr('Text'),
    longtext: tr('Long text'),
    number: tr('Number'),
    date: tr('Date'),
    checkbox: tr('Checkbox'),
    choice: tr('Choice'),
    multichoice: tr('Multiple choice'),
    url: 'Link (URL)'
  };
  var TARGETS = {
    note: tr('Notes'),
    task: tr('Tasks'),
    whiteboard: tr('Whiteboards'),
    link: tr('Links'),
    document: tr('Documents'),
    person: tr('People'),
    list: tr('Lists')
  };
  var ENTITY = {
    note: 'item',
    task: 'item',
    whiteboard: 'item',
    link: 'item',
    document: 'item',
    person: 'person',
    list: 'node'
  };
  // Names a page already has, so a custom field cannot reuse them.
  var ITEM = [
    'description',
    'overview',
    'title',
    'list',
    'people',
    'tags',
    'details',
    'content',
    'resources',
    tr('linked items'),
    'dependencies',
    'checklist',
    'graph',
    'due',
    'date',
    'repeat',
    'attendees',
    'url',
    'whiteboard'
  ];
  var BUILTIN = {
    note: ITEM,
    task: ITEM,
    whiteboard: ITEM,
    link: ITEM,
    document: ITEM,
    person: ['name', 'email', 'notes', 'tags', 'favorite'],
    list: ['name', 'kind', 'description', 'tags', 'favorite']
  };
  var CHOICE = { choice: 1, multichoice: 1 };

  function nameError(defs, name, targets, exceptId) {
    var n = String(name || '').trim(),
      k = n.toLowerCase();

    if (!n) return tr('Give the field a name');

    if (n.length > 40) return tr('Field names can be at most 40 characters');

    var clash = (targets || []).filter(function (t) {
      return BUILTIN[t] && BUILTIN[t].indexOf(k) >= 0;
    })[0];

    if (clash) return tr('"{n}" is already a built-in field on {value}', { n: n, value: TARGETS[clash].toLowerCase() });

    if (
      defs.some(function (d) {
        return d.id !== exceptId && d.name.trim().toLowerCase() === k;
      })
    )
      return tr('A custom field named "{n}" already exists', { n: n });

    return null;
  }
  function cleanOptions(kind, options) {
    if (!CHOICE[kind]) return [];

    var out = [],
      seen = {};
    (options || []).forEach(function (o) {
      var s = String(o).trim().slice(0, 60);

      if (s && !seen[s.toLowerCase()]) {
        seen[s.toLowerCase()] = 1;
        out.push(s);
      }
    });

    if (!out.length) throw new Error(tr('Add at least one option'));

    return out.slice(0, 50);
  }
  // Value to store (a string), or null to clear it.
  function cleanValue(def, v) {
    if (v == null || v === '' || v === false || (Array.isArray(v) && !v.length)) return null;

    switch (def.kind) {
      case 'text':
      case 'longtext':
      case 'url':
        return String(v).trim().slice(0, 5000) || null;
      case 'number':
        if (!isFinite(Number(v))) throw new Error(tr('Enter a number'));

        return String(Number(v));
      case 'date':
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) throw new Error(tr('Use a date like 2026-10-24'));

        return String(v);
      case 'checkbox':
        return v ? '1' : null;
      case 'choice':
        if (def.options.indexOf(String(v)) < 0) throw new Error(tr('Not one of the options'));

        return String(v);
      case 'multichoice': {
        var a = []
          .concat(v)
          .map(String)
          .filter(function (x) {
            return def.options.indexOf(x) >= 0;
          });
        return a.length ? JSON.stringify(a) : null;
      }
      default:
        throw new Error(tr('Unknown field kind'));
    }
  }
  function parseValue(def, raw) {
    if (raw == null) return def.kind === 'multichoice' ? [] : def.kind === 'checkbox' ? false : '';

    if (def.kind === 'multichoice') {
      try {
        return JSON.parse(raw);
      } catch (e) {
        return [];
      }
    }

    if (def.kind === 'checkbox') return raw === '1';

    return raw;
  }
  function show(def, value) {
    if (def.kind === 'checkbox') return value ? tr('Yes') : '';

    if (def.kind === 'multichoice') return (value || []).join(', ');

    return value == null ? '' : String(value);
  }
  return {
    KINDS: KINDS,
    TARGETS: TARGETS,
    ENTITY: ENTITY,
    BUILTIN: BUILTIN,
    CHOICE: CHOICE,
    nameError: nameError,
    cleanOptions: cleanOptions,
    cleanValue: cleanValue,
    parseValue: parseValue,
    show: show
  };
});
