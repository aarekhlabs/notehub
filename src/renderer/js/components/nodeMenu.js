// Context menus and dialogs for lists and folders. Used by the sidebar and the tree view.
// A node here is { id, kind, name, favorite, path?, alias?, edgeId? }. cbs: { onChange(), onOpen(id), onNewItem(item) }.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;
  const N = (NH.nodeMenu = {});
  const badge = (kind) => NH.ui.nodeBadge(kind);
  const run = async (fn, cbs) => {
    try {
      await fn();
      await NH.store.refreshMeta();
      cbs && cbs.onChange && cbs.onChange();
    } catch (e) {
      ui.fail(e);
    }
  };
  const full = (id) => NH.store.state.lists.find((l) => l.id === id);

  // Pick a list or folder from a searchable list.
  N.pick = ({ title, kinds, top, topLabel = NH.tr('Top level'), exclude, onPick }) => {
    const q = h('input', { type: 'search', placeholder: NH.tr('Search\u2026'), style: { width: '100%' } }),
      box = h('div', { style: { maxHeight: '320px', overflow: 'auto' } });
    let m;
    const row = (l, label) =>
      h(
        'div',
        {
          class: 'linkrow',
          onclick: () => {
            m.close();
            onPick(l);
          }
        },
        l ? badge(l.kind) : null,
        h('span', { class: 't' }, label)
      );
    const draw = () => {
      clear(box);
      const term = q.value.toLowerCase();

      if (top && (!term || topLabel.toLowerCase().includes(term))) box.append(row(null, topLabel));

      NH.store.state.lists
        .filter((l) => kinds.includes(l.kind) && !exclude.has(l.id) && (!term || l.path.toLowerCase().includes(term)))
        .forEach((l) => box.append(row(l, l.path)));

      if (!box.children.length) box.append(ui.empty(NH.tr('Nothing to choose.')));
    };
    q.addEventListener('input', draw);
    draw();
    m = ui.modal({
      title,
      width: 460,
      body: h('div', { style: { display: 'grid', gap: '8px' } }, q, box),
      actions: [{ label: NH.tr('Cancel') }]
    });
    setTimeout(() => q.focus(), 0);
  };

  // A list may be called General: it then becomes where new items go at that level. The main process refuses a folder named General.
  const isGeneral = (l) => l.kind === 'list' && /^general$/i.test(String(l.name).trim());
  N.rename = async (node, cbs) => {
    const n = await ui.prompt(node.alias ? NH.tr('Rename the original') : NH.tr('Rename'), '', node.name);

    if (n && n !== node.name) run(() => api.lists.update(node.id, { name: n }), cbs);
  };
  N.create = async (parentId, kind, cbs) => {
    const n = await ui.prompt(kind === 'folder' ? NH.tr('New folder') : NH.tr('New list'), NH.tr('Name'));

    if (n) run(() => api.lists.create({ name: n, kind, parentId }), cbs);
  };
  N.newItem = async (listId, type, cbs) => {
    try {
      const d = {
        type,
        title:
          type === 'task'
              ? NH.tr('New task')
              : type === 'whiteboard'
                ? NH.tr('New whiteboard')
                : type === 'table'
                  ? NH.tr('New table')
                  : NH.tr('Untitled note'),
        // No list: the main process puts it in the top-level General. A folder: in the General list inside it.
        listId: listId || null
      };

      const it = await api.items.create(d);
      await NH.store.refreshMeta();
      cbs.onNewItem ? cbs.onNewItem(it) : cbs.onChange && cbs.onChange();
    } catch (e) {
      ui.fail(e);
    }
  };
  N.newItemIn = async (node, type, cbs) => {
    try {
      return await N.newItem(node.id, type, cbs);
    } catch (e) {
      ui.fail(e);
    }
  };

  // Ctrl/Cmd+N: a new note in the list on screen (the open item's list, or General inside an open folder), else in the top-level General.
  N.quickNote = async () => {
    try {
      const r = NH.router.parse();
      let listId = null;

      if (r.name === 'list') {
        const it = r.sel ? await api.items.get(r.sel) : null;
        const m = r.node && /n(\d+)$/.exec(r.node);
        const node = full(m ? Number(m[1]) : Number(r.arg));

        if (it && it.list_id) listId = it.list_id;
        else if (node) listId = node.id;
      }

      const made = await api.items.create({
        type: 'note',
        title: NH.tr('Untitled note'),
        listId: listId || null
      });
      await NH.store.refreshMeta();

      if (r.name === 'list') NH.router.go('list', r.arg, made.id, r.node ? { node: r.node } : null);
      else NH.router.go('list', made.list_id, made.id);
    } catch (e) {
      ui.fail(e);
    }
  };

  // The sidebar +.
  // A list or folder is always made at the top level, whatever is selected. A note, task, whiteboard or table goes into the selected list
  // (or into General inside the selected folder). With nothing selected it asks where, offering the top-level General first; with no lists at
  // all it makes General and adds there.
  const itemTypes = (N.itemTypes = () =>
    [
      ['note', NH.tr('Note')],
      ['task', NH.tr('Task')],
      ['whiteboard', NH.tr('Whiteboard')],
      ['table', NH.tr('Table')]
    ].filter(
      ([t]) =>
        (t !== 'whiteboard' || NH.store.state.settings.whiteboardsEnabled !== false) &&
        (t !== 'table' || NH.store.state.settings.tablesEnabled === true)
    ));
  N.plus = (e) => {
    const r = e.currentTarget.getBoundingClientRect(),
      sel = NH.treeSel,
      st = NH.store.state;
    const top = { onChange: () => NH.router.refresh() };
    const cbs = sel
      ? sel.cbs
      : {
          onChange: () => NH.router.refresh(),
          onOpen: (id) => NH.router.go('list', id),
          onNewItem: (it) => NH.router.go('list', it.list_id, it.id)
        };
    const add = (t) => async () => {
      try {
        if (sel) return await N.newItemIn(sel.node, t, cbs);

        if (!st.lists.some((l) => !l.alias)) return await N.newItem(null, t, cbs);

        N.pick({
          title: NH.tr('Add to which list or folder?'),
          kinds: ['list', 'folder'],
          top: !st.lists.some((l) => isGeneral(l) && l.parent_id == null),
          topLabel: NH.tr('General'),
          exclude: new Set(),
          onPick: (l) => (l ? N.newItemIn(l, t, cbs) : N.newItem(null, t, cbs))
        });
      } catch (err) {
        ui.fail(err);
      }
    };
    ui.menu(r.left, r.bottom, [
      ...itemTypes().map(([t, l]) => ({
        label: l,
        onClick: add(t),
        title: sel ? NH.tr('Adds to {name}', { name: sel.node.name }) : undefined
      })),
      { sep: true },
      { label: NH.tr('List'), onClick: () => N.create(null, 'list', top), title: NH.tr('Always made at the top level') },
      { label: NH.tr('Folder'), onClick: () => N.create(null, 'folder', top), title: NH.tr('Always made at the top level') }
    ]);
  };

  N.addShortcut = (node, cbs) =>
    N.pick({
      title: NH.tr('Add a shortcut to a list'),
      kinds: ['list'],
      exclude: new Set(),
      onPick: (l) => run(() => api.lists.addShortcut({ listId: l.id, parentId: node.id }), cbs)
    });
  N.move = (node, cbs) => {
    const me = full(node.id),
      exclude = new Set(
        NH.store.state.lists
          .filter((l) => l.id === node.id || (me && l.path.startsWith(me.path + ' / ')))
          .map((l) => l.id)
      );
    N.pick({
      title: NH.tr('Move "{name}" to', { name: node.name }),
      kinds: ['list', 'folder'],
      top: true,
      exclude,
      onPick: (l) => run(() => api.lists.move({ id: node.id, parentId: l ? l.id : null }), cbs)
    });
  };
  N.favorite = (node, cbs) => run(() => api.lists.update(node.id, { favorite: !node.favorite }), cbs);
  N.export = async (node) => {
    try {
      const r = await api.lists.export(node.id);
      ui.toast(NH.tr('Exported to {path}', { path: r.path }));
    } catch (e) {
      ui.fail(e);
    }
  };

  N.remove = async (node, cbs) => {
    if (node.alias) return run(() => api.lists.removeShortcut(node.edgeId), cbs);

    const info = await api.lists.deleteInfo(node.id);
    const parts = [];

    if (info.lists) parts.push(info.lists + (info.lists === 1 ? ' list' : ' lists'));

    if (info.folders) parts.push(info.folders + (info.folders === 1 ? ' folder' : ' folders'));

    parts.push(info.items + (info.items === 1 ? ' item' : ' items'));
    const c = await ui.choose({
      title: NH.tr('Delete "{name}"?', { name: info.name }),
      choices: [{ key: 'del', label: NH.tr('Delete'), kind: 'danger' }],
      body: h(
        'div',
        { style: { display: 'grid', gap: '8px' } },
        h('div', null, NH.tr('This permanently deletes {value}.', { value: parts.join(', ').replace(/, ([^,]*)$/, ' and $1') })),
        h(
          'div',
          { class: 'm sm' },
          NH.tr('Items are deleted, not moved. To keep one, right-click it and choose Move to\u2026 first.')
        ),
        info.shortcuts.length
          ? h('div', null, NH.tr('Shortcuts to it are removed from: {value}.', { value: info.shortcuts.join(', ') }))
          : null,
        info.innerShortcuts
          ? h(
              'div',
              null,
              info.innerShortcuts === 1
                ? NH.tr('1 shortcut inside it is removed. The list it points to is not deleted.')
                : NH.tr('{n} shortcuts inside it are removed. The lists they point to are not deleted.', { n: info.innerShortcuts })
            )
          : null
      )
    });

    if (c === 'del') run(() => api.lists.delete(node.id), cbs);
  };

  // One "New" entry with a submenu, instead of a menu line per type.
  const newEntry = (node, cbs) => ({
    label: NH.tr('New'),
    submenu: [
      ...[
        ['note', NH.tr('Note')],
        ['task', NH.tr('Task')],
        ['whiteboard', NH.tr('Whiteboard')],
        ['table', NH.tr('Table')]
      ]
        .filter(
          ([t]) =>
            (t !== 'whiteboard' || NH.store.state.settings.whiteboardsEnabled !== false) &&
            (t !== 'table' || NH.store.state.settings.tablesEnabled === true)
        )
        .map(([t, l]) => ({
          label: l,
          onClick: () => N.newItemIn(node, t, cbs),
          title:
            node.kind === 'folder'
              ? NH.tr('Folders hold no items, so this goes in a list called General inside it')
              : undefined
        }))
        .concat([{ sep: true }]),
      { label: NH.tr('List'), onClick: () => N.create(node.id, 'list', cbs) },
      { label: NH.tr('Folder'), onClick: () => N.create(node.id, 'folder', cbs) },
      { sep: true },
      { label: NH.tr('Shortcut to a list\u2026'), onClick: () => N.addShortcut(node, cbs) }
    ]
  });

  // Right-click menu for a list, folder or shortcut.
  N.open = (e, node, cbs) => {
    if (node.alias) {
      return ui.menu(e.clientX, e.clientY, [
        { label: NH.tr('Open original'), onClick: () => cbs.onOpen && cbs.onOpen(node.id) },
        { label: NH.tr('Rename original\u2026'), onClick: () => N.rename(node, cbs) },
        { sep: true },
        { label: NH.tr('Remove shortcut'), danger: true, onClick: () => N.remove(node, cbs) }
      ]);
    }

    ui.menu(e.clientX, e.clientY, [
      newEntry(node, cbs),
      { sep: true },
      { label: NH.tr('Rename\u2026'), onClick: () => N.rename(node, cbs) },
      { label: NH.tr('Move to\u2026'), onClick: () => N.move(node, cbs) },
      { label: node.favorite ? NH.tr('Remove from favorites') : NH.tr('Add to favorites'), onClick: () => N.favorite(node, cbs) },
      { label: NH.tr('Export as Markdown'), onClick: () => N.export(node) },
      { sep: true },
      { label: NH.tr('Delete\u2026'), danger: true, onClick: () => N.remove(node, cbs) }
    ]);
  };
  N.addMenu = (x, y, node, cbs) => ui.menu(x, y, newEntry(node, cbs).submenu);
  N.addTop = (e) => {
    const r = e.currentTarget.getBoundingClientRect(),
      cbs = { onChange: () => NH.router.refresh() };
    ui.menu(r.left, r.bottom, [
      { label: NH.tr('New list'), onClick: () => N.create(null, 'list', cbs) },
      { label: NH.tr('New folder'), onClick: () => N.create(null, 'folder', cbs) }
    ]);
  };

  // Right-click menu for an item row in the tree.
  N.itemMenu = (e, it, cbs) =>
    ui.menu(e.clientX, e.clientY, [
      {
        label: NH.tr('Move to\u2026'),
        onClick: () =>
          N.pick({
            title: NH.tr('Move "{title}" to which list?', { title: it.title }),
            kinds: ['list'],
            exclude: new Set(it.list_id ? [it.list_id] : []),
            onPick: (l) => run(() => api.items.update(it.id, { listId: l.id }), cbs)
          })
      },
      { sep: true },
      {
        label: NH.tr('Delete\u2026'),
        danger: true,
        onClick: async () => {
          if (await ui.confirm(NH.tr('Delete "{title}"?', { title: it.title }), NH.tr('Delete'))) run(() => api.items.delete(it.id), cbs);
        }
      }
    ]);
})();
