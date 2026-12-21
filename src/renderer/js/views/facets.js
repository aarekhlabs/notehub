// All tags and All people: every tag or person, with a search box and the same sort as the sidebar. The sidebar keeps
// only a few of each; this page is where the rest are found. Picking one opens its page, as the sidebar does.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;

  const KIND = {
    tags: {
      title: NH.tr('All tags'),
      find: NH.tr('Find a tag'),
      none: NH.tr('No tags yet. Add one to a note or task with #.'),
      noMatch: NH.tr('No tags match.'),
      rows: () => NH.store.state.tags,
      label: (t) => '#' + t.name,
      open: (t) => NH.router.go('tag', t.name),
      fav: (t, v) => api.tags.update(t.name, { favorite: v }),
      menu: (e, t) => NH.tagMenu(e, t),
      key: (t) => t.name
    },
    people: {
      title: NH.tr('All people'),
      find: NH.tr('Find a person'),
      none: NH.tr('No people yet. Click New person, or type @ in a note.'),
      noMatch: NH.tr('No people match.'),
      rows: () => NH.store.state.people,
      label: (p) => p.name,
      open: (p) => NH.router.go('person', p.id),
      fav: (p, v) => api.people.update(p.id, { favorite: v }),
      menu: null,
      key: (p) => String(p.id)
    }
  };

  function facetPage(kind) {
    const k = KIND[kind];
    let query = '';
    const input = h('input', {
      type: 'search',
      class: 'search facet-q',
      placeholder: k.find,
      'aria-label': k.find,
      oninput: () => {
        query = input.value.trim().toLowerCase();
        draw();
      },
      onkeydown: (e) => {
        if (e.key !== 'Enter') return;

        const first = shown()[0];

        if (first) k.open(first);
      }
    });
    const count = h('span', { class: 'facet-count' }),
      list = h('div', { class: 'facet-list', role: 'list', 'aria-label': k.title });
    const sortBtn = ui.btn('', (e) => NH.facets.sortMenu(kind, e), { sm: true, text: true });
    sortBtn.classList.add('sort-btn');
    const sortNames = { name: 'Name', count: NH.tr('Count'), created: NH.tr('Recently created'), used: NH.tr('Recently used') };
    const newPerson =
      kind === 'people'
        ? ui.btn(NH.tr('New person'), async () => {
            const n = await ui.prompt(NH.tr('New person'), NH.tr('Full name'));

            if (!n) return;

            const p = await api.people.create({ name: n });
            await NH.store.refreshMeta();
            NH.router.go('person', p.id);
          })
        : null;
    const el = h(
      'div',
      { class: 'page facet-page' },
      h('div', { class: 'eyebrow' }, kind === 'tags' ? NH.tr('Tags') : NH.tr('People')),
      h('h1', null, k.title),
      h('div', { class: 'row facet-bar' }, input, sortBtn, newPerson),
      count,
      list
    );

    const shown = () =>
      NH.facets.sort(kind, k.rows()).filter((x) => !query || x.name.toLowerCase().includes(query));

    function row(x) {
      const lbl = h('span', { class: 'lbl' }, k.label(x));

      if (kind === 'tags' && x.color) {
        lbl.classList.add('tag-lbl', 'colored');
        Object.assign(lbl.style, { background: x.color, color: U.inkOn(x.color) });
      }

      return h(
        'div',
        {
          class: 'facet-row',
          role: 'listitem',
          'data-key': k.key(x),
          tabindex: 0,
          onclick: () => k.open(x),
          onkeydown: (e) => {
            if (e.key === 'Enter') k.open(x);
          },
          oncontextmenu: k.menu
            ? (e) => {
                e.preventDefault();
                k.menu(e, x);
              }
            : null
        },
        kind === 'people' ? h('span', { class: 'nicon', html: NH.iconKit.NODE_ICON.person }) : null,
        lbl,
        h('span', { class: 'facet-n', title: NH.tr('Items') }, String(x.count || 0)),
        h(
          'button',
          {
            type: 'button',
            class: 'star' + (x.favorite ? ' on' : ''),
            title: x.favorite ? NH.tr('Remove from favorites') : NH.tr('Add to favorites'),
            'aria-pressed': String(!!x.favorite),
            onclick: (e) => {
              e.stopPropagation();
              k.fav(x, !x.favorite).then(() => NH.store.refreshMeta());
            }
          },
          x.favorite ? '★' : '☆'
        )
      );
    }

    function draw() {
      const all = k.rows(),
        rows = shown();
      sortBtn.textContent = NH.tr('Sort: {value}', { value: sortNames[NH.facets.sortCfg(kind).by] });
      const noun = (n) => (kind === 'tags' ? (n === 1 ? ' tag' : ' tags') : n === 1 ? ' person' : ' people');
      count.textContent = query ? rows.length + ' of ' + all.length + noun(all.length) : all.length + noun(all.length);
      clear(list);

      if (!rows.length) list.append(h('div', { class: 'facet-empty' }, all.length ? k.noMatch : k.none));
      else list.append(...rows.map(row));
    }

    // Starring, sorting or renaming elsewhere changes the store; redraw without losing the search.
    const off = NH.store.on(() => (el.isConnected ? draw() : off && off()));
    el.cleanup = () => off && off();
    draw();
    requestAnimationFrame(() => input.focus());
    return el;
  }

  NH.views.tags = () => facetPage('tags');
  NH.views.people = () => facetPage('people');
})();
