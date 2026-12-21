// Settings > Backup: where the data lives and the Markdown export.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    ui = NH.ui,
    api = NH.api;
  const { row } = NH.settingsUi;
  NH.settingsSections.backup = function () {
    return [
      h('h2', null, NH.tr('Backup')),
      h(
        'div',
        { class: 'm' },
        NH.tr('Everything lives in the base folder. To back up, close the app and copy that folder. To restore, copy it back and point the base folder at it.')
      ),
      row(
        NH.tr('Base folder'),
        ui.btn(NH.tr('Open base folder'), () => api.settings.openFolder(''), { sm: true })
      ),
      row(
        NH.tr('Readable export'),
        ui.btn(
          NH.tr('Export every list as Markdown'),
          ui.lock(null, async () => {
            for (const l of NH.store.state.lists) await api.lists.export(l.id);

            ui.toast(NH.tr('Exported {n} lists', { n: NH.store.state.lists.length }));
          }),
          { sm: true }
        ),
        NH.tr('Writes one .md file per list into the lists folder.')
      )
    ];
  };
})();
