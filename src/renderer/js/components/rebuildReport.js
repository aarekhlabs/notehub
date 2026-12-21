// The rebuild report: after the index is rebuilt from the files (at start-up, Rebuild in Settings > Storage, a restore), the
// files Note Hub could not load are listed, with the reason and that they were left as they are. Shown only when something
// was skipped; a rebuild that loaded everything says nothing.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    ui = NH.ui,
    api = NH.api;

  function show(report, { onClose } = {}) {
    const lines = report.skipped.map((s) => s.file + ': ' + s.reason);
    const n = report.skipped.length;
    ui.modal({
      title: NH.tr('Some files could not be loaded'),
      width: 620,
      onClose,
      body: h(
        'div',
        { class: 'stack-8' },
        h(
          'p',
          null,
          n === 1
            ? NH.tr('1 file or row was left out of the index. It was not changed or deleted.')
            : NH.tr('{n} files or rows were left out of the index. They were not changed or deleted.', { n })
        ),
        h(
          'ul',
          { class: 'rr-list' },
          report.skipped.map((s) => h('li', null, h('code', null, s.file), h('span', { class: 'm sm' }, s.reason)))
        ),
        h(
          'p',
          { class: 'm sm' },
          NH.tr('Fix or remove these files in the workspace folder, then choose Rebuild in Settings > Storage. Until then this list is shown at every start.')
        ),
        report.folder ? h('p', { class: 'm sm rr-folder' }, h('code', null, report.folder)) : null
      ),
      actions: [
        { label: NH.tr('Copy the list'), onClick: () => navigator.clipboard.writeText(lines.join('\n')).then(() => ui.toast(NH.tr('Copied'))), keepOpen: true },
        { label: NH.tr('Open the folder'), onClick: () => api.settings.openFolder('.'), keepOpen: true },
        { label: NH.tr('Close'), kind: 'primary' }
      ]
    });
  }

  NH.rebuildReport = {
    show,
    // Shows the report of the last rebuild, if it skipped anything.
    async check() {
      try {
        const report = await api.files.report();

        if (report && report.skipped && report.skipped.length) show(report);
      } catch (e) {
        /* no report */
      }
    }
  };
})();
