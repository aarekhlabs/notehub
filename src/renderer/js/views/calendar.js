// Calendar: browse tasks, notes and whiteboards by month, week or day.
// Settings > Calendar chooses which are shown; task milestones are off unless turned on there.
// Items carry dates, never times, so there is no hour grid: Week is seven tall day columns and Day is a grouped list.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;
  const LABEL = { task: NH.tr('Tasks'), milestone: NH.tr('Milestones'), note: NH.tr('Notes'), whiteboard: NH.tr('Whiteboards') };
  const WHEN = {
    task: NH.tr('by due date'),
    milestone: NH.tr('of tasks, by date'),
    note: NH.tr('by last update'),
    whiteboard: NH.tr('by last change')
  };
  const ORDER = { task: 0, milestone: 1, note: 2, whiteboard: 3 };

  NH.views.calendar = function () {
    const el = h('div', { class: 'page cal-page' }),
      legend = h('div', { class: 'row wrap cal-legend' }),
      grid = h('div', { class: 'fc-calendar' }),
      // The library forces its own display, so Day hides this wrapper rather than the grid.
      gridBox = h('div', { class: 'cal-gridbox' }, grid),
      dayList = h('div', { class: 'cal-daylist', hidden: true });
    // One toolbar row built from Note Hub's own controls (FullCalendar's toolbar is off): previous and next, Today, the
    // period shown, and the view switch. It wraps only when the window is too narrow.
    const VIEWS = [
      ['dayGridMonth', NH.tr('Month'), 'month'],
      ['dayGridWeek', NH.tr('Week'), 'week'],
      ['dayGridDay', NH.tr('Day'), 'day']
    ];
    const title = h('h2', { class: 'cal-title', 'aria-live': 'polite' });
    const prev = ui.act('prevMonth', () => calendar && calendar.prev()),
      next = ui.act('nextMonth', () => calendar && calendar.next()),
      todayBtn = ui.btn(NH.tr('Today'), () => calendar && calendar.today(), { sm: true }),
      tabs = VIEWS.map(([view, label]) =>
        h(
          'button',
          {
            type: 'button',
            class: 'chip',
            role: 'tab',
            'aria-label': NH.tr('{label} view', { label: label }),
            'data-view': view,
            onclick: () => calendar && calendar.changeView(view)
          },
          label
        )
      );
    const toolbar = h(
      'div',
      { class: 'row wrap cal-toolbar' },
      h('div', { class: 'nav-hist cal-nav', role: 'group', 'aria-label': NH.tr('Move through the calendar') }, prev, next),
      todayBtn,
      title,
      h('div', { class: 'row cal-views', role: 'tablist', 'aria-label': NH.tr('Calendar view') }, tabs)
    );
    // After every move or view change: the title, the selected view, the arrows' names and whether Today does anything.
    const syncToolbar = () => {
      const view = calendar.view,
        unit = (VIEWS.find(([v]) => v === view.type) || VIEWS[0])[2],
        now = new Date();
      title.textContent = view.title;
      tabs.forEach((t) => {
        const on = t.dataset.view === view.type;
        t.classList.toggle('on', on);
        t.setAttribute('aria-selected', String(on));
      });
      [
        [prev, NH.tr('Previous {unit}', { unit: unit })],
        [next, NH.tr('Next {unit}', { unit: unit })]
      ].forEach(([b, text]) => {
        b.title = text;
        b.setAttribute('aria-label', text);
      });
      todayBtn.disabled = now >= view.currentStart && now < view.currentEnd;
      // Week gets tall columns; Day hides the grid and shows its list instead (the grid still keeps the date).
      grid.classList.toggle('is-week', view.type === 'dayGridWeek');
      gridBox.hidden = view.type === 'dayGridDay';
      dayList.hidden = !gridBox.hidden;
    };
    let calendar = null,
      loadSeq = 0;
    const shown = () =>
      (NH.store.state.settings.calendarTypes || ['task', 'note', 'whiteboard']).filter((t) => LABEL[t]);
    const panel = NH.SidePanel({
      onChanged: () => calendar && load({ start: calendar.view.activeStart, end: calendar.view.activeEnd })
    });
    el.append(
      h('div', { class: 'eyebrow' }, NH.tr('Plan')),
      h('h1', null, NH.tr('Calendar')),
      toolbar,
      h('div', { class: 'split-body' }, panel.el, h('div', { class: 'split-main' }, gridBox, dayList, legend))
    );

    const open = (it) => panel.show('item', it.id);
    const complete = async (it, done) => {
      try {
        await api.items.update(it.id, { done });
        NH.store.refreshMeta();
      } catch (e) {
        ui.fail(e);
      }

      load();
    };
    const menu = (e, it) => {
      e.preventDefault();
      ui.menu(e.clientX, e.clientY, [
        ...(it.type === 'task'
          ? [
              { label: it.done ? NH.tr('Mark as not completed') : NH.tr('Mark as completed'), onClick: () => complete(it, !it.done) },
              { sep: true }
            ]
          : []),
        { label: NH.tr('Open'), onClick: () => open(it) }
      ]);
    };
    const check = (it) =>
      h('input', {
        type: 'checkbox',
        checked: it.done,
        'aria-label': NH.tr('Completed'),
        onclick: (e) => e.stopPropagation(),
        onchange: (e) => complete(it, e.target.checked)
      });
    const eventClasses = (it) => [
      'cal-event',
      it.type,
      it.type === 'task' && !it.done && it.date < U.dayKey() ? 'overdue' : '',
      it.done ? 'done' : '',
      it.blocked ? 'blocked' : ''
    ].filter(Boolean);
    const eventContent = ({ event }) => {
      const it = event.extendedProps.record;
      return {
        domNodes: [
          h(
            'div',
            {
              class: 'cal-chip ' + eventClasses(it).join(' '),
              title: it.type === 'milestone' ? it.title + ' \u00b7 ' + it.task : it.title
            },
            it.type === 'task' ? check(it) : null,
            it.type === 'milestone' ? h('span', { class: 'ms-mark', 'aria-hidden': 'true' }) : null,
            h('span', { class: 'txt' }, it.type === 'milestone' ? it.title + ' \u00b7 ' + it.task : it.title)
          )
        ]
      };
    };
    const renderLegend = (on) => {
      clear(legend);

      if (!on.length) legend.append(h('span', { class: 'm' }, NH.tr('Nothing is set to show.')));

      on.forEach((type) =>
        legend.append(
          h(
            'span',
            { class: 'row cal-legend-item' },
            h('span', { class: 'cal-legend-swatch ' + type }),
            h('span', { class: 'm sm' }, LABEL[type] + ' ' + WHEN[type])
          )
        )
      );
      legend.append(
        h(
          'a',
          {
            class: 'sm cal-legend-link',
            href: '#',
            onclick: (e) => {
              e.preventDefault();
              NH.router.go('settings', 'calendar');
            }
          },
          NH.tr('Choose what to show')
        )
      );
    };
    // Day: the day's items grouped, instead of a one-column grid. Overdue shows only when the day is today.
    const listRow = (it) =>
      h(
        'div',
        {
          class: 'cal-drow ' + eventClasses(it).join(' '),
          role: 'listitem',
          oncontextmenu: (e) => menu(e, it)
        },
        it.type === 'task' ? check(it) : h('span', { class: 'cal-drow-box', 'aria-hidden': 'true' }),
        it.type === 'milestone'
          ? h('span', { class: 'ms-mark', 'aria-hidden': 'true' })
          : h('span', { class: 'nicon', html: (NH.icons && NH.icons[it.type]) || '' }),
        h(
          'button',
          { type: 'button', class: 'cal-drow-title', onclick: () => open(it) },
          it.type === 'milestone' ? it.title + ' \u00b7 ' + it.task : it.title
        ),
        it.type === 'task' && it.date !== day ? h('span', { class: 'm sm cal-drow-due' }, NH.tr('Due {value}', { value: U.fmtDate(it.date) })) : null,
        h('span', { class: 'm sm cal-drow-list' }, listName(it.list_id))
      );
    let day = '';
    const listName = (id) => {
      const l = (NH.store.state.lists || []).find((x) => String(x.id) === String(id));
      return l ? l.name : '';
    };
    const renderDay = (data, overdue) => {
      clear(dayList);
      const byTitle = (a, b) => a.title.localeCompare(b.title),
        groups = [
          [NH.tr('Overdue'), overdue.sort((a, b) => a.date.localeCompare(b.date) || byTitle(a, b))],
          [NH.tr('Due'), data.filter((it) => it.type === 'task' && it.date === day).sort(byTitle)],
          [NH.tr('In progress'), data.filter((it) => it.type === 'task' && it.start && it.start <= day && it.date > day).sort(byTitle)],
          [NH.tr('Milestones'), data.filter((it) => it.type === 'milestone' && it.date === day).sort(byTitle)],
          [NH.tr('Changed'), data.filter((it) => (it.type === 'note' || it.type === 'whiteboard') && it.date === day).sort(byTitle)]
        ].filter(([, rows]) => rows.length);

      if (!groups.length) {
        dayList.append(h('div', { class: 'cal-dempty m' }, NH.tr('Nothing on this day.')));
        return;
      }

      groups.forEach(([name, rows]) =>
        dayList.append(
          h(
            'section',
            { class: 'cal-dgroup', 'aria-label': name },
            h('h3', { class: 'cal-dhead' }, name, h('span', { class: 'm' }, String(rows.length))),
            h('div', { role: 'list' }, rows.map(listRow))
          )
        )
      );
    };
    async function load(range) {
      if (!calendar) return;

      range = range || { start: calendar.view.activeStart, end: calendar.view.activeEnd };

      const seq = ++loadSeq,
        on = shown(),
        start = U.dayKey(range.start),
        endDate = new Date(range.end.getFullYear(), range.end.getMonth(), range.end.getDate() - 1),
        end = U.dayKey(endDate),
        data = on.length ? await api.items.calendar({ from: start, to: end, types: on }) : [];

      const isDay = calendar.view.type === 'dayGridDay';
      day = start;
      // Open tasks due before today, for the Overdue group (Day view of today only).
      const overdue =
        isDay && on.includes('task') && start === U.dayKey()
          ? (await api.items.calendar({ from: '0000-01-01', to: U.addDays(start, -1), types: ['task'] })).filter(
              (it) => !it.done && it.date < start
            )
          : [];

      if (seq !== loadSeq || !grid.isConnected) return;

      renderLegend(on);

      if (isDay) renderDay(data, overdue);
      const events = data
        .sort((a, b) => ORDER[a.type] - ORDER[b.type] || a.title.localeCompare(b.title))
        .map((it) => {
          const spanning =
            !!NH.store.state.settings.projectsEnabled && it.type === 'task' && it.start && it.start < it.date;
          const startDate = spanning ? it.start : it.date;
          return {
            id: it.type === 'milestone' ? 'milestone-' + it.key : it.type + '-' + it.id,
            title: it.title,
            start: startDate,
            end: U.addDays(it.date, 1),
            allDay: true,
            classNames: eventClasses(it),
            extendedProps: { record: it }
          };
        });

      calendar.batchRendering(() => {
        calendar.removeAllEvents();
        calendar.addEventSource(events);
      });
    }

    // Class options take one string.
    const cls = (...names) => names.filter(Boolean).join(' '),
      weekend = (d) => d.dow === 0 || d.dow === 6;
    calendar = new window.NHFullCalendar.Calendar(grid, {
      plugins: window.NHFullCalendar.plugins,
      initialView: 'dayGridMonth',
      headerToolbar: false,
      // FullCalendar 7 draws only the layout; the look comes from these classes, styled in app.css (.cal-*).
      tableClass: 'cal-table',
      tableHeaderClass: 'cal-thead',
      dayHeaderRowClass: 'cal-dow-row',
      dayHeaderClass: (d) => cls('cal-dow', d.isToday && 'is-today', weekend(d) && 'is-weekend'),
      dayHeaderInnerClass: 'cal-dow-in',
      dayRowClass: 'cal-week',
      dayCellClass: (d) =>
        cls('cal-day', d.isToday && 'is-today', d.isOther && 'is-other', d.isPast && 'is-past', weekend(d) && 'is-weekend'),
      dayCellTopClass: 'cal-day-top',
      dayCellTopInnerClass: 'cal-daynum',
      moreLinkClass: 'cal-morelink',
      popoverClass: 'cal-popover',
      popoverCloseClass: 'cal-popover-close',
      // Weeks run Sunday to Saturday, as in the /date picker.
      firstDay: 0,
      // Month and weekday names follow the language pack (the library's own words are set here).
      locale: NH.i18n.locale() || 'en',
      moreLinkText: (n) => NH.tr('+{n} more', { n }),
      // Month fills the space below the toolbar (fitMonth) and shows what fits in each day, then "+N more".
      dayMaxEvents: true,
      // Month shows as many weeks as it spans (four to six), not always six. A week has room for every item, and its
      // header names the date, so the cells drop their number.
      fixedWeekCount: false,
      views: {
        dayGridWeek: { dayMaxEvents: false, dayHeaderFormat: { weekday: 'short', day: 'numeric' } }
      },
      height: 'auto',
      events: [],
      datesSet: (range) => {
        syncToolbar();
        fitMonth();
        load(range);
      },
      eventContent,
      eventDidMount: ({ el: eventEl, event }) => {
        eventEl.addEventListener('contextmenu', (e) => menu(e, event.extendedProps.record));
      },
      eventClick: ({ event, jsEvent }) => {
        jsEvent.preventDefault();
        open(event.extendedProps.record);
      }
    });
    calendar.render();
    // Month: the grid takes the window's height below it, less the legend and the page's bottom room, so all its weeks
    // are on screen; Week and Day size to their content. Follows the window while the page is open.
    let fitted = null;
    function fitMonth() {
      if (!calendar || !grid.isConnected) return;
      const want =
        calendar.view.type === 'dayGridMonth'
          ? Math.max(460, Math.floor(window.innerHeight - grid.getBoundingClientRect().top - legend.offsetHeight - 40))
          : 'auto';
      if (want !== fitted) {
        fitted = want;
        calendar.setOption('height', want);
      }
    }
    const onResize = () => (grid.isConnected ? fitMonth() : window.removeEventListener('resize', onResize));
    window.addEventListener('resize', onResize);
    requestAnimationFrame(fitMonth);
    return el;
  };
})();
