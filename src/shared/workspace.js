// Workspace names. One rule for every operating system: no reserved Windows names, none of the characters / \ : * ? " < > | or control characters,
// no leading or trailing dot or space. The folder name is a shortened, simplified version of the display name.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.workspaceLib = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  var MAX_NAME = 60,
    MAX_FOLDER = 40;
  var BAD = /[\/\\:*?"<>|\u0000-\u001f]/;
  var RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
  function invalidName(n) {
    n = String(n == null ? '' : n);

    if (!n.trim()) return tr('Give the workspace a name');

    if (n.length > MAX_NAME) return tr('A workspace name can be up to {MAX_NAME} characters', { MAX_NAME: MAX_NAME });

    if (BAD.test(n)) return tr('A workspace name cannot contain / \\ : * ? " < > | or control characters');

    if (/^[. ]|[. ]$/.test(n)) return tr('A workspace name cannot start or end with a dot or space');

    if (RESERVED.test(n.split('.')[0].trim()))
      return tr('"{name}" is a reserved name on Windows. Choose another', { name: n.split('.')[0].trim() });

    return null;
  }
  // The folder for a name: simplified, at most 40 characters, not reserved, not already taken (case-insensitive).
  function slug(name, taken) {
    var s = String(name || '')
      .trim()
      .replace(/[^\p{L}\p{N}._ -]+/gu, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^[-. ]+|[-. ]+$/g, '')
      .slice(0, MAX_FOLDER)
      .replace(/[-. ]+$/g, '');

    if (!s || RESERVED.test(s.split('.')[0])) s = 'workspace';

    var set = {};
    (taken || []).forEach(function (t) {
      set[String(t).toLowerCase()] = 1;
    });
    var base = s,
      i = 2;

    while (set[s.toLowerCase()]) {
      var suf = '-' + i++;
      s = base.slice(0, MAX_FOLDER - suf.length) + suf;
    }

    return s;
  }
  return { invalidName: invalidName, slug: slug, MAX_NAME: MAX_NAME, MAX_FOLDER: MAX_FOLDER };
});
