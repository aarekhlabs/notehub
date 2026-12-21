// Workspaces: the switcher at the top of the sidebar, and creating, renaming and deleting workspaces.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;

  // Workspaces: separate collections (their own notes, documents, wikis, tables and vault) that you switch between from the top of the sidebar.
  const refreshWorkspaces = async () => {
    const r = await api.workspaces.list();
    NH.store.set({ workspace: r.current, workspaces: r.workspaces });
  };
  const wsName = async (title, initial) => {
    const n = await ui.prompt(title, NH.tr('Workspace name'), initial);

    if (!n) return null;

    const bad = NH.workspaceLib.invalidName(n);

    if (bad) {
      ui.toast(bad, true);
      return null;
    }

    return n.trim();
  };
  // New workspace: empty, or from a template (a starting set of lists, people, notes, tasks, tables and settings; dates are relative to today).
  async function newWorkspace() {
    let tpls = [];

    try {
      tpls = await api.templates.list();
    } catch (e) {
      /* none */
    }

    const name = h('input', { type: 'text', placeholder: NH.tr('Workspace name'), style: { width: '100%' } }),
      data = h('input', { type: 'checkbox', checked: true });
    const desc = h('div', { class: 'm sm' }),
      pick = ui.select(
        [
          { value: '', label: NH.tr('Empty workspace') },
          ...tpls.map((x) => ({ value: x.file, label: x.name + (x.domain ? ' \u00b7 ' + x.domain : '') }))
        ],
        '',
        (v) => {
          const x = tpls.find((y) => y.file === v);
          desc.textContent = x ? x.description : NH.tr('Nothing in it yet.');
          dataRow.style.display = x ? '' : 'none';

          if (x && !name.value) name.value = x.name;
        }
      );
    const dataRow = h(
      'label',
      { class: 'row', style: { gap: '8px', display: 'none' } },
      data,
      NH.tr('Copy the sample data (untick for the structure only)')
    );
    desc.textContent = NH.tr('Nothing in it yet.');
    ui.modal({
      title: NH.tr('New workspace'),
      width: 520,
      body: h(
        'div',
        { style: { display: 'grid', gap: '10px' } },
        ui.field(NH.tr('Name'), name),
        ui.field(NH.tr('Start from'), pick),
        desc,
        dataRow
      ),
      actions: [
        { label: NH.tr('Cancel') },
        {
          label: NH.tr('Create'),
          kind: 'primary',
          onClick: async () => {
            const bad = NH.workspaceLib.invalidName(name.value);

            if (bad) {
              ui.toast(bad, true);
              return false;
            }

            try {
              const r = pick.value
                ? await api.templates.create({ file: pick.value, name: name.value, withData: data.checked })
                : await api.workspaces.create({ name: name.value });

              if (await ui.confirm(NH.tr('Created "{name}". Switch to it now? The app restarts on it.', { name: r.name }), NH.tr('Switch')))
                await api.workspaces.switch(r.id);
              else await refreshWorkspaces();
            } catch (e) {
              ui.fail(e);
              return false;
            }
          }
        }
      ]
    });
    setTimeout(() => name.focus(), 0);
  }
  async function renameWorkspace() {
    const w = NH.store.state.workspace,
      n = await wsName(NH.tr('Rename workspace'), w.name);

    if (!n || n === w.name) return;

    try {
      await api.workspaces.rename(w.id, n);
      await refreshWorkspaces();
    } catch (e) {
      ui.fail(e);
    }
  }
  async function deleteWorkspace() {
    const s = NH.store.state,
      others = s.workspaces.filter((w) => w.id !== s.workspace.id);
    const id = await ui.choose({
      title: NH.tr('Delete a workspace'),
      body: NH.tr('Choose the workspace to delete. To delete the current one, switch to another first.'),
      choices: others.map((w) => ({ key: w.id, label: w.name }))
    });

    if (!id) return;

    const w = others.find((x) => x.id === id);

    if (
      !(await ui.confirm(
        NH.tr('Delete the workspace "{name}"? Its notes, documents, wikis, tables and vault move to the Trash.', { name: w.name }),
        NH.tr('Delete')
      ))
    )
      return;

    try {
      await api.workspaces.delete(id);
      await refreshWorkspaces();
      ui.toast(NH.tr('Moved "{name}" to the Trash', { name: w.name }));
    } catch (e) {
      ui.fail(e);
    }
  }
  function workspaceMenu(e) {
    const r = e.currentTarget.getBoundingClientRect(),
      s = NH.store.state;
    ui.menu(r.left, r.bottom + 4, [
      ...s.workspaces.map((w) => ({
        label: w.name,
        checked: s.workspace && w.id === s.workspace.id,
        onClick: async () => {
          if (s.workspace && w.id === s.workspace.id) return;

          try {
            await api.workspaces.switch(w.id);
            await refreshWorkspaces();
          } catch (err) {
            ui.fail(err);
          }
        }
      })),
      { sep: true },
      { label: NH.tr('New workspace\u2026'), onClick: newWorkspace },
      { label: NH.tr('Rename this workspace\u2026'), onClick: renameWorkspace },
      {
        label: NH.tr('Save this workspace as a template\u2026'),
        onClick: async () => {
          try {
            const r = await api.templates.export(s.workspace.name);

            if (r) ui.toast(NH.tr('Saved {path}', { path: r.path }));
          } catch (e) {
            ui.fail(e);
          }
        }
      },
      {
        label: NH.tr('Install a template from a folder\u2026'),
        onClick: async () => {
          try {
            const r = await api.templates.install('folder');

            if (r) ui.toast(NH.tr('Installed "{name}". Use New workspace to start from it.', { name: r.name }));
          } catch (e) {
            ui.fail(e);
          }
        }
      },
      {
        label: NH.tr('Install a template from a file\u2026'),
        onClick: async () => {
          try {
            const r = await api.templates.install();

            if (r) ui.toast(NH.tr('Installed "{name}". Use New workspace to start from it.', { name: r.name }));
          } catch (e) {
            ui.fail(e);
          }
        }
      },
      { label: NH.tr('Delete a workspace\u2026'), disabled: s.workspaces.length < 2, onClick: deleteWorkspace }
    ]);
  }
  const workspaceSwitch = () =>
    h(
      'button',
      {
        type: 'button',
        class: 'ws-switch',
        'aria-haspopup': 'menu',
        title: NH.tr('Switch workspace'),
        onclick: workspaceMenu
      },
      h('span', { class: 'ws-name' }, (NH.store.state.workspace || {}).name || NH.tr('Workspace')),
      h('span', { class: 'ws-chev', 'aria-hidden': 'true' })
    );
  // After an update that introduced workspaces, your existing data is in one called Default. This asks what to call it.
  function nameWorkspaceDialog(info) {
    const input = h('input', { type: 'text', value: info.workspace.name, style: { width: '100%' } });
    ui.modal({
      title: NH.tr('Name your workspace'),
      width: 480,
      body: h(
        'div',
        { style: { display: 'grid', gap: '10px' } },
        h(
          'div',
          null,
          NH.tr('Your notes, documents and settings are now kept together in a workspace. You can make more and switch between them from the top of the sidebar.')
        ),
        ui.field(NH.tr('Workspace name'), input)
      ),
      actions: [
        {
          label: NH.tr('Keep "{name}"', { name: info.workspace.name }),
          onClick: async () => {
            try {
              await api.workspaces.rename(info.workspace.id, info.workspace.name);
              await refreshWorkspaces();
            } catch (e) {
              ui.fail(e);
            }
          }
        },
        {
          label: NH.tr('Save name'),
          kind: 'primary',
          onClick: async () => {
            const bad = NH.workspaceLib.invalidName(input.value);

            if (bad) {
              ui.toast(bad, true);
              return false;
            }

            try {
              await api.workspaces.rename(info.workspace.id, input.value.trim());
              await refreshWorkspaces();
            } catch (e) {
              ui.fail(e);
              return false;
            }
          }
        }
      ]
    });
    setTimeout(() => {
      input.focus();
      input.select();
    }, 0);
  }
  NH.workspaceSwitch = workspaceSwitch;
  NH.nameWorkspaceDialog = nameWorkspaceDialog;
})();
