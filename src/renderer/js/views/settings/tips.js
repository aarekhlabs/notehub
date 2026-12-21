// Settings > Guided tips: turn the tip balloons on or off, and start them again.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    ui = NH.ui;
  const { row } = NH.settingsUi;
  NH.settingsSections.tips = function (ctx) {
    const { draw } = ctx;
    const p = NH.tips.progress();
    return [
      h('h2', null, NH.t('settings.tips')),
      row(
        NH.tr('Show tips'),
        h(
          'label',
          { class: 'row' },
          h('input', {
            type: 'checkbox',
            checked: NH.tips.enabled(),
            onchange: async (e) => {
              try {
                await NH.tips.setEnabled(e.target.checked);
                draw();
              } catch (err) {
                ui.fail(err);
              }
            }
          }),
          NH.tr('Point out what each page does')
        ),
        NH.tr('Each balloon shows once. Features added in a later version show their own balloon the first time you see them. Skip a page or turn tips off from any balloon.')
      ),
      row(
        NH.tr('Start again'),
        h(
          'div',
          { class: 'row wrap' },
          ui.btn(
            NH.tr('Reset and show all tips again'),
            async () => {
              try {
                await NH.tips.reset();
                ui.toast(NH.tr('Tips will show again as you visit each page'));
                draw();
              } catch (err) {
                ui.fail(err);
              }
            },
            { sm: true }
          ),
          h('span', { class: 'm' }, NH.tr('{seen} of {total} tips shown', { seen: p.seen, total: p.total }))
        ),
        NH.tr('Reset also turns tips on. They apply to every workspace.')
      )
    ];
  };
})();
