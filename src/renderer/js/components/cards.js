// Shared page-card helpers: collapsible cards (state is remembered, Settings gives the first-time default) and a color chooser.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    U = NH.util,
    ui = NH.ui;
  const KEY = 'nh-card-state';
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || {};
    } catch (e) {
      return {};
    }
  };

  // Click the card's title to fold it. The first child of the card is its header row.
  // openByDefault: cards that hold the page's main content start open (Settings can still change it for the four listed cards).
  NH.collapsible = (el, key, openByDefault) => {
    const st = read(),
      def =
        ((NH.store.state.settings.cardDefaults || {})[key] || (openByDefault ? 'expanded' : 'collapsed')) ===
        'collapsed';
    el.classList.add('collapsible');
    el.dataset.fold = key;

    if (key in st ? st[key] : def) el.classList.add('collapsed');

    el.addEventListener('click', (e) => {
      const hd = el.firstElementChild;

      if (!hd || !hd.contains(e.target) || !e.target.closest('h3')) return;

      const c = el.classList.toggle('collapsed'),
        s = read();
      s[key] = c;

      try {
        localStorage.setItem(KEY, JSON.stringify(s));
      } catch (err) {
        /* ignore */
      }
    });
    return el;
  };
  // Opens the folded card around node (and remembers it), so something just added is not hidden: + Tag, a new link.
  NH.unfold = (node) => {
    const c = node && node.closest && node.closest('.collapsible');

    if (!c || !c.classList.contains('collapsed')) return;

    c.classList.remove('collapsed');
    const s = read();
    s[c.dataset.fold] = false;

    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch (err) {
      /* ignore */
    }
  };
  // The Description | Graph block: the page's main content, so it has no card frame and does not fold. The two titles sit
  // above the editor, which runs the full width of the page. (open and onToggle are accepted for old callers and ignored.)
  NH.descCard = ({ tab, onTab, body }) => {
    const title = (k, l) =>
      h(
        'button',
        {
          type: 'button',
          class: 'dg-title' + (tab === k ? ' on' : ''),
          'aria-pressed': String(tab === k),
          onclick: () => tab !== k && onTab(k)
        },
        l
      );
    const block = h('div', { class: 'dg-card' }, h('div', { class: 'row dg-head' }, title('details', NH.tr('Description')), title('graph', NH.tr('Graph'))));

    if (body) block.append(body);

    return block;
  };
  // Changing a card's default in Settings forgets what was remembered for that card, so the new default shows straight away.
  NH.resetCard = (key) => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY)) || {};
      delete s[key];
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch (e) {
      /* ignore */
    }
  };
  NH.resetCardState = () => {
    try {
      localStorage.removeItem(KEY);
    } catch (e) {
      /* ignore */
    }
  };

  // Same palette as tags: 20 colors, colors you added, or any color (which is saved with yours).
  NH.colorDialog = ({ title, current, onPick }) => {
    const custom = NH.store.state.settings.tagCustomColors || [];
    let m;
    const pick = (c) => {
      m.close();
      onPick(c);
    };
    const sw = (c) =>
      h('button', {
        class: 'swatch' + (current && current.toLowerCase() === c.toLowerCase() ? ' on' : ''),
        type: 'button',
        title: c,
        'aria-label': NH.tr('Color {c}', { c: c }),
        style: { background: c },
        onclick: () => pick(c)
      });
    const picker = h('input', { type: 'color', value: current || '#3e63dd', style: { display: 'none' } });
    picker.addEventListener('change', async () => {
      const c = picker.value.toLowerCase();

      if (![...U.TAG_COLORS, ...custom].map((x) => x.toLowerCase()).includes(c))
        await NH.store.saveSettings({ tagCustomColors: [...custom, c].slice(-20) });

      pick(c);
    });
    m = ui.modal({
      title,
      width: 420,
      actions: [{ label: NH.tr('Close') }],
      body: h(
        'div',
        { style: { display: 'grid', gap: '10px' } },
        h('div', { class: 'eyebrow' }, NH.tr('Colors')),
        h('div', { class: 'swatches' }, U.TAG_COLORS.map(sw)),
        custom.length
          ? [h('div', { class: 'eyebrow' }, NH.tr('Your colors')), h('div', { class: 'swatches' }, custom.map(sw))]
          : null,
        h(
          'div',
          { class: 'row wrap' },
          ui.btn(NH.tr('Choose any color\u2026'), () => picker.click(), { sm: true }),
          current ? ui.btn(NH.tr('Remove color'), () => pick(null), { sm: true }) : null
        ),
        picker
      )
    });
  };
})();
