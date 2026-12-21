// Guided weekly review in four steps.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;
  const STEPS = [NH.tr('Open tasks'), NH.tr('Lists'), NH.tr('Waiting on'), NH.tr('Next week')];

  NH.views.review = function () {
    let step = 0;
    const el = h('div', { class: 'page' }),
      body = h('div', { class: 'card', style: { marginTop: '16px' } });
    const nav = h('div', { class: 'stepper', style: { marginTop: '12px' } });
    const put = (...k) => NH.dom.add(body, k);
    const row = (it, extra) =>
      h(
        'div',
        { class: 'mini', onclick: () => NH.openItem(it.id) },
        ui.typeBadge(it.type),
        h('span', { class: 't' }, it.title),
        it.list_id ? h('span', { class: 'm sm' }, NH.store.listName(it.list_id)) : null,
        extra
      );

    async function draw() {
      clear(nav);
      clear(body);
      STEPS.forEach((s, i) =>
        nav.append(
          h(
            'button',
            {
              class: 'chip' + (i === step ? ' on' : ''),
              onclick: () => {
                step = i;
                draw();
              }
            },
            i + 1 + ' ' + s
          )
        )
      );

      if (step === 0) {
        const open = await api.items.list({ type: 'task', done: false, due: 'none' });
        put(
          h('h3', null, NH.tr('Open tasks without a due date \u00b7 {n}', { n: open.length })),
          open.length
            ? open.map((i) =>
                row(
                  i,
                  h(
                    'span',
                    { class: 'row', onclick: (e) => e.stopPropagation() },
                    h('input', {
                      type: 'date',
                      onchange: async (e) => {
                        await api.items.update(i.id, { due: e.target.value });
                        draw();
                      }
                    }),
                    ui.btn(
                      NH.tr('Drop'),
                      async () => {
                        if (await ui.confirm(NH.tr('Delete "{title}"?', { title: i.title }), NH.tr('Delete'))) {
                          await api.items.delete(i.id);
                          NH.store.refreshMeta();
                          draw();
                        }
                      },
                      { sm: true }
                    )
                  )
                )
              )
            : ui.empty(NH.tr('Every open task has a date.'))
        );
      } else if (step === 1) {
        const all = await api.items.list({ limit: 500 }),
          cut = U.addDays(U.dayKey(), -14);
        put(
          h('h3', null, NH.tr('Lists')),
          NH.store.state.lists
            .filter((l) => l.kind === 'list')
            .map((l) => {
              const mine = all.filter((i) => i.list_id === l.id),
                last = mine.reduce((m, i) => (i.updated_at > m ? i.updated_at : m), '');
              return h(
                'div',
                { class: 'mini', onclick: () => NH.router.go('list', l.id) },
                h('span', { class: 't' }, l.name),
                h('span', { class: 'm sm' }, NH.tr('{count} open', { count: l.count })),
                last && last.slice(0, 10) < cut
                  ? ui.pill(NH.tr('no activity in 14 days'), 'today')
                  : h('span', { class: 'm sm' }, NH.tr('updated {value}', { value: U.fmtDate(last) }))
              );
            })
        );
      } else if (step === 2) {
        const w = await api.items.list({ type: 'task', done: false, hasPeople: true, order: 'due' });
        put(
          h('h3', null, NH.tr('Waiting on others \u00b7 {n}', { n: w.length })),
          w.length
            ? w.map((i) =>
                row(
                  i,
                  h(
                    'span',
                    { class: 'row' },
                    h('span', { class: 'm sm' }, i.people.map((p) => p.name).join(', ')),
                    ui.dueChip(i)
                  )
                )
              )
            : ui.empty(NH.tr('No open tasks with people.'))
        );
      } else {
        const next = [
          ...(await api.items.list({ type: 'task', done: false, due: 'today' })),
          ...(await api.items.list({ type: 'task', done: false, due: 'week', order: 'due' }))
        ];
        const all = await api.items.list({ limit: 500 }),
          cut = U.addDays(U.dayKey(), -7),
          recent = all.filter((i) => i.updated_at.slice(0, 10) >= cut),
          c = {};
        recent.forEach((i) => {
          c[i.type] = (c[i.type] || 0) + 1;
        });
        put(
          h('h3', null, NH.tr('Due in the next 7 days \u00b7 {n}', { n: next.length })),
          next.length ? next.map((i) => row(i, ui.dueChip(i))) : ui.empty(NH.tr('Nothing due.')),
          h('div', { class: 'eyebrow', style: { margin: '18px 0 6px' } }, NH.tr('Touched in the last 7 days')),
          h(
            'div',
            { class: 'row wrap' },
            Object.keys(c).length
              ? Object.keys(c).map((t) => ui.pill(c[t] + ' ' + U.TYPES[t].plural.toLowerCase()))
              : h('span', { class: 'm' }, NH.tr('No activity.'))
          )
        );
      }

      put(
        h(
          'div',
          { class: 'row', style: { marginTop: '16px' } },
          step > 0
            ? ui.btn(
                NH.tr('‹ Back'),
                () => {
                  step--;
                  draw();
                },
                { sm: true }
              )
            : null,
          h(
            'span',
            { class: 'right' },
            step < STEPS.length - 1
              ? ui.btn(
                  NH.tr('Next ›'),
                  () => {
                    step++;
                    draw();
                  },
                  { kind: 'primary', sm: true }
                )
              : ui.btn(NH.tr('Finish'), () => NH.router.go('dashboard'), { kind: 'primary', sm: true })
          )
        )
      );
    }
    el.append(h('div', { class: 'eyebrow' }, NH.tr('Review')), h('h1', null, NH.tr('Weekly review')), nav, body);
    draw();
    return el;
  };
})();
