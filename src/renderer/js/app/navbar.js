// Top-bar navigation: Back and Next (with a history menu on right-click), the path row under the top bar,
// and the keys and mouse side buttons that move through the history kept by core/router.js.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    ui = NH.ui,
    NAV = NH.navigation;
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const KEYS = mac ? { back: 'Cmd+[', forward: 'Cmd+]' } : { back: 'Alt+Left', forward: 'Alt+Right' };

  // What the breadcrumb needs to name things, read from the shared state at draw time.
  const context = (extra) => ({
    lists: NH.store.state.lists || [],
    people: NH.store.state.people || [],
    types: NH.util.TYPES,
    resourceLabel: (kind) => (NH.util.RESOURCE_KINDS[kind] || { label: kind }).label,
    settingsLabel: (key) => (NH.settingsSectionLabel ? NH.settingsSectionLabel(key) : key),
    startView: NH.store.state.settings.startView || 'dashboard',
    ...extra
  });
  // Item titles are fetched once per id and kept for this session; a rename is picked up by the next redraw.
  const titles = new Map();
  async function itemInfo(id) {
    if (!titles.has(id)) titles.set(id, NH.api.items.get(id).catch(() => null));

    const item = await titles.get(id);
    return item ? { title: item.title || NH.tr('Untitled'), listId: item.list_id || null } : null;
  }
  const open = (route) => NH.router.go(route.name, route.arg, route.sel, { page: route.page, node: route.node });

  function historyMenu(direction, e) {
    e.preventDefault();
    const entries = NH.router.entries(direction);

    if (!entries.length) return;

    ui.menu(
      e.clientX,
      e.clientY,
      entries.map((entry) => ({
        label: entry.label || crumbText(NAV.parseHash(entry.key)),
        onClick: () => NH.router.jump(entry.offset)
      }))
    );
  }
  // A short name for a history entry whose page never finished naming itself.
  const crumbText = (route) =>
    NAV.trail(route, context())
      .map((c) => c.label)
      .join(' \u203a ');

  NH.navBar = function () {
    const button = (name, direction, run) => {
      const b = ui.act(name, run);
      const text = ui.actText(name) + ' (' + KEYS[direction] + ')';
      b.title = text;
      b.setAttribute('aria-label', text);
      b.classList.add('nav-' + direction);
      b.addEventListener('contextmenu', (e) => historyMenu(direction, e));
      return b;
    };
    const back = button('navBack', 'back', () => NH.router.back());
    const forward = button('navForward', 'forward', () => NH.router.forward());
    const group = h('div', { class: 'nav-hist', role: 'group', 'aria-label': NH.tr('History') }, back, forward);
    const crumbs = h('nav', { class: 'crumbs', 'aria-label': NH.tr('Breadcrumb') });
    // The path has its own full-width row under the top bar.
    const bar = h('div', { class: 'crumbbar' }, crumbs);
    let drawn = 0,
      trail = [];

    const state = () => {
      back.disabled = !NH.router.canBack();
      forward.disabled = !NH.router.canForward();
    };
    async function draw() {
      const ticket = ++drawn,
        route = NH.router.parse(),
        first = NAV.trail(route, context());
      paint(first);

      if (!route.sel) return NH.router.label(joined(first));

      const info = await itemInfo(route.sel);

      if (ticket !== drawn) return;

      paint(NAV.trail(route, context(info ? { itemTitle: info.title, itemListId: info.listId } : {})));

      if (info) NH.router.label(info.title);
    }
    const joined = (list) => list.map((c) => c.label).join(' \u203a ');
    const crumbEl = (crumb, last) =>
      crumb.route
        ? h('button', { type: 'button', class: 'crumb', title: crumb.label, onclick: () => open(crumb.route) }, crumb.label)
        : h(
            'span',
            { class: 'crumb' + (last ? ' here' : ''), title: crumb.label, 'aria-current': last ? 'page' : null },
            crumb.label
          );
    // "…" stands for the crumbs that do not fit; its menu lists them, so every level stays one click away.
    const moreEl = (hidden) =>
      h(
        'button',
        {
          type: 'button',
          class: 'crumb crumb-more',
          title: NH.tr('Show the rest of the path'),
          'aria-label': NH.tr('Show the rest of the path'),
          'aria-haspopup': 'menu',
          onclick: (e) =>
            ui.menu(
              e.currentTarget,
              0,
              hidden.map((crumb) => ({ label: crumb.label, disabled: !crumb.route, onClick: () => open(crumb.route) }))
            )
        },
        '\u2026'
      );
    // Draws the trail with `hide` crumbs after the first one folded into "…".
    function render(hide) {
      clear(crumbs);
      const shown = hide ? [trail[0], null, ...trail.slice(1 + hide)] : trail;
      shown.forEach((crumb, i) => {
        if (i) crumbs.append(h('span', { class: 'crumb-sep', 'aria-hidden': 'true' }, '\u203a'));

        crumbs.append(crumb ? crumbEl(crumb, i === shown.length - 1) : moreEl(trail.slice(1, 1 + hide)));
      });
    }
    // Folds crumbs from the middle until the path fits; the first crumb and the page itself always stay.
    // While measuring nothing may shrink; afterwards only the page's own name is shortened, if it still does not fit.
    function fit() {
      let hide = 0;
      crumbs.classList.add('measuring');
      render(0);

      while (crumbs.scrollWidth > crumbs.clientWidth && hide < trail.length - 2) render(++hide);

      crumbs.classList.remove('measuring');
    }
    function paint(next) {
      trail = next;
      fit();
    }
    new ResizeObserver(() => fit()).observe(crumbs);

    NH.router.onChange(() => {
      state();
      draw();
    });
    // Names and titles change without a route change (renaming a list or an item): redraw from the new state.
    NH.store.on(() => draw());
    NH.on('data:changed', () => {
      titles.clear();
      draw();
    });
    state();
    return { group, bar };
  };

  // Alt+Left and Alt+Right (Cmd+[ and Cmd+] on macOS) and the mouse's side buttons, anywhere in the window.
  // On macOS the keys are left to text fields and editors, where Cmd+[ and Cmd+] change indentation.
  NH.navBar.wire = function () {
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.repeat) return;

      let direction = null;

      if (mac && e.metaKey && !e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === '[' || e.key === ']')) {
        const t = e.target;

        if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;

        direction = e.key === '[' ? 'back' : 'forward';
      } else if (!mac && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        if (e.key === 'ArrowLeft') direction = 'back';
        else if (e.key === 'ArrowRight') direction = 'forward';
      }

      if (!direction) return;

      e.preventDefault();
      direction === 'back' ? NH.router.back() : NH.router.forward();
    });
    // Buttons 3 and 4 are the side buttons. mousedown is stopped too so nothing else reads them as a click.
    const side = (e) => e.button === 3 || e.button === 4;
    document.addEventListener('mousedown', (e) => side(e) && e.preventDefault());
    document.addEventListener('mouseup', (e) => {
      if (!side(e)) return;

      e.preventDefault();
      e.button === 3 ? NH.router.back() : NH.router.forward();
    });
  };
})();
