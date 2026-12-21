// Detail pane. Notes and tasks get the full editor, people, Resources and links.
// Links and documents get a lighter pane: title, list, tags, open, and where they are used.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api,
    R = NH.resources;
  const MODE = { link: NH.tr('Linked (original location)'), copy: NH.tr('Copied to docs folder'), vault: NH.tr('Vault (encrypted)') };

  /** Builds an item's detail pane and connects edits, navigation, deletion, and dependency callbacks. */
  NH.ItemDetail = function (item, { onChange, onDelete, onOpen, onDeps }) {
    let cur = item,
      tab = 'details',
      depth = 1,
      pending = {},
      saving = null,
      wbFull = false,
      wbBoard = null,
      tblEl = null,
      // Description and Graph no longer fold, so the block is always open.
      dgOpen = true;
    const root = h('div', { class: 'detail' });
    // A task linked from a checkbox line here was ticked or reopened elsewhere: keep the change, and any unsaved typing.
    const linkedCheckboxes = async (e) => {
      if (!root.isConnected) return window.removeEventListener('nh:linked-checkboxes', linkedCheckboxes);

      if (!e.detail.ids.includes(cur.id)) return;

      if (pending.body !== undefined)
        pending.body = NH.markdown.setLinkedTaskDone(pending.body, e.detail.taskId, e.detail.done);

      try {
        await flush();
        cur = await api.items.get(cur.id);
        render();
      } catch (err) {
        ui.fail(err);
      }
    };
    window.addEventListener('nh:linked-checkboxes', linkedCheckboxes);
    const isRes = () => U.isResource(cur);
    const urlRow = () =>
      h(
        'div',
        { class: 'row' },
        h('span', { class: 'eyebrow', style: { width: '36px', flex: 'none' } }, 'URL'),
        h('input', {
          type: 'text',
          value: cur.url || '',
          placeholder: 'https://',
          class: 'grow',
          style: { width: '100%' },
          oninput: (e) => queue({ url: e.target.value }),
          onchange: () => {
            flush().then(render);
          }
        }),
        cur.url ? ui.copyBtn(() => cur.url, 'URL') : null
      );
    // Repeat: how often a task comes back. The next one is created when this one is completed, or on its due date.
    const recurControl = () => {
      const r = cur.recur,
        wrap = h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 14px' } });
      const set = (rule, extra) => change({ recur: rule, ...(extra || {}) });
      const base = () => {
        const d = cur.due_at || U.dayKey();
        return { anchor: +d.slice(8, 10), month: +d.slice(5, 7) - 1 };
      };
      wrap.append(
        ui.select(
          [
            { value: '', label: NH.tr('Does not repeat') },
            { value: 'daily', label: NH.tr('Daily') },
            { value: 'weekly', label: NH.tr('Weekly') },
            { value: 'monthly', label: NH.tr('Monthly') },
            { value: 'yearly', label: NH.tr('Yearly') }
          ],
          r ? r.freq : '',
          (v) => {
            if (!v) return set(null);

            const due = cur.due_at ? cur.due_at.slice(0, 10) : U.dayKey();
            set(
              {
                freq: v,
                interval: 1,
                ...base(),
                ...(v === 'weekly' ? { days: [new Date(due + 'T00:00:00').getDay()] } : {})
              },
              cur.due_at ? {} : { due }
            );
          }
        )
      );

      if (!r) return wrap;

      const without = (o, k) => {
        const c = { ...o };
        delete c[k];
        return c;
      };
      wrap.append(
        h(
          'div',
          { class: 'row' },
          h('span', { class: 'm sm' }, NH.tr('Every')),
          h('input', {
            type: 'number',
            min: 1,
            max: 99,
            value: r.interval || 1,
            style: { width: '64px' },
            onchange: (e) => set({ ...r, interval: Math.max(1, Math.min(99, +e.target.value || 1)) })
          }),
          h(
            'span',
            { class: 'm sm' },
            { daily: 'day(s)', weekly: 'week(s)', monthly: 'month(s)', yearly: 'year(s)' }[r.freq]
          )
        )
      );

      if (r.freq === 'weekly') {
        wrap.append(
          h(
            'div',
            { class: 'row', style: { gap: '4px' } },
            [NH.tr('Su'), NH.tr('Mo'), NH.tr('Tu'), NH.tr('We'), NH.tr('Th'), NH.tr('Fr'), NH.tr('Sa')].map((l, d) =>
              h(
                'button',
                {
                  type: 'button',
                  class: 'chip' + ((r.days || []).includes(d) ? ' on' : ''),
                  onclick: () => {
                    const s = new Set(r.days || []);

                    if (s.has(d)) s.delete(d);
                    else s.add(d);

                    if (s.size) set({ ...r, days: [...s].sort((a, b) => a - b) });
                  }
                },
                l
              )
            )
          )
        );
      }

      const endKind = r.end && r.end.date ? 'date' : r.end && r.end.count ? 'count' : '';
      const endRow = h(
        'div',
        { class: 'row' },
        h('span', { class: 'm sm' }, NH.tr('Ends')),
        ui.select(
          [
            { value: '', label: NH.tr('Never') },
            { value: 'date', label: NH.tr('On a date') },
            { value: 'count', label: NH.tr('After a number of times') }
          ],
          endKind,
          (v) => {
            if (!v) set(without(r, 'end'));
            else if (v === 'date')
              set({ ...r, end: { date: U.addDays(cur.due_at ? cur.due_at.slice(0, 10) : U.dayKey(), 90) } });
            else set({ ...r, end: { count: 10 } });
          }
        )
      );

      if (endKind === 'date')
        endRow.append(
          h('input', {
            type: 'date',
            value: r.end.date,
            onchange: (e) => e.target.value && set({ ...r, end: { date: e.target.value } })
          })
        );

      if (endKind === 'count')
        endRow.append(
          h('input', {
            type: 'number',
            min: 1,
            max: 999,
            value: r.end.count,
            style: { width: '72px' },
            onchange: (e) => set({ ...r, end: { count: Math.max(1, +e.target.value || 1) } })
          }),
          h('span', { class: 'm sm' }, 'times')
        );

      wrap.append(
        endRow,
        h(
          'div',
          { class: 'm sm', style: { flexBasis: '100%' } },
          U.ruleText(r) +
            '. The next one is created when you complete this task, or on its due date if it is still open.'
        )
      );
      return wrap;
    };
    // Whiteboard: one Excalidraw editor per page, moved between the normal layout and the full-panel layout.
    const board = () => {
      if (!wbBoard) {
        wbBoard = NH.Whiteboard(cur);
        // The drawing area can be pulled taller or shorter (drag its bottom-right corner). The height is remembered.
        const saved = Number(localStorage.getItem('nh-wb-h'));

        if (saved >= 240) wbBoard.style.height = saved + 'px';

        let raf = 0;
        new ResizeObserver(() => {
          cancelAnimationFrame(raf);
          raf = requestAnimationFrame(() => {
            wbBoard.refresh();

            if (!wbFull && wbBoard.offsetHeight >= 240)
              localStorage.setItem('nh-wb-h', String(Math.round(wbBoard.offsetHeight)));
          });
        }).observe(wbBoard);
      }

      return wbBoard;
    };
    const escExit = (e) => {
      if (!root.isConnected) {
        document.removeEventListener('keydown', escExit);
        return;
      }

      if (e.key === 'Escape' && !(e.target.closest && e.target.closest('.wb-board'))) setFull(false);
    };
    function setFull(on) {
      wbFull = on;
      document.body.classList.toggle('wb-full', on);
      document.removeEventListener('keydown', escExit);

      if (on) document.addEventListener('keydown', escExit);

      render();
      setTimeout(() => wbBoard && wbBoard.refresh(), 120);
    }
    const refreshSummary = async () => {
      try {
        cur = await api.items.get(cur.id);
        onChange(cur);
      } catch (e) {
        /* ignore */
      }
    };
    const tagBar = () => NH.tagBar(cur.tags, (t) => change({ tags: t }));

    // Typing is debounced; structural edits (list, tags, people, due) save immediately and redraw.
    const flush = async () => {
      if (saving) await saving;

      if (!Object.keys(pending).length) return;

      const p = pending;
      pending = {};
      saving = api.items.update(cur.id, p);
      try {
        cur = await saving;
        onChange(cur);
      } catch (e) {
        pending = { ...p, ...pending };
        throw e;
      } finally {
        saving = null;
      }
      if (Object.keys(pending).length) await flush();
    };
    const later = U.debounce(() => flush().catch(ui.fail), 400);
    const queue = (patch) => {
      Object.assign(pending, patch);
      later();
    };
    root.flush = async () => {
      await flush();

      if (wbBoard) await wbBoard.flush();
    };
    async function change(patch) {
      try {
        await flush();
        cur = await api.items.update(cur.id, patch);
        onChange(cur, true);
        NH.store.refreshMeta();
        render();
      } catch (e) {
        ui.fail(e);
      }
    }

    async function openByTitle(title) {
      const hit = (await api.search.query(title)).find((x) => !x.node && x.title.toLowerCase() === title.toLowerCase());

      if (hit) return onOpen(hit.id);

      if (await ui.confirm(NH.tr('No item titled "{title}". Create a note with that title?', { title: title }), NH.tr('Create'))) {
        const n = await api.items.create({ type: 'note', title, listId: cur.list_id || null });
        await api.links.add(cur.id, n.id);
        onChange(n, true);
        onOpen(n.id);
      }
    }
    const noteActions = ['note', 'task'].includes(cur.type)
      ? NH.NoteActions({ getItem: () => cur, flush, change, onChange })
      : null;

    function peopleControl() {
      return NH.PickField({
        multi: true,
        options: NH.store.state.people.map((p) => ({ value: p.id, label: p.name })),
        selected: cur.people.map((p) => p.id),
        placeholder: NH.tr('Add people'),
        createLabel: NH.tr('New person'),
        onChange: (ids) => change({ personIds: ids }),
        onOpen: (id) => NH.router.go('person', id),
        onCreate: async (name) => {
          const n = name || (await ui.prompt(NH.tr('New person'), NH.tr('Full name')));

          if (!n) return null;

          const p = await api.people.create({ name: n });
          await NH.store.refreshMeta();
          return p.id;
        }
      });
    }
    function listField() {
      return NH.PickField({
        options: NH.store.state.lists
          .filter((l) => l.kind === 'list' || l.id === cur.list_id)
          .map((l) => ({ value: l.id, label: l.path || l.name })),
        selected: cur.list_id ? [cur.list_id] : [],
        placeholder: NH.tr('Add to a list'),
        onChange: (v) => change({ listId: v[0] || '' }),
        onOpen: (id) => NH.router.go('list', id)
      });
    }

    function header() {
      const title = h('input', {
        class: 'ttl-in',
        type: 'text',
        value: cur.title,
        oninput: (e) => queue({ title: e.target.value || NH.tr('Untitled') })
      });
      const acts = [
        ui.btn(
          NH.tr('Copy link'),
          () => {
            const s =
              '[' + cur.title.replace(/[\[\]]/g, '\\$&') + '](nh://' + (isRes() ? 'res' : 'item') + '/' + cur.id + ')';
            NH.ui.copy ? NH.ui.copy(s) : navigator.clipboard.writeText(s);
            ui.toast(NH.tr('Link copied. Paste it into any note.'));
          },
          { sm: true, title: (isRes() ? NH.tr('Copy an nh: link to this document') : NH.tr('Copy an nh: link to this item')) }
        )
      ];

      if (cur.type === 'link') {
        if (cur.url)
          acts.push(
            h('a', { class: 'btn sm', href: cur.url, target: '_blank', rel: 'noreferrer', title: cur.url }, NH.tr('Open link'))
          );

        if (U.linkFormat(cur) === 'web')
          acts.push(
            ui.btn(
              NH.tr('Refresh title'),
              async () => {
                await flush();
                R.refreshTitle(cur, async () => {
                  cur = await api.items.get(cur.id);
                  onChange(cur);
                  render();
                });
              },
              { sm: true, title: NH.tr('Read the page title again and compare') }
            )
          );
      } else if (cur.type === 'document') acts.push(ui.btn(NH.tr('Open'), () => R.open(cur), { sm: true }));

      return h(
        'div',
        { class: 'row wrap page-head' },
        cur.type === 'task'
          ? h('input', { type: 'checkbox', checked: cur.done, onchange: (e) => change({ done: e.target.checked }) })
          : ui.typeBadge(cur.type),
        h('div', { class: 'grow', style: { minWidth: '160px' } }, title),
        // The buttons wrap below the title as one group when the pane is narrow.
        h(
          'span',
          { class: 'page-acts' },
          acts,
          ui.btn(
          NH.tr('Delete'),
          async () => {
            let used = '';

            if (isRes()) {
              const r = await api.items.related(cur.id);
              const n = new Set([...r.out, ...r.in].filter((x) => !U.isResource(x)).map((x) => x.id)).size;

              if (n) used = n === 1 ? NH.tr('It is used in 1 item.') : NH.tr('It is used in {n} items.', { n });
            }

            if (
              await ui.confirm(
                [
                  NH.tr('Delete "{title}"?', { title: cur.title }),
                  used,
                  cur.document && cur.document.storage_mode !== 'link' ? NH.tr('The stored copy is deleted too.') : ''
                ]
                  .filter(Boolean)
                  .join(' '),
                NH.tr('Delete')
              )
            ) {
              await api.items.delete(cur.id);
              onDelete(cur);
            }
          },
          { sm: true, kind: 'danger' }
          )
        )
      );
    }

    // The folder a document or link is in (folders are made in the sidebar, or here).
    function folderSelect() {
      const have = (NH.store.state.docFolders || []).map((f) => f.path);

      if (cur.folder && !have.includes(cur.folder)) have.push(cur.folder);

      const opts = [
        { value: '', label: NH.tr('No folder') },
        ...have.map((p) => ({ value: p, label: p.replace(/\//g, ' / ') })),
        { value: '__new', label: NH.tr('New folder\u2026') }
      ];
      return ui.select(opts, cur.folder || '', async (v) => {
        let to = v;

        if (v === '__new') {
          const n = await ui.prompt(NH.tr('New folder (use / for a sub-folder)'), NH.tr('Folder name'));

          if (!n) return render();

          to = n
            .split('/')
            .map((s) => s.trim())
            .filter(Boolean)
            .join('/');

          try {
            await api.resources.createFolder(to);
          } catch (e) {
            ui.fail(e);
            return render();
          }
        }

        await change({ folder: to });
        NH.store.refreshMeta();
      });
    }

    function metaGrid() {
      const res = isRes();
      return h(
        'div',
        { class: 'meta-grid' },
        !res ? ui.field(NH.tr('List'), listField()) : null,
        res ? ui.field(NH.tr('Folder'), folderSelect()) : null,
        noteActions ? ui.field(NH.t('notes.template', 'Template'), noteActions.templateControl()) : null,
        !res ? ui.field(NH.tr('People'), peopleControl()) : null
      );
    }

    // Start, due and repeat live in one Planning card. It opens to show the fields; the chosen values are summarised underneath.
    function planningCard() {
      const proj = NH.store.state.settings.projectsEnabled,
        open = localStorage.getItem('nh-planning-open') === '1';
      const parts = [];

      if (proj && cur.start_at) parts.push([NH.tr('Start'), U.fmtDate(cur.start_at)]);

      if (cur.due_at) parts.push([NH.tr('Due'), U.fmtDate(cur.due_at)]);

      if (cur.recur) parts.push([NH.tr('Repeats'), U.ruleText(cur.recur)]);

      const ms = cur.milestones || [],
        stray = NH.milestones.outside(ms, proj ? cur.start_at : null, cur.due_at);

      if (ms.length) parts.push([NH.tr('Milestones'), String(ms.length), stray.length > 0]);

      const head = h(
        'button',
        {
          type: 'button',
          class: 'plan-head',
          'aria-expanded': String(open),
          onclick: () => {
            try {
              localStorage.setItem('nh-planning-open', open ? '0' : '1');
            } catch (e) {
              /* ignore */
            }

            render();
          }
        },
        h('h3', { style: { margin: 0 } }, NH.tr('Planning'))
      );
      const late = cur.start_at && cur.due_at && cur.start_at.slice(0, 10) > cur.due_at.slice(0, 10);
      const fields = open
        ? h(
            'div',
            { class: 'plan-fields' },
            proj
              ? ui.field(
                  NH.tr('Start'),
                  h(
                    'div',
                    { style: { display: 'grid', gap: '4px' } },
                    h('input', {
                      type: 'date',
                      value: cur.start_at ? cur.start_at.slice(0, 10) : '',
                      onchange: (e) => change({ start: e.target.value })
                    }),
                    late
                      ? h(
                          'div',
                          { class: 'm sm', style: { color: 'var(--danger-text)' } },
                          NH.tr('The start date is after the due date.')
                        )
                      : null
                  )
                )
              : null,
            ui.field(
              NH.tr('Due'),
              h('input', {
                type: 'date',
                value: cur.due_at ? cur.due_at.slice(0, 10) : '',
                onchange: (e) => {
                  const v = e.target.value;
                  change({
                    due: v,
                    ...(cur.recur && v
                      ? { recur: { ...cur.recur, anchor: +v.slice(8, 10), month: +v.slice(5, 7) - 1 } }
                      : {})
                  });
                }
              })
            ),
            h('div', { style: { gridColumn: '1 / -1' } }, ui.field(NH.tr('Repeat'), recurControl())),
            h('div', { style: { gridColumn: '1 / -1' } }, milestonesField(proj))
          )
        : null;
      const sum = h(
        'div',
        { class: 'plan-sum' },
        parts.length
          ? parts.map(([k, v, warn]) =>
              h(
                'span',
                {
                  class:
                    'plan-chip' + ((k === 'Due' && U.dueBucket(cur.due_at, cur.done) === 'overdue') || warn ? ' late' : ''),
                  title: warn ? NH.tr('A milestone is outside the start and due dates') : null
                },
                h('b', null, k),
                ' ' + v
              )
            )
          : h('span', { class: 'm sm' }, NH.tr('No dates set. Open Planning to set them.'))
      );
      return h('div', { class: 'card plan' + (open ? ' plan-open' : '') }, head, fields, sum);
    }

    // Milestones: dates inside the task's span, each with an optional label. Hidden until the first one is added with +.
    // A date outside start and due is allowed (plans move) but flagged.
    function milestonesField(proj) {
      const M = NH.milestones,
        ms = M.normalize(cur.milestones),
        start = proj ? cur.start_at : null;
      const save = (next) => change({ milestones: next });
      const add = () => {
        NH.pendingFocus = { key: 'ms-label-new', until: Date.now() + 2000 };
        save([...ms, { date: M.suggest(ms, start, cur.due_at, U.dayKey()), label: '' }]);
      };
      const rows = ms.map((m, i) => {
        const off = (start && m.date < start.slice(0, 10)) || (cur.due_at && m.date > cur.due_at.slice(0, 10));
        const set = (patch) => save(ms.map((x, j) => (j === i ? { ...x, ...patch } : x)));
        return h(
          'div',
          { class: 'ms-row' + (off ? ' off' : '') },
          h('input', {
            type: 'date',
            value: m.date,
            'aria-label': NH.tr('Milestone date'),
            onchange: (e) => e.target.value && set({ date: e.target.value })
          }),
          h('input', {
            type: 'text',
            class: 'ms-label',
            value: m.label,
            maxLength: 80,
            placeholder: M.labelOf({}, i),
            'aria-label': NH.tr('Milestone label'),
            onchange: (e) => set({ label: e.target.value })
          }),
          ui.act('removeMilestone', () => save(ms.filter((_, j) => j !== i))),
          off ? h('div', { class: 'ms-warn m sm' }, NH.tr('Outside the start and due dates.')) : null
        );
      });
      const box = h(
        'div',
        { class: 'ms-field' },
        h('div', { class: 'row ms-head' }, h('label', null, NH.tr('Milestones')), ui.act('addMilestone', add)),
        rows.length ? h('div', { class: 'ms-rows' }, rows) : null
      );

      // After +, the new row's label is ready to type into (a new milestone goes after the others, so it is the last row).
      // A list page draws the item again once the save is in, so every draw in the next moment takes the focus; the
      // first key typed ends it.
      const pf = NH.pendingFocus;

      if (pf && pf.key === 'ms-label-new' && Date.now() < pf.until)
        requestAnimationFrame(() => {
          const inputs = box.querySelectorAll('.ms-label'),
            last = inputs[inputs.length - 1];

          if (!last || !box.isConnected) return;

          last.focus();
          last.addEventListener('input', () => (NH.pendingFocus = null), { once: true });
        });

      return box;
    }

    function docPanel() {
      const d = cur.document;

      if (!d) return null;

      const pv = h('div', { class: 'preview' }, NH.FilePreview(cur, { open: () => R.open(cur) }));
      const kv = h(
        'dl',
        { class: 'kv' },
        h('dt', null, NH.tr('Type')),
        h('dd', null, R.kindLabel(cur)),
        h('dt', null, NH.tr('Storage')),
        h('dd', null, MODE[d.storage_mode]),
        h('dt', null, NH.tr('Size')),
        h('dd', null, U.fmtSize(d.size)),
        h('dt', null, NH.tr('Added')),
        h('dd', null, U.fmtDate(d.added_at)),
        ...(d.version > 1 ? [h('dt', null, NH.tr('Version')), h('dd', null, NH.tr('v{version} (older versions kept)', { version: d.version }))] : []),
        h('dt', null, NH.tr('Status')),
        h('dd', null, d.status === 'missing' ? ui.pill('missing', 'overdue') : ui.pill('ok', 'ok'))
      );
      const BS = String.fromCharCode(92),
        base = String(NH.store.state.settings.baseDir || '');
      const absolute = d.path.startsWith('/') || d.path.startsWith('~') || /^[a-zA-Z]:/.test(d.path);
      const full = absolute
        ? d.path
        : base + (base.includes(BS) ? BS : '/') + d.path.split('/').join(base.includes(BS) ? BS : '/');
      const copyRow = (lab, text) => [
        h('dt', null, lab),
        h(
          'dd',
          { class: 'copyrow' },
          h('span', { class: 'm' }, text),
          text ? ui.copyBtn(text, lab.toLowerCase()) : null
        )
      ];
      const more = h(
        'details',
        null,
        h('summary', { class: 'm sm pointer' }, NH.tr('File details')),
        h(
          'dl',
          { class: 'kv', style: { marginTop: '6px' } },
          ...copyRow(NH.tr('File'), d.file_name),
          ...copyRow(NH.tr('Path'), full),
          ...copyRow(NH.tr('Original'), d.original_path || ''),
          h('dt', null, NH.tr('SHA-256')),
          h('dd', { class: 'm' }, (d.sha256 || '').slice(0, 16) + '\u2026')
        )
      );
      // The preview takes the left side. The details sit on the right: drag the bar between them to resize, or fold them away.
      // A second bar under the preview sets its height.
      const details = h(
        'div',
        { class: 'doc-info' },
        kv,
        more,
        h(
          'div',
          { class: 'row wrap' },
          ui.btn(NH.tr('Open'), () => R.open(cur), { sm: true }),
          d.storage_mode !== 'vault'
            ? ui.btn(NH.tr('Show in folder'), () => api.documents.reveal(cur.id), { sm: true })
            : null,
          ui.btn(
            NH.tr('Locate file\u2026'),
            async () => {
              const r = await api.documents.locate(cur.id);

              if (r) {
                cur = r;
                onChange(cur, true);
                render();
              }
            },
            { sm: true }
          )
        )
      );
      const box = h('div', { class: 'docbox' });
      const heightBar = ui.rowSplitter({ target: () => pv, host: box, key: 'nh-doc-pv-h' });
      const widthBar = ui.splitter({
        target: () => details,
        cssVar: '--doc-info-w',
        min: 220,
        max: 640,
        def: 300,
        invert: true,
        cls: 'doc-splitter'
      });
      const foldButton = ui.edgeToggle({
        key: 'nh-doc-info-collapsed',
        cls: 'info-collapsed',
        host: box,
        label: NH.tr('the file details'),
        extra: 'doc-toggle'
      });
      box.append(h('div', { class: 'doc-main' }, pv, heightBar), widthBar, details, h('div', { class: 'doc-rail' }), foldButton);
      return box;
    }

    // Links to other notes and tasks. Links and files live in Resources.
    function linksPanel() {
      const box = h('div', { class: 'card' });
      let pop = null;
      const closePop = () => {
        if (pop) {
          pop.remove();
          pop = null;
          document.removeEventListener('mousedown', outside, true);
          document.removeEventListener('keydown', esc, true);
        }
      };
      const outside = (e) => {
        if (pop && !pop.contains(e.target) && !(e.target.closest && e.target.closest('.help-btn'))) closePop();
      };
      const esc = (e) => {
        if (e.key === 'Escape') closePop();
      };
      const togglePop = (btn) => {
        if (pop) {
          closePop();
          return;
        }

        const r = btn.getBoundingClientRect();
        pop = h(
          'div',
          {
            class: 'help-pop',
            role: 'tooltip',
            style: { top: r.bottom + 6 + 'px', left: Math.max(8, Math.min(r.left - 8, window.innerWidth - 240)) + 'px' }
          },
          h('div', null, NH.tr('Previous / Next: items in a sequence')),
          h('div', null, NH.tr('Related to: shown on both items')),
          h('div', null, NH.tr('Links to: a link from this item')),
          h('div', null, NH.tr('Linked from: a link to this item'))
        );
        document.body.append(pop);
        document.addEventListener('mousedown', outside, true);
        document.addEventListener('keydown', esc, true);
      };
      // How the other item relates to this one: Previous / Next (a sequence), Related to, or a plain link in either direction.
      const labelOf = (row) => {
        const k = row.it.link_kind;

        if (k === 'related') return NH.tr('Related to');

        if (k === 'previous') return row.dir === 'in' ? NH.tr('Previous') : NH.tr('Next');

        return row.dir === 'out' ? NH.tr('Links to') : NH.tr('Linked from');
      };
      const ORDER = [NH.tr('Previous'), NH.tr('Next'), NH.tr('Related to'), NH.tr('Links to'), NH.tr('Linked from')];
      const add = (title, how) =>
        NH.dialogs.linkPicker({
          title,
          excludeId: cur.id,
          only: 'items',
          onPick: async (it) => {
            try {
              if (how === 'prev') await api.links.add(it.id, cur.id, 'previous');
              else if (how === 'next') await api.links.add(cur.id, it.id, 'previous');
              else await api.links.add(cur.id, it.id, how);

              load();
            } catch (e) {
              ui.fail(e);
            }
          }
        });
      const addMenu = (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        ui.menu(r.left, r.bottom, [
          {
            label: NH.tr('Related to\u2026'),
            onClick: () => add(NH.tr('Related to'), 'related'),
            title: NH.tr('Shown on both items as Related to')
          },
          {
            label: NH.tr('Previous item\u2026'),
            onClick: () => add(NH.tr('The item that comes before this one'), 'prev'),
            title: NH.tr('The picked item is before this one in a sequence')
          },
          {
            label: NH.tr('Next item\u2026'),
            onClick: () => add(NH.tr('The item that comes after this one'), 'next'),
            title: NH.tr('The picked item is after this one in a sequence')
          },
          { sep: true },
          {
            label: NH.tr('Link to\u2026'),
            onClick: () => add(NH.tr('Link to'), 'manual'),
            title: NH.tr('A plain link from this item. The other item sees it as a backlink')
          }
        ]);
      };
      async function load() {
        const r = await api.items.related(cur.id),
          seen = new Set();
        const rows = [
          ...r.out.filter((x) => !U.isResource(x)).map((it) => ({ it, dir: 'out' })),
          ...r.in.filter((x) => !U.isResource(x)).map((it) => ({ it, dir: 'in' }))
        ];
        closePop();
        clear(box);
        box.append(
          h(
            'div',
            { class: 'row', style: { marginBottom: '8px' } },
            h('h3', { style: { margin: 0 } }, NH.tr('Linked items{value}', { value: (rows.length ? ' \u00b7 ' + rows.length : '') })),
            h(
              'button',
              {
                class: 'help-btn',
                type: 'button',
                title: NH.tr('What do the labels mean?'),
                'aria-label': NH.tr('What do the labels mean?'),
                onclick: (e) => {
                  e.stopPropagation();
                  togglePop(e.currentTarget);
                }
              },
              '?'
            ),
            h(
              'span',
              { class: 'right' },
              ui.iconBtn('item', NH.tr('Add a link: related, previous, next or a plain link'), addMenu)
            )
          )
        );
        const prev = rows.filter((x) => labelOf(x) === 'Previous'),
          next = rows.filter((x) => labelOf(x) === 'Next');

        if (prev.length || next.length)
          box.append(
            h(
              'div',
              { class: 'row wrap', style: { marginBottom: '6px', gap: '6px' } },
              prev[0]
                ? ui.btn('\u2039 ' + prev[0].it.title, () => onOpen(prev[0].it.id), {
                    sm: true,
                    title: NH.tr('Previous in the sequence')
                  })
                : null,
              next[0]
                ? ui.btn(next[0].it.title + ' \u203a', () => onOpen(next[0].it.id), {
                    sm: true,
                    title: NH.tr('Next in the sequence')
                  })
                : null
            )
          );

        const mk = (row) =>
          h(
            'div',
            { class: 'linkrow', onclick: () => onOpen(row.it.id) },
            ui.typeBadge(row.it.type),
            h('span', { class: 't' }, row.it.title),
            h(
              'button',
              {
                class: 'xbtn',
                title: NH.tr('Remove link'),
                'aria-label': NH.tr('Remove link'),
                onclick: async (e) => {
                  e.stopPropagation();
                  await api.links.remove(cur.id, row.it.id);
                  load();
                }
              },
              '\u00d7'
            )
          );
        ORDER.forEach((g) => {
          const list = rows.filter((x) => labelOf(x) === g);

          if (!list.length) return;

          box.append(h('div', { class: 'eyebrow', style: { margin: '8px 0 4px' } }, g));
          list.forEach((x) => box.append(mk(x)));
        });

        if (!rows.length)
          box.append(
            h(
              'div',
              { class: 'm sm' },
              NH.tr('No links yet. Type [[ or nh: in a note, or use + Link to say an item is related, previous or next.')
            )
          );
      }
      load();
      return box;
    }

    let gmode = 'links',
      ddepth = 0;
    function graphTab() {
      const box = h('div', { style: { display: 'grid', gap: '10px' } }),
        holder = h('div'),
        controls = h('div', { class: 'row wrap' });
      const open = (n) => {
        if (n.kind === 'item') onOpen(n.itemId);
        else if (n.kind === 'list' || n.kind === 'folder') NH.router.go('list', n.listId);
        else NH.router.go('person', n.personId);
      };
      const load = async () => {
        clear(holder);

        if (gmode === 'deps') {
          const g = await api.deps.graph(cur.id, ddepth);

          if (g.nodes.length < 2) {
            holder.append(
              h('div', { class: 'm' }, NH.tr('No dependencies yet. Add them under Dependencies on the Details tab.'))
            );
            return;
          }

          holder.append(
            NH.DepGraph(g, { onOpen: (n) => onOpen(n.id) }),
            h(
              'div',
              { class: 'm sm', style: { marginTop: '6px' } },
              NH.tr('Left to right: what must happen first is on the left, and arrows point to what depends on it. Dashed arrows mean waiting for. Red is blocked, amber is overdue, struck through is done.')
            )
          );
          return;
        }

        holder.append(NH.Graph(await api.items.graph(cur.id, depth), { onOpen: open }));
      };
      const drawControls = () => {
        clear(controls);

        if (cur.type === 'task')
          controls.append(
            h(
              'span',
              { class: 'row', style: { gap: '4px' } },
              [
                ['links', NH.tr('Links')],
                ['deps', NH.tr('Dependencies')]
              ].map(([k, l]) =>
                h(
                  'button',
                  {
                    class: 'chip' + (gmode === k ? ' on' : ''),
                    type: 'button',
                    onclick: () => {
                      gmode = k;
                      drawControls();
                      load();
                    }
                  },
                  l
                )
              )
            )
          );

        controls.append(
          h('span', { class: 'm sm' }, NH.tr('Depth')),
          gmode === 'deps'
            ? ui.select(
                [
                  { value: 0, label: NH.tr('All levels') },
                  { value: 1, label: NH.tr('1 level') },
                  { value: 2, label: NH.tr('2 levels') }
                ],
                ddepth,
                (v) => {
                  ddepth = Number(v);
                  load();
                }
              )
            : ui.select(
                [
                  { value: 1, label: NH.tr('1 hop') },
                  { value: 2, label: NH.tr('2 hops') }
                ],
                depth,
                (v) => {
                  depth = Number(v);
                  load();
                }
              ),
          h('span', { class: 'm sm' }, NH.tr('Click a node to open it.'))
        );
      };
      drawControls();
      box.append(controls, holder);
      load();
      return box;
    }

    function editor() {
      const pid = isRes() ? null : cur.id;
      const ed = NH.MarkdownEditor({
        value: cur.body,
        view: NH.store.state.settings.editorView,
        onInput: (t) => {
          queue({ body: t });
          if (noteActions) noteActions.refresh(t);
        },
        onViewChange: (v) => NH.store.saveSettings({ editorView: v }),
        onWikiClick: openByTitle,
        onNodeClick: (nid) => NH.router.go('list', nid),
        onResourceClick: async (id) => {
          const it = await api.items.get(id);

          if (it) R.open(it);
        },
        onFile: (f) => R.pasteFile(f, { parentId: pid }),
        onUrl: async (url) => {
          const it = await R.addLink({ url, parentId: pid });
          NH.store.refreshMeta();
          R.emit(it.id);
          return it.titlePromise;
        },
        onPickImage: () => R.pickImage({ parentId: pid }),
        ctx: {
          itemId: cur.id,
          listId: cur.list_id,
          addPerson: async (pid2) => {
            if (NH.store.state.settings.mentionAddsPerson === false) return;

            const ids = (cur.people || []).map((p) => p.id);

            if (ids.includes(pid2)) return;

            ids.push(pid2);

            try {
              await api.items.update(cur.id, { personIds: ids });
              cur.people = ids.map((i) => NH.store.state.people.find((p) => p.id === i)).filter(Boolean);
              ui.toast(NH.tr('Added to People'));
            } catch (e) {
              ui.fail(e);
            }
          },
          addTag: async (name) => {
            const t = (cur.tags || []).slice();

            if (t.includes(name)) return;

            t.push(name);

            try {
              await api.items.update(cur.id, { tags: t });
              cur.tags = t;
              await NH.store.refreshMeta();
              ui.toast(NH.tr('Tagged #{name}', { name: name }));
            } catch (e) {
              ui.fail(e);
            }
          }
        }
      });

      if (isRes()) return h('details', { class: 'fold', open: !!cur.body }, h('summary', null, NH.tr('Description')), ed);

      return ed;
    }

    function render() {
      clear(root);
      root.classList.remove('sec-side', 'sec-collapsed');
      const res = isRes();

      if (cur.type === 'whiteboard' && wbFull) {
        root.append(
          h(
            'div',
            { class: 'row wb-head page-head' },
            ui.typeBadge('whiteboard'),
            h('input', {
              class: 'ttl-in grow',
              type: 'text',
              value: cur.title,
              oninput: (e) => queue({ title: e.target.value || NH.tr('Untitled') })
            }),
            ui.btn(NH.tr('Exit full panel'), () => setFull(false), {
              sm: true,
              title: NH.tr('Esc also works when the cursor is outside the drawing')
            })
          ),
          board()
        );
        return;
      }

      root.append(header());

      if (cur.type === 'link') {
        const web = U.linkFormat(cur) === 'web',
          host = U.hostOf(cur.url);
        root.append(
          h(
            'div',
            { class: 'm sm' },
            R.kindLabel(cur) +
              (host ? ' \u00b7 ' + host : '') +
              '. ' +
              (!web
                ? NH.tr('Titles are not read for this type of link. Edit the name if needed.')
                : cur.title_checked_at
                  ? NH.tr('Title read from the page. Last checked {value}.', { value: U.fmtDate(cur.title_checked_at) })
                  : NH.tr('Title was not read from the page.'))
          )
        );
        root.append(urlRow());
      }

      root.append(metaGrid());

      if (cur.type === 'table') {
        tblEl = tblEl || NH.TableEditor(cur, { description: () => editor(), graph: () => graphTab() });
        root.append(tblEl);
      }

      if (cur.type === 'whiteboard')
        root.append(
          h(
            'div',
            { class: 'wb-wrap' },
            h(
              'div',
              { class: 'row' },
              h('h3', { style: { margin: 0 } }, NH.tr('Whiteboard')),
              h(
                'span',
                { class: 'right' },
                ui.btn(NH.tr('Expand'), () => setFull(true), { sm: true, title: NH.tr('Fill the whole content area') })
              )
            ),
            board()
          )
        );

      const saveDg = () => localStorage.setItem('nh-dg-open', dgOpen ? '1' : '0');

      if (cur.type === 'table') {
        /* Description and Graph are tabs of the table */
      } else if (!res) {
        const graphView = dgOpen && tab === 'graph';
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
            body: dgOpen ? (graphView ? graphTab() : editor()) : null
          })
        );

        if (graphView) return;
      } else {
        if (cur.type === 'document') root.append(docPanel());

        root.append(editor());
      }

      if (noteActions) {
        noteActions.refresh(cur.body);
        root.append(noteActions.action);
      }

      const sec = cur.type === 'task' ? [planningCard()] : [];

      if (res) {
        sec.push(
          NH.collapsible(R.usedIn(cur, { onOpen }), 'usedin', true),
          NH.FieldsCard({ entity: 'item', id: cur.id, target: cur.type }),
          NH.collapsible(tagBar(), 'tags')
        );
        NH.mountSections(root, sec);
        return;
      }

      if (cur.type === 'task')
        sec.push(
          NH.collapsible(NH.Checklist(cur, { onSummary: refreshSummary }), 'checklist', true),
          NH.collapsible(
            NH.Dependencies(cur, {
              onOpen,
              onChange: () => {
                refreshSummary();
                onDeps && onDeps();
              },
              onGraph: () => {
                gmode = 'deps';
                tab = 'graph';
                dgOpen = true;
                render();
              }
            }),
            'deps',
            true
          )
        );

      sec.push(NH.collapsible(R.section(cur, { onOpen }), 'resources'));
      sec.push(
        NH.collapsible(linksPanel(), 'links'),
        NH.FieldsCard({ entity: 'item', id: cur.id, target: cur.type }),
        NH.collapsible(tagBar(), 'tags')
      );
      NH.mountSections(root, sec);
    }
    render();
    return root;
  };
})();
