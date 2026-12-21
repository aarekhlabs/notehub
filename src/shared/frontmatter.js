// Item files: a JSON block between two "---" lines (the fields), then the markdown body. Plain text, easy to read in any editor.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.frontmatter = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  function format(meta, body) {
    return '---\n' + JSON.stringify(meta, null, 2) + '\n---\n\n' + (body || '');
  }
  // Returns { meta, body }, or null if the text is not in this format.
  function parse(text) {
    var m = /^---\n([\s\S]*?)\n---\n?\n?([\s\S]*)$/.exec(String(text).replace(/\r\n/g, '\n'));

    if (!m) return null;

    try {
      return { meta: JSON.parse(m[1]), body: m[2] };
    } catch (e) {
      return null;
    }
  }
  return { format: format, parse: parse };
});
