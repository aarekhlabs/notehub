// The Documents browser, like a file explorer: List, Tree, Folders (tiles) and Details (a table).
// List and Tree show every document; Folders and Details browse one folder at a time with a path bar.
// Documents and folders can be dragged onto folders (or onto a name in the path) to move them.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;
  const VIEWS = [
    ['list', NH.tr('List'), NH.iconSets.docViews.list],
    ['tree', NH.tr('Tree'), NH.iconSets.docViews.tree],
    ['folder', NH.tr('Folders'), NH.iconSets.docViews.folder],
    ['detail', NH.tr('Details'), NH.iconSets.docViews.detail]
  ];
  const IC = NH.iconSets.docActions;
  const OPEN_KEY = 'nh-doc-open',
    FOLDER_KEY = 'nh-doc-folder';
  const openSet = (() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(OPEN_KEY)) || []);
    } catch (e) {
      return new Set();
    }
  })();
  const saveOpen = () => {
    try {
      localStorage.setItem(OPEN_KEY, JSON.stringify([...openSet]));
    } catch (e) {
      /* ignore */
    }
  };
  let curFolder = localStorage.getItem(FOLDER_KEY) || '',
    sort = { key: 'name', dir: 1 };
  const parentOf = (p) => p.split('/').slice(0, -1).join('/');
  const leaf = (p) => p.split('/').pop();
  const KIND_ICON = {
    link: 'bi bi-link-45deg',
    pdf: 'bi bi-file-earmark-pdf',
    doc: 'bi bi-file-earmark-text',
    sheet: 'bi bi-file-earmark-spreadsheet',
    slides: 'bi bi-file-earmark-slides',
    image: 'bi bi-file-earmark-image'
  };
  const glyph = (it) => (NH.icons && (NH.icons[U.resourceKind(it)] || NH.icons.other)) || '';
  const folderGlyph = () => (NH.icons && NH.icons.folder) || '';
  const when = (s) => {
    const d = s ? new Date(s) : null;
    return d && !isNaN(d) ? d.toLocaleDateString(NH.i18n.locale(), { year: 'numeric', month: 'short', day: 'numeric' }) : '';
  };
  const MODE = { link: NH.tr('Linked'), copy: NH.tr('Copied'), vault: NH.tr('Vault') };

  // The tree draws its icons with the app's own icons (the same as the sidebar), as CSS masks, so a file looks the same everywhere.
  let iconCss = null;
  function ensureIcons() {
    if (iconCss || !NH.icons) return;

    const css = ['folder', 'all', 'link', 'pdf', 'doc', 'sheet', 'slides', 'image', 'other']
      .map(
        (k) =>
          '.app-ic-' +
          k +
          '{--ic:url("data:image/svg+xml,' +
          encodeURIComponent(
            String(NH.icons[k] || '')
              .replace(/currentColor/g, '#000')
              .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
              .replace('width="15" height="15"', 'width="16" height="16"')
          ) +
          '")}'
      )
      .join('\n');
    iconCss = document.createElement('style');
    iconCss.textContent = css;
    document.head.append(iconCss);
  }
  const kindClass = (it) =>
    'app-ic app-ic-' + (NH.icons && NH.icons[U.resourceKind(it)] ? U.resourceKind(it) : 'other');

  NH.DocBrowser = function ({ items, selId, startFolder, onSelect, onMoved, onView }) {
    ensureIcons();
    const st = NH.store.state,
      view = VIEWS.some((v) => v[0] === st.settings.docView) ? st.settings.docView : 'list',
      all = st.docFolders || [];

    if (startFolder != null && startFolder !== '') {
      curFolder = startFolder;

      try {
        localStorage.setItem(FOLDER_KEY, curFolder);
      } catch (e) {
        /* ignore */
      }
    }

    if (curFolder && !all.some((f) => f.path === curFolder)) curFolder = '';

    let sel = selId,
      wb = null;
    const root = h('div', { class: 'dbr dbr-view-' + view }),
      body = h('div', { class: 'dbr-body' });
    const countIn = (p) => items.filter((d) => d.folder === p || String(d.folder || '').startsWith(p + '/')).length;
    const here = (p) => items.filter((d) => (d.folder || '') === p);
    const subs = (p) => all.filter((f) => parentOf(f.path) === p);

    const markSel = () => {
      root.querySelectorAll('[data-doc]').forEach((el) => el.classList.toggle('sel', el.dataset.doc === String(sel)));

      if (wb) {
        try {
          const n = wb.findKey('d:' + sel);

          if (n) n.setActive(true, { noEvents: true });
        } catch (e) {
          /* not shown */
        }
      }
    };
    root.markSel = (id) => {
      sel = id;
      markSel();
    };
    const pick = (it) => {
      sel = it.id;
      markSel();
      onSelect(it);
    };
    const move = async (fn, msg) => {
      try {
        await fn();

        if (msg) ui.toast(msg);

        await NH.store.refreshMeta();
        onMoved();
      } catch (err) {
        ui.fail(err);
      }
    };
    const moveDoc = (id, path) =>
      move(() => api.items.update(id, { folder: path }), path ? NH.tr('Moved to {path}', { path: path }) : NH.tr('Moved out of its folder'));
    const moveFolder = (from, parent) => {
      if (parent === from || parent.startsWith(from + '/')) return;

      const dest = parent ? parent + '/' + leaf(from) : leaf(from);

      if (dest === from) return;

      return move(() => api.resources.renameFolder(from, dest));
    };
    const drag = (el, type, val) => {
      el.draggable = true;
      el.addEventListener('dragstart', (e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData(type, String(val));
      });
      return el;
    };
    const accept = (el, path) => {
      const ok = (e) => {
        const t = Array.from(e.dataTransfer.types);
        return t.includes('text/nh-doc') || t.includes('text/nh-folder');
      };
      el.addEventListener('dragover', (e) => {
        if (ok(e)) {
          e.preventDefault();
          el.classList.add('over');
        }
      });
      el.addEventListener('dragleave', () => el.classList.remove('over'));
      el.addEventListener('drop', (e) => {
        e.preventDefault();
        el.classList.remove('over');
        const d = e.dataTransfer.getData('text/nh-doc'),
          f = e.dataTransfer.getData('text/nh-folder');

        if (d) moveDoc(Number(d), path);
        else if (f) moveFolder(f, path);
      });
      return el;
    };
    const docMenu = (e, it) => {
      e.preventDefault();
      pick(it);
      ui.menu(e.clientX, e.clientY, [
        { label: NH.tr('Open'), onClick: () => NH.resources.open(it) },
        {
          label: NH.tr('Move to'),
          submenu: [
            { label: NH.tr('No folder'), onClick: () => moveDoc(it.id, '') },
            ...all.map((f) => ({ label: f.path.replace(/\//g, ' / '), onClick: () => moveDoc(it.id, f.path) }))
          ]
        },
        ...(it.folder ? [{ label: NH.tr('Take out of its folder'), onClick: () => moveDoc(it.id, '') }] : [])
      ]);
    };
    const folderMenu = (e, f) => {
      e.preventDefault();
      NH.docFolders.menu(e, { path: f.path, count: f.count });
    };
    const blankMenu = (e, where) => {
      if (e.target.closest('[data-doc],.dbr-ftile,.dbr-row,.dbr-tile,tr')) return;

      e.preventDefault();
      ui.menu(e.clientX, e.clientY, [{ label: NH.tr('New folder\u2026'), onClick: () => NH.docFolders.create(where) }]);
    };
    const go = (p) => {
      curFolder = p;

      try {
        localStorage.setItem(FOLDER_KEY, p);
      } catch (e) {
        /* ignore */
      }

      draw();
    };
    const ib = (name, fn, disabled) => ui.act(name, fn, { disabled });
    const VK = { list: 'viewList', tree: 'viewTree', folder: 'viewFolders', detail: 'viewDetails' };
    const folderWord = () => NH.t('label.folder', 'Folder');
    const nameIn = (it) =>
      h(
        'span',
        { class: 'dbr-name' },
        h('span', { class: 'dbr-ic', title: NH.resources.kindLabel(it), html: glyph(it) }),
        h('span', { class: 'dbr-t' }, it.title)
      );

    function toolbar() {
      const seg = h(
        'div',
        { class: 'vw-seg', role: 'group', 'aria-label': NH.tr('View') },
        VIEWS.map(([k, l, ic]) =>
          h('button', {
            type: 'button',
            class: k === view ? 'on' : '',
            'aria-pressed': String(k === view),
            title: ui.actText(VK[k]),
            'aria-label': ui.actText(VK[k]),
            html: ic,
            onclick: () => {
              if (k !== view) NH.store.saveSettings({ docView: k }).then(onView);
            }
          })
        )
      );
      const inFolders = view === 'folder' || view === 'detail';
      return h(
        'div',
        { class: 'dbr-bar' },
        seg,
        ib('newFolder', () => NH.docFolders.create(inFolders ? curFolder : '')),
        view === 'tree' ? [ib('expandAll', () => expandAll(true)), ib('collapseAll', () => expandAll(false))] : null
      );
    }
    function crumbs() {
      const parts = curFolder ? curFolder.split('/') : [];
      return h(
        'div',
        { class: 'dbr-crumbs' },
        ib('up', () => go(parentOf(curFolder)), !curFolder),
        accept(
          h(
            'button',
            { type: 'button', class: 'dbr-crumb' + (curFolder ? '' : ' on'), onclick: () => go('') },
            NH.tr('All documents')
          ),
          ''
        ),
        ...parts
          .map((s, i) => {
            const p = parts.slice(0, i + 1).join('/');
            return [
              h('span', { class: 'm' }, '\u203a'),
              accept(
                h(
                  'button',
                  { type: 'button', class: 'dbr-crumb' + (i === parts.length - 1 ? ' on' : ''), onclick: () => go(p) },
                  s
                ),
                p
              )
            ];
          })
          .flat()
      );
    }

    // ---- List: the plain rows, every document
    function drawList() {
      const list = NH.ItemList({
        items,
        selectedId: sel,
        showList: false,
        draggable: true,
        onSelect: pick,
        emptyText: NH.tr('No documents yet. Use + Link or + File.')
      });
      Array.from(list.children).forEach((r, i) => {
        if (items[i] && r.classList.contains('ri')) {
          r.dataset.doc = String(items[i].id);
          r.addEventListener('contextmenu', (e) => docMenu(e, items[i]));
        }
      });
      body.append(list);
    }

    // ---- Tree: folders that open and close, with their documents (Wunderbaum when installed, otherwise a simple tree)
    function expandAll(flag) {
      if (wb) {
        try {
          wb.expandAll(flag);
          setTimeout(readOpen, 60);
          return;
        } catch (e) {
          /* fall back */
        }
      }

      if (flag) all.forEach((f) => openSet.add(f.path));
      else openSet.clear();

      saveOpen();
      draw();
    }
    function readOpen() {
      if (!wb) return;

      try {
        openSet.clear();
        wb.visit((n) => {
          const k = String(n.key);

          if (k.startsWith('f:') && k.length > 2 && n.isExpanded()) openSet.add(k.slice(2));
        });
        saveOpen();
      } catch (e) {
        /* ignore */
      }
    }
    function drawTree() {
      const W = window.mar10 && window.mar10.Wunderbaum;

      if (W) {
        const docNode = (it) => ({ key: 'd:' + it.id, title: it.title, icon: kindClass(it) });
        const folderNode = (f) => ({
          key: 'f:' + f.path,
          title: leaf(f.path) + '  (' + countIn(f.path) + ')',
          icon: 'app-ic app-ic-folder',
          expanded: openSet.has(f.path),
          children: [...subs(f.path).map(folderNode), ...here(f.path).map(docNode)]
        });
        const source = [
          {
            key: 'f:',
            title: NH.tr('All documents  ({n})', { n: items.length }),
            icon: 'app-ic app-ic-all',
            expanded: true,
            children: [...subs('').map(folderNode), ...here('').map(docNode)]
          }
        ];
        const wrap = h('div', { class: 'dbr-wb' });
        body.append(wrap);

        try {
          if (wb) {
            try {
              wb.destroy();
            } catch (e) {
              /* gone */
            }
          }

          wb = new W({
            element: wrap,
            source,
            debugLevel: 0,
            init: () => markSel(),
            // A folder row opens or closes instead of becoming the selected row; only documents are selected.
            beforeActivate: (e) => {
              if (!String(e.node.key).startsWith('d:')) {
                try {
                  e.node.setExpanded(!e.node.isExpanded());
                } catch (err) {
                  /* ignore */
                }

                setTimeout(readOpen, 80);
                return false;
              }
            },
            activate: (e) => {
              const k = String(e.node.key);

              if (!k.startsWith('d:')) {
                try {
                  e.node.setActive(false, { noEvents: true });
                } catch (err) {
                  /* ignore */
                }

                return;
              }

              if (k.startsWith('d:')) {
                const it = items.find((x) => x.id === Number(k.slice(2)));

                if (it && it.id !== sel) {
                  sel = it.id;
                  onSelect(it);
                }
              }
            },
            dnd: {
              dragStart: (e) => String(e.node.key) !== 'f:',
              dragEnter: (e) => {
                const t = String(e.node.key),
                  s = e.sourceNode && String(e.sourceNode.key);

                if (!t.startsWith('f:')) return false;

                if (
                  s &&
                  s.startsWith('f:') &&
                  s.length > 2 &&
                  (t === s || t.startsWith(s + '/') || t.slice(2).startsWith(s.slice(2) + '/'))
                )
                  return false;

                return 'over';
              },
              drop: (e) => {
                const to = String(e.node.key).slice(2),
                  k = e.sourceNode ? String(e.sourceNode.key) : '';

                if (to) openSet.add(to);

                saveOpen();

                if (k.startsWith('d:')) moveDoc(Number(k.slice(2)), to);
                else if (k.length > 2 && k.startsWith('f:')) moveFolder(k.slice(2), to);
              }
            }
          });
          wrap.addEventListener('click', () => setTimeout(readOpen, 80));
          wrap.addEventListener('keyup', () => setTimeout(readOpen, 80));
          wrap.addEventListener('contextmenu', (e) => {
            let n = null;

            try {
              n = W.getNode(e);
            } catch (err) {
              /* not on a row */
            }

            if (!n) {
              blankMenu(e, '');
              return;
            }

            e.preventDefault();
            const k = String(n.key);

            if (k === 'f:')
              ui.menu(e.clientX, e.clientY, [{ label: NH.tr('New folder\u2026'), onClick: () => NH.docFolders.create('') }]);
            else if (k.startsWith('f:')) NH.docFolders.menu(e, { path: k.slice(2), count: countIn(k.slice(2)) });
            else {
              const it = items.find((x) => x.id === Number(k.slice(2)));

              if (it) docMenu(e, it);
            }
          });
          return;
        } catch (err) {
          console.warn('The folder tree library could not start; using the simple tree.', err);
          wb = null;
          wrap.remove();
        }
      }

      const rows = [];
      const folderRows = (f, depth) => {
        const open = openSet.has(f.path),
          n = countIn(f.path);
        const row = accept(
          drag(
            h(
              'div',
              {
                class: 'dbr-row',
                role: 'treeitem',
                'aria-expanded': String(open),
                tabindex: 0,
                style: { paddingLeft: 8 + depth * 18 + 'px' },
                onclick: () => {
                  if (open) openSet.delete(f.path);
                  else openSet.add(f.path);

                  saveOpen();
                  draw();
                },
                onkeydown: (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.currentTarget.click();
                  }
                },
                oncontextmenu: (e) => folderMenu(e, { path: f.path, count: n })
              },
              h('span', { class: 'chev' + (open ? ' open' : ''), 'aria-hidden': 'true' }),
              h('span', { class: 'dbr-ic folder', title: folderWord(), html: folderGlyph() }),
              h('span', { class: 'dbr-t' }, leaf(f.path)),
              h('span', { class: 'dbr-n' }, String(n))
            ),
            'text/nh-folder',
            f.path
          ),
          f.path
        );
        return [
          row,
          ...(open
            ? [
                ...subs(f.path)
                  .map((x) => folderRows(x, depth + 1))
                  .flat(),
                ...here(f.path).map((d) => docRow(d, depth + 1))
              ]
            : [])
        ];
      };
      const docRow = (it, depth) =>
        h(
          'div',
          {
            class: 'dbr-row doc',
            'data-doc': String(it.id),
            role: 'treeitem',
            tabindex: 0,
            style: { paddingLeft: 8 + depth * 18 + 18 + 'px' },
            onclick: () => pick(it),
            ondblclick: () => NH.resources.open(it),
            onkeydown: (e) => {
              if (e.key === 'Enter') pick(it);
            },
            oncontextmenu: (e) => docMenu(e, it)
          },
          h('span', { class: 'dbr-ic', title: NH.resources.kindLabel(it), html: glyph(it) }),
          h('span', { class: 'dbr-t' }, it.title)
        );
      rows.push(
        accept(
          h(
            'div',
            {
              class: 'dbr-row dbr-root',
              title: NH.tr('Drop here to take a document out of its folder'),
              oncontextmenu: (e) => {
                e.preventDefault();
                ui.menu(e.clientX, e.clientY, [{ label: NH.tr('New folder\u2026'), onClick: () => NH.docFolders.create('') }]);
              }
            },
            h('span', { class: 'dbr-ic folder', title: folderWord(), html: folderGlyph() }),
            h('b', { class: 'dbr-t' }, NH.tr('All documents')),
            h('span', { class: 'dbr-n' }, String(items.length))
          ),
          ''
        )
      );
      subs('').forEach((f) => rows.push(...folderRows(f, 0)));
      here('').forEach((d) => rows.push(docRow(d, 0)));

      if (!all.length && !items.length)
        rows.push(h('div', { class: 'm sm', style: { padding: '8px 10px' } }, NH.tr('No documents yet.')));

      body.append(h('div', { class: 'dbr-tree', role: 'tree', oncontextmenu: (e) => blankMenu(e, '') }, rows));
    }

    // ---- Folders: tiles for the folders and documents of one folder
    function drawFolders() {
      const tiles = [];
      subs(curFolder).forEach((f) =>
        tiles.push(
          accept(
            drag(
              h(
                'div',
                {
                  class: 'dbr-tile dbr-ftile',
                  tabindex: 0,
                  title: f.path,
                  ondblclick: () => go(f.path),
                  onclick: (e) => {
                    root.querySelectorAll('.dbr-ftile.on').forEach((x) => x.classList.remove('on'));
                    e.currentTarget.classList.add('on');
                  },
                  onkeydown: (e) => {
                    if (e.key === 'Enter') go(f.path);
                  },
                  oncontextmenu: (e) => folderMenu(e, { path: f.path, count: countIn(f.path) })
                },
                h('span', { class: 'dbr-glyph folder', title: folderWord(), html: folderGlyph() }),
                h('span', { class: 'dbr-tn' }, leaf(f.path)),
                h('span', { class: 'dbr-n' }, countIn(f.path) + (countIn(f.path) === 1 ? ' item' : ' items'))
              ),
              'text/nh-folder',
              f.path
            ),
            f.path
          )
        )
      );
      here(curFolder).forEach((it) =>
        tiles.push(
          drag(
            h(
              'div',
              {
                class: 'dbr-tile',
                'data-doc': String(it.id),
                tabindex: 0,
                title: it.title,
                onclick: () => pick(it),
                ondblclick: () => NH.resources.open(it),
                onkeydown: (e) => {
                  if (e.key === 'Enter') pick(it);
                },
                oncontextmenu: (e) => docMenu(e, it)
              },
              h('span', { class: 'dbr-glyph', title: NH.resources.kindLabel(it), html: glyph(it) }),
              h('span', { class: 'dbr-tn' }, it.title),
              h('span', { class: 'dbr-n' }, NH.resources.kindLabel(it))
            ),
            'text/nh-doc',
            it.id
          )
        )
      );
      body.append(
        crumbs(),
        tiles.length
          ? h('div', { class: 'dbr-grid', oncontextmenu: (e) => blankMenu(e, curFolder) }, tiles)
          : h(
              'div',
              { class: 'empty', oncontextmenu: (e) => blankMenu(e, curFolder) },
              curFolder ? NH.tr('This folder is empty. Drag documents here.') : NH.tr('Nothing here yet.')
            )
      );
    }

    // ---- Details: a table, folders first
    function drawDetails() {
      const cols = [
        ['name', NH.tr('Name')],
        ['type', NH.tr('Type')],
        ['size', NH.tr('Size')],
        ['modified', NH.tr('Modified')],
        ['storage', NH.tr('Storage')]
      ];
      const val = {
        name: (d) => d.title.toLowerCase(),
        type: (d) => NH.resources.kindLabel(d).toLowerCase(),
        size: (d) => (d.document ? d.document.size || 0 : -1),
        modified: (d) => d.updated_at || '',
        storage: (d) => (d.document ? d.document.storage_mode : 'link')
      };
      const docs = here(curFolder)
        .slice()
        .sort((a, b) => {
          const x = val[sort.key](a),
            y = val[sort.key](b);
          return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
        });
      const head = h(
        'tr',
        null,
        cols.map(([k, l]) =>
          h(
            'th',
            {
              class: 'c-' + k,
              scope: 'col',
              'aria-sort': sort.key === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'
            },
            h(
              'button',
              {
                type: 'button',
                class: 'tbl-sort',
                onclick: () => {
                  sort = sort.key === k ? { key: k, dir: -sort.dir } : { key: k, dir: 1 };
                  draw();
                }
              },
              l,
              sort.key === k ? (sort.dir === 1 ? ' \u25b2' : ' \u25bc') : ''
            )
          )
        )
      );
      const tb = h('tbody');
      subs(curFolder).forEach((f) =>
        tb.append(
          accept(
            drag(
              h(
                'tr',
                {
                  class: 'dbr-frow',
                  tabindex: 0,
                  ondblclick: () => go(f.path),
                  onkeydown: (e) => {
                    if (e.key === 'Enter') go(f.path);
                  },
                  oncontextmenu: (e) => folderMenu(e, { path: f.path, count: countIn(f.path) })
                },
                h(
                  'td',
                  { class: 'c-name' },
                  h(
                    'span',
                    { class: 'dbr-name' },
                    h('span', { class: 'dbr-ic folder', title: folderWord(), html: folderGlyph() }),
                    h('span', { class: 'dbr-t' }, leaf(f.path))
                  )
                ),
                h('td', { class: 'c-type' }, NH.tr('Folder')),
                h('td', { class: 'c-size' }, NH.tr('{countIn} items', { countIn: countIn(f.path) })),
                h('td', { class: 'c-modified' }),
                h('td', { class: 'c-storage' })
              ),
              'text/nh-folder',
              f.path
            ),
            f.path
          )
        )
      );
      docs.forEach((it) =>
        tb.append(
          drag(
            h(
              'tr',
              {
                'data-doc': String(it.id),
                tabindex: 0,
                onclick: () => pick(it),
                ondblclick: () => NH.resources.open(it),
                onkeydown: (e) => {
                  if (e.key === 'Enter') pick(it);
                },
                oncontextmenu: (e) => docMenu(e, it)
              },
              h('td', { class: 'c-name' }, nameIn(it)),
              h('td', { class: 'c-type' }, NH.resources.kindLabel(it)),
              h('td', { class: 'c-size' }, it.document ? U.fmtSize(it.document.size) : '\u2014'),
              h('td', { class: 'c-modified' }, when(it.updated_at)),
              h('td', { class: 'c-storage' }, it.document ? MODE[it.document.storage_mode] || '' : NH.tr('Link'))
            ),
            'text/nh-doc',
            it.id
          )
        )
      );
      body.append(
        crumbs(),
        subs(curFolder).length || docs.length
          ? h(
              'div',
              { class: 'dbr-tablewrap', oncontextmenu: (e) => blankMenu(e, curFolder) },
              h('table', { class: 'dbr-table' }, h('thead', null, head), tb)
            )
          : h(
              'div',
              { class: 'empty', oncontextmenu: (e) => blankMenu(e, curFolder) },
              curFolder ? NH.tr('This folder is empty. Drag documents here.') : NH.tr('Nothing here yet.')
            )
      );
    }

    function draw() {
      if (wb) {
        try {
          wb.destroy();
        } catch (e) {
          /* gone */
        }

        wb = null;
      }

      body.replaceChildren();
      ({ list: drawList, tree: drawTree, folder: drawFolders, detail: drawDetails })[view]();
      markSel();
    }
    root.append(toolbar(), body);
    draw();
    root.cleanup = () => {
      if (wb) {
        try {
          wb.destroy();
        } catch (e) {
          /* gone */
        }

        wb = null;
      }
    };
    return root;
  };
})();
