// Translation core, shared by the window, the main process and the shared modules. The English text is the key:
// tr('Save key') returns the active pack's translation of "Save key", or the English when the pack has none.
// Placeholders are named: tr('Installed {name}', { name: pack.name }). One sentence per call; never glue fragments.
// A language pack is { code, name, version, strings }; strings maps English text (or an older dotted key) to its translation.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.i18nCore = m;
    // Scripts that load before core/i18n.js (icons.js) can already translate; core/i18n.js sets the same functions.
    g.NH.tr = m.tr;
    g.NH.trKey = m.key;

    // In the window, the active pack is kept in local storage too, so text built while scripts load is translated
    // as well. The files in <root>/languages stay the source; the window refreshes this copy at start.
    try {
      var a = JSON.parse(g.localStorage.getItem('nh-lang-active'));

      if (a && a.code) m.use(a.code, a.strings);
    } catch (e) {
      /* no storage, or no pack */
    }
  }
})(typeof self !== 'undefined' ? self : this, function () {
  var own = Object.prototype.hasOwnProperty;
  var CODE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;
  var strings = {},
    code = 'en';

  // Puts named values into a text: fill('{n} items', { n: 3 }). Unknown names are left as they are.
  function fill(text, vars) {
    if (!vars) return text;

    return String(text).replace(/\{([A-Za-z0-9_]+)\}/g, function (m, k) {
      return own.call(vars, k) && vars[k] != null ? String(vars[k]) : m;
    });
  }
  function lookup(text) {
    return own.call(strings, text) && typeof strings[text] === 'string' && strings[text] ? strings[text] : null;
  }
  function tr(text, vars) {
    var s = lookup(text);
    return fill(s == null ? text : s, vars);
  }
  // The pack to use; English (no pack) when code is 'en' or empty.
  function use(c, s) {
    code = c && c !== 'en' ? c : 'en';
    strings = code !== 'en' && s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  }
  // The language for dates and numbers: the pack's code, or undefined (the computer's language) for English.
  function locale() {
    if (code === 'en') return undefined;

    try {
      return Intl.DateTimeFormat.supportedLocalesOf([code]).length ? code : undefined;
    } catch (e) {
      return undefined;
    }
  }
  // A pack as installed: only text values are kept. Returns null when it is not a pack.
  function clean(j) {
    if (!j || typeof j !== 'object' || Array.isArray(j)) return null;

    var c = String(j.code || ''),
      name = String(j.name || '').trim();

    if (!CODE.test(c) || !name || !j.strings || typeof j.strings !== 'object' || Array.isArray(j.strings)) return null;

    var out = {};
    Object.keys(j.strings).forEach(function (k) {
      if (typeof j.strings[k] === 'string') out[k] = j.strings[k];
    });
    return { code: c, name: name.slice(0, 80), version: Number(j.version) || 1, strings: out };
  }

  // Marks an English text that is kept as a key (a lookup name, a saved value) and translated where it is shown with
  // tr(key). Returns it unchanged; the extractor adds it to the catalog.
  function key(text) {
    return text;
  }

  return {
    tr: tr,
    key: key,
    fill: fill,
    lookup: lookup,
    use: use,
    current: function () {
      return code;
    },
    locale: locale,
    clean: clean,
    CODE: CODE
  };
});
