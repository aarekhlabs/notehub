// Document folders: make, rename and delete the folders that group documents and links.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;

  // Folders for documents and links (a path such as Contracts/2026). Everything inside a folder shows when the folder is opened.
  const refreshFolders = async () => {
    await NH.store.refreshMeta();
    NH.router.refresh();
  };
  async function newFolder(parent) {
    const n = await ui.prompt(parent ? NH.tr('New folder in {parent}', { parent: parent }) : NH.tr('New folder'), NH.tr('Folder name'));

    if (!n) return;

    try {
      const p = (parent ? parent + '/' : '') + n.replace(/\//g, '-');
      await api.resources.createFolder(p);
      await NH.store.refreshMeta();
      NH.router.refresh();
    } catch (e) {
      ui.fail(e);
    }
  }
  function folderMenu(e, f) {
    const name = f.path.split('/').pop(),
      parent = f.path.split('/').slice(0, -1).join('/');
    ui.menu(e.clientX, e.clientY, [
      { label: NH.tr('New subfolder\u2026'), onClick: () => newFolder(f.path) },
      {
        label: NH.tr('Rename\u2026'),
        onClick: async () => {
          const n = await ui.prompt(NH.tr('Rename folder'), '', name);

          if (!n || n === name) return;

          try {
            const to = (parent ? parent + '/' : '') + n.replace(/\//g, '-');
            await api.resources.renameFolder(f.path, to);
            const cur = NH.router.parse();
            await NH.store.refreshMeta();

            if (cur.arg === 'folder:' + f.path) NH.router.go('resource', 'folder:' + to);
            else NH.router.refresh();
          } catch (err) {
            ui.fail(err);
          }
        }
      },
      { sep: true },
      {
        label: NH.tr('Delete folder'),
        danger: true,
        onClick: async () => {
          if (
            !(await ui.confirm(
              NH.tr('Delete the folder "{path}"? Documents and links inside move up one level. Nothing else is deleted.', { path: f.path }),
              NH.tr('Delete')
            ))
          )
            return;

          try {
            await api.resources.deleteFolder(f.path);

            if (NH.router.parse().arg.startsWith('folder:' + f.path)) NH.router.go('resource', 'all');
            else await refreshFolders();
          } catch (err) {
            ui.fail(err);
          }
        }
      }
    ]);
  }
  NH.docFolders = { create: newFolder, menu: folderMenu };
})();
