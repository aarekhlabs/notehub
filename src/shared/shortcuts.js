// Editor keyboard shortcuts, written once: tooltips, menus and the / menu read their key text from here, so what is shown
// matches what the key handlers do. "Mod" is Cmd on macOS and Ctrl elsewhere; "Alt" is shown as Option on macOS.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.shortcuts = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Work in Visual and Markdown (Markdown writes the syntax).
  var BOTH = {
    bold: 'Mod+B',
    italic: 'Mod+I',
    link: 'Mod+K',
    undo: 'Mod+Z',
    redo: 'Mod+Shift+Z',
    highlight: 'Mod+Shift+H',
    underline: 'Mod+U',
    superscript: 'Mod+.',
    subscript: 'Mod+,',
    alignLeft: 'Mod+Shift+L',
    alignCenter: 'Mod+Shift+E',
    alignRight: 'Mod+Shift+R',
    alignJustify: 'Mod+Shift+J',
    cut: 'Mod+X',
    copy: 'Mod+C',
    paste: 'Mod+V',
    pastePlain: 'Mod+Shift+V',
    selectAll: 'Mod+A'
  };
  // TipTap's keys, so only in Visual.
  var VISUAL = {
    strike: 'Mod+Shift+S',
    code: 'Mod+E',
    h1: 'Mod+Alt+1',
    h2: 'Mod+Alt+2',
    h3: 'Mod+Alt+3',
    text: 'Mod+Alt+0',
    bullets: 'Mod+Shift+8',
    numbers: 'Mod+Shift+7',
    quote: 'Mod+Shift+B',
    codeBlock: 'Mod+Alt+C'
  };

  function isMac(platform) {
    return /Mac|iPhone|iPad|darwin/.test(String(platform || ''));
  }

  // "Mod+Shift+Z" as the person's keyboard says it: Ctrl+Shift+Z, or Cmd+Shift+Z on macOS.
  function format(combo, mac) {
    return String(combo)
      .split('+')
      .map(function (part) {
        if (part === 'Mod') return mac ? 'Cmd' : 'Ctrl';
        if (part === 'Alt') return mac ? 'Option' : 'Alt';
        return part;
      })
      .join('+');
  }

  // The shortcut text for an action, or '' when it has none in this editor. visual: true for the Visual editor.
  function keyFor(action, options) {
    var o = options || {},
      combo = BOTH[action] || (o.visual ? VISUAL[action] : '');
    return combo ? format(combo, o.mac) : '';
  }

  // "Label (Ctrl+B)": the tooltip form, with the key at the end.
  function withKey(label, action, options) {
    var key = keyFor(action, options);
    return key ? label + ' (' + key + ')' : label;
  }

  return { BOTH: BOTH, VISUAL: VISUAL, isMac: isMac, format: format, keyFor: keyFor, withKey: withKey };
});
