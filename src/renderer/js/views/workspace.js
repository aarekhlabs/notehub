// Three-pane workspace: item list + detail. Serves type, tag, person and "all" routes.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;

  function config(route) {
    const st = NH.store.state,
      arg = route.arg;

    switch (route.name) {
      case 'type':
        return {
          title: U.TYPES[arg].plural,
          filter: { type: arg },
          order: arg === 'task' ? 'tasks' : undefined,
          type: arg,
          showList: true
        };
      case 'resource': {
        if (/^folder:/.test(arg)) {
          const fp = arg.slice(7);
          return {
            title: fp.split('/').pop(),
            crumb: fp,
            filter: { resource: 'all' },
            resource: 'all',
            folder: fp,
            showList: true
          };
        }

        return {
          title: arg === 'all' ? NH.tr('All documents') : (U.RESOURCE_KINDS[arg] || { label: NH.tr('Documents') }).label,
          filter: { resource: arg },
          resource: arg,
          showList: true
        };
      }
      case 'tag':
        return { title: '#' + arg, filter: { tag: arg }, showList: true };
      case 'person': {
        const p = st.people.find((x) => x.id === Number(arg));
        return { title: p ? p.name : 'Person', filter: { personId: Number(arg) }, person: p, showList: true };
      }
      default:
        return { title: NH.tr('Everything'), filter: {}, showList: true };
    }
  }

  NH.views.workspace = function (route) {
    const cfg = config(route);
    let items = [],
      selId = route.sel || null,
      // Set when the reader picks an item, so the change becomes a Back step; the page's own picks replace the current step.
      moved = false,
      // This page's draw; a stale page (one you already left) must not rewrite the history.
      navToken = NH.router.token(),
      typeFilter = '',
      fmt = '',
      detail = null;
    const head = h('div', { class: 'ws-head' }),
      listEl = h('div', { class: 'ws-items' }),
      detailEl = h('div', { class: 'ws-detail' });
    const pane = h('div', { class: 'ws-list' }, head, listEl);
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
        key: 'nh-list-collapsed',
        cls: 'pane-collapsed',
        host: el,
        label: NH.tr('the item list'),
        extra: 'list-toggle'
      })
    );

    // Sort, remembered per kind of page (each type, tags, people, documents, Everything). Documents have no due date.
    const sort = ui.sortButton({
      key: route.name === 'type' ? 'type-' + route.arg : route.name === 'tag' || route.name === 'person' ? route.name : cfg.resource ? 'documents' : 'all',
      fallback: NH.itemOrder.known(cfg.order),
      choices: cfg.resource ? NH.itemOrder.CHOICES.filter(([v]) => v !== 'due') : null,
      onChange: () => reload()
    });
    const visible = () =>
      items.filter((i) => (!typeFilter || i.type === typeFilter) && (!fmt || U.linkFormat(i) === fmt));
    // Wiki pages with this tag or person (their wiki's .meta.json), listed above the items like tagged lists.
    let wikiPages = [];
    async function reload(keepIdx) {
      items = await api.items.list({ ...cfg.filter, order: sort.value() });
      wikiPages =
        NH.store.state.settings.wikiEnabled && (route.name === 'tag' || route.name === 'person')
          ? await api.wiki
              .pagesWith(route.name === 'tag' ? 'tags' : 'people', route.name === 'tag' ? route.arg : Number(route.arg))
              .catch(() => [])
          : [];
      const v = visible();

      if (!v.some((i) => i.id === selId)) selId = v.length ? v[Math.min(keepIdx || 0, v.length - 1)].id : null;

      drawHead();
      drawList();
      await drawDetail();
    }

    function drawHead() {
      clear(head);
      const newBtn = ui.btn(
        cfg.type === 'document' ? NH.tr('+ Add') : NH.tr('+ New'),
        async () => {
          if (cfg.type === 'document') {
            const paths = await api.documents.pick();

            if (paths.length)
              NH.dialogs.addDocuments({
                paths,
                listId: cfg.listId,
                onDone: (r) => {
                  selId = r[0].id;
                  moved = true;
                  reload();
                }
              });

            return;
          }

          const picked = (it) => {
            selId = it.id;
            moved = true;
            reload();
          };

          if (cfg.type === 'link') return NH.resources.promptLink({ onDone: picked });

          // A new note, task, whiteboard or table goes to the top-level General list.
          const make = (t) => NH.nodeMenu.newItem(cfg.listId || null, t, { onNewItem: picked });

          if (cfg.type) return make(cfg.type);

          const r = newBtn.getBoundingClientRect();
          ui.menu(r.left, r.bottom, [
            ...NH.nodeMenu.itemTypes().map(([t, l]) => ({ label: l, onClick: () => make(t) })),
            { label: NH.tr('Link'), onClick: () => NH.resources.promptLink({ onDone: picked }) }
          ]);
        },
        { sm: true, kind: 'primary' }
      );
      const addBtn = cfg.resource
        ? h(
            'div',
            { class: 'row' },
            ui.iconBtn(
              'link',
              NH.tr('Add a link'),
              () =>
                NH.resources.promptLink({
                  folder: cfg.folder,
                  onDone: (it) => {
                    selId = it.id;
                    moved = true;
                    reload();
                  }
                }),
              { kind: 'primary' }
            ),
            ui.iconBtn('file', NH.tr('Add a file'), () =>
              NH.resources.addFiles({
                folder: cfg.folder,
                onDone: (r) => {
                  if (r && r[0]) {
                    selId = r[0].id;
                    moved = true;
                  }

                  reload();
                }
              })
            )
          )
        : newBtn;

      if (cfg.crumb && cfg.crumb.includes('/'))
        head.append(h('div', { class: 'm sm' }, NH.tr('Folders / {value}', { value: cfg.crumb.split('/').slice(0, -1).join(' / ') })));

      head.append(
        h(
          'div',
          { class: 'row' },
          h('h2', { class: 'grow' }, cfg.title),
          cfg.person
            ? h(
                'div',
                { class: 'row person-actions' },
                ui.act('rename', async () => {
                  const name = await ui.prompt(NH.tr('Rename person'), NH.tr('Full name'), cfg.person.name);

                  if (!name || name === cfg.person.name) return;

                  try {
                    await api.people.update(cfg.person.id, { name });
                    await NH.store.refreshMeta();
                    NH.router.refresh();
                  } catch (e) {
                    ui.fail(e);
                  }
                }),
                ui.act('delete', async () => {
                  const message = NH.t('people.deleteConfirm').replace('{name}', cfg.person.name);

                  if (!(await ui.confirm(message, NH.tr('Delete')))) return;

                  try {
                    await api.people.delete(cfg.person.id);

                    if (NH.store.state.settings.mePersonId === cfg.person.id)
                      await NH.store.saveSettings({ mePersonId: null });

                    await NH.store.refreshMeta();
                    NH.router.go('dashboard');
                  } catch (e) {
                    ui.fail(e);
                  }
                })
              )
            : null,
          h('span', { class: 'm sm' }, NH.tr('{n} items', { n: visible().length })),
          addBtn
        ),
        h('div', { class: 'row list-sort' }, sort.el)
      );

      if (cfg.person) {
        const p = cfg.person,
          save = (patch) => api.people.update(p.id, patch).then(() => NH.store.refreshMeta());
        head.append(
          h(
            'div',
            { style: { display: 'grid', gap: '6px' } },
            h('input', {
              type: 'text',
              placeholder: 'email',
              value: p.email || '',
              onchange: (e) => save({ email: e.target.value })
            })
          )
        );
      }

      if (cfg.person)
        head.append(NH.FieldsCard({ entity: 'person', id: cfg.person.id, target: 'person', compact: true }));


      if (cfg.resource === 'link')
        head.append(
          h(
            'div',
            { class: 'row wrap' },
            [['', NH.tr('All')], ...Object.keys(U.LINK_FORMATS).map((k) => [k, U.LINK_FORMATS[k].label])].map(([v, l]) =>
              h(
                'button',
                {
                  class: 'chip' + (fmt === v ? ' on' : ''),
                  onclick: () => {
                    fmt = v;
                    drawHead();
                    drawList();
                  }
                },
                l
              )
            )
          )
        );

      if (!cfg.type && !cfg.resource)
        head.append(
          h(
            'div',
            { class: 'row wrap' },
            [['', NH.tr('All')], ...Object.keys(U.TYPES).map((t) => [t, U.TYPES[t].plural])].map(([v, l]) =>
              h(
                'button',
                {
                  class: 'chip' + (typeFilter === v ? ' on' : ''),
                  onclick: () => {
                    typeFilter = v;
                    drawHead();
                    drawList();
                  }
                },
                l
              )
            )
          )
        );
    }

    // Documents use the explorer-style browser (List, Tree, Folders, Details). The pane keeps the width you gave it; wide content scrolls sideways.
    let browser = null;

    function drawList() {
      if (cfg.resource) {
        if (browser && browser.cleanup) browser.cleanup();

        browser = NH.DocBrowser({
          items: visible(),
          selId,
          startFolder: cfg.folder,
          onSelect: (it) => {
            if (it.id !== selId) {
              selId = it.id;
              moved = true;
              drawDetail();
            }
          },
          onMoved: () => reload(),
          onView: () => drawList()
        });
        mountList(browser);
        return;
      }

      mountList(
        NH.ItemList({
          items: visible(),
          selectedId: selId,
          showList: cfg.showList,
          draggable: !!cfg.resource,
          emptyText: NH.tr('No items yet. Use + New, or press Ctrl+N for a note.'),
          onSelect: (it) => {
            if (it.id !== selId) {
              selId = it.id;
              moved = true;
              drawList();
              drawDetail();
            }
          },
          onToggle: async (it, done) => {
            const u = await api.items.update(it.id, { done });
            items = items.map((x) => (x.id === u.id ? u : x));
            NH.store.refreshMeta();
            drawList();

            if (selId === it.id) drawDetail();
          }
        })
      );
    }
    function mountList(node) {
      const top = listEl.scrollTop;
      clear(listEl);

      // Lists and folders carrying this tag
      if (route.name === 'tag')
        NH.store.state.lists
          .filter((l) => l.tags.includes(route.arg))
          .forEach((l) =>
            listEl.append(
              h(
                'div',
                { class: 'ri', onclick: () => NH.router.go('list', l.id) },
                h(
                  'span',
                  { class: 'tb ' + (l.kind === 'folder' ? 'tb-folder' : 'tb-list') },
                  l.kind === 'folder' ? 'F' : 'L'
                ),
                h(
                  'div',
                  { class: 'grow' },
                  h('div', { class: 'ttl' }, l.name),
                  h('div', { class: 'meta' }, l.path.includes(' / ') ? l.path : l.kind === 'folder' ? NH.tr('Folder') : NH.tr('List'))
                )
              )
            )
          );

      wikiPages.forEach((pg) =>
        listEl.append(
          h(
            'div',
            { class: 'ri wk-ri', onclick: () => NH.wikiOpen(pg.wiki, pg.path) },
            h('span', { class: 'tb tb-wiki' }, 'W'),
            h(
              'div',
              { class: 'grow' },
              h('div', { class: 'ttl' }, pg.path.split('/').pop()),
              h('div', { class: 'meta' }, NH.tr('Wiki \u00b7 {wiki}{value}', { wiki: pg.wiki, value: (pg.path.includes('/') ? ' / ' + pg.path.split('/').slice(0, -1).join(' / ') : '') }))
            )
          )
        )
      );
      listEl.append(node);
      listEl.scrollTop = top;
    }

    async function drawDetail() {
      if (detail && detail.flush) await detail.flush();

      NH.router.note(route.name, route.arg, selId, null, { replace: !moved, token: navToken });
      moved = false;

      clear(detailEl);
      detail = null;

      if (!selId) {
        detailEl.append(ui.empty(NH.tr('Select an item.')));
        return;
      }

      const it = await api.items.get(selId);

      if (!it) {
        selId = null;
        return drawDetail();
      }

      detail = NH.ItemDetail(it, {
        onChange: (u, structural) => {
          items = items.map((x) => (x.id === u.id ? u : x));

          if (structural) {
            const idx = visible().findIndex((x) => x.id === u.id);
            reload(idx);
          } else drawList();
        },
        onDelete: () => {
          const idx = visible().findIndex((x) => x.id === selId);
          selId = null;
          NH.store.refreshMeta();
          reload(idx);
        },
        onOpen: (id) => {
          if (items.some((x) => x.id === id)) {
            selId = id;
            moved = true;
            drawList();
            drawDetail();
          } else NH.openItem(id);
        }
      });
      detailEl.append(detail);
    }

    // A link's page title arrives a moment after it is added.
    const offTitles = NH.resources.on((id) =>
      api.items.get(id).then((u) => {
        if (!u) return;

        items = items.map((x) => (x.id === u.id ? u : x));
        drawList();

        if (u.id === selId) drawDetail();
      })
    );
    el.cleanup = () => {
      if (browser && browser.cleanup) browser.cleanup();

      offTitles();

      if (detail && detail.flush) detail.flush();
    };
    reload();
    return el;
  };
})();
