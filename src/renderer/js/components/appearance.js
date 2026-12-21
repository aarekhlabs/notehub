// Text appearance (size, font, line and paragraph spacing), the theme button and the help dialog.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    ui = NH.ui,
    t = NH.t;
  NH.FONTS = [
    ['default', NH.tr('Geist (default)'), 'var(--font-sans)'],
    ['system', NH.tr('System UI'), "system-ui, -apple-system, 'Segoe UI', sans-serif"],
    ['arial', NH.tr('Arial'), 'Arial, Helvetica, sans-serif'],
    ['verdana', NH.tr('Verdana'), 'Verdana, Geneva, sans-serif'],
    ['tahoma', NH.tr('Tahoma'), 'Tahoma, Geneva, sans-serif'],
    ['trebuchet', NH.tr('Trebuchet MS'), "'Trebuchet MS', sans-serif"],
    ['georgia', NH.tr('Georgia'), 'Georgia, serif'],
    ['times', NH.tr('Times New Roman'), "'Times New Roman', Times, serif"],
    ['palatino', NH.tr('Palatino'), "Palatino, 'Palatino Linotype', serif"],
    ['courier', NH.tr('Courier New'), "'Courier New', Courier, monospace"],
    ['mono', NH.tr('Monospace'), 'var(--font-mono)']
  ];
  NH.APPEARANCE = { fontSize: 14, fontFace: 'default' };
  // The editor's own text settings. Size and font can follow the app (null); line height and paragraph spacing apply to notes only.
  NH.EDITOR_TEXT = { fontSize: null, fontFace: null, lineHeight: 1.5, paraSpacing: 0.5, highlight: '#fff3a3' };
  // The note text settings with the defaults filled in. Settings and the applied styles both read this, so they cannot differ.
  NH.editorText = () => ({ ...NH.EDITOR_TEXT, ...(NH.store.state.settings.editorText || {}) });
  const faceCss = (k) => (NH.FONTS.find((x) => x[0] === k) || NH.FONTS[0])[2];
  NH.applyAppearance = () => {
    const st = NH.store.state.settings,
      a = { ...NH.APPEARANCE, ...(st.appearance || {}) };
    const e = NH.editorText(),
      s = document.documentElement.style;
    const tz = document.getElementById('toasts');

    if (tz) tz.dataset.pos = st.toastPosition || 'bottom-right';

    s.setProperty('--ui-fs', a.fontSize + 'px');
    s.setProperty('--ui-font', faceCss(a.fontFace));

    if (e.fontSize) s.setProperty('--ed-fs', e.fontSize + 'px');
    else s.removeProperty('--ed-fs');

    if (e.fontFace) s.setProperty('--ed-font', faceCss(e.fontFace));
    else s.removeProperty('--ed-font');

    s.setProperty('--ed-lh', String(e.lineHeight));
    s.setProperty('--ed-para', e.paraSpacing + 'em');
    s.setProperty('--ed-mark', e.highlight);
    s.setProperty('--ed-mark-ink', NH.util.inkOn(e.highlight));
    // Width of a classic scroll bar (0 with overlay scroll bars), so a kept gutter can be evened out.
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;top:-200px;width:100px;height:100px;overflow:scroll';
    document.body.append(probe);
    s.setProperty('--scrollbar-w', probe.offsetWidth - probe.clientWidth + 'px');
    probe.remove();
  };

  const ICON = NH.iconSets.theme;
  const sysDark = () => !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  const shown = () => {
    const v = NH.store.state.settings.theme || 'system';
    return v === 'system' ? (sysDark() ? 'dark' : 'light') : v;
  };

  NH.themeButton = () => {
    const b = h('button', {
      type: 'button',
      class: 'btn icon',
      title: t('app.theme'),
      'aria-label': t('app.theme'),
      'aria-haspopup': 'menu'
    });
    const paint = () => {
      b.innerHTML = ICON[shown()] || ICON.light;
    };
    paint();
    NH.store.on(paint);
    b.addEventListener('click', () => {
      const r = b.getBoundingClientRect(),
        cur = NH.store.state.settings.theme || 'system';
      ui.menu(
        r.right - 170,
        r.bottom + 4,
        ['light', 'dark', 'solarized', 'system'].map((k) => ({
          label: t('theme.' + k),
          checked: cur === k,
          onClick: () => NH.store.saveSettings({ theme: k })
        }))
      );
    });
    return b;
  };

  NH.helpDialog = () => {
    const rows = [
      ['Ctrl+K', NH.tr('Search everything')],
      ['Alt+Left  /  Alt+Right', NH.tr('Back and Next through the pages you opened (Cmd+[ and Cmd+] on a Mac); also the mouse side buttons')],
      ['Ctrl+N', NH.tr('New note in the open list, or in General (Cmd+N on a Mac)')],
      ['/', NH.tr('Insert a block: table, chart, form, diagram, image, date, link')],
      ['@name', NH.tr('Mention a person')],
      ['#tag', NH.tr('Add a tag')],
      ['[[', NH.tr('Link to a note or task by title')],
      ['nh:', NH.tr('Link to any item, list, document, wiki page or heading')],
      [NH.tr('Right-click'), NH.tr('Cut, copy and paste; on a block: edit or delete it')],
      [NH.tr('Paste an image'), NH.tr('Saves it as a document and inserts it; click it to set size and alignment')],
      [NH.tr('Enter twice'), NH.tr('Leaves a block, list, quote or code block; in a nested list, steps back a level')],
      ['Tab', NH.tr('Nests a list item under the one above')],
      ['Ctrl+K in a note', NH.tr('Adds a link')],
      ['Ctrl+Shift+H', NH.tr('Highlight (==text==)')],
      ['Ctrl+U', NH.tr('Underline (++text++)')],
      ['Ctrl+.  /  Ctrl+,', NH.tr('Superscript (^x^) / subscript (~x~)')],
      ['Ctrl+Shift+L E R J', NH.tr('Align left, center, right, justify (::: blocks)')],
      [NH.tr('Mac'), NH.tr('Use Cmd instead of Ctrl')]
    ];
    ui.modal({
      title: t('help.title'),
      width: 560,
      body: h(
        'div',
        { style: { display: 'grid', gap: '6px' } },
        rows.map(([k, v]) => h('div', { class: 'help-row' }, h('kbd', null, k), h('span', null, v)))
      ),
      actions: [
        { label: NH.tr('Settings'), onClick: () => NH.router.go('settings', 'appearance') },
        { label: NH.tr('Close'), kind: 'primary' }
      ]
    });
  };
  NH.helpButton = () =>
    h('button', {
      type: 'button',
      class: 'btn icon',
      title: t('app.help'),
      'aria-label': t('app.help'),
      html: ICON.help,
      onclick: NH.helpDialog
    });
})();
