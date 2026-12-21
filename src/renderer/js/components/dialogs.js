// Modal dialogs: add documents, vault unlock/setup, link picker.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;
  const D = (NH.dialogs = {});

  D.vault = function () {
    return new Promise(async (resolve) => {
      const st = await api.vault.status();
      let result = false;
      const pw = h('input', {
        type: 'password',
        placeholder: st.initialized ? NH.tr('Vault password') : NH.tr('New password (8+ characters)'),
        style: { width: '100%' }
      });
      const pw2 = h('input', { type: 'password', placeholder: NH.tr('Repeat password'), style: { width: '100%' } });
      const go = async () => {
        try {
          if (!st.initialized) {
            if (pw.value !== pw2.value) throw new Error(NH.tr('Passwords do not match'));

            await api.vault.init(pw.value);
          } else await api.vault.unlock(pw.value);

          result = true;
          NH.store.set({ vault: await api.vault.status() });
          return true;
        } catch (e) {
          ui.fail(e);
          return false;
        }
      };
      const m = ui.modal({
        title: st.initialized ? NH.tr('Unlock vault') : NH.tr('Set up vault'),
        width: 420,
        onClose: () => resolve(result),
        body: h(
          'div',
          { style: { display: 'grid', gap: '10px' } },
          h(
            'div',
            { class: 'm sm' },
            st.initialized
              ? NH.tr('Enter the password to open vault files.')
              : NH.tr('Vault files are encrypted on disk. The password cannot be recovered if lost.')
          ),
          pw,
          st.initialized ? null : pw2
        ),
        actions: [
          { label: NH.tr('Cancel') },
          {
            label: st.initialized ? NH.tr('Unlock') : NH.tr('Create vault'),
            kind: 'primary',
            onClick: async () => ((await go()) ? true : false)
          }
        ]
      });
      pw.addEventListener('keydown', async (e) => {
        if (e.key === 'Enter' && st.initialized && (await go())) m.close();
      });
      setTimeout(() => pw.focus(), 0);
    });
  };

  D.addDocuments = function ({ paths, listId, onDone }) {
    const def = NH.store.state.settings.defaultStorageMode || 'copy',
      dirs = NH.store.state.settings.dirs || {};
    let vaultOn = def === 'vault',
      linkOnly = def === 'link';
    const tags = h('input', { type: 'text', placeholder: 'tags', style: { width: '160px' } });
    const hint = h('div', { class: 'm sm' });
    const linkBox = h('input', {
      type: 'checkbox',
      checked: linkOnly,
      onchange: (e) => {
        linkOnly = e.target.checked;
        sync();
      }
    });
    const vaultBox = h('input', {
      type: 'checkbox',
      checked: vaultOn,
      onchange: (e) => {
        vaultOn = e.target.checked;
        sync();
      }
    });
    function sync() {
      if (vaultOn) {
        linkOnly = false;
        linkBox.checked = false;
      }

      linkBox.disabled = vaultOn;
      hint.textContent = vaultOn
        ? NH.tr('Encrypted copy in the vault. Content is not searchable.')
        : linkOnly
          ? NH.tr('Only the original path is recorded. Nothing is copied.')
          : dirs.docs
            ? NH.tr('A copy is stored in {folder}.', { folder: dirs.docs })
            : NH.tr('A copy is stored in the docs folder.');
    }
    sync();
    const mode = () => (vaultOn ? 'vault' : linkOnly ? 'link' : 'copy');
    ui.modal({
      title: (paths.length === 1 ? NH.tr('Add 1 file') : NH.tr('Add {n} files', { n: paths.length })),
      width: 520,
      body: h(
        'div',
        { style: { display: 'grid', gap: '12px' } },
        h(
          'div',
          null,
          paths.slice(0, 5).map((p) => h('div', { class: 'row sm' }, ui.typeBadge('document'), p.split(/[\\/]/).pop())),
          paths.length > 5 ? h('div', { class: 'm sm' }, NH.tr('+ {n} more', { n: paths.length - 5 })) : null
        ),
        h('div', { class: 'row wrap' }, tags),
        h('label', { class: 'row' }, vaultBox, NH.tr('Sensitive file (encrypt in the vault)')),
        h(
          'details',
          { open: linkOnly },
          h('summary', { class: 'm sm', style: { cursor: 'pointer' } }, NH.tr('Advanced')),
          h(
            'label',
            { class: 'row', style: { marginTop: '6px' } },
            linkBox,
            NH.tr('Keep at its original location (link only)')
          )
        ),
        hint
      ),
      actions: [
        { label: NH.tr('Cancel') },
        {
          label: NH.tr('Add'),
          kind: 'primary',
          onClick: async () => {
            try {
              if (mode() === 'vault' && !(await api.vault.status()).unlocked && !(await D.vault())) return false;

              const tagList = tags.value
                  .split(/[\s,]+/)
                  .map((x) => x.replace(/^#/, ''))
                  .filter(Boolean),
                r = [];

              for (const p of paths) {
                const it = await NH.resources.saveFile({
                  path: p,
                  title: p.split(/[\\/]/).pop(),
                  mode: mode(),
                  tags: tagList
                });

                if (it) r.push(it);
              }

              if (!r.length) return false;

              ui.toast((r.length === 1 ? NH.tr('Added 1 file') : NH.tr('Added {n} files', { n: r.length })));
              await NH.store.refreshMeta();
              onDone ? onDone(r) : NH.router.refresh();
            } catch (e) {
              ui.fail(e);
              return false;
            }
          }
        }
      ]
    });
  };

  D.linkPicker = function ({ title, excludeId, only, onPick }) {
    const q = h('input', { type: 'search', placeholder: NH.tr('Search items to link…'), style: { width: '100%' } });
    const res = h('div', { style: { minHeight: '120px' } }, ui.empty(NH.tr('Type to search.')));
    let m;
    q.addEventListener(
      'input',
      U.debounce(async () => {
        const r = (await api.search.query(q.value)).filter(
          (x) =>
            x.id !== excludeId &&
            !x.node &&
            (only === 'resources'
              ? U.isResource(x)
              : only === 'items'
                ? !U.isResource(x)
                : only === 'tasks'
                  ? x.type === 'task'
                  : true)
        );
        clear(res);

        if (!r.length) res.append(ui.empty(NH.tr('No matches.')));

        r.forEach((it) =>
          res.append(
            h(
              'div',
              {
                class: 'linkrow',
                onclick: () => {
                  onPick(it);
                  m.close();
                }
              },
              ui.typeBadge(it.type),
              h('span', { class: 't' }, it.title),
              it.repeats ? h('span', { class: 'm', title: NH.tr('Repeating task') }, '\u21bb') : null,
              it.type === 'task' && it.due_at ? ui.dueChip(it) : null
            )
          )
        );
      }, 200)
    );
    m = ui.modal({
      title: title || NH.tr('Link to\u2026'),
      width: 480,
      body: h('div', { style: { display: 'grid', gap: '8px' } }, q, res),
      actions: [{ label: NH.tr('Close') }]
    });
    setTimeout(() => q.focus(), 0);
  };
})();
