// A list or folder as a tree (second panel) with its page or the selected item on the right.
// Lists hold items, folders and lists. Folders hold folders and lists. Shortcuts show a list's real contents only.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;
  const OPEN_KEY = 'nh-tree-open';
  const loadOpen = () => {
    try {
      return new Set(JSON.parse(localStorage.getItem(OPEN_KEY)) || []);
    } catch (e) {
      return new Set();
    }
  };
  const saveOpen = (s) => {
    try {
      localStorage.setItem(OPEN_KEY, JSON.stringify([...s]));
    } catch (e) {
      /* ignore */
    }
  };
  const badge = (kind) => NH.ui.nodeBadge(kind);

  NH.views.lists = function (route) {
    const rootId = Number(route.arg),
      open = loadOpen(),
      cache = new Map();
    let tree = null,
      detail = null;
    const nodeFromKey = (key) => ({ kind: 'node', key, id: Number(/n(\d+)$/.exec(key)[1]) });
    let sel = route.sel
      ? { kind: 'item', id: route.sel, listId: null }
      : route.node && /^(n\d+\/)*n\d+$/.test(route.node)
        ? nodeFromKey(route.node)
        : { kind: 'node', key: 'n' + rootId, id: rootId };
    // Set when the reader picks a row, so the change becomes a Back step; the page's own picks replace the current step.
    let moved = false;
    // This page's draw; a stale page (one you already left) must not rewrite the history.
    const navToken = NH.router.token();

    if (!open.has('n' + rootId)) {
      open.add('n' + rootId);
      saveOpen(open);
    }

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
        key: 'nh-list-collapsed',
        cls: 'pane-collapsed',
        host: el,
        label: NH.tr('the item list'),
        extra: 'list-toggle'
      })
    );

    const walk = (n, fn) => {
      fn(n);
      n.children.forEach((c) => walk(c, fn));
    };
    const find = (key) => {
      let r = null;
      walk(tree, (n) => {
        if (n.key === key) r = n;
      });
      return r;
    };
    const findId = (id) => {
      let r = null;
      walk(tree, (n) => {
        if (!r && n.id === id && !n.alias) r = n;
      });
      return r;
    };
    const rootSel = () => ({ kind: 'node', key: 'n' + rootId, id: rootId });
    // Items inside lists: open first by due date unless the reader picks another order (shared by every list page).
    const sort = NH.ui.sortButton({
      key: 'lists',
      fallback: 'due',
      onChange: async () => {
        await fetchItems();
        drawBody();
      }
    });

    async function fetchItems() {
      const need = new Set();
      walk(tree, (n) => {
        if (n.kind === 'list' && n.own && open.has(n.key)) need.add(n.id);
      });
      cache.clear();
      await Promise.all(
        [...need].map(async (id) => {
          cache.set(id, await api.items.list({ listId: id, order: sort.value() }));
        })
      );
    }
    async function reload() {
      tree = await api.lists.tree(rootId);

      if (!tree) {
        NH.store.refreshMeta();
        NH.router.go('dashboard');
        return;
      }

      await fetchItems();

      if (sel.kind === 'node' && !find(sel.key)) sel = rootSel();

      drawHead();
      drawBody();
      await drawDetail();
    }
    const cbsFor = (n) => ({
      onChange: () => {
        if (n) {
          open.add(n.key);
          saveOpen(open);
        }

        reload();
      },
      onOpen: (id) => NH.router.go('list', id),
      onNewItem: (it) => {
        if (n) {
          open.add(n.key);

          if (it.list_id && it.list_id !== n.id) open.add(n.key + '/n' + it.list_id);

          saveOpen(open);
        }

        sel = { kind: 'item', id: it.id, listId: it.list_id };
        moved = true;
        reload();
      }
    });
    const container = () => {
      const id = sel.kind === 'item' ? sel.listId : sel.id;
      return findId(id) || tree;
    };

    function drawHead() {
      clear(head);
      // The title appears once, here. Clicking it shows this folder's or list's own page. The tree below holds only what is inside it.
      const on = sel.kind === 'node' && sel.key === 'n' + rootId;
      head.append(
        h(
          'div',
          {
            class: 'row tree-title' + (on ? ' on' : ''),
            role: 'button',
            tabindex: 0,
            title: NH.tr('Show this page'),
            onclick: () => select(tree),
            onkeydown: (e) => {
              if (e.key === 'Enter') select(tree);
            }
          },
          badge(tree.kind),
          h('h2', { class: 'grow' }, tree.name),
          tree.count ? h('span', { class: 'm sm' }, NH.tr('{count} open', { count: tree.count })) : null,
          ui.btn(
            NH.tr('+ New'),
            (e) => {
              e.stopPropagation();
              const r = e.currentTarget.getBoundingClientRect();
              NH.nodeMenu.addMenu(r.left, r.bottom, tree, cbsFor(tree));
            },
            { sm: true, kind: 'primary' }
          )
        ),
        h('div', { class: 'm sm' }, NH.tr('Right-click a row for more. Drag a note or task onto a list to move it.')),
        // Sorts the items inside each list; lists and folders keep the order you drag them into.
        h('div', { class: 'row list-sort' }, sort.el)
      );
    }

    async function toggle(n) {
      if (open.has(n.key)) open.delete(n.key);
      else open.add(n.key);

      saveOpen(open);
      await fetchItems();
      drawBody();
    }
    function select(n) {
      sel = { kind: 'node', key: n.key, id: n.id };
      moved = true;
      drawBody();
      drawDetail();
    }

    function itemRow(it, depth) {
      const lead =
        it.type === 'task'
          ? h('input', {
              type: 'checkbox',
              checked: it.done,
              onclick: (e) => e.stopPropagation(),
              onchange: async (e) => {
                await api.items.update(it.id, { done: e.target.checked });
                NH.store.refreshMeta();
                reload();
              }
            })
          : ui.typeBadge(it.type);
      return h(
        'div',
        {
          class: 'trow item' + (sel.kind === 'item' && sel.id === it.id ? ' sel' : ''),
          draggable: true,
          style: { paddingLeft: indent(depth) + (depth === 0 ? rootSlot : 24) + 'px' },
          ondragstart: (e) => {
            e.dataTransfer.setData('text/nh-item', String(it.id));
            e.dataTransfer.effectAllowed = 'move';
          },
          onclick: () => {
            sel = { kind: 'item', id: it.id, listId: it.list_id };
            moved = true;
            drawBody();
            drawDetail();
          },
          oncontextmenu: (e) => {
            e.preventDefault();
            NH.nodeMenu.itemMenu(e, it, { onChange: reload });
          }
        },
        lead,
        h('span', { class: 'nm' + (it.done ? ' done' : '') }, it.title),
        it.type === 'task' ? ui.dueChip(it) : null
      );
    }

    // Top-level rows start at the same left edge as the text above: the tip of the expand arrow when a top-level row can
    // expand (the triangle sits 5 px into its button), otherwise the icon. Each level moves 20 px, so a child's arrow lines
    // up with its parent's icon. The space for an arrow is kept at the top level only when a top-level row can expand.
    let rootSlot = 0;
    const indent = (depth) => (rootSlot ? 3 : 7) + depth * 20;
    function rows(n, depth, out) {
      const isOpen = open.has(n.key),
        expandable = n.children.length > 0 || (n.kind === 'list' && n.own > 0);
      const chev =
        depth === 0 && !rootSlot
          ? null
          : expandable
            ? h('button', {
                class: 'chev2' + (isOpen ? ' open' : ''),
                'aria-label': isOpen ? NH.tr('Collapse') : NH.tr('Expand'),
                onclick: (e) => {
                  e.stopPropagation();
                  toggle(n);
                }
              })
            : h('span', { class: 'chev2 none' });
      const row = h(
        'div',
        {
          class: 'trow' + (sel.kind === 'node' && sel.key === n.key ? ' sel' : ''),
          style: { paddingLeft: indent(depth) + 'px' },
          onclick: () => select(n),
          ondblclick: () => {
            if (expandable) toggle(n);
          },
          oncontextmenu: (e) => {
            e.preventDefault();
            NH.nodeMenu.open(e, n, cbsFor(n));
          }
        },
        chev,
        badge(n.kind),
        h('span', { class: 'nm' + (n.alias ? ' alias' : ''), title: n.alias ? NH.tr('Shortcut to {name}', { name: n.name }) : null }, n.name),
        n.alias ? h('span', { class: 'm sm', title: NH.tr('Shortcut') }, '\u2197') : null,
        n.favorite ? h('span', { class: 'm', title: NH.tr('Favorite') }, '\u2605') : null,
        n.count ? h('span', { class: 'n' }, n.count) : null
      );

      if (n.kind === 'list') {
        row.addEventListener('dragover', (e) => {
          if (Array.from(e.dataTransfer.types).includes('text/nh-item')) {
            e.preventDefault();
            row.classList.add('drop');
          }
        });
        row.addEventListener('dragleave', () => row.classList.remove('drop'));
        row.addEventListener('drop', async (e) => {
          e.preventDefault();
          row.classList.remove('drop');
          const id = Number(e.dataTransfer.getData('text/nh-item'));

          if (!id) return;

          try {
            await api.items.update(id, { listId: n.id });
            ui.toast(NH.tr('Moved to {name}', { name: n.name }));
            open.add(n.key);
            saveOpen(open);
            NH.store.refreshMeta();
            reload();
          } catch (err) {
            ui.fail(err);
          }
        });
      }

      out.push(row);

      if (isOpen) {
        n.children.forEach((c) => rows(c, depth + 1, out));

        if (n.kind === 'list') (cache.get(n.id) || []).forEach((it) => out.push(itemRow(it, depth + 1)));
      }
    }
    // Tell the sidebar + which list or folder is selected, so it can add inside it.
    const publish = () => {
      const c = container();
      NH.treeSel = c ? { node: { id: c.id, kind: c.kind, name: c.name, favorite: c.favorite }, cbs: cbsFor(c) } : null;
    };
    function drawBody() {
      publish();
      drawHead();
      const top = body.scrollTop,
        out = [];
      // No row for the folder or list itself: its contents start at the top level of the panel.
      rootSlot = tree.children.some((c) => c.children.length > 0 || (c.kind === 'list' && c.own > 0)) ? 24 : 0;
      tree.children.forEach((c) => rows(c, 0, out));

      if (tree.kind === 'list') (cache.get(tree.id) || []).forEach((it) => out.push(itemRow(it, 0)));

      if (!out.length)
        out.push(
          h(
            'div',
            { class: 'm', style: { padding: '12px 14px' } },
            tree.kind === 'list'
              ? NH.tr('Nothing here yet. Use + New to add a note, task, list or folder.')
              : NH.tr('Nothing here yet. Use + New to add a list or folder.')
          )
        );

      clear(body);
      body.append(...out);
      body.scrollTop = top;
    }

    async function drawDetail() {
      if (detail && detail.flush) await detail.flush();

      NH.router.note(
        'list',
        String(rootId),
        sel.kind === 'item' ? sel.id : null,
        sel.kind === 'node' && sel.id !== rootId ? { node: sel.key } : null,
        { replace: !moved, token: navToken }
      );
      moved = false;

      clear(detailEl);
      detail = null;

      if (sel.kind === 'item') {
        const it = await api.items.get(sel.id);

        if (!it) {
          sel = rootSel();
          return drawDetail();
        }

        sel.listId = it.list_id;
        detail = NH.ItemDetail(it, {
          onChange: (u, structural) => {
            if (structural) reload();
            else {
              for (const [k, arr] of cache)
                cache.set(
                  k,
                  arr.map((x) => (x.id === u.id ? u : x))
                );

              drawBody();
            }
          },
          onDelete: () => {
            sel = rootSel();
            NH.store.refreshMeta();
            reload();
          },
          onOpen: (id) => {
            if ([...cache.values()].some((a) => a.some((x) => x.id === id))) {
              sel = { kind: 'item', id, listId: null };
              moved = true;
              drawBody();
              drawDetail();
            } else NH.openItem(id);
          }
        });
      } else {
        const cur = find(sel.key) || tree;
        detail = NH.NodePage({
          id: cur.id,
          onChanged: reload,
          onSelectNode: (id) => {
            const n = findId(id);

            if (n) {
              open.add(cur.key);
              saveOpen(open);
              const target = find(cur.key + '/n' + id) || n;
              reload().then(() => select(find(target.key) || n));
            } else NH.router.go('list', id);
          }
        });
      }

      detailEl.append(detail);
    }

    // Space on a selected file opens a quick preview.
    const onSpace = async (e) => {
      if (
        e.code !== 'Space' ||
        sel.kind !== 'item' ||
        (e.target.closest && e.target.closest('input,textarea,select,button,[contenteditable],.modal-back'))
      )
        return;

      e.preventDefault();
      const it = await api.items.get(sel.id);

      if (it && it.document) NH.quickLook(it);
    };
    document.addEventListener('keydown', onSpace);
    el.cleanup = () => {
      document.removeEventListener('keydown', onSpace);
      NH.treeSel = null;

      if (detail && detail.flush) detail.flush();
    };
    reload();
    return el;
  };
})();
