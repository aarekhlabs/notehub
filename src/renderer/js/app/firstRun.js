// First run: where to keep the data, the first workspace's name, and which features to switch on.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;

  // First run: ask where to keep the data, with the default location ready to accept.
  function firstRunDialog(info) {
    const mk = (label, on) => {
      const i = h('input', { type: 'checkbox', checked: on });
      return { i, el: h('label', { class: 'row', style: { gap: '8px' } }, i, label) };
    };
    const wsIn = h('input', { type: 'text', value: 'Default', style: { width: '100%' } });
    const wb = mk(NH.tr('Whiteboards'), true),
      wk = mk(NH.tr('Wiki (nested pages you can link from your notes)'), false),
      pm = mk(NH.tr('Project management (start dates, a Gantt chart, calendar spans)'), false);
    ui.modal({
      title: NH.tr('Welcome to Note Hub'),
      width: 520,
      body: h(
        'div',
        { style: { display: 'grid', gap: '10px' } },
        h(
          'div',
          null,
          NH.tr('Your notes, tasks and files are kept in a folder on this computer. You can change it later in Settings > Storage.')
        ),
        h('code', { class: 'tree', style: { padding: '8px 10px' } }, info.rootDir || info.baseDir),
        ui.field(NH.tr('Name for your first workspace'), wsIn),
        h('div', { class: 'eyebrow', style: { marginTop: '6px' } }, NH.tr('What do you want to use it for?')),
        h(
          'div',
          { class: 'm sm' },
          NH.tr('Notes are always on. You can change this later in Settings > Features.')
        ),
        wb.el,
        wk.el,
        pm.el
      ),
      actions: [
        {
          label: NH.tr('Choose another folder\u2026'),
          onClick: async () => {
            const dir = await api.settings.chooseFolder();

            if (dir) await api.settings.setBaseDir({ dir, move: false });

            return false;
          }
        },
        {
          label: NH.tr('Use this folder'),
          kind: 'primary',
          onClick: async () => {
            const bad = NH.workspaceLib.invalidName(wsIn.value);

            if (bad) {
              ui.toast(bad, true);
              return false;
            }

            await api.settings.confirmBase();

            try {
              await api.workspaces.rename(info.workspace.id, wsIn.value.trim());
            } catch (e) {
              ui.fail(e);
              return false;
            }

            await NH.store.saveSettings({
              whiteboardsEnabled: wb.i.checked,
              wikiEnabled: wk.i.checked,
              projectsEnabled: pm.i.checked
            });
          }
        }
      ]
    });
  }
  NH.firstRunDialog = firstRunDialog;
})();
