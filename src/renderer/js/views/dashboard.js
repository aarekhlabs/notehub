// Home: what needs attention today.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;
  NH.views = NH.views || {};

  NH.views.dashboard = function () {
    const el = h('div', { class: 'page' });
    const open = (it) => NH.openItem(it.id);
    const mini = (it, o = {}) =>
      h(
        'div',
        { class: 'mini', onclick: () => open(it) },
        it.type === 'task'
          ? h('input', {
              type: 'checkbox',
              checked: it.done,
              onclick: (e) => e.stopPropagation(),
              onchange: async (e) => {
                await api.items.update(it.id, { done: e.target.checked });
                NH.router.refresh();
                NH.store.refreshMeta();
              }
            })
          : ui.typeBadge(it.type),
        h('span', { class: 't' }, it.title),
        o.list && it.list_id ? h('span', { class: 'm sm' }, NH.store.listName(it.list_id)) : null,
        it.type === 'task' ? ui.dueChip(it) : null
      );

    (async () => {
      const s = await api.dashboard.summary();
      const lists = NH.store.state.lists.filter((l) => l.parent_id == null);
      // Reminders: open tasks due within 24 hours, plus overdue ones. Due dates have no time, so that is today and tomorrow.
      const t0 = U.dayKey(),
        t1 = U.addDays(t0, 1),
        rem = s.reminders || [];
      const group = (label, arr) =>
        arr.length
          ? [
              h('div', { class: 'eyebrow', style: { margin: '8px 0 4px' } }, label),
              ...arr.map((i) => mini(i, { list: true }))
            ]
          : [];
      const remindersCard =
        NH.store.state.settings.reminders === false
          ? h(
              'div',
              { class: 'card' },
              h('h3', null, NH.tr('Due today and overdue')),
              s.due.length ? s.due.map((i) => mini(i, { list: true })) : ui.empty(NH.tr('Nothing due.'))
            )
          : h(
              'div',
              { class: 'card' },
              h('h3', null, NH.tr('Reminders')),
              h(
                'div',
                { class: 'm sm', style: { marginTop: '-8px', marginBottom: '4px' } },
                NH.tr('Due within 24 hours, and overdue.')
              ),
              rem.length
                ? [
                    ...group(
                      NH.tr('Overdue'),
                      rem.filter((i) => i.due_at.slice(0, 10) < t0)
                    ),
                    ...group(
                      NH.tr('Today'),
                      rem.filter((i) => i.due_at.slice(0, 10) === t0)
                    ),
                    ...group(
                      NH.tr('Tomorrow'),
                      rem.filter((i) => i.due_at.slice(0, 10) === t1)
                    )
                  ]
                : ui.empty(NH.tr('Nothing due in the next 24 hours.'))
            );
      // Repeating tasks: the next open occurrence of each series, by how often it repeats.
      const repeats = s.repeating || [];
      const repeatingCard = h(
        'div',
        { class: 'card' },
        h('h3', null, NH.tr('Repeating tasks')),
        h(
          'div',
          { class: 'm sm', style: { marginTop: '-8px', marginBottom: '4px' } },
          NH.tr('The next occurrence of each one.')
        ),
        repeats.length
          ? [
              ['daily', NH.tr('Daily')],
              ['weekly', NH.tr('Weekly')],
              ['monthly', NH.tr('Monthly')],
              ['yearly', NH.tr('Yearly')]
            ].map(([k, l]) => {
              const g = repeats.filter((i) => i.recur && i.recur.freq === k);
              return g.length
                ? [
                    h('div', { class: 'eyebrow', style: { margin: '8px 0 4px' } }, l),
                    ...g.map((i) =>
                      h(
                        'div',
                        { class: 'mini', onclick: () => open(i), title: U.ruleText(i.recur) },
                        h('span', { class: 't' }, i.title),
                        h('span', { class: 'm sm' }, U.ruleText(i.recur).replace(/^Every /, '')),
                        ui.dueChip(i)
                      )
                    )
                  ]
                : [];
            })
          : ui.empty(NH.tr('No repeating tasks. Open a task and set Repeat.'))
      );
      // Getting started: the next steps, shown until they are done or dismissed.
      const c = s.counts || {},
        nItems = Object.values(c).reduce((x, y) => x + y, 0),
        empty = !lists.length && !nItems;
      const steps = [
        [
          NH.tr('Create a list'),
          lists.length > 0,
          NH.tr('List'),
          () =>
            NH.nodeMenu.create(null, 'list', {
              onChange: () => NH.router.refresh(),
              onOpen: (id) => NH.router.go('list', id)
            })
        ],
        [NH.tr('Add a note or a task'), nItems > 0, NH.tr('Add'), () => NH.nodeMenu.quickNote()],
        [NH.tr('Give a task a due date, and it shows up here'), (s.due || []).length + rem.length > 0, null, null]
      ];
      const hint =
        NH.store.state.settings.hintsDismissed || steps.every((x) => x[1])
          ? null
          : h(
              'div',
              { class: 'card' },
              h(
                'div',
                { class: 'row' },
                h('h3', { style: { margin: 0 } }, NH.tr('Getting started')),
                h(
                  'span',
                  { class: 'right' },
                  ui.btn(
                    NH.tr('Dismiss'),
                    () => NH.store.saveSettings({ hintsDismissed: true }).then(() => NH.router.refresh()),
                    { sm: true }
                  )
                )
              ),
              h(
                'div',
                { class: 'm', style: { margin: '6px 0 10px' } },
                empty
                  ? NH.tr('Your workspace is empty. Start with a list, then add notes and tasks to it. Other sections appear as you add things.')
                  : NH.tr('Next steps:')
              ),
              steps.map(([t, done, label, fn]) =>
                h(
                  'div',
                  { class: 'row', style: { padding: '4px 0' } },
                  h('span', { 'aria-hidden': 'true' }, done ? '\u2713' : '\u25cb'),
                  h(
                    'span',
                    {
                      class: 'grow',
                      style: done ? { textDecoration: 'line-through', color: 'var(--fg-muted)' } : null
                    },
                    t
                  ),
                  !done && fn ? ui.btn(label, fn, { sm: true }) : null
                )
              )
            );
      el.append(
        h(
          'div',
          { class: 'eyebrow' },
          new Date().toLocaleDateString(NH.i18n.locale(), { weekday: 'long', month: 'long', day: 'numeric' })
        ),
        h('h1', null, NH.tr('Dashboard')),
        ...(hint ? [hint] : []),
        h(
          'div',
          { class: 'grid3', style: empty ? { display: 'none' } : null },
          remindersCard,
          h(
            'div',
            { class: 'card' },
            h('h3', null, NH.tr('Recent lists')),
            h(
              'div',
              { class: 'row wrap' },
              lists
                .slice(0, 6)
                .map((l) => h('button', { class: 'chip', onclick: () => NH.router.go('list', l.id) }, l.name))
            )
          ),
          h(
            'div',
            { class: 'card' },
            h('h3', null, NH.tr('Waiting on others')),
            s.waiting.length ? s.waiting.map((i) => mini(i, { list: true })) : ui.empty(NH.tr('No open tasks with people.'))
          )
        ),
        h(
          'div',
          { class: 'grid3', style: empty ? { display: 'none' } : null },
          repeatingCard,
          h(
            'div',
            { class: 'card' },
            h('h3', null, NH.tr('Recently edited')),
            s.recent.map((i) => mini(i, { list: true }))
          ),
          h(
            'div',
            { class: 'card' },
            h('h3', null, NH.tr('Lists')),
            lists.length
              ? lists.map((l) =>
                  h(
                    'div',
                    { class: 'mini', onclick: () => NH.router.go('list', l.id) },
                    h('span', { class: 't' }, l.name),
                    h('span', { class: 'm sm' }, NH.tr('{count} open', { count: l.count }))
                  )
                )
              : ui.empty(NH.tr('Create a list from the sidebar.')),
            h('div', { class: 'eyebrow', style: { margin: '16px 0 6px' } }, NH.tr('All items')),
            h('div', { class: 'row wrap' }, [
              ...NH.enabledTypes().map((t) =>
                h(
                  'button',
                  { class: 'chip', onclick: () => NH.router.go('type', t) },
                  U.TYPES[t].plural + ' ' + (s.counts[t] || 0)
                )
              ),
              h(
                'button',
                { class: 'chip', onclick: () => NH.router.go('resource', 'all') },
                NH.tr('Resources {value}', { value: ((s.counts.link || 0) + (s.counts.document || 0)) })
              )
            ])
          )
        )
      );
    })();
    return el;
  };
})();
