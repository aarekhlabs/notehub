// Wiki: pick a wiki, a page tree on the left, the page on the right. Pages are plain .md files in <base>/wikis/<wiki>/.
// Pages nest, and a name is unique inside its parent. No graph, tags or fields; just files.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api,
    W = NH.wikiLib;
  const KEY = 'nh-wiki-sel',
    OPEN = 'nh-wiki-open';
  const load = (k, d) => {
    try {
      return JSON.parse(localStorage.getItem(k)) || d;
    } catch (e) {
      return d;
    }
  };
  const store = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {
      /* ignore */
    }
  };

  // Used by links to wiki pages anywhere in the app.
  // The page is part of the route (#/wiki/<wiki>?page=<path>), so Back and Next return to it.
  NH.wikiOpen = (wiki, page) => {
    store(KEY, { wiki, page });
    NH.router.go('wiki', wiki, null, { page: page || '' });
  };

  // Favorites live in settings (wikiFav): wiki names, and pages as "wiki/path". Renaming or deleting keeps them in step.
  const FV = () => {
    const f = NH.store.state.settings.wikiFav || {};
    return { wikis: (f.wikis || []).slice(), pages: (f.pages || []).slice() };
  };
  const putFV = (f) => NH.store.saveSettings({ wikiFav: f });
  const under = (k, from) => k === from || k.indexOf(from + '/') === 0;
  NH.wikiFav = {
    hasWiki: (w) => FV().wikis.includes(w),
    hasPage: (w, p) => FV().pages.includes(w + '/' + p),
    pagesOf: (w) =>
      FV()
        .pages.filter((k) => k.indexOf(w + '/') === 0)
        .map((k) => k.slice(w.length + 1)),
    setWiki(w, on) {
      const f = FV();
      f.wikis = f.wikis.filter((x) => x !== w);

      if (on) f.wikis.push(w);

      return putFV(f);
    },
    setPage(w, p, on) {
      const f = FV(),
        k = w + '/' + p;
      f.pages = f.pages.filter((x) => x !== k);

      if (on) f.pages.push(k);

      return putFV(f);
    },
    renamePage(w, from, to) {
      const f = FV(),
        a = w + '/' + from;
      f.pages = f.pages.map((k) => (under(k, a) ? w + '/' + to + k.slice(a.length) : k));
      return putFV(f);
    },
    dropPage(w, p) {
      const f = FV(),
        a = w + '/' + p;
      f.pages = f.pages.filter((k) => !under(k, a));
      return putFV(f);
    },
    renameWiki(o, n) {
      const f = FV();
      f.wikis = f.wikis.map((x) => (x === o ? n : x));
      f.pages = f.pages.map((k) => (k.indexOf(o + '/') === 0 ? n + k.slice(o.length) : k));
      return putFV(f);
    },
    dropWiki(w) {
      const f = FV();
      f.wikis = f.wikis.filter((x) => x !== w);
      f.pages = f.pages.filter((k) => k.indexOf(w + '/') !== 0);
      return putFV(f);
    }
  };
  const ago = (ms) => {
    if (!ms) return '';

    const m = Math.round((Date.now() - ms) / 60000);

    if (m < 1) return NH.tr('just now');

    if (m < 60) return NH.tr('{n} min ago', { n: m });

    const hr = Math.round(m / 60);

    if (hr < 24) return NH.tr('{n} h ago', { n: hr });

    const d = Math.round(hr / 24);
    return d < 8 ? NH.tr('{n} d ago', { n: d }) : new Date(ms).toLocaleDateString(NH.i18n.locale(), { month: 'short', day: 'numeric' });
  };
  const FILTERS = [
    ['all', NH.tr('All pages')],
    ['favorites', NH.tr('Favorites')],
    ['recent', NH.tr('Newest and changed')]
  ];

  NH.views.wiki = function (route) {
    const saved = load(KEY, {}),
      open = new Set(load(OPEN, []));
    let wikis = [],
      wiki = route.arg || saved.wiki || '',
      page =
        route.page != null ? route.page : saved.wiki === (route.arg || saved.wiki) ? saved.page || '' : '',
      // Set when the reader opens a page, so the change becomes a Back step; the page's own picks replace the current step.
      moved = false,
      // This page's draw; a stale page (one you already left) must not rewrite the history.
      navToken = NH.router.token(),
      tree = [],
      editor = null,
      pending = null;

    if (route.page != null && wiki) store(KEY, { wiki, page });

    const head = h('div', { class: 'tree-head' }),
      body = h('div', { class: 'ws-items' }),
      detailEl = h('div', { class: 'ws-detail' });
    const pane = h('div', { class: 'ws-list' }, head, body);
    pane.append(
      ui.splitter({
        target: () => pane,
        cssVar: '--list-w',
        min: 240,
        max: 640,
        def: 340,
        style: { right: '-4px' },
        fold: { host: () => el, cls: 'pane-collapsed', btn: '.list-toggle' }
      })
    );
    const el = h('div', { class: 'ws' }, pane, detailEl);
    el.append(
      ui.edgeToggle({
        key: 'nh-wiki-collapsed',
        cls: 'pane-collapsed',
        host: el,
        label: NH.tr('the page list'),
        extra: 'list-toggle'
      })
    );
    let filter = load('nh-wiki-filter', 'all'),
      q = '',
      hits = null,
      mtimes = {};
    const searchIn = h('input', {
      type: 'search',
      class: 'wk-search',
      placeholder: NH.tr('Search this wiki'),
      'aria-label': NH.tr('Search this wiki'),
      oninput: (e) => {
        q = e.target.value;
        runSearch();
      }
    });
    let searchTimer = null;
    function runSearch() {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(async () => {
        hits = q.trim() && wiki ? await api.wiki.find(wiki, q.trim()) : null;
        drawBody();
      }, 180);
    }
    const fail = (e) => ui.fail(e);
    const select = (p) => {
      page = p;
      moved = true;
      store(KEY, { wiki, page });
      drawBody();
      drawDetail();
    };
    const flat = (ns, out = []) => {
      ns.forEach((n) => {
        out.push(n);
        flat(n.children, out);
      });
      return out;
    };
    const find = (p) => flat(tree).find((n) => n.path === p);

    const save = U.debounce(async () => {
      if (pending == null) return;

      const v = pending;
      pending = null;

      try {
        await api.wiki.write(wiki, page, v);
        mtimes[page] = Date.now();
      } catch (e) {
        fail(e);
      }
    }, 600);
    const flush = async () => {
      if (pending != null) {
        const v = pending;
        pending = null;
        await api.wiki.write(wiki, page, v);
      }
    };

    async function reload() {
      wikis = await api.wiki.wikis();
      NH.store.refreshMeta && NH.store.refreshMeta();

      if (!wikis.includes(wiki)) {
        wiki = wikis[0] || '';
        page = '';
      }

      tree = wiki ? await api.wiki.tree(wiki) : [];
      mtimes = wiki ? (await api.wiki.meta(wiki)) || {} : {};

      if (q.trim() && wiki) hits = await api.wiki.find(wiki, q.trim());

      if (page && !find(page)) page = '';

      drawHead();
      drawBody();
      await drawDetail();
    }
    async function ask(title, label, init) {
      const n = await ui.prompt(title, label, init || '');
      return n == null ? null : n.trim();
    }
    async function addPage(parent) {
      const n = await ask(parent ? NH.tr('New sub-page') : NH.tr('New page'), NH.tr('Page name'));

      if (!n) return;

      try {
        const p = await api.wiki.createPage(wiki, parent || '', n);

        if (parent) open.add(parent);

        store(OPEN, [...open]);
        page = p;
        moved = true;
        store(KEY, { wiki, page });
        await reload();
      } catch (e) {
        fail(e);
      }
    }
    async function renamePage(p) {
      const n = await ask(NH.tr('Rename page'), NH.tr('Page name'), p.split('/').pop());

      if (!n || n === p.split('/').pop()) return;

      try {
        await flush();
        const to = await api.wiki.renamePage(wiki, p, n);
        await NH.wikiFav.renamePage(wiki, p, to);

        if (page === p || page.startsWith(p + '/')) page = to + page.slice(p.length);

        store(KEY, { wiki, page });
        await reload();
      } catch (e) {
        fail(e);
      }
    }
    async function delPage(p) {
      const kids = find(p) ? flat(find(p).children).length : 0;

      if (
        !(await ui.confirm(
          (!kids ? NH.tr('Delete "{name}"? This deletes the files.', { name: p.split('/').pop() }) : kids === 1 ? NH.tr('Delete "{name}" and its 1 sub-page? This deletes the files.', { name: p.split('/').pop() }) : NH.tr('Delete "{name}" and its {n} sub-pages? This deletes the files.', { name: p.split('/').pop(), n: kids })),
          NH.tr('Delete')
        ))
      )
        return;

      try {
        pending = null;
        await api.wiki.deletePage(wiki, p);
        await NH.wikiFav.dropPage(wiki, p);

        if (page === p || page.startsWith(p + '/')) page = '';

        store(KEY, { wiki, page });
        await reload();
      } catch (e) {
        fail(e);
      }
    }
    async function moveBy(p, d) {
      const parent = p.split('/').slice(0, -1).join('/'),
        sibs = (parent ? find(parent).children : tree).map((n) => n.name),
        i = sibs.indexOf(p.split('/').pop()),
        j = i + d;

      if (j < 0 || j >= sibs.length) return;

      [sibs[i], sibs[j]] = [sibs[j], sibs[i]];

      try {
        await api.wiki.reorder(wiki, parent, sibs);
        await reload();
      } catch (e) {
        fail(e);
      }
    }
    const wikiMenu = (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      ui.menu(r.left, r.bottom, [
        {
          label: NH.tr('New wiki\u2026'),
          onClick: async () => {
            const n = await ask(NH.tr('New wiki'), NH.tr('Wiki name'));

            if (!n) return;

            try {
              await api.wiki.createWiki(n);
              wiki = n;
              page = '';
              await reload();
            } catch (err) {
              fail(err);
            }
          }
        },
        {
          label: NH.tr('Rename wiki\u2026'),
          disabled: !wiki,
          onClick: async () => {
            const n = await ask(NH.tr('Rename wiki'), NH.tr('Wiki name'), wiki);

            if (!n || n === wiki) return;

            try {
              await flush();
              const old = wiki;
              wiki = await api.wiki.renameWiki(wiki, n);
              await NH.wikiFav.renameWiki(old, wiki);
              await reload();
            } catch (err) {
              fail(err);
            }
          }
        },
        { sep: true },
        {
          label: NH.tr('Delete wiki\u2026'),
          danger: true,
          disabled: !wiki,
          onClick: async () => {
            if (
              !(await ui.confirm(NH.tr('Delete the wiki "{wiki}" and all its pages? This deletes the files.', { wiki: wiki }), NH.tr('Delete')))
            )
              return;

            try {
              pending = null;
              const gone = wiki;
              await api.wiki.deleteWiki(wiki);
              await NH.wikiFav.dropWiki(gone);
              wiki = '';
              page = '';
              await reload();
            } catch (err) {
              fail(err);
            }
          }
        }
      ]);
    };
    const FUNNEL = NH.iconSets.funnel;
    const filterMenu = (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      ui.menu(
        r.left,
        r.bottom,
        FILTERS.map(([k, l]) => ({
          label: l,
          checked: filter === k,
          onClick: () => {
            filter = k;
            store('nh-wiki-filter', k);
            drawHead();
            drawBody();
          }
        }))
      );
    };
    const favBtn = (on, onToggle, title) =>
      h(
        'button',
        {
          class: 'wk-star' + (on ? ' on' : ''),
          type: 'button',
          title: on ? NH.tr('Remove from favorites') : title,
          'aria-label': on ? NH.tr('Remove from favorites') : title,
          'aria-pressed': String(!!on),
          onclick: (e) => {
            e.stopPropagation();
            onToggle();
          }
        },
        on ? '\u2605' : '\u2606'
      );
    const togglePage = async (p) => {
      await NH.wikiFav.setPage(wiki, p, !NH.wikiFav.hasPage(wiki, p));
      drawBody();
    };
    function drawHead() {
      clear(head);
      const fav = wiki && NH.wikiFav.hasWiki(wiki),
        lab = FILTERS.find(([k]) => k === filter)[1];
      const kids = [
        h(
          'div',
          { class: 'row' },
          h('h2', { class: 'grow' }, wiki || NH.tr('Wiki')),
          wiki
            ? favBtn(
                fav,
                async () => {
                  await NH.wikiFav.setWiki(wiki, !fav);
                  drawHead();
                },
                NH.tr('Add this wiki to favorites')
              )
            : null,
          wiki
            ? h('button', {
                class: 'btn sm' + (filter !== 'all' ? ' on' : ''),
                type: 'button',
                title: NH.tr('Filter pages: {lab}', { lab: lab }),
                'aria-label': NH.tr('Filter pages'),
                html: FUNNEL,
                onclick: filterMenu
              })
            : null,
          ui.btn('\u22ef', wikiMenu, { sm: true, title: NH.tr('Wiki options') }),
          wiki ? ui.btn(NH.tr('+ Page'), () => addPage(''), { sm: true, kind: 'primary' }) : null
        ),
        wiki ? searchIn : null,
        wiki && filter !== 'all'
          ? h(
              'div',
              { class: 'row m sm', style: { gap: '6px' } },
              h('span', null, NH.tr('Showing: {lab}', { lab: lab })),
              h(
                'button',
                {
                  class: 'xbtn',
                  type: 'button',
                  title: NH.tr('Show all pages'),
                  'aria-label': NH.tr('Show all pages'),
                  onclick: () => {
                    filter = 'all';
                    store('nh-wiki-filter', 'all');
                    drawHead();
                    drawBody();
                  }
                },
                '\u00d7'
              )
            )
          : null
      ];
      head.append(...kids.filter(Boolean));
    }
    const menuFor = (n) => (e) => {
      e.preventDefault();
      const fv = NH.wikiFav.hasPage(wiki, n.path);
      ui.menu(e.clientX, e.clientY, [
        { label: fv ? NH.tr('Remove from favorites') : NH.tr('Add to favorites'), onClick: () => togglePage(n.path) },
        { sep: true },
        { label: NH.tr('New sub-page\u2026'), onClick: () => addPage(n.path) },
        { label: NH.tr('Rename\u2026'), onClick: () => renamePage(n.path) },
        { label: NH.tr('Move up'), onClick: () => moveBy(n.path, -1) },
        { label: NH.tr('Move down'), onClick: () => moveBy(n.path, 1) },
        { sep: true },
        { label: NH.tr('Delete\u2026'), danger: true, onClick: () => delPage(n.path) }
      ]);
    };
    function row(n, depth, out) {
      const isOpen = open.has(n.path),
        kids = n.children.length > 0,
        fv = NH.wikiFav.hasPage(wiki, n.path);
      out.push(
        h(
          'div',
          {
            class: 'trow wk-row' + (page === n.path ? ' sel' : ''),
            style: { paddingLeft: 8 + depth * 16 + 'px' },
            onclick: () => select(n.path),
            ondblclick: () => {
              if (kids) {
                if (isOpen) open.delete(n.path);
                else open.add(n.path);

                store(OPEN, [...open]);
                drawBody();
              }
            },
            oncontextmenu: menuFor(n)
          },
          kids
            ? h('button', {
                class: 'chev2' + (isOpen ? ' open' : ''),
                type: 'button',
                'aria-label': isOpen ? NH.tr('Collapse') : NH.tr('Expand'),
                onclick: (e) => {
                  e.stopPropagation();

                  if (isOpen) open.delete(n.path);
                  else open.add(n.path);

                  store(OPEN, [...open]);
                  drawBody();
                }
              })
            : h('span', { class: 'chev2 none' }),
          ui.typeBadge('note'),
          h('span', { class: 'nm' }, n.name),
          favBtn(fv, () => togglePage(n.path), NH.tr('Add to favorites')),
          h(
            'button',
            {
              class: 'xbtn wk-add',
              type: 'button',
              title: NH.tr('New sub-page'),
              'aria-label': NH.tr('New sub-page'),
              onclick: (e) => {
                e.stopPropagation();
                addPage(n.path);
              }
            },
            '+'
          )
        )
      );

      if (isOpen) n.children.forEach((c) => row(c, depth + 1, out));
    }
    // Flat rows for Favorites, Newest and changed, and search results: the name, then where it lives (and when it changed).
    function flatRow(p, extra) {
      const parts = p.split('/'),
        where = parts.length > 1 ? parts.slice(0, -1).join(' / ') : NH.tr('Top level'),
        fv = NH.wikiFav.hasPage(wiki, p);
      return h(
        'div',
        {
          class: 'trow wk-row wk-flat' + (page === p ? ' sel' : ''),
          onclick: () => select(p),
          oncontextmenu: menuFor({ path: p })
        },
        ui.typeBadge('note'),
        h(
          'div',
          { class: 'grow', style: { minWidth: 0 } },
          h('div', { class: 'nm' }, parts[parts.length - 1]),
          h('div', { class: 'm sm wk-sub' }, [extra, where].filter(Boolean).join(' \u00b7 '))
        ),
        favBtn(fv, () => togglePage(p), NH.tr('Add to favorites'))
      );
    }
    function drawBody() {
      const out = [],
        all = flat(tree).map((n) => n.path),
        exists = new Set(all);
      let paths = null,
        msg = '';

      if (hits) {
        paths = hits.map((x) => x.path);

        if (filter === 'favorites') paths = paths.filter((p) => NH.wikiFav.hasPage(wiki, p));

        msg = NH.tr('No pages match.');
      } else if (filter === 'favorites') {
        paths = NH.wikiFav.pagesOf(wiki).filter((p) => exists.has(p));
        msg = NH.tr('No favorite pages yet. Use the star on a page.');
      } else if (filter === 'recent') {
        paths = all.slice();
        msg = NH.tr('No pages yet.');
      }

      if (paths && (filter === 'recent' || (hits && filter === 'recent')))
        paths.sort((x, y) => (mtimes[y] || 0) - (mtimes[x] || 0) || x.localeCompare(y));
      else if (paths && filter === 'favorites')
        paths.sort((x, y) => x.split('/').pop().localeCompare(y.split('/').pop()));

      if (paths) {
        if (filter === 'recent' && !hits) paths = paths.slice(0, 30);

        const snip = {};
        (hits || []).forEach((x) => {
          snip[x.path] = x.snippet;
        });
        paths.forEach((p) => out.push(flatRow(p, filter === 'recent' ? ago(mtimes[p]) : '')));

        if (hits)
          out.forEach((el, i) => {
            const s = snip[paths[i]];

            if (s) el.querySelector('.wk-sub').textContent = s;
          });

        if (!out.length) out.push(h('div', { class: 'm', style: { padding: '12px 14px' } }, msg));
      } else {
        tree.forEach((n) => row(n, 0, out));

        if (!out.length)
          out.push(
            h(
              'div',
              { class: 'm', style: { padding: '12px 14px' } },
              wiki ? NH.tr('No pages yet. Use + Page to write the first one.') : NH.tr('No wiki yet.')
            )
          );
      }

      clear(body);
      body.append(...out);
    }

    async function drawDetail() {
      await flush();
      NH.router.note('wiki', wiki, null, wiki ? { page } : null, { replace: !moved, token: navToken });
      moved = false;
      clear(detailEl);
      editor = null;
      const root = h('div', { class: 'detail' });
      detailEl.append(root);

      if (!wiki) {
        root.append(
          h('h2', null, NH.tr('Wiki')),
          h(
            'div',
            { class: 'm', style: { margin: '6px 0 12px' } },
            wikis.length
              ? NH.tr('Pick a wiki.')
              : NH.tr('A wiki is a folder of pages you can nest and link from any note, task or list. Create the first one to start.')
          ),
          ui.btn(NH.tr('New wiki'), wikiMenu, { kind: 'primary' })
        );
        return;
      }

      if (!page) {
        root.append(
          h('h2', null, wiki),
          h(
            'div',
            { class: 'm', style: { margin: '6px 0 12px' } },
            tree.length ? NH.tr('Pick a page on the left.') : NH.tr('This wiki has no pages yet.')
          ),
          ui.btn(NH.tr('+ Page'), () => addPage(''), { kind: 'primary' })
        );
        return;
      }

      const p = page,
        text = await api.wiki.read(wiki, p),
        parts = p.split('/'),
        // Tags, People and Linked items, shared with items (C4); the editor's @mention and #tag add to them (C5).
        pageSecs = await NH.wikiPageSections({ wiki, path: p });
      root.append(
        // The wiki and parent pages are in the path row above, so the header holds just the page name.
        h(
          'div',
          { class: 'row wrap page-head' },
          ui.typeBadge('note'),
          h('h1', { class: 'grow page-title' }, parts[parts.length - 1]),
          // The buttons wrap below the title as one group when the pane is narrow.
          h(
            'span',
            { class: 'page-acts' },
          ui.btn(
            NH.wikiFav.hasPage(wiki, p) ? NH.tr('\u2605 Favorite') : NH.tr('\u2606 Favorite'),
            async () => {
              await NH.wikiFav.setPage(wiki, p, !NH.wikiFav.hasPage(wiki, p));
              drawBody();
              drawDetail();
            },
            { sm: true }
          ),
          ui.btn(
            NH.tr('Copy link'),
            () => {
              NH.ui.copy ? NH.ui.copy(W.link(wiki, p)) : navigator.clipboard.writeText(W.link(wiki, p));
              ui.toast(NH.tr('Link copied'));
            },
            { sm: true }
          ),
          ui.btn(NH.tr('+ Sub-page'), () => addPage(p), { sm: true }),
          ui.btn(NH.tr('Rename'), () => renamePage(p), { sm: true }),
          ui.btn(NH.tr('Delete'), () => delPage(p), { sm: true, kind: 'danger' })
          )
        )
      );
      editor = NH.MarkdownEditor({
        value: text,
        view: NH.store.state.settings.editorView,
        ctx: { wiki, path: p, addPerson: pageSecs.addPerson, addTag: pageSecs.addTag },
        subPages: () => {
          const pages = (nodes) =>
            nodes.map((n) => ({ name: n.name, kind: 'page', href: W.href(wiki, n.path), children: pages(n.children || []) }));
          return { pages: pages((find(p) || {}).children || []), empty: NH.tr('No sub-pages yet. Add one with Add a sub-page.') };
        },
        onInput: (t) => {
          pending = t;
          save();
        },
        onViewChange: (v) => NH.store.saveSettings({ editorView: v }),
        ...NH.resources.hooks(null),
        onNodeClick: (id) => NH.router.go('list', id),
        onResourceClick: NH.resources.hooks(null).onResourceClick,
        onWikiClick: async (title) => {
          const r = (await api.search.query(title)).find(
            (x) => !x.node && x.title.toLowerCase() === title.toLowerCase()
          );

          if (r) NH.openItem(r.id);
        }
      });
      root.append(editor);
      const sec = [];
      const ol = NH.markdown.outline(text);

      if (ol.length)
        sec.push(
          NH.collapsible(
            h(
              'div',
              { class: 'card' },
              h(
                'div',
                { class: 'row', style: { marginBottom: '8px' } },
                h('h3', { style: { margin: 0 } }, NH.tr('On this page \u00b7 {n}', { n: ol.length }))
              ),
              ol.map((x) =>
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'outline-row',
                    style: { paddingLeft: (x.level - 1) * 14 + 'px' },
                    title: NH.tr('Go to this heading'),
                    onclick: () => editor.goTo(x.slug)
                  },
                  x.text
                )
              )
            ),
            'outline'
          )
        );

      sec.push(...pageSecs.cards);

      const bl = await api.wiki.backlinks(wiki, p),
        n = bl.items.length + bl.pages.length;

      if (n)
        sec.push(
          NH.collapsible(
            h(
              'div',
              { class: 'card' },
              h(
                'div',
                { class: 'row', style: { marginBottom: '8px' } },
                h('h3', { style: { margin: 0 } }, NH.tr('Linked from \u00b7 {n}', { n: n }))
              ),
              bl.items.map((i) =>
                h(
                  'div',
                  { class: 'linkrow', onclick: () => NH.openItem(i.id) },
                  ui.typeBadge(i.type),
                  h('span', { class: 't' }, i.title)
                )
              ),
              bl.pages.map((q) =>
                h(
                  'div',
                  { class: 'linkrow', onclick: () => NH.wikiOpen(q.wiki, q.path) },
                  ui.typeBadge('note'),
                  h('span', { class: 't' }, q.path),
                  h('span', { class: 'm sm' }, q.wiki)
                )
              )
            ),
            'backlinks'
          )
        );

      NH.mountSections(root, sec);
      detailEl.flush = flush;
    }
    el.cleanup = () => {
      flush();
    };
    reload();
    return el;
  };
})();
