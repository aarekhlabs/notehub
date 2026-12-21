// Settings > Storage: base folder, folder tree, subfolders, backup and restore, integrity check.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    ui = NH.ui,
    api = NH.api;
  const { row } = NH.settingsUi;
  NH.settingsSections.storage = function (ctx) {
    const { S, save } = ctx;
    const s = S(),
      d = s.dirs || {};
    const pick = async (name) => {
      const p = await api.settings.chooseFolder();

      if (p) save({ subfolders: { [name]: p } });
    };
    const changeBase = async () => {
      const dir = await api.settings.chooseFolder();

      if (!dir) return;

      ui.modal({
        title: NH.tr('Change base folder'),
        width: 520,
        body: h(
          'div',
          null,
          ...NH.trParts('New location: {folder}', { folder: h('code', null, dir) }),
          h(
            'p',
            { class: 'm' },
            NH.tr('The app restarts at the new location. Copy brings your database, documents and vault along. Without copying, the new folder starts empty.')
          )
        ),
        actions: [
          { label: NH.tr('Cancel') },
          { label: NH.tr('Switch without copying'), onClick: () => api.settings.setBaseDir({ dir, move: false }) },
          {
            label: NH.tr('Copy and restart'),
            kind: 'primary',
            onClick: () => api.settings.setBaseDir({ dir, move: true })
          }
        ]
      });
    };
    const base = s.rootDir || s.baseDir || '~/.notehub';
    const rebuild = async () => {
      if (
        !(await ui.confirm(
          NH.tr('Replace the index with what is in the item and data files? Changes not yet written to files are lost.'),
          NH.tr('Rebuild')
        ))
      )
        return;

      try {
        const r = await api.files.rebuild();
        // A rebuild that skipped files lists them; the page reloads when the list is closed.
        if (r.skipped.length) {
          NH.rebuildReport.show(r, { onClose: () => location.reload() });
        } else {
          ui.toast(NH.tr('Rebuilt from files: {items} items', { items: r.items }));
          setTimeout(() => location.reload(), 600);
        }
      } catch (e) {
        ui.fail(e);
      }
    };
    const backupNow = async () => {
      const r = await api.backup.create();
      ui.toast(NH.tr('Backup saved: {path}', { path: r.path }));
      save({ lastBackup: new Date().toISOString() });
    };
    const restore = async () => {
      const dir = await api.settings.chooseFolder();

      if (!dir) return;

      const m = await api.backup.info(dir);

      if (
        !(await ui.confirm(
          NH.tr('Replace your current data with the backup from {date} ({n} items)? A copy of your current data is saved first. The app restarts.', {
            date: new Date(m.created).toLocaleString(NH.i18n.locale()),
            n: (m.counts || {}).items || 0
          }),
          NH.tr('Restore')
        ))
      )
        return;

      await api.backup.restore(dir);
    };
    return [
      h('h2', null, NH.tr('Storage')),
      row(
        NH.tr('Watch files'),
        h(
          'label',
          { class: 'row' },
          h('input', {
            type: 'checkbox',
            checked: !!s.watchFiles,
            onchange: (e) => save({ watchFiles: e.target.checked })
          }),
          NH.tr('Load changes made to the item and data files while the app is open')
        ),
        NH.tr('Off by default. When on, saving an .md or .json file in items/ or data/ from another editor updates the app within a second. A file must keep its id. New items are made in the app. If the app changes the same item at the same moment, the app wins.')
      ),
      row(
        NH.tr('Your data'),
        ui.btn(NH.tr('Rebuild index from files'), rebuild, { sm: true }),
        NH.tr('Your notes live as files: one .md per item in items/, and the rest as .json in data/. The database is only an index, so you can delete notehub.db at any time; it is rebuilt from the files at the next start.')
      ),
      row(
        NH.tr('Base folder'),
        h(
          'div',
          { class: 'row' },
          h('code', { class: 'grow tree code-pad' }, base),
          ui.btn(NH.tr('Change…'), changeBase, { sm: true }),
          ui.btn(NH.tr('Open'), () => api.settings.openFolder(''), { sm: true })
        ),
        NH.tr('Default is ~/.notehub. It holds every workspace (workspaces/<name>/) and app.json. Any folder works, for example one inside OneDrive.')
      ),
      h(
        'div',
        { class: 'tree' },
        base +
          '/workspaces/<workspace>/   (app.json next to it holds the settings that apply to every workspace)\n ├─ notehub.db      index only (can be deleted; rebuilt from the files)\n ├─ items/          one .md file per item (fields, then the text)\n ├─ data/           lists, people, tags, links, checklists, fields as .json\n ├─ config.json     app settings\n ├─ docs/           managed copies of documents\n ├─ whiteboards/    one .excalidraw file per whiteboard\n ├─ diagrams/       drawings embedded in notes with /diagram\n ├─ backups/        dated backups (Back up now)\n ├─ lists/          optional .md export per list\n └─ vault/          encrypted sensitive files'
      ),
      ...[
        ['docs', NH.tr('Documents')],
        ['lists', NH.tr('List exports')],
        ['whiteboards', NH.tr('Whiteboards')],
        ['diagrams', NH.tr('Diagrams')],
        ['vault', NH.tr('Vault')]
      ].map(([k, l]) =>
        row(
          NH.tr('{l} folder', { l: l }),
          h(
            'div',
            { class: 'row' },
            h('code', { class: 'grow tree code-pad' }, d[k] || base + '/' + k),
            ui.btn(NH.tr('Change…'), () => pick(k), { sm: true })
          )
        )
      ),
      row(
        NH.tr('Largest file to copy'),
        ui.select(
          [10, 25, 50, 100, 250].map((n) => ({ value: n, label: NH.tr('{n} MB', { n: n }) })),
          s.maxFileMB || 50,
          (v) => save({ maxFileMB: Number(v) })
        ),
        NH.tr('Applies to Copy and Vault, including pasted files. Larger files can still be kept at their original location.')
      ),
      row(
        NH.tr('Backup'),
        h(
          'div',
          { class: 'row wrap' },
          ui.btn(NH.tr('Back up now'), ui.lock(null, backupNow), { sm: true }),
          ui.btn(NH.tr('Restore from backup…'), ui.lock(null, restore), { sm: true }),
          h(
            'span',
            { class: 'm' },
            s.lastBackup
              ? NH.tr('Last backup: {date}', { date: new Date(s.lastBackup).toLocaleString(NH.i18n.locale()) })
              : NH.tr('No backup yet')
          )
        ),
        NH.tr('Copies items, data, documents, whiteboards, diagrams, wikis and the vault into a dated folder. Documents kept as links stay where they are and are not copied. The database is not copied; it is rebuilt from the files.')
      ),
      row(
        NH.tr('Automatic backup'),
        h(
          'div',
          { class: 'row wrap' },
          h(
            'label',
            { class: 'row' },
            h('input', {
              type: 'checkbox',
              checked: !!s.autoBackup,
              onchange: (e) => save({ autoBackup: e.target.checked })
            }),
            NH.tr('Once a day, keeping the newest')
          ),
          ui.select(
            [3, 5, 10, 20].map((n) => ({ value: n, label: String(n) })),
            s.backupKeep || 5,
            (v) => save({ backupKeep: Number(v) })
          )
        ),
        NH.tr('Runs when the app starts and every few hours while it is open. Off by default.')
      ),
      row(
        NH.tr('Backup folder'),
        h(
          'div',
          { class: 'row' },
          h('code', { class: 'grow tree code-pad' }, s.backupDir || base + '/backups'),
          ui.btn(
            NH.tr('Change…'),
            async () => {
              const p = await api.settings.chooseFolder();

              if (p) save({ backupDir: p });
            },
            { sm: true }
          )
        ),
        NH.tr('A folder on another drive or in a synced folder protects against losing this disk.')
      ),
      row(
        NH.tr('Integrity'),
        ui.btn(
          NH.tr('Check for missing files'),
          ui.lock(null, async () => {
            const r = await api.documents.checkMissing();
            ui.toast(r.missing ? NH.tr('{missing} documents are missing', { missing: r.missing }) : NH.tr('All document files found'));
          }),
          { sm: true }
        ),
        NH.tr('Documents whose file cannot be found stay in the database and show a Locate action.')
      )
    ];
  };
})();
