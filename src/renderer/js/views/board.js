// Board view: open tasks in columns, full width and height. Built-in columns place a task by due date; custom columns hold the tasks you drag in.
// A list panel (tree) and a people filter narrow what is shown. Cards or sticky notes, any card can have a color, and cards can be ordered by dragging.
// The order is for looking at the board only; it does not link tasks to each other.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;
  const t = () => U.dayKey();
  const AUTO = {
    overdue: { label: NH.tr('Overdue'), drop: null },
    today: { label: NH.tr('Today'), drop: () => t() },
    week: { label: NH.tr('This week'), drop: () => U.addDays(t(), 3) },
    later: { label: NH.tr('Later'), drop: () => U.addDays(t(), 14) },
    none: { label: NH.tr('No date'), drop: () => '' },
    waiting: { label: NH.tr('Waiting on'), drop: null }
  };
  const DEFAULT = Object.keys(AUTO).map((id) => ({ id, label: AUTO[id].label, auto: true }));
  const columns = () => {
    const c = NH.store.state.settings.boardColumns;
    return Array.isArray(c) ? c : DEFAULT;
  };
  const YELLOW = '#fff3a3';
  const FIELD_KEYS = [
    ['list', NH.tr('List')],
    ['due', NH.tr('Due date')],
    ['people', NH.tr('People')],
    ['tags', NH.tr('Tags')],
    ['checklist', NH.tr('Checklist progress')],
    ['status', NH.tr('Blocked or waiting')]
  ];
  const prefs = () => ({
    view: 'cards',
    list: null,
    people: [],
    unassigned: false,
    fields: null,
    ...(NH.store.state.settings.boardPrefs || {})
  });
  const setPrefs = (p) => NH.store.saveSettings({ boardPrefs: { ...prefs(), ...p } });
  const rank = (x) => (x.board_pos == null ? 1e15 : x.board_pos);
  const sortCol = (a) =>
    a
      .slice()
      .sort(
        (x, y) =>
          rank(x) - rank(y) || (x.due_at || '9').localeCompare(y.due_at || '9') || x.title.localeCompare(y.title)
      );

  NH.views.board = function () {
    const el = h('div', { class: 'bv' }),
      bar = h('div', { class: 'bv-bar' }),
      main = h('div', { class: 'bv-main' }),
      panel = h('div', { class: 'bv-panel' }),
      board = h('div', { class: 'bv-board' }),
      note = h('div', { class: 'm sm bv-note' });
    main.append(
      panel,
      h('div', { class: 'bv-area' }, board, note),
      ui.edgeToggle({
        key: 'nh-bvpanel-collapsed',
        cls: 'panel-collapsed',
        host: main,
        label: NH.tr('the list panel'),
        extra: 'bv-toggle'
      })
    );
    el.append(bar, main);
    let allowed = null,
      drag = null;
    const open = new Set();

    const save = async (next) => {
      try {
        await NH.store.saveSettings({ boardColumns: next });
      } catch (e) {
        ui.fail(e);
      }

      load();
    };
    const move = (i, d) => {
      const a = columns().slice(),
        [x] = a.splice(i, 1);
      a.splice(i + d, 0, x);
      save(a);
    };
    async function removeCol(c, mine) {
      if (
        !c.auto &&
        mine.length &&
        !(await ui.confirm(
          mine.length === 1
            ? NH.tr('Remove "{label}"? Its 1 task goes back to the date columns.', { label: c.label })
            : NH.tr('Remove "{label}"? Its {n} tasks go back to the date columns.', { label: c.label, n: mine.length }),
          NH.tr('Remove')
        ))
      )
        return;

      if (!c.auto) for (const it of mine) await api.items.update(it.id, { boardCol: '' });

      save(columns().filter((x) => x.id !== c.id));
    }
    const colMenu = (e, c, i, mine) => {
      const r = e.currentTarget.getBoundingClientRect();
      ui.menu(r.left, r.bottom, [
        {
          label: NH.tr('Rename\u2026'),
          onClick: async () => {
            const n = await ui.prompt(NH.tr('Rename column'), NH.tr('Column name'), c.label);

            if (n) save(columns().map((x) => (x.id === c.id ? { ...x, label: n } : x)));
          }
        },
        { label: NH.tr('Move left'), disabled: i === 0, onClick: () => move(i, -1) },
        { label: NH.tr('Move right'), disabled: i === columns().length - 1, onClick: () => move(i, 1) },
        { sep: true },
        { label: NH.tr('Remove column'), danger: true, onClick: () => removeCol(c, mine) }
      ]);
    };
    const addMenu = (e) => {
      const r = e.currentTarget.getBoundingClientRect(),
        have = new Set(columns().map((c) => c.id)),
        back = Object.keys(AUTO).filter((id) => !have.has(id));
      ui.menu(r.left, r.bottom, [
        {
          label: NH.tr('New column\u2026'),
          onClick: async () => {
            const n = await ui.prompt(NH.tr('New column'), NH.tr('Column name'));

            if (n) save([...columns(), { id: 'c' + Date.now().toString(36), label: n }]);
          }
        },
        ...(back.length
          ? [
              { sep: true },
              ...back.map((id) => ({
                label: NH.tr('Restore "{value}"', { value: AUTO[id].label }),
                onClick: () => save([...columns(), { id, label: AUTO[id].label, auto: true }])
              }))
            ]
          : [])
      ]);
    };

    // ---- toolbar
    const peopleMenu = (e) => {
      const r = e.currentTarget.getBoundingClientRect(),
        p = prefs();
      const tog = (id) =>
        setPrefs({ people: p.people.includes(id) ? p.people.filter((x) => x !== id) : [...p.people, id] }).then(load);
      ui.menu(r.left, r.bottom, [
        ...NH.store.state.people.map((x) => ({
          label: x.name,
          checked: p.people.includes(x.id),
          onClick: () => tog(x.id)
        })),
        { sep: true },
        {
          label: NH.tr('Unassigned'),
          checked: p.unassigned,
          onClick: () => setPrefs({ unassigned: !p.unassigned }).then(load)
        },
        { label: NH.tr('Clear people filter'), onClick: () => setPrefs({ people: [], unassigned: false }).then(load) }
      ]);
    };
    async function fieldsDialog() {
      const p = prefs(),
        custom = (await api.fields.list()).filter((d) => d.targets.includes('task')),
        pick = new Set(p.fields || []);
      const all = [...FIELD_KEYS, ...custom.map((d) => ['f' + d.id, d.name])];
      ui.modal({
        title: NH.tr('Fields shown on cards'),
        width: 400,
        body: h(
          'div',
          { style: { display: 'grid', gap: '6px' } },
          h('div', { class: 'm sm' }, NH.tr('Nothing ticked uses the default card.')),
          all.map(([k, l]) =>
            h(
              'label',
              { class: 'row' },
              h('input', {
                type: 'checkbox',
                checked: pick.has(k),
                onchange: (e) => {
                  if (e.target.checked) pick.add(k);
                  else pick.delete(k);
                }
              }),
              l
            )
          )
        ),
        actions: [
          { label: NH.tr('Cancel') },
          { label: NH.tr('Use default'), onClick: () => setPrefs({ fields: null }).then(load) },
          {
            label: NH.tr('Save'),
            kind: 'primary',
            onClick: () => setPrefs({ fields: pick.size ? [...pick] : null }).then(load)
          }
        ]
      });
    }
    function drawBar() {
      const p = prefs(),
        me = NH.store.state.settings.mePersonId,
        names = p.people.map((id) => (NH.store.state.people.find((x) => x.id === id) || {}).name).filter(Boolean);
      clear(bar);
      NH.dom.add(bar, [
        h('h1', { class: 'bv-title' }, NH.tr('Board view')),
        h(
          'span',
          { class: 'row', style: { gap: '4px' } },
          [
            ['cards', NH.tr('Cards')],
            ['sticky', NH.tr('Sticky notes')]
          ].map(([k, l]) =>
            h(
              'button',
              {
                type: 'button',
                class: 'chip' + (p.view === k ? ' on' : ''),
                onclick: () => setPrefs({ view: k }).then(load)
              },
              l
            )
          )
        ),
        ui.btn(
          NH.tr('People{value} \u25be', { value: (names.length || p.unassigned ? ' \u00b7 ' + (names.length + (p.unassigned ? 1 : 0)) : '') }),
          peopleMenu,
          { sm: true }
        ),
        me
          ? h(
              'button',
              {
                type: 'button',
                class: 'chip' + (p.people.length === 1 && p.people[0] === me && !p.unassigned ? ' on' : ''),
                onclick: () => setPrefs({ people: [me], unassigned: false }).then(load)
              },
              NH.tr('Me')
            )
          : null,
        ui.btn(NH.tr('Card fields{value}', { value: (p.fields ? ' \u00b7 ' + p.fields.length : '') }), fieldsDialog, { sm: true }),
        h('span', { class: 'm sm' }, NH.tr('Drag cards to move or reorder them.'))
      ]);
    }

    // ---- list panel (tree of lists and folders)
    function drawPanel() {
      const lists = NH.store.state.lists,
        sel = prefs().list,
        kids = {};
      lists.forEach((l) => {
        (kids[l.parent_id == null ? 'root' : l.parent_id] =
          kids[l.parent_id == null ? 'root' : l.parent_id] || []).push(l);
      });
      const row = (l, depth) => {
        const k = kids[l.id] || [],
          isOpen = open.has(l.id);
        const r = h(
          'div',
          {
            class: 'trow' + (sel === l.id ? ' sel' : ''),
            style: { paddingLeft: 6 + depth * 14 + 'px' },
            onclick: async () => {
              await setPrefs({ list: l.id });
              load();
            }
          },
          k.length
            ? h('button', {
                class: 'chev2' + (isOpen ? ' open' : ''),
                type: 'button',
                'aria-label': isOpen ? NH.tr('Collapse') : NH.tr('Expand'),
                onclick: (e) => {
                  e.stopPropagation();

                  if (isOpen) open.delete(l.id);
                  else open.add(l.id);

                  drawPanel();
                }
              })
            : h('span', { class: 'chev2 none' }),
          h('span', { class: 'nicon', html: NH.icons[l.kind] || NH.icons.list }),
          h('span', { class: 'nm' }, l.name)
        );
        return [r, ...(isOpen ? k.flatMap((c) => row(c, depth + 1)) : [])];
      };
      clear(panel);
      panel.append(
        h(
          'div',
          {
            class: 'trow' + (!sel ? ' sel' : ''),
            onclick: async () => {
              await setPrefs({ list: null });
              load();
            }
          },
          h('span', { class: 'chev2 none' }),
          h('span', { class: 'nicon', html: NH.icons.all }),
          h('span', { class: 'nm' }, NH.tr('All tasks'))
        ),
        ...(kids.root || []).flatMap((l) => row(l, 0))
      );
    }

    // ---- cards
    const people = (it) => it.people.map((p) => p.name).join(', ');
    function meta(it, c, fv) {
      const p = prefs(),
        sel = p.fields;

      if (!sel)
        return [
          it.blocked ? ui.pill(NH.tr('Blocked'), 'overdue') : null,
          it.waiting ? ui.pill(NH.tr('Waiting'), 'info') : null,
          it.checklist && it.checklist.total ? it.checklist.done + '/' + it.checklist.total : null,
          it.list_id ? NH.store.listName(it.list_id) : null,
          c.id === 'waiting' ? people(it) : null,
          c.id === 'waiting' || !c.auto ? ui.dueChip(it) : null
        ];

      const has = (k) => sel.includes(k);
      return [
        has('status') && it.blocked ? ui.pill(NH.tr('Blocked'), 'overdue') : null,
        has('status') && it.waiting ? ui.pill(NH.tr('Waiting'), 'info') : null,
        has('checklist') && it.checklist && it.checklist.total ? it.checklist.done + '/' + it.checklist.total : null,
        has('list') && it.list_id ? NH.store.listName(it.list_id) : null,
        has('due') ? ui.dueChip(it) : null,
        has('people') ? people(it) : null,
        has('tags') ? it.tags.map((x) => NH.tagLabel(x)) : null,
        ...sel
          .filter((k) => /^f\d+$/.test(k))
          .map((k) => {
            const d = (fv.defs || []).find((x) => 'f' + x.id === k),
              v = fv.map[it.id] && fv.map[it.id][k.slice(1)];
            return d && v != null && NH.fields.show(d, v) ? d.name + ': ' + NH.fields.show(d, v) : null;
          })
      ];
    }
    function card(it, c, fv) {
      const sticky = prefs().view === 'sticky',
        bg = it.card_color || (sticky ? YELLOW : null),
        st = bg ? { background: bg, color: U.inkOn(bg) } : {};

      if (sticky) st.transform = 'rotate(' + (((it.id * 37) % 7) - 3) * 0.5 + 'deg)';

      const el = h(
        'div',
        {
          class: 'tcard' + (sticky ? ' sticky' : ''),
          draggable: true,
          style: st,
          'data-id': String(it.id),
          ondragstart: (e) => {
            drag = { id: it.id, col: c.id };
            e.dataTransfer.setData('text/plain', String(it.id));
          },
          ondragend: () => {
            drag = null;
            board
              .querySelectorAll('.drop-above,.drop-below,.over')
              .forEach((x) => x.classList.remove('drop-above', 'drop-below', 'over'));
          },
          onclick: () => NH.openItem(it.id),
          oncontextmenu: (e) => {
            e.preventDefault();
            ui.menu(e.clientX, e.clientY, [
              {
                label: NH.tr('Mark as completed'),
                onClick: async () => {
                  try {
                    await api.items.update(it.id, { done: true });
                    NH.store.refreshMeta();
                  } catch (err) {
                    ui.fail(err);
                  }

                  load();
                }
              },
              {
                label: NH.tr('Set color\u2026'),
                onClick: () =>
                  NH.colorDialog({
                    title: NH.tr('Card color'),
                    current: it.card_color,
                    onPick: async (col) => {
                      await api.items.update(it.id, { cardColor: col || '' });
                      load();
                    }
                  })
              },
              { sep: true },
              { label: NH.tr('Open'), onClick: () => NH.openItem(it.id) }
            ]);
          }
        },
        h('input', {
          type: 'checkbox',
          onclick: (e) => e.stopPropagation(),
          onchange: async () => {
            try {
              await api.items.update(it.id, { done: true });
              NH.store.refreshMeta();
            } catch (err) {
              ui.fail(err);
            }

            load();
          }
        }),
        h(
          'div',
          { class: 'grow' },
          h('div', { class: 'tc-title' }, it.title),
          h(
            'div',
            { class: 'tc-meta' },
            meta(it, c, fv).filter((x) => x != null && x !== '')
          )
        )
      );
      return el;
    }

    // Where a card is dropped: between cards (indicator above or below the one under the pointer), or at the end of the column.
    async function dropAt(c, mine, beforeId) {
      if (!drag) return;

      const id = drag.id,
        same = mine.some((x) => x.id === id),
        auto = c.auto ? AUTO[c.id] : null;

      if (c.auto && !auto.drop && !same) return;

      const col = mine.filter((x) => x.id !== id);
      let n = 0;

      for (const x of col)
        if (x.board_pos == null) {
          x.board_pos = ++n * 1000 + col.indexOf(x);
          await api.items.update(x.id, { boardPos: x.board_pos });
        }

      const idx =
          beforeId == null
            ? col.length
            : Math.max(
                0,
                col.findIndex((x) => x.id === beforeId)
              ),
        prev = col[idx - 1],
        next = col[idx];
      const pos =
        prev && next
          ? (prev.board_pos + next.board_pos) / 2
          : prev
            ? prev.board_pos + 1000
            : next
              ? next.board_pos - 1000
              : 1000;
      const patch = {
        boardPos: pos,
        ...(same ? {} : c.auto ? { boardCol: '', due: auto.drop() } : { boardCol: c.id })
      };

      try {
        await api.items.update(id, patch);
      } catch (e) {
        ui.fail(e);
      }

      load();
    }

    async function load() {
      const p = prefs(),
        cols = columns(),
        custom = new Set(cols.filter((c) => !c.auto).map((c) => c.id)),
        shown = new Set();

      if (p.list) {
        const tr = await api.lists.tree(p.list);

        if (tr) {
          allowed = new Set();
          (function w(n) {
            allowed.add(n.id);
            n.children.forEach(w);
          })(tr);
        } else {
          allowed = null;
          setPrefs({ list: null });
        }
      } else allowed = null;

      drawBar();
      drawPanel();
      let tasks = await api.items.list({ type: 'task', done: false, order: 'due' });

      if (allowed) tasks = tasks.filter((x) => x.list_id && allowed.has(x.list_id));

      if (p.people.length || p.unassigned)
        tasks = tasks.filter(
          (x) => (p.unassigned && !x.people.length) || x.people.some((q) => p.people.includes(q.id))
        );

      const fids = (p.fields || []).filter((k) => /^f\d+$/.test(k)).map((k) => +k.slice(1)),
        fv = { defs: [], map: {} };

      if (fids.length) {
        fv.defs = await api.fields.list();
        const raw = await api.fields.values(
          'item',
          tasks.map((x) => x.id),
          fids
        );
        Object.keys(raw).forEach((id) => {
          fv.map[id] = {};
          Object.keys(raw[id]).forEach((f) => {
            fv.map[id][f] = raw[id][f];
          });
        });
      }

      clear(board);
      cols.forEach((c, i) => {
        const mine = sortCol(
          c.auto
            ? tasks.filter(
                (it) =>
                  !(it.board_col && custom.has(it.board_col)) &&
                  (c.id === 'waiting'
                    ? it.people.length
                    : c.id === 'none'
                      ? !it.due_at
                      : U.dueBucket(it.due_at, it.done) === c.id)
              )
            : tasks.filter((it) => it.board_col === c.id)
        );
        mine.forEach((it) => shown.add(it.id));
        const body = h('div', { class: 'bcol-body' }),
          col = h(
            'div',
            { class: 'bcol' },
            h(
              'h4',
              null,
              h('span', { class: 'grow' }, c.label),
              h('span', { class: 'm sm' }, mine.length),
              h(
                'button',
                {
                  class: 'xbtn',
                  title: NH.tr('Column options'),
                  'aria-label': NH.tr('Column options for {label}', { label: c.label }),
                  onclick: (e) => colMenu(e, c, i, mine)
                },
                '\u22ef'
              )
            ),
            body
          );
        mine.forEach((it) => {
          const cd = card(it, c, fv);
          cd.addEventListener('dragover', (e) => {
            if (!drag || drag.id === it.id) return;

            e.preventDefault();
            e.stopPropagation();
            const r = cd.getBoundingClientRect(),
              below = e.clientY > r.top + r.height / 2;
            cd.classList.toggle('drop-below', below);
            cd.classList.toggle('drop-above', !below);
          });
          cd.addEventListener('dragleave', () => cd.classList.remove('drop-above', 'drop-below'));
          cd.addEventListener('drop', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const below = cd.classList.contains('drop-below'),
              list = mine.filter((x) => x.id !== (drag && drag.id)),
              j = list.findIndex((x) => x.id === it.id);
            dropAt(c, mine, below ? (list[j + 1] ? list[j + 1].id : null) : it.id);
          });
          body.append(cd);
        });
        col.addEventListener('dragover', (e) => {
          if (drag) {
            e.preventDefault();
            col.classList.add('over');
          }
        });
        col.addEventListener('dragleave', (e) => {
          if (!col.contains(e.relatedTarget)) col.classList.remove('over');
        });
        col.addEventListener('drop', (e) => {
          e.preventDefault();
          col.classList.remove('over');
          dropAt(c, mine, null);
        });
        board.append(col);
      });
      board.append(h('div', { class: 'bcol add' }, ui.btn(NH.tr('+ Add column'), addMenu, { sm: true })));
      const hidden = tasks.filter((it) => !shown.has(it.id)).length;
      note.textContent = !hidden
        ? ''
        : hidden === 1
          ? NH.tr('1 open task is not shown because no column holds it. Restore a column from + Add column.')
          : NH.tr('{n} open tasks are not shown because no column holds them. Restore a column from + Add column.', { n: hidden });
    }
    load();
    return el;
  };
})();
