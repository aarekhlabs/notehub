// Reusable UI building blocks.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    U = NH.util,
    { autoUpdate, computePosition, flip, offset, shift } = window.NHFloating;
  const ui = {};
  let closeOpenMenu = null;

  // Icons for item types and for lists and folders (shown in the small colored badge).
  const ICONS = NH.iconSets.badges;
  ui.typeBadge = (t) => {
    const T = U.TYPES[t] || U.TYPES.note,
      k = U.TYPES[t] ? t : 'note';
    return h('span', { class: 'tb tb-' + k, title: T.label, html: ICONS[k] || ICONS.note });
  };
  ui.nodeBadge = (kind) =>
    h('span', {
      class: 'tb ' + (kind === 'folder' ? 'tb-folder' : 'tb-list'),
      title: kind === 'folder' ? NH.tr('Folder') : NH.tr('List'),
      html: kind === 'folder' ? ICONS.folder : ICONS.list
    });
  ui.pill = (text, kind) => h('span', { class: 'pill' + (kind ? ' pill-' + kind : '') }, text);
  ui.btn = (label, onClick, o = {}) =>
    h(
      'button',
      {
        class: 'btn' + (o.kind ? ' ' + o.kind : '') + (o.sm ? ' sm' : ''),
        type: 'button',
        onclick: onClick,
        disabled: o.disabled,
        title: o.title
      },
      label
    );
  ui.empty = (text) => h('div', { class: 'empty' }, text);
  ui.field = (label, control) => h('div', { class: 'field' }, h('label', null, label), control);
  ui.dueChip = (it) => {
    if (!it.due_at) return null;

    const b = U.dueBucket(it.due_at, it.done);
    return ui.pill(U.fmtDate(it.due_at), b === 'overdue' ? 'overdue' : b === 'today' ? 'today' : '');
  };

  ui.toast = (msg, err, action) => {
    const t = h(
      'div',
      { class: 'toast' + (err ? ' err' : '') },
      msg,
      action
        ? h(
            'button',
            {
              type: 'button',
              onclick: () => {
                t.remove();
                action.onClick();
              }
            },
            action.label
          )
        : null
    );
    document.getElementById('toasts').append(t);
    setTimeout(() => t.remove(), err ? 5000 : action ? 7000 : 2800);
  };
  ui.fail = (e) =>
    ui.toast(
      (e && e.message ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''),
      true
    );

  // actions: [{label, kind, onClick, keepOpen}]. onClick may return false to keep the dialog open.
  ui.modal = ({ title, body, actions = [], width = 480, onClose }) => {
    const back = h('div', { class: 'modal-back' });
    const close = () => {
      back.remove();
      document.removeEventListener('keydown', key);
      onClose && onClose();
    };
    const key = (e) => {
      if (e.key === 'Escape') close();
    };
    const buttons = actions.map((a) =>
      ui.btn(
        a.label,
        async (e) => {
          const r = a.onClick ? await a.onClick(e) : undefined;

          if (r !== false && !a.keepOpen) close();
        },
        { kind: a.kind }
      )
    );
    const box = h(
      'div',
      { class: 'modal', style: { width: width + 'px' } },
      title && h('h3', null, title),
      body,
      buttons.length ? h('div', { class: 'modal-actions' }, buttons) : null
    );
    back.addEventListener('mousedown', (e) => {
      if (e.target === back) close();
    });
    document.addEventListener('keydown', key);
    back.append(box);
    document.body.append(back);
    return { close, box };
  };

  ui.prompt = (title, placeholder, initial) =>
    new Promise((resolve) => {
      let done = false;
      const input = h('input', {
        type: 'text',
        placeholder: placeholder || '',
        value: initial || '',
        style: { width: '100%' }
      });
      const m = ui.modal({
        title,
        body: input,
        width: 420,
        onClose: () => {
          if (!done) resolve(null);
        },
        actions: [
          { label: NH.tr('Cancel') },
          {
            label: 'OK',
            kind: 'primary',
            onClick: () => {
              const v = input.value.trim();

              if (!v) return false;

              done = true;
              resolve(v);
            }
          }
        ]
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const v = input.value.trim();

          if (v) {
            done = true;
            resolve(v);
            m.close();
          }
        }
      });
      setTimeout(() => input.focus(), 0);
    });
  ui.confirm = (message, okLabel) =>
    new Promise((resolve) => {
      let done = false;
      ui.modal({
        title: NH.tr('Confirm'),
        body: h('div', null, message),
        width: 420,
        onClose: () => {
          if (!done) resolve(false);
        },
        actions: [
          { label: NH.tr('Cancel') },
          {
            label: okLabel || 'OK',
            kind: 'primary',
            onClick: () => {
              done = true;
              resolve(true);
            }
          }
        ]
      });
    });

  // Context menu at a point. entries: { label, onClick, danger, disabled, checked, shortcut }, { sep: true }, or
  // { label, submenu: [entries] }, or { note: 'text' } (a line of explanation, not a choice). shortcut is the key text (from
  // NH.shortcuts), drawn at the row's right end.
  ui.menu = (x, y, entries) => {
    if (closeOpenMenu) closeOpenMenu();

    const menus = [],
      stopUpdates = [];
    const away = (ev) => {
      if (!menus.some((m) => m.contains(ev.target))) closeAll();
    };
    const key = (ev) => {
      if (ev.key === 'Escape') closeAll();
    };
    const trim = (length) => {
      while (menus.length > length) {
        stopUpdates.pop()();
        menus.pop().remove();
      }
    };
    const closeAll = () => {
      trim(0);
      document.removeEventListener('mousedown', away, true);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', closeAll);
      if (closeOpenMenu === closeAll) closeOpenMenu = null;
    };
    const virtualPoint = (px, py) => ({
      contextElement: document.activeElement instanceof Element ? document.activeElement : document.body,
      getBoundingClientRect: () => new DOMRect(Number(px), Number(py), 0, 0)
    });
    const place = (reference, floating, submenu) => {
      let active = true;
      const update = () => {
        computePosition(reference, floating, {
          strategy: 'fixed',
          placement: submenu ? 'right-start' : 'bottom-start',
          middleware: [
            offset(submenu ? { mainAxis: -2, crossAxis: -4 } : 0),
            flip({ padding: 4 }),
            shift({ padding: 4 })
          ]
        }).then(({ x: left, y: top }) => {
          if (!active || !floating.isConnected) return;

          floating.style.left = left + 'px';
          floating.style.top = top + 'px';
        });
      };
      const stop = autoUpdate(reference, floating, update);
      return () => {
        active = false;
        stop();
      };
    };
    function show(list, reference, depth) {
      trim(depth);

      const m = h(
        'div',
        { class: 'ctxmenu', role: 'menu' },
        list.filter(Boolean).map((e) => {
          if (e.sep) return h('div', { class: 'sep' });

          if (e.note) return h('div', { class: 'mi-note', role: 'note' }, e.note);
          const open = () => {
            show(e.submenu, b, depth + 1);
          };
          const b = h(
            'button',
            {
              class: 'mi' + (e.danger ? ' danger' : '') + (e.submenu ? ' sub' : '') + (e.shortcut ? ' has-key' : ''),
              role: 'menuitem',
              disabled: e.disabled,
              title: e.title,
              onmouseenter: () => {
                if (e.submenu) open();
                else trim(depth + 1);
              },
              onclick: () => {
                if (e.submenu) return open();

                closeAll();
                e.onClick && e.onClick();
              }
            },
            e.checked !== undefined ? h('span', { class: 'ck' }, e.checked ? '\u2713' : '') : null,
            e.shortcut ? h('span', { class: 'mi-label' }, e.label) : e.label,
            e.shortcut ? h('kbd', { class: 'mi-key' }, e.shortcut) : null
          );
          return b;
        })
      );
      menus.push(m);
      document.body.append(m);
      stopUpdates.push(place(reference, m, depth > 0));
    }
    show(entries, x && typeof x.getBoundingClientRect === 'function' ? x : virtualPoint(x, y), 0);
    closeOpenMenu = closeAll;
    setTimeout(() => {
      document.addEventListener('mousedown', away, true);
      document.addEventListener('keydown', key, true);
      window.addEventListener('blur', closeAll);
    }, 0);
    return { close: closeAll };
  };

  // Sort for an item list: a small button naming the order, with a menu of NH.itemOrder.CHOICES (or `choices`). The pick is
  // remembered per page in localStorage under nh-sort-<key>; onChange gets the new value. Returns { el, value() }.
  ui.sortButton = ({ key, fallback = 'recent', choices, onChange }) => {
    const options = choices || NH.itemOrder.CHOICES,
      storeKey = 'nh-sort-' + key;
    let value = fallback;

    try {
      const saved = localStorage.getItem(storeKey);

      if (options.some(([v]) => v === saved)) value = saved;
    } catch (e) {
      /* the default order */
    }

    const labelOf = (v) => (options.find(([x]) => x === v) || options[0])[1];
    const el = ui.btn('', (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      ui.menu(
        r.left,
        r.bottom + 4,
        options.map(([v, label]) => ({
          label,
          checked: v === value,
          onClick: () => {
            if (v === value) return;

            value = v;
            draw();

            try {
              localStorage.setItem(storeKey, v);
            } catch (err) {
              /* kept for this visit only */
            }

            onChange(v);
          }
        }))
      );
    }, { sm: true });
    el.classList.add('sort-btn');
    const draw = () => {
      el.textContent = NH.tr('Sort: {labelOf}', { labelOf: labelOf(value) });
      el.setAttribute('aria-label', 'Sort by ' + labelOf(value).toLowerCase() + '. Choose another order');
    };
    draw();
    return { el, value: () => value };
  };

  // A small round button on a pane's border that collapses it. host gets class cls while collapsed; the choice is remembered.
  const placedToggles = new Set();
  // Called after a page change: stops the fold buttons of pages that are gone.
  ui.releaseDetached = () => placedToggles.forEach((stop) => stop.btn.isConnected || stop());
  ui.edgeToggle = ({ key, cls, host, label, extra, align }) => {
    const btn = h('button', {
      class: 'edge-toggle ' + (extra || ''),
      type: 'button',
      'aria-label': NH.tr('Hide {label}', { label: label }),
      onclick: () => set(!host.classList.contains(cls)),
      html: NH.iconSets.edgeToggle
    });
    // The button sits level with the middle of the first control beside it (the search box for the sidebar, the title row for a list pane).
    const sel =
      align ||
      (extra === 'sb-toggle'
        ? '.topbar input'
        : extra === 'list-toggle'
          ? '.ws-head h2, .tree-head h2, .ws-head input, .tree-head input'
          : null);
    let raf = 0;
    const place = () => {
      if (!btn.isConnected) return;

      const t = sel && !host.classList.contains(cls) ? host.querySelector(sel) : null,
        r = t && t.getBoundingClientRect();

      if (!r || !r.height) {
        btn.style.top = '';
        return;
      }

      btn.style.top =
        Math.round(r.top + r.height / 2 - host.getBoundingClientRect().top - (btn.offsetHeight || 28) / 2) + 'px';
    };
    const sched = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(place);
    };
    function set(c) {
      host.classList.toggle(cls, c);
      btn.classList.toggle('collapsed', c);
      sched();
      btn.title = c ? NH.tr('Show {label}', { label }) : NH.tr('Hide {label}', { label });
      btn.setAttribute('aria-label', btn.title);
      btn.setAttribute('aria-expanded', String(!c));

      try {
        localStorage.setItem(key, c ? '1' : '0');
      } catch (e) {
        /* ignore */
      }

      setTimeout(() => window.dispatchEvent(new Event('resize')), 80);
    }
    let on = false;

    try {
      on = localStorage.getItem(key) === '1';
    } catch (e) {
      /* ignore */
    }

    set(on);

    if (sel)
      setTimeout(() => {
        if (!btn.isConnected) return;

        const mutations = new MutationObserver(sched),
          sizes = new ResizeObserver(sched);
        const stop = () => {
          window.removeEventListener('resize', watch);
          mutations.disconnect();
          sizes.disconnect();
          placedToggles.delete(stop);
        };
        // Once the button has left the page, stop listening, so the old page can be freed.
        const watch = () => (btn.isConnected ? sched() : stop());
        stop.btn = btn;
        ui.releaseDetached();
        placedToggles.add(stop);
        mutations.observe(host, { childList: true, subtree: true });
        sizes.observe(host);
        window.addEventListener('resize', watch);
        sched();
      }, 0);

    return btn;
  };

  // Small copy-to-clipboard icon button. getText: string or function returning the text.
  ui.copyBtn = (getText, label) =>
    h('button', {
      class: 'copy',
      type: 'button',
      title: NH.tr('Copy {value}', { value: (label || '') }),
      'aria-label': NH.tr('Copy {value}', { value: (label || '') }),
      html: NH.iconSets.copy,
      onclick: async (e) => {
        e.stopPropagation();
        const t = typeof getText === 'function' ? getText() : getText;

        try {
          await navigator.clipboard.writeText(t);
        } catch (err) {
          const ta = h('textarea', { value: t, style: { position: 'fixed', opacity: '0' } });
          document.body.append(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }

        ui.toast(NH.tr('Copied'));
      }
    });

  // Buttons for a decision. Resolves with the chosen key, or null on cancel.
  ui.choose = ({ title, body, choices }) =>
    new Promise((resolve) => {
      let done = false;
      ui.modal({
        title,
        body: h('div', null, body),
        width: 460,
        onClose: () => {
          if (!done) resolve(null);
        },
        actions: [
          { label: NH.tr('Cancel') },
          ...choices.map((c) => ({
            label: c.label,
            kind: c.kind,
            onClick: () => {
              done = true;
              resolve(c.key);
            }
          }))
        ]
      });
    });

  ui.select = (options, value, onChange, o = {}) => {
    const s = h(
      'select',
      { class: o.cls, onchange: (e) => onChange(e.target.value) },
      options.map((x) =>
        h('option', { value: x.value, selected: String(x.value) === String(value == null ? '' : value) }, x.label)
      )
    );
    if (o.disabled) s.disabled = true;
    return s;
  };
  // Only lists can hold items; folders are not offered. Labels show the path, for example "Projects / Royal Park".
  ui.listOptions = (none = NH.tr('No list')) => [
    { value: '', label: none },
    ...NH.store.state.lists.filter((l) => l.kind === 'list').map((l) => ({ value: l.id, label: l.path }))
  ];
  ui.tagsInput = (tags, onChange) => {
    const i = h('input', {
      type: 'text',
      value: (tags || []).map((t) => '#' + t).join(' '),
      placeholder: '#tag #another',
      style: { width: '100%' }
    });
    i.addEventListener('change', () =>
      onChange(
        i.value
          .split(/[\s,]+/)
          .map((t) => t.replace(/^#/, ''))
          .filter(Boolean)
      )
    );
    return i;
  };
  ui.lock = (_, fn) => async (e) => {
    const b = e && e.currentTarget;

    if (b) b.disabled = true;

    try {
      await fn();
    } catch (err) {
      ui.fail(err);
    } finally {
      if (b) b.disabled = false;
    }
  };

  // Draggable column divider. Resizes `target` by setting a CSS variable on <html>; width is remembered in localStorage.
  // pos(): CSS left/right placement for the handle. Double-click resets to the default.
  ui.splitter = ({ target, cssVar, min, max, def, style, invert, cls, fold }) => {
    const key = 'nh-w' + cssVar;
    const set = (w) => document.documentElement.style.setProperty(cssVar, Math.max(min, Math.min(max, w)) + 'px');
    const saved = Number(localStorage.getItem(key));

    if (saved) set(saved);

    const el = h('div', {
      class: 'splitter' + (cls ? ' ' + cls : ''),
      role: 'separator',
      'aria-orientation': 'vertical',
      title: NH.tr('Drag to resize. Double-click to reset.'),
      style
    });
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const x0 = e.clientX,
        w0 = target().getBoundingClientRect().width;
      el.classList.add('drag');
      document.body.classList.add('resizing');
      // Dragging well below the smallest width folds the panel instead of squeezing it (fold: { host, cls, btn } names the panel's fold button).
      const move = (m) => {
        const w = invert ? w0 - (m.clientX - x0) : w0 + m.clientX - x0;

        if (fold && w < min - 50) {
          const host = fold.host(),
            b = host && host.querySelector(fold.btn);

          if (b && !host.classList.contains(fold.cls)) {
            up();
            b.click();
          }

          return;
        }

        set(w);
      };
      const up = () => {
        el.classList.remove('drag');
        document.body.classList.remove('resizing');
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);

        try {
          localStorage.setItem(key, String(Math.round(target().getBoundingClientRect().width)));
        } catch (err) {
          /* ignore */
        }
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
    });
    el.addEventListener('dblclick', () => {
      set(def);

      try {
        localStorage.removeItem(key);
      } catch (err) {
        /* ignore */
      }
    });
    return el;
  };

  // A draggable bar under a block that sets the block's height. The height is kept on `host` as the CSS variable --pv-h
  // (with the class "sized") and remembered in localStorage. Double-click goes back to the automatic height.
  ui.rowSplitter = ({ target, host, key, min = 160, max = 1400 }) => {
    const store = {
      get: () => {
        try {
          return Number(localStorage.getItem(key));
        } catch (e) {
          return 0;
        }
      },
      set: (v) => {
        try {
          if (v) localStorage.setItem(key, String(v));
          else localStorage.removeItem(key);
        } catch (e) {
          /* ignore */
        }
      }
    };
    const apply = (px) => {
      host.style.setProperty('--pv-h', Math.max(min, Math.min(max, px)) + 'px');
      host.classList.add('sized');
    };
    const reset = () => {
      host.style.removeProperty('--pv-h');
      host.classList.remove('sized');
      store.set(0);
    };
    const el = h('div', {
      class: 'row-splitter',
      role: 'separator',
      'aria-orientation': 'horizontal',
      title: NH.tr('Drag to resize. Double-click to reset.')
    });

    if (store.get()) apply(store.get());

    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const y0 = e.clientY,
        h0 = target().getBoundingClientRect().height;
      el.classList.add('drag');
      document.body.classList.add('resizing-row');
      const move = (m) => apply(h0 + m.clientY - y0);
      const up = () => {
        el.classList.remove('drag');
        document.body.classList.remove('resizing-row');
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        store.set(Math.round(target().getBoundingClientRect().height));
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
    });
    el.addEventListener('dblclick', reset);
    return el;
  };

  // Icon-only buttons. Every action is registered once here with its icon and its English name; the name shown as the tooltip and used as the
  // accessible label is looked up as the translation key act.<name>, so language packs translate them (Settings > Language).
  const A = NH.iconSets.actions;
  const ACT = {
    addLink: [A.addLink, NH.tr('Add a link')],
    addFile: [A.addFile, NH.tr('Add a file')],
    attach: [A.attach, NH.tr('Attach a document you already saved')],
    addNote: [A.addNote, NH.tr('Add a note')],
    addTask: [A.addTask, NH.tr('Add a task')],
    addList: [A.addList, NH.tr('Add a list')],
    addFolder: [A.addFolder, NH.tr('Add a folder')],
    addTag: [A.addTag, NH.tr('Add a tag')],
    addChecklistItem: [A.addChecklistItem, NH.tr('Add a checklist item')],
    addDependency: [A.addDependency, NH.tr('Add a dependency')],
    addMilestone: [A.addChecklistItem, NH.tr('Add a milestone')],
    removeMilestone: [A.close, NH.tr('Remove this milestone')],
    linkItemToPage: [A.addLinkedItem, NH.tr('Link this page to an item')],
    unlinkItem: [A.close, NH.tr('Remove this link')],
    addToItem: [A.addToItem, NH.tr('Add this to an item')],
    addLinkedItem: [A.addLinkedItem, NH.tr('Add a link: related, previous, next or a plain link')],
    showGraph: [A.showGraph, NH.tr('Show the dependency graph')],
    settings: [A.settings, NH.tr('Settings')],
    addRow: [A.addRow, NH.tr('Add a row')],
    importCsv: [A.importCsv, NH.tr('Import a CSV file')],
    export: [A.export, NH.tr('Export')],
    addField: [A.addField, NH.tr('Add a field')],
    addFromTable: [A.addFromTable, NH.tr('Add fields from another table')],
    addChart: [A.addChart, NH.tr('Add a chart')],
    deleteForm: [A.deleteForm, NH.tr('Delete the form')],
    lookGrid: [A.lookGrid, NH.tr('Plain grid')],
    lookSheet: [A.lookSheet, NH.tr('Spreadsheet look: cell borders, row numbers, column letters, arrow keys move between cells')],
    viewUnnested: [A.viewUnnested, NH.tr('Unnested: one grid with groups as columns')],
    viewNested: [A.viewNested, NH.tr('Nested: one tab for each group')],
    copyLink: [A.copyLink, NH.tr('Copy link')],
    delete: [A.delete, 'Delete'],
    open: [A.open, NH.tr('Open')],
    refreshTitle: [A.refreshTitle, NH.tr('Read the page title again and compare')],
    rename: [A.rename, NH.tr('Rename')],
    addSubpage: [A.addSubpage, NH.tr('Add a sub-page')],
    addPage: [A.addPage, NH.tr('Add a page')],
    newItem: [A.newItem, NH.tr('New')],
    favorite: [A.favorite, NH.tr('Add to favorites')],
    unfavorite: [A.unfavorite, NH.tr('Remove from favorites')],
    showInFolder: [A.showInFolder, NH.tr('Show in folder')],
    locateFile: [A.locateFile, NH.tr('Locate the file')],
    newFolder: [A.newFolder, NH.tr('New folder')],
    expandAll: [A.expandAll, NH.tr('Expand all')],
    collapseAll: [A.collapseAll, NH.tr('Collapse all')],
    up: [A.up, NH.tr('Up one folder')],
    viewList: [A.viewList, NH.tr('List view')],
    viewTree: [A.viewTree, NH.tr('Tree view')],
    viewFolders: [A.viewFolders, NH.tr('Folders view')],
    viewDetails: [A.viewDetails, NH.tr('Details view')],
    ai: [A.ai, NH.tr('AI assistant')],
    whiteboardImages: [A.whiteboardImages, NH.tr('Search Notehub images')],
    whiteboardMermaid: [A.whiteboardMermaid, NH.tr('Import Mermaid diagram')],
    whiteboardAi: [A.ai, NH.tr('Generate a diagram with AI')],
    whiteboardLibraries: [A.whiteboardLibraries, NH.tr('Manage Excalidraw libraries')],
    collapseWhiteboardTools: [A.collapseWhiteboardTools, NH.tr('Collapse Notehub tools')],
    expandWhiteboardTools: [A.expandWhiteboardTools, NH.tr('Expand Notehub tools')],
    whiteboardImageOpenSource: [A.whiteboardImageOpenSource, NH.tr('Open image source')],
    whiteboardImageRefresh: [A.whiteboardImageRefresh, NH.tr('Refresh image')],
    aiSend: [A.aiSend, NH.tr('Send')],
    aiStop: [A.aiStop, NH.tr('Stop')],
    aiActivity: [A.aiActivity, NH.tr('What the assistant changed, with Undo')],
    aiClear: [A.delete, NH.tr('Clear this chat')],
    prevMonth: [A.prevMonth, NH.tr('Previous month')],
    nextMonth: [A.nextMonth, NH.tr('Next month')],
    navBack: [A.prevMonth, NH.tr('Back')],
    navForward: [A.nextMonth, NH.tr('Next')],
    close: [A.close, NH.tr('Close')]
  };
  NH.i18n.EN['label.folder'] = NH.tr('Folder');
  Object.keys(ACT).forEach((k) => {
    NH.i18n.EN['act.' + k] = ACT[k][1];
  });
  const LEGACY = {
    '+ Row': 'addRow',
    'Import CSV': 'importCsv',
    'Export \u25be': 'export',
    '+ Add field': 'addField',
    'Add from another table\u2026': 'addFromTable',
    '+ New chart': 'addChart',
    'Delete form': 'deleteForm',
    'Copy link': 'copyLink',
    Delete: 'delete',
    Open: 'open',
    'Refresh title': 'refreshTitle',
    Rename: 'rename',
    '+ Sub-page': 'addSubpage',
    '+ Page': 'addPage',
    '+ New': 'newItem',
    '\u2605 Favorite': 'unfavorite',
    '\u2606 Favorite': 'favorite',
    'Show in folder': 'showInFolder',
    'Locate file\u2026': 'locateFile'
  };
  ui.actText = (name) => NH.t('act.' + name, (ACT[name] || [])[1] || name);
  ui.actIcon = (name) => (ACT[name] || [])[0] || '';
  ui.act = (name, onClick, o = {}) => {
    const text = ui.actText(name);
    return h('button', {
      type: 'button',
      class: 'btn sm icon' + (o.kind ? ' ' + o.kind : ''),
      title: text,
      'aria-label': text,
      html: ui.actIcon(name),
      onclick: onClick,
      disabled: o.disabled
    });
  };
  // Older call sites pass the English name; it is mapped back to the registered action so it is translated too.
  ui.iconBtn = (icon, label, onClick, o = {}) => {
    const name = Object.keys(ACT).find((k) => ACT[k][1] === label);
    return name
      ? ui.act(name, onClick, o)
      : h('button', {
          type: 'button',
          class: 'btn sm icon',
          title: label,
          'aria-label': label,
          html: ui.actIcon(icon),
          onclick: onClick,
          disabled: o.disabled
        });
  };
  const plainBtn = ui.btn;
  ui.btn = (label, onClick, o = {}) =>
    o.sm && !o.text && LEGACY[label] ? ui.act(LEGACY[label], onClick, o) : plainBtn(label, onClick, o);

  NH.ui = ui;
})();
