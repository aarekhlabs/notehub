// Sidebar: the navigation list (lists, wikis, types, documents, people, tags) and its sections.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;
  const { NODE_ICON, SORT_ICON, LOGO } = NH.iconKit;
  let sidebar = null;
  let appInfo = { fullVersion: '0.1.0' };

  api.app.info().then((info) => {
    appInfo = info;
    if (sidebar) drawSidebar();
  }).catch(() => {});

  // People and tag order: favorites first (optional), then by name, count, when created, or (tags) when last added to
  // something. Kept in settings (tagSort, peopleSort) and shared by the sidebar and the All tags / All people pages.
  const FACET = {
    tags: { key: 'tagSort', noun: 'tags', choices: ['name', 'count', 'created', 'used'] },
    people: { key: 'peopleSort', noun: 'people', choices: ['name', 'count', 'created'] }
  };
  const sortCfg = (kind) => ({ by: 'count', favFirst: true, ...(NH.store.state.settings[FACET[kind].key] || {}) });
  const sortFacet = (kind, rows) => {
    const c = sortCfg(kind),
      nm = (a, b) => a.name.localeCompare(b.name),
      ts = (k) => (a, b) => String(b[k] || '').localeCompare(String(a[k] || '')) || nm(a, b);
    const by =
      { name: nm, count: (a, b) => (b.count || 0) - (a.count || 0) || nm(a, b), created: ts('created_at'), used: ts('last_used_at') }[
        c.by
      ] || nm;
    return rows.slice().sort((a, b) => (c.favFirst ? (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) : 0) || by(a, b));
  };
  const sortMenu = (kind, e) => {
    const f = FACET[kind],
      r = e.currentTarget.getBoundingClientRect(),
      c = sortCfg(kind),
      set = (patch) => NH.store.saveSettings({ [f.key]: { ...c, ...patch } });
    const choice = {
      name: { label: NH.tr('By name') },
      count: { label: NH.tr('By count'), title: NH.tr('Most used first') },
      created: { label: NH.tr('Recently created'), title: NH.tr('Newest first') },
      used: { label: NH.tr('Recently used'), title: NH.tr('Tags added to something most recently first, even if the tag is old') }
    };
    ui.menu(r.left, r.bottom, [
      {
        label: NH.tr('Favorites first'),
        checked: c.favFirst,
        onClick: () => set({ favFirst: !c.favFirst }),
        title: NH.tr('Starred {noun} stay at the top, whichever order is chosen', { noun: f.noun })
      },
      { sep: true },
      ...f.choices.map((k) => ({ ...choice[k], checked: c.by === k, onClick: () => set({ by: k }) }))
    ]);
  };
  // The few the sidebar shows: every starred one, the rest of the first `size` in the chosen order, and the open one.
  const topFacet = (sorted, size, isOn, usable) => {
    const stars = sorted.filter((x) => x.favorite).length,
      room = Math.max(0, size - stars);
    let n = 0;
    const top = sorted.filter((x) => x.favorite || (usable(x) && n++ < room));
    const cur = sorted.find(isOn);

    if (cur && !top.includes(cur)) top.push(cur);

    return top;
  };
  NH.facets = { sort: sortFacet, sortMenu, sortCfg };
  // Which top-level lists and folders the sidebar shows is decided in sidebarNodes() below.
  // A tag with a color shows its label as a colored pill.
  const tagRow = (t, row) => {
    const l = row.querySelector('.lbl');

    if (t.color && l) {
      l.classList.add('tag-lbl', 'colored');
      Object.assign(l.style, { background: t.color, color: U.inkOn(t.color) });
    }

    return row;
  };
  // Item types that are switched on (Settings > Features): whiteboards can be switched off.
  NH.enabledTypes = () =>
    U.CONTENT_TYPES.filter(
      (t) =>
        (t !== 'whiteboard' || NH.store.state.settings.whiteboardsEnabled !== false) &&
        (t !== 'table' || NH.store.state.settings.tablesEnabled === true)
    );
  let wikiNames = [];
  // The wikis shown in the sidebar (the Wiki section only exists when it is switched on in Settings).
  function loadWikis() {
    if (!NH.store.state.settings.wikiEnabled) {
      wikiNames = [];
      return;
    }

    api.wiki
      .wikis()
      .then((n) => {
        if (JSON.stringify(n) !== JSON.stringify(wikiNames)) {
          wikiNames = n;
          drawSidebar();
        }
      })
      .catch(() => {});
  }
  // Favorite wikis first, then by name (same rule as lists, people and tags).
  const wikiSorted = () =>
    wikiNames
      .slice()
      .sort((a, b) => (NH.wikiFav.hasWiki(b) ? 1 : 0) - (NH.wikiFav.hasWiki(a) ? 1 : 0) || a.localeCompare(b));
  const newWiki = async () => {
    const n = await ui.prompt(NH.tr('New wiki'), NH.tr('Wiki name'));

    if (!n || !n.trim()) return;

    try {
      await api.wiki.createWiki(n.trim());
      wikiNames = await api.wiki.wikis();
      NH.wikiOpen(n.trim(), '');
      drawSidebar();
    } catch (e) {
      ui.fail(e);
    }
  };
  const emptyHint = (a) => (a.length ? a : [h('div', { class: 'sb-hint' }, NH.tr('No lists yet. Click + to start.'))]);
  // Top-level lists and folders, plus starred ones from deeper in the tree. Favorites first, then name.
  const sidebarNodes = (all) =>
    all
      .filter((l) => l.parent_id == null || l.favorite)
      .sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || a.name.localeCompare(b.name));

  const COLL_KEY = 'nh-collapsed',
    shown = {};
  const collapsed = (() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(COLL_KEY)) || []);
    } catch (e) {
      return new Set();
    }
  })();
  function toggle(k) {
    if (collapsed.has(k)) collapsed.delete(k);
    else collapsed.add(k);

    try {
      localStorage.setItem(COLL_KEY, JSON.stringify([...collapsed]));
    } catch (e) {
      /* ignore */
    }

    drawSidebar();
  }

  const zeroShown = {};
  // Collapsible sidebar section. Long sections either page ("Show more", batches of N) or scroll on hover, per settings.
  // With hideZero, rows whose count is zero are hidden until "Show all"; the selected row always stays.
  function section(key, label, all, onAdd, opts = {}) {
    all.forEach((n) => n.classList.add('in'));
    const set = NH.store.state.settings,
      size = Math.max(1, Number(set.sidebarPageSize) || 5),
      scroll = set.sidebarOverflow === 'scroll';
    const closed = collapsed.has(key);
    const head = h(
      'div',
      {
        class: 'nav-sec eyebrow' + (closed ? ' closed' : ''),
        role: 'button',
        tabindex: 0,
        'aria-expanded': String(!closed),
        onclick: () => toggle(key),
        onkeydown: (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggle(key);
          }
        }
      },
      h('span', { class: 'chev' }),
      label,
      opts.sort
        ? h('button', {
            class: 'add sortbtn',
            type: 'button',
            title: opts.sortLabel || NH.tr('Sort'),
            'aria-label': opts.sortLabel || NH.tr('Sort'),
            html: SORT_ICON,
            onclick: (e) => {
              e.stopPropagation();
              opts.sort(e);
            }
          })
        : null,
      onAdd
        ? h(
            'button',
            {
              class: 'add',
              title: NH.tr('Add'),
              onclick: (e) => {
                e.stopPropagation();
                onAdd(e);
              }
            },
            '+'
          )
        : null
    );

    if (closed) return [head];

    // People and tags: a fixed top list and an "All …" row that opens their page instead of paging.
    if (opts.fixed) return [head, ...all, opts.more].filter(Boolean);

    const isZero = (n) => n.dataset.zero === '1';
    const zeros = opts.hideZero ? all.filter((n) => isZero(n) && !n.classList.contains('on')) : [];
    const nodes = opts.hideZero && !zeroShown[key] ? all.filter((n) => !zeros.includes(n)) : all;
    const zeroBtn =
      opts.hideZero && (zeros.length || (zeroShown[key] && all.some(isZero)))
        ? h(
            'button',
            {
              class: 'nav in more',
              onclick: () => {
                zeroShown[key] = !zeroShown[key];
                drawSidebar();
              }
            },
            zeroShown[key] ? NH.tr('Hide empty') : NH.tr('Show all'),
            zeroShown[key] ? null : h('span', { class: 'n' }, String(zeros.length))
          )
        : null;

    if (scroll) {
      const long = nodes.length > size;
      return [
        head,
        h(
          'div',
          { class: 'nav-list' + (long ? ' scrolls' : ''), style: long ? { maxHeight: size * 28 + 'px' } : null },
          nodes
        ),
        zeroBtn
      ].filter(Boolean);
    }

    let count = shown[key] || size;
    const act = nodes.map((n) => n.classList.contains('on')).lastIndexOf(true);

    if (act >= count) count = act + 1;

    const out = [head, ...nodes.slice(0, count)];

    if (nodes.length > count)
      out.push(
        h(
          'button',
          {
            class: 'nav in more',
            onclick: () => {
              shown[key] = Math.min(nodes.length, count + size);
              drawSidebar();
            }
          },
          NH.tr('Show more'),
          h('span', { class: 'n' }, String(nodes.length - count))
        )
      );
    else if (nodes.length > size)
      out.push(
        h(
          'button',
          {
            class: 'nav in more',
            onclick: () => {
              shown[key] = size;
              drawSidebar();
            }
          },
          NH.tr('Show less')
        )
      );

    if (zeroBtn) out.push(zeroBtn);

    return out;
  }

  function drawSidebar() {
    NH.tooltips.hide();
    const st = NH.store.state,
      r = NH.router.parse(),
      top = sidebar.scrollTop,
      rc = st.resourceCounts || {},
      cnt = st.counts || {},
      total = Object.values(cnt).reduce((a, b) => a + b, 0),
      showAll = !!(st.settings && st.settings.showAllSections),
      vis = (c) => showAll || !!c;
    const on = (name, arg) =>
      (r.name === name || (name === 'board' && r.name === 'upcoming')) &&
      (arg === undefined || String(r.arg) === String(arg));
    const star = (v, fn) => ({ on: !!v, toggle: () => fn(!v).then(() => NH.store.refreshMeta()) });
    const size = Math.max(1, Number(st.settings.sidebarPageSize) || 5);
    // "All tags (42)" / "All people (17)": shown once there are more than the sidebar keeps, or while that page is open.
    const allRow = (kind, total) =>
      total > size || on(kind)
        ? h(
            'button',
            {
              type: 'button',
              class: 'nav in more all-' + kind + (on(kind) ? ' on' : ''),
              onclick: () => NH.router.go(kind)
            },
            kind === 'tags' ? NH.tr('All tags') : NH.tr('All people'),
            h('span', { class: 'n' }, String(total))
          )
        : null;
    const item = (label, name, arg, count, dot, fav, node, onMenu) =>
      h(
        'div',
        {
          'data-zero': count ? null : '1',
          class: 'nav' + (on(name, arg) ? ' on' : ''),
          role: 'link',
          tabindex: 0,
          onclick: () => NH.router.go(name, arg),
          onkeydown: (e) => {
            if (e.key === 'Enter') NH.router.go(name, arg);
          },
          oncontextmenu: onMenu
            ? (e) => {
                e.preventDefault();
                onMenu(e);
              }
            : node
              ? (e) => {
                  e.preventDefault();
                  NH.nodeMenu.open(e, node, {
                    onChange: () => NH.router.refresh(),
                    onOpen: (id) => NH.router.go('list', id),
                    onNewItem: (it) => NH.router.go('list', node.id, it.id)
                  });
                }
              : null
        },
        dot ? h('span', { class: 'nicon', html: NODE_ICON[dot] || NODE_ICON.list }) : null,
        h('span', { class: 'lbl' }, label),
        count ? h('span', { class: 'n' }, count) : null,
        fav
          ? h(
              'button',
              {
                class: 'star' + (fav.on ? ' on' : ''),
                title: fav.on ? NH.tr('Remove from favorites') : NH.tr('Add to favorites'),
                'aria-pressed': String(fav.on),
                onclick: (e) => {
                  e.stopPropagation();
                  fav.toggle();
                }
              },
              fav.on ? '\u2605' : '\u2606'
            )
          : null
      );
    clear(sidebar);
    NH.dom.add(sidebar, [
      h(
        'div',
        { class: 'brand' },
        h('span', { class: 'logo', html: LOGO }),
        h('b', { class: 'wordmark' }, NH.tr('Note Hub')),
        h('div', { class: 'brand-sub' },
          h('span', 'local'),
          h('span', { class: 'brand-version' }, 'v' + appInfo.fullVersion)
        )
      ),
      NH.workspaceSwitch(),
      item(NH.tr('Dashboard'), 'dashboard'),
      vis(cnt.task || on('board')) && item(NH.tr('Board view'), 'board'),
      vis(cnt.task || on('calendar')) && item(NH.tr('Calendar'), 'calendar'),
      st.settings.projectsEnabled ? item(NH.tr('Gantt'), 'gantt') : null,
      vis(cnt.task || on('review')) && item(NH.tr('Weekly review'), 'review'),
      vis(total || on('all')) && item(NH.tr('Everything'), 'all'),
      section(
        'lists',
        NH.tr('Lists'),
        emptyHint(
          sidebarNodes(st.lists).map((l) =>
            item(
              l.name,
              'list',
              l.id,
              l.count || '',
              l.kind,
              star(l.favorite, (v) => api.lists.update(l.id, { favorite: v })),
              l
            )
          )
        ),
        (e) => NH.nodeMenu.plus(e)
      ),
      st.settings.wikiEnabled
        ? section(
            'wikis',
            NH.tr('Wiki'),
            wikiNames.length
              ? wikiSorted().map((w) =>
                  item(
                    w,
                    'wiki',
                    w,
                    '',
                    'wiki',
                    star(NH.wikiFav.hasWiki(w), (v) => NH.wikiFav.setWiki(w, v))
                  )
                )
              : [h('div', { class: 'sb-hint' }, NH.tr('No wikis yet. Click + to start.'))],
            newWiki
          )
        : null,
      !vis(total)
        ? null
        : section(
            'types',
            NH.tr('Types'),
            NH.enabledTypes().map((t) => item(U.TYPES[t].plural, 'type', t, (st.counts || {})[t] || '', t)),
            null,
            { hideZero: true }
          ),
      !vis(rc.all)
        ? null
        : section(
            'resources',
            NH.t('nav.documents'),
            [
              ['all', NH.t('nav.allDocuments')],
              ...Object.keys(U.RESOURCE_KINDS).map((k) => [k, U.RESOURCE_KINDS[k].label])
            ].map(([k, l]) => item(l, 'resource', k, rc[k] || '', k)),
            null,
            { hideZero: true }
          ),
      !vis(st.people.length)
        ? null
        : section(
            'people',
            NH.tr('People'),
            topFacet(
              sortFacet('people', st.people),
              size,
              (p) => on('person', p.id),
              (p) => showAll || p.count > 0
            ).map((p) =>
              item(
                p.name,
                'person',
                p.id,
                p.count || '',
                'person',
                star(p.favorite, (v) => api.people.update(p.id, { favorite: v }))
              )
            ),
            async () => {
              const n = await ui.prompt(NH.tr('New person'), NH.tr('Full name'));

              if (n) {
                const p = await api.people.create({ name: n });
                await NH.store.refreshMeta();
                NH.router.go('person', p.id);
              }
            },
            { fixed: true, sort: (e) => sortMenu('people', e), sortLabel: NH.tr('Sort people'), more: allRow('people', st.people.length) }
          ),
      st.tags.length
        ? section(
            'tags',
            NH.tr('Tags'),
            topFacet(sortFacet('tags', st.tags), size, (t) => on('tag', t.name), () => true).map((t) =>
              tagRow(
                t,
                item(
                  '#' + t.name,
                  'tag',
                  t.name,
                  t.count,
                  false,
                  star(t.favorite, (v) => api.tags.update(t.name, { favorite: v })),
                  null,
                  (e) => NH.tagMenu(e, t)
                )
              )
            ),
            null,
            { fixed: true, sort: (e) => sortMenu('tags', e), sortLabel: NH.tr('Sort tags'), more: allRow('tags', st.tags.length) }
          )
        : null,
      h(
        'div',
        { style: { marginTop: 'auto', paddingTop: '16px' } },
        item(NH.tr('Settings'), 'settings', undefined, '', 'settings')
      )
    ]);
    sidebar.scrollTop = top;
    loadWikis();
  }

  NH.sidebar = {
    // Makes the <nav> element once, at start-up.
    create() {
      sidebar = h('nav', { class: 'sidebar' });
      NH.tooltips.wireSidebar(sidebar);
      return sidebar;
    },
    draw: drawSidebar
  };
})();
