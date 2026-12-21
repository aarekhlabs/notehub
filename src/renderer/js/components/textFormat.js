// Text formatting beyond bold and italic, shared by the Visual and Markdown editors: highlight, underline, superscript and
// subscript (Markdown ==x==, ++x++, ^x^, ~x~), the Text style popup (font, size, color and background, saved as an allowed
// <span style>), and alignment of blocks (saved as ::: center ... ::: blocks). See shared/markdown.js for the syntax.
// In the Visual editor these are TipTap marks and nodes (shared/richSchema.js); this file has the popup and the shortcuts.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    U = NH.util;
  // Light colors that keep text readable, for highlights and text backgrounds.
  const HIGHLIGHTS = ['#fff3a3', '#ffd8a8', '#ffc9c9', '#fcc2d7', '#e5dbff', '#c6d9ff', '#bde8d2', '#d3f9d8', '#e9ecef'];
  const SIZES = [
    ['0.85em', NH.tr('Small')],
    ['', NH.tr('Normal')],
    ['1.25em', NH.tr('Large')],
    ['1.6em', NH.tr('Huge')]
  ];
  // The app's font list, written so it passes the style allow-list (no var()).
  const fonts = () =>
    NH.FONTS.filter(([key]) => key !== 'default').map(([key, label, css]) => [
      key === 'mono' ? 'ui-monospace, Menlo, Consolas, monospace' : css,
      label
    ]);

  const styleText = (map) =>
    Object.keys(map)
      .filter((key) => map[key])
      .map((key) => key + ': ' + map[key])
      .join('; ');

  // The Text style popup. Every choice applies at once through onApply(style); Clear style calls onClear.
  function stylePopup(anchor, start, { onApply, onClear, onClose }) {
    document.querySelectorAll('.ts-pop').forEach((old) => old.remove());
    const state = { ...start },
      pop = h('div', { class: 'ts-pop', role: 'dialog', 'aria-label': NH.tr('Text style') });
    const keep = (e) => e.preventDefault();
    const apply = (patch) => {
      Object.assign(state, patch);
      onApply({ ...state });
      draw();
    };
    const swatch = (value, key, label) =>
      h('button', {
        type: 'button',
        class: 'swatch' + ((state[key] || '') === value ? ' on' : '') + (value ? '' : ' none'),
        title: label || value,
        'aria-label': label || value,
        style: value ? { background: value } : null,
        onmousedown: keep,
        onclick: () => apply({ [key]: value })
      });
    const close = () => {
      pop.remove();
      document.removeEventListener('mousedown', away, true);
      document.removeEventListener('keydown', escape, true);
      onClose && onClose();
    };
    const away = (e) => {
      if (!pop.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) close();
    };
    const escape = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    function draw() {
      pop.replaceChildren(
        h('div', { class: 'eyebrow' }, NH.tr('Font')),
        NH.ui.select(
          [{ value: '', label: NH.tr('Default') }, ...fonts().map(([value, label]) => ({ value, label }))],
          state['font-family'] || '',
          (v) => apply({ 'font-family': v })
        ),
        h('div', { class: 'eyebrow' }, NH.tr('Size')),
        h(
          'div',
          { class: 'row wrap' },
          SIZES.map(([value, label]) =>
            h(
              'button',
              {
                type: 'button',
                class: 'chip' + ((state['font-size'] || '') === value ? ' on' : ''),
                onmousedown: keep,
                onclick: () => apply({ 'font-size': value })
              },
              label
            )
          )
        ),
        h('div', { class: 'eyebrow' }, NH.tr('Color')),
        h('div', { class: 'swatches' }, swatch('', 'color', NH.tr('Default color')), U.TAG_COLORS.slice(0, 17).map((c) => swatch(c, 'color'))),
        h('div', { class: 'eyebrow' }, NH.tr('Background')),
        h(
          'div',
          { class: 'swatches' },
          swatch('', 'background-color', NH.tr('No background')),
          [...HIGHLIGHTS, ...U.TAG_COLORS.slice(0, 10)].map((c) => swatch(c, 'background-color'))
        ),
        h(
          'div',
          { class: 'row' },
          NH.ui.btn(
            NH.tr('Clear style'),
            () => {
              onClear();
              close();
            },
            { sm: true }
          ),
          h('span', { class: 'grow' }),
          NH.ui.btn(NH.tr('Done'), close, { sm: true, kind: 'primary' })
        )
      );
    }
    draw();
    document.body.append(pop);
    const r = anchor.getBoundingClientRect(),
      below = r.bottom + 6 + pop.offsetHeight <= window.innerHeight - 8;
    pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8)) + 'px';
    pop.style.top = Math.max(8, below ? r.bottom + 6 : r.top - pop.offsetHeight - 6) + 'px';
    document.addEventListener('mousedown', away, true);
    document.addEventListener('keydown', escape, true);
  }

  // Google Docs shortcuts: Cmd/Ctrl+Shift+H highlight, +U underline, +. superscript, +, subscript, Shift+L/E/R/J align.
  const ALIGN_KEYS = { l: 'left', e: 'center', r: 'right', j: 'justify' };
  function keyAction(e) {
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return null;

    const k = e.key.toLowerCase();

    if (e.shiftKey) return k === 'h' ? { tag: 'mark', md: '==' } : ALIGN_KEYS[k] ? { align: ALIGN_KEYS[k] } : null;

    return { u: { tag: 'ins', md: '++' }, '.': { tag: 'sup', md: '^' }, ',': { tag: 'sub', md: '~' } }[k] || null;
  }

  NH.textFormat = {
    HIGHLIGHTS,
    keyAction,
    styleText,
    stylePopup
  };
})();
