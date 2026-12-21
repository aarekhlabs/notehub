// Settings > Vault: set up, lock and unlock the encrypted vault, and the auto-lock time.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    ui = NH.ui,
    api = NH.api;
  const { row } = NH.settingsUi;
  NH.settingsSections.vault = function (ctx) {
    const { S, save, draw } = ctx;
    const s = S(),
      v = NH.store.state.vault;
    const refresh = async () => {
      NH.store.set({ vault: await api.vault.status() });
      draw();
    };
    return [
      h('h2', null, NH.tr('Vault')),
      row(
        NH.tr('Status'),
        h(
          'div',
          { class: 'row' },
          ui.pill(!v.initialized ? NH.tr('Not set up') : v.unlocked ? NH.tr('Unlocked') : NH.tr('Locked'), v.unlocked ? 'ok' : ''),
          !v.initialized
            ? ui.btn(
                NH.tr('Set up vault'),
                async () => {
                  await NH.dialogs.vault();
                  refresh();
                },
                { sm: true, kind: 'primary' }
              )
            : v.unlocked
              ? ui.btn(
                  NH.tr('Lock now'),
                  async () => {
                    await api.vault.lock();
                    refresh();
                  },
                  { sm: true }
                )
              : ui.btn(
                  NH.tr('Unlock'),
                  async () => {
                    await NH.dialogs.vault();
                    refresh();
                  },
                  { sm: true, kind: 'primary' }
                )
        ),
        NH.tr('Vault files are encrypted with AES-256-GCM. Their content is not searchable. The password cannot be recovered; back up the vault folder.')
      ),
      row(
        NH.tr('Auto-lock after'),
        ui.select(
          [0, 5, 10, 30, 60].map((m) => ({ value: m, label: m ? NH.tr('{m} minutes', { m: m }) : NH.tr('Never') })),
          s.vaultAutoLockMin,
          (x) => save({ vaultAutoLockMin: Number(x) })
        )
      )
    ];
  };
})();
