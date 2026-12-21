// Detail page for a list or folder: name, tags, notes, what it contains, where it is referenced, and its graph.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;
  const badge = (kind) => NH.ui.nodeBadge(kind);

  NH.NodePage = function ({ id, onChanged, onSelectNode }) {
    const root = h('div', { class: 'detail' });
    let tab = 'details',
      pending = null,
      // Description and Graph no longer fold, so the block is always open.
      dgOpen = true;
    const saveNotes = U.debounce(async () => {
      if (pending == null) return;

      const v = pending;
      pending = null;

      try {
        await api.lists.update(id, { notes: v });
      } catch (e) {
        ui.fail(e);
      }
    }, 500);
    root.flush = async () => {
      if (pending != null) {
        const v = pending;
        pending = null;
        await api.lists.update(id, { notes: v });
      }
    };

    // What [[_TOSP_]] lists in a list's notes: the lists and folders under it, then each list's items, nested as in
    // the tree (6 levels at most, the deepest a page list shows). Shortcuts are listed but not opened up.
    const SUB_LIST_LIMIT = 50;
    async function subPagesOf(rootId, rootItems) {
      const tree = await api.lists.tree(rootId),
        lists = [];
      const walk = (node, depth) => {
        if (node.alias || depth > 6) return;

        if (node.kind === 'list' && node.id !== rootId && lists.length < SUB_LIST_LIMIT) lists.push(node.id);

        node.children.forEach((child) => walk(child, depth + 1));
      };

      if (tree) walk(tree, 0);

      const itemsOf = new Map([[rootId, rootItems]]);
      await Promise.all(lists.map(async (listId) => itemsOf.set(listId, (await api.items.list({ listId })) || [])));
      const pages = (node) => [
        ...node.children.map((child) => ({
          name: child.name,
          kind: child.kind,
          href: 'nh://node/' + child.id,
          children: child.alias ? [] : pages(child)
        })),
        // Items by title, like a contents list: the order does not change as items are edited.
        ...(itemsOf.get(node.id) || [])
          .slice()
          .sort(NH.itemOrder.compare('title'))
          .map((it) => ({ name: it.title, kind: it.type, href: 'nh://item/' + it.id }))
      ];
      return {
        pages: tree ? pages(tree) : [],
        empty: NH.tr('Nothing in this list yet. Add an item to see it here.')
      };
    }

    async function render() {
      // A list deleted while its page is open (by the AI assistant, say) rejects; show Not found instead.
      const n = await api.lists.get(id).catch(() => null);
      clear(root);
      root.classList.remove('sec-side', 'sec-collapsed');

      if (!n) {
        root.append(ui.empty(NH.tr('Not found.')));
        return;
      }

      const cbs = {
        onChange: () => {
          onChanged && onChanged();
        },
        onOpen: (x) => NH.router.go('list', x)
      };
      const me = { id: n.id, kind: n.kind, name: n.name, favorite: n.favorite, path: n.path };
      const title = h('input', {
        class: 'ttl-in',
        type: 'text',
        value: n.name,
        onchange: async (e) => {
          const v = e.target.value.trim();

          if (!v || v === n.name) {
            e.target.value = n.name;
            return;
          }

          try {
            await api.lists.update(id, { name: v });
            await NH.store.refreshMeta();
            onChanged && onChanged();
          } catch (err) {
            ui.fail(err);
            e.target.value = n.name;
          }
        }
      });
      const isList = n.kind === 'list';
      NH.dom.add(root, [
        h(
          'div',
          { class: 'row wrap page-head' },
          badge(n.kind),
          h('div', { class: 'grow', style: { minWidth: '160px' } }, title),
          // The buttons wrap below the title as one group when the pane is narrow.
          h(
            'span',
            { class: 'page-acts' },
            ui.btn(n.favorite ? NH.tr('\u2605 Favorite') : NH.tr('\u2606 Favorite'), () => NH.nodeMenu.favorite(me, cbs), { sm: true }),
            isList ? ui.btn(NH.tr('Export .md'), () => NH.nodeMenu.export(me), { sm: true }) : null,
            ui.btn(NH.tr('Delete'), () => NH.nodeMenu.remove(me, cbs), { sm: true, kind: 'danger' })
          )
        ),
        n.path.includes(' / ') ? h('div', { class: 'm sm' }, n.path) : null,
        null
      ]);
      const its = isList ? (await api.items.list({ listId: id })) || [] : [];
      const subPages = isList ? await subPagesOf(id, its) : null;

      let body = null,
        graphOnly = false;

      if (isList && dgOpen) {
        if (tab === 'graph') {
          graphOnly = true;
          const g = await api.lists.graph(id),
            shown = its.slice(0, 40);
          shown.forEach((it) => {
            g.nodes.push({ id: 'i' + it.id, kind: 'item', itemId: it.id, label: it.title });
            g.edges.push({ from: g.center, to: 'i' + it.id });
          });
          body = h(
            'div',
            { style: { display: 'grid', gap: '6px' } },
            NH.Graph(g, {
              onOpen: (x) => (x.itemId ? NH.router.go('list', id, x.itemId) : NH.router.go('list', x.listId))
            }),
            h(
              'div',
              { class: 'm sm' },
              NH.tr('Click a node to open it.{value}', { value: (its.length > shown.length
                  ? NH.tr(' Showing the first {n} of {n2} items.', { n: shown.length, n2: its.length })
                  : '') })
            )
          );
        } else
          body = NH.MarkdownEditor({
            value: n.notes,
            ctx: { listId: id },
            subPages: () => subPages,
            view: NH.store.state.settings.editorView,
            onInput: (t) => {
              pending = t;
              saveNotes();
            },
            onViewChange: (v) => NH.store.saveSettings({ editorView: v }),
            ...NH.resources.hooks(null),
            onNodeClick: (x) => NH.router.go('list', x),
            onWikiClick: async (title) => {
              const r = (await api.search.query(title)).find(
                (y) => !y.node && y.title.toLowerCase() === title.toLowerCase()
              );

              if (r) NH.openItem(r.id);
            }
          });
      }

      const saveDg = () => localStorage.setItem('nh-dg-open-node', dgOpen ? '1' : '0');

      if (isList)
        root.append(
          NH.descCard({
            open: dgOpen,
            tab,
            onToggle: () => {
              dgOpen = !dgOpen;
              saveDg();
              render();
            },
            onTab: (k) => {
              tab = k;
              dgOpen = true;
              saveDg();
              render();
            },
            body
          })
        );

      if (graphOnly) return;

      const sec = [];
      const ncb0 = { ...cbs, onNewItem: (it) => NH.router.go('list', it.list_id || id, it.id) };
      const adds = isList
        ? [
            [NH.tr('Note'), () => NH.nodeMenu.newItemIn(me, 'note', ncb0)],
            [NH.tr('Task'), () => NH.nodeMenu.newItemIn(me, 'task', ncb0)],
            [NH.tr('List'), () => NH.nodeMenu.create(id, 'list', cbs)],
            [NH.tr('Folder'), () => NH.nodeMenu.create(id, 'folder', cbs)]
          ]
        : [
            [NH.tr('List'), () => NH.nodeMenu.create(id, 'list', cbs)],
            [NH.tr('Folder'), () => NH.nodeMenu.create(id, 'folder', cbs)]
          ];
      const inside = h(
        'div',
        { class: 'card' },
        h(
          'div',
          { class: 'row', style: { marginBottom: '8px' } },
          h(
            'h3',
            { style: { margin: 0 } },
            NH.tr('Contains{value}', { value: (n.children.length + its.length ? ' \u00b7 ' + (n.children.length + its.length) : '') })
          ),
          h(
            'span',
            { class: 'row right', style: { gap: '6px' } },
            adds.map(([l, f]) => ui.iconBtn(l.toLowerCase(), NH.tr('Add a {value}', { value: l.toLowerCase() }), f))
          )
        )
      );
      n.children.forEach((c) =>
        inside.append(
          h(
            'div',
            { class: 'linkrow', onclick: () => onSelectNode && onSelectNode(c.id) },
            badge(c.kind),
            h('span', { class: 't', style: c.alias ? { fontStyle: 'italic' } : null }, c.name),
            c.alias ? h('span', { class: 'm sm' }, NH.tr('shortcut \u2197')) : null,
            c.count ? h('span', { class: 'm sm' }, NH.tr('{count} open', { count: c.count })) : null
          )
        )
      );
      its.forEach((it) =>
        inside.append(
          h(
            'div',
            { class: 'linkrow', onclick: () => NH.router.go('list', id, it.id) },
            ui.typeBadge(it.type),
            h('span', { class: 't' }, it.title)
          )
        )
      );

      if (!n.children.length && !its.length) {
        inside.append(
          h(
            'div',
            { class: 'm sm' },
            isList
              ? NH.tr('Nothing here yet. Use the buttons above to add a note, task, list or folder.')
              : NH.tr('Nothing here yet. Add a list or a folder with the buttons above.')
          )
        );
      }

      sec.push(NH.collapsible(inside, 'contains', true));

      if (n.kind === 'list') {
        const refs = h(
          'div',
          { class: 'card' },
          h(
            'div',
            { class: 'row', style: { marginBottom: '8px' } },
            h(
              'h3',
              { style: { margin: 0 } },
              NH.tr('Shortcuts to this list{value}', { value: (n.referencedIn.length ? ' \u00b7 ' + n.referencedIn.length : '') })
            )
          )
        );
        n.referencedIn.forEach((r) =>
          refs.append(
            h(
              'div',
              { class: 'linkrow', onclick: () => NH.router.go('list', r.parent_id) },
              h('span', { class: 't' }, r.path),
              h(
                'button',
                {
                  class: 'xbtn',
                  title: NH.tr('Remove this shortcut'),
                  onclick: async (e) => {
                    e.stopPropagation();

                    try {
                      await api.lists.removeShortcut(r.edgeId);
                      await NH.store.refreshMeta();
                      onChanged && onChanged();
                      render();
                    } catch (err) {
                      ui.fail(err);
                    }
                  }
                },
                '\u00d7'
              )
            )
          )
        );

        if (!n.referencedIn.length)
          refs.append(
            h('div', { class: 'm sm' }, NH.tr('No shortcuts. Right-click a folder or list and choose Add shortcut to a list.'))
          );

        sec.push(NH.collapsible(refs, 'shortcuts', true));
      }

      if (isList)
        sec.push(
          NH.FieldsCard({ entity: 'node', id, target: n.kind }),
          NH.collapsible(
            NH.tagBar(n.tags, async (t) => {
              try {
                await api.lists.update(id, { tags: t });
                await NH.store.refreshMeta();
                render();
              } catch (e) {
                ui.fail(e);
              }
            }),
            'tags'
          )
        );

      NH.mountSections(root, sec);
    }
    render();
    return root;
  };
})();
