// Search across items, lists and (when the Wiki is on) wiki pages, in one ranked list. Filters: type, list, when changed;
// sort by best match or recently changed. The query syntax is shared/searchQuery.js; a misspelt word offers "Did you mean".
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;
  const SORT_KEY = 'nh-search-sort',
    SINCE = [
      ['', NH.tr('Any time')],
      ['1', NH.tr('Past day')],
      ['7', NH.tr('Past week')],
      ['31', NH.tr('Past month')],
      ['365', NH.tr('Past year')]
    ];
  const stored = (k, fallback) => {
    try {
      return localStorage.getItem(k) || fallback;
    } catch (e) {
      return fallback;
    }
  };

  NH.views.search = function (route) {
    let type = '',
      listId = '',
      since = '',
      sort = stored(SORT_KEY, 'best') === 'recent' ? 'recent' : 'best',
      seq = 0;
    const input = h('input', {
      type: 'search',
      class: 'search search-q',
      style: { maxWidth: '100%' },
      value: route.arg || '',
      placeholder: NH.tr('Search notes, tasks, wiki pages, documents…'),
      'aria-label': NH.tr('Search')
    });
    const hint = h(
      'div',
      { class: 'search-hint' },
      ...NH.trParts('Use {phrase}, {not}, {or}, {tag}, {person}, {type} and {list}.', {
        phrase: h('code', null, NH.tr('"exact phrase"')),
        not: h('code', null, '-word'),
        or: h('code', null, 'OR'),
        tag: h('code', null, '#tag'),
        person: h('code', null, '@person'),
        type: h('code', null, 'type:task'),
        list: h('code', null, 'in:list')
      })
    );
    const chips = h('div', { class: 'row wrap search-types' }),
      results = h('div', { class: 'search-results' });
    const listSel = ui.select(ui.listOptions(NH.tr('Any list')), '', (v) => {
      listId = v ? Number(v) : '';
      run();
    });
    listSel.setAttribute('aria-label', 'List');
    const sinceSel = ui.select(
      SINCE.map(([value, label]) => ({ value, label })),
      '',
      (v) => {
        since = v;
        run();
      }
    );
    sinceSel.setAttribute('aria-label', 'Changed');
    sinceSel.classList.add('search-since');
    const sortSel = ui.select(
      [
        { value: 'best', label: NH.tr('Best match') },
        { value: 'recent', label: NH.tr('Recently changed') }
      ],
      sort,
      (v) => {
        sort = v;

        try {
          localStorage.setItem(SORT_KEY, v);
        } catch (e) {
          /* kept for this visit */
        }

        run();
      }
    );
    sortSel.setAttribute('aria-label', 'Sort');
    sortSel.classList.add('search-sort');
    const el = h(
      'div',
      { class: 'page search-page' },
      h('div', { class: 'eyebrow' }, NH.tr('Search')),
      h('h1', null, NH.tr('Find anything')),
      input,
      hint,
      h('div', { class: 'row wrap search-filters' }, chips, listSel, sinceSel, sortSel),
      results
    );

    const hl = (s) =>
      U.escapeHtml(s || '')
        .replace(/\u0001/g, '<mark>')
        .replace(/\u0002/g, '</mark>');
    function drawChips() {
      clear(chips);
      const kinds = [['', NH.tr('All')], ...Object.keys(U.TYPES).map((k) => [k, U.TYPES[k].plural])];

      if (NH.store.state.settings.wikiEnabled) kinds.push(['wiki', NH.tr('Wiki pages')]);

      kinds.forEach(([v, l]) =>
        chips.append(
          h(
            'button',
            {
              type: 'button',
              class: 'chip' + (type === v ? ' on' : ''),
              'aria-pressed': String(type === v),
              onclick: () => {
                type = v;
                drawChips();
                run();
              }
            },
            l
          )
        )
      );
    }
    const card = (onclick, head, snippet) =>
      h(
        'div',
        { class: 'card search-hit', role: 'link', tabindex: 0, onclick, onkeydown: (e) => e.key === 'Enter' && onclick() },
        h('div', { class: 'row' }, ...head),
        snippet ? h('div', { class: 'm sm search-snippet', html: hl(snippet) }) : null
      );
    function hit(it) {
      if (it.kind === 'wiki')
        return card(
          () => NH.wikiOpen(it.wiki, it.path),
          [ui.pill(NH.tr('Wiki')), h('b', { class: 'grow' }, it.title), h('span', { class: 'm sm' }, it.wiki + ' / ' + it.path)],
          it.snippet
        );

      if (it.node)
        return card(() => NH.router.go('list', it.id), [ui.pill(it.type === 'folder' ? NH.tr('Folder') : NH.tr('List')), h('b', { class: 'grow' }, it.title)]);

      return card(
        () => NH.openItem(it.id),
        [
          ui.typeBadge(it.type),
          h('b', { class: 'grow' }, it.title),
          it.list_id ? ui.pill(NH.store.listName(it.list_id)) : null,
          it.type === 'task' ? ui.dueChip(it) : null
        ],
        it.snippet
      );
    }
    async function run() {
      const q = input.value,
        mine = ++seq;

      if (!q.trim()) {
        clear(results);
        results.append(ui.empty(NH.tr('Type to search. Document text is searched for plain-text files.')));
        return;
      }

      const r = await api.search.full(q, {
        type: type || undefined,
        listId: listId || undefined,
        sort,
        since: since ? new Date(Date.now() - Number(since) * 86400000).toISOString() : undefined
      });

      if (mine !== seq) return;

      clear(results);
      const n = r.results.length;
      results.append(
        h(
          'div',
          { class: 'm sm search-count' },
          r.total > n ? NH.tr('Showing {n} of {total} results', { n: n, total: r.total }) : n === 1 ? NH.tr('1 result') : NH.tr('{n} results', { n: n })
        )
      );

      if (r.suggestion)
        results.append(
          h(
            'div',
            { class: 'search-suggest' },
            ...NH.trParts('Did you mean {suggestion}?', {
              suggestion: h(
                'button',
                {
                  type: 'button',
                  class: 'linklike',
                  onclick: () => {
                    input.value = r.suggestion;
                    run();
                    input.focus();
                  }
                },
                r.suggestion
              )
            })
          )
        );

      if (!n) results.append(ui.empty(NH.tr('No matches.')));

      r.results.forEach((it) => results.append(hit(it)));
    }
    input.addEventListener('input', U.debounce(run, 200));
    drawChips();
    run();
    setTimeout(() => input.focus(), 0);
    return el;
  };
})();
