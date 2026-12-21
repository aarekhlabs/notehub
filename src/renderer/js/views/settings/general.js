// Settings > General: start page, reminders, cards, sidebar and table paging, launch at login.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    ui = NH.ui;
  const { row, segmented } = NH.settingsUi;
  NH.settingsSections.general = function (ctx) {
    const { S, save } = ctx;
    const s = S();
    return [
      h('h2', null, NH.tr('General')),
      row(
        NH.tr('Start on'),
        ui.select(
          [
            ['dashboard', NH.tr('Dashboard')],
            ['board', NH.tr('Board view')],
            ['calendar', NH.tr('Calendar')],
            ['fields', NH.tr('Fields')],
            ['all', NH.tr('Everything')]
          ].map(([value, label]) => ({ value, label })),
          s.startView,
          (v) => save({ startView: v })
        )
      ),
      row(
        NH.tr('Reminders'),
        h(
          'label',
          { class: 'row' },
          h('input', {
            type: 'checkbox',
            checked: s.reminders !== false,
            onchange: (e) => save({ reminders: e.target.checked })
          }),
          NH.tr('Show reminders at the top of Today')
        ),
        NH.tr('Reminders list open tasks due within 24 hours (today and tomorrow), and overdue ones.')
      ),
      row(
        NH.tr('Completing a blocked task'),
        segmented(
          [
            ['warn', NH.tr('Warn first')],
            ['prevent', NH.tr('Not allowed')]
          ],
          s.blockedCompletion || 'warn',
          (v) => save({ blockedCompletion: v })
        ),
        NH.tr('A blocked task has an open "Blocked by" task. Warn asks before completing it anyway. Not allowed refuses until the blocker is done.')
      ),
      row(
        NH.tr('This is me'),
        ui.select(
          [{ value: '', label: NH.tr('Not set') }, ...NH.store.state.people.map((p) => ({ value: p.id, label: p.name }))],
          s.mePersonId || '',
          (v) => save({ mePersonId: v ? Number(v) : null })
        ),
        NH.tr('Used by the Me filter on the Board view.')
      ),
      row(
        NH.tr('Cards on a page'),
        h(
          'div',
          { class: 'stack-6' },
          [
            ['resources', NH.tr('Documents')],
            ['links', NH.tr('Linked items')],
            ['tags', NH.tr('Tags')],
            ['fields', NH.tr('Custom fields')]
          ]
            .map(([k, l]) =>
              h(
                'label',
                { class: 'row' },
                h('span', { class: 'w-110' }, l),
                ui.select(
                  [
                    { value: 'collapsed', label: NH.tr('Collapsed') },
                    { value: 'expanded', label: NH.tr('Expanded') }
                  ],
                  (s.cardDefaults || {})[k] || 'collapsed',
                  (v) => {
                    NH.resetCard(k);
                    return save({
                      cardDefaults: {
                        resources: 'collapsed',
                        links: 'collapsed',
                        tags: 'collapsed',
                        fields: 'collapsed',
                        ...(s.cardDefaults || {}),
                        [k]: v
                      }
                    });
                  }
                )
              )
            )
            .concat([
              ui.btn(
                NH.tr('Forget what I opened or closed'),
                () => {
                  NH.resetCardState();
                  ui.toast(NH.tr('Cards start from these settings again'));
                },
                { sm: true }
              )
            ])
        ),
        NH.tr('These apply the first time. After that each card remembers whether you opened or closed it.')
      ),
      row(
        NH.tr('Show all sections'),
        h(
          'label',
          { class: 'row' },
          h('input', {
            type: 'checkbox',
            checked: !!s.showAllSections,
            onchange: (e) => save({ showAllSections: e.target.checked })
          }),
          NH.tr('Always show every section in the sidebar')
        ),
        NH.tr('By default Board view, Calendar, Documents, People, Tags and Types appear once there is something in them.')
      ),
      row(
        NH.tr('Rows per page in tables'),
        ui.select(
          [25, 50, 100, 250, 500].map((n) => ({ value: n, label: String(n) + (n === 100 ? ' (default)' : '') })),
          s.tableRowsPerPage || 100,
          (v) => save({ tableRowsPerPage: Number(v) })
        ),
        NH.tr('Tables show this many rows at a time, with page buttons underneath.')
      ),
      row(
        NH.tr('Sidebar items per section'),
        ui.select(
          [3, 5, 8, 10, 15, 20].map((n) => ({ value: n, label: String(n) })),
          s.sidebarPageSize || 5,
          (v) => save({ sidebarPageSize: Number(v) })
        ),
        NH.tr('Applies to Types, Lists, People and Tags. People and Tags show this many (plus starred ones) and link to a page with all of them.')
      ),
      row(
        NH.tr('When a section has more'),
        segmented(
          [
            ['more', NH.tr('Show more button')],
            ['scroll', NH.tr('Scroll on hover')]
          ],
          s.sidebarOverflow || 'more',
          (v) => save({ sidebarOverflow: v })
        ),
        NH.tr('In the other sections, Show more reveals items in batches of the number above. Scroll keeps that many visible and shows a scrollbar when you hover.')
      ),
      row(
        NH.tr('Launch at login'),
        h(
          'label',
          { class: 'row' },
          h('input', {
            type: 'checkbox',
            checked: !!s.launchAtLogin,
            onchange: (e) => save({ launchAtLogin: e.target.checked })
          }),
          NH.tr('Start Note Hub when you sign in')
        )
      )
    ];
  };
})();
