// Settings > Calendar: which kinds of items appear on the calendar.
(function () {
  const NH = window.NH,
    { h } = NH.dom;
  const { row } = NH.settingsUi;
  NH.settingsSections.calendar = function (ctx) {
    const { S, save } = ctx;
    const on = new Set(S().calendarTypes || ['task', 'note', 'whiteboard']);
    const opts = [
      ['task', NH.tr('Tasks'), NH.tr('on their due date')],
      ['milestone', NH.tr('Task milestones'), NH.tr('on their dates (off at first)')],
      ['note', NH.tr('Notes'), NH.tr('on the day they were last updated')],
      ['whiteboard', NH.tr('Whiteboards'), NH.tr('on the day they were last changed')]
    ];
    return [
      h('h2', null, NH.tr('Calendar')),
      row(
        NH.tr('Show on the calendar'),
        h(
          'div',
          { class: 'stack-6' },
          opts.map(([k, l, d]) =>
            h(
              'label',
              { class: 'row' },
              h('input', {
                type: 'checkbox',
                checked: on.has(k),
                onchange: (e) => {
                  const next = new Set(S().calendarTypes || ['task', 'note', 'whiteboard']);

                  if (e.target.checked) next.add(k);
                  else next.delete(k);

                  save({ calendarTypes: ['task', 'milestone', 'note', 'whiteboard'].filter((x) => next.has(x)) });
                }
              }),
              l,
              h('span', { class: 'm sm' }, d)
            )
          )
        ),
        NH.tr('Completed tasks stay on their due date, struck through.')
      )
    ];
  };
})();
