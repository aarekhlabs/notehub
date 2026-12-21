// Builds window.NH.api from the shared channel list. In Electron it calls the preload bridge;
// in a plain browser it falls back to the in-memory mock so the UI can be previewed.
(function () {
  const NH = window.NH;
  const bridge = window.nhBridge;
  NH.isElectron = !!bridge;
  const invoke = bridge ? bridge.invoke : (ch, ...a) => NH.mock.invoke(ch, ...a);
  const api = {};
  NH.channels.forEach((ch) => {
    const [group, name] = ch.split(':');
    (api[group] = api[group] || {})[name] = (...args) => invoke(ch, ...args);
  });
  // Completing a blocked task: ask first (or refuse, per Settings). Every checkbox in the app goes through here.
  const rawUpdate = api.items.update;
  api.items.update = async (id, patch) => {
    if (patch && patch.done === true) {
      const blockers = await api.items.blockers(id);

      if (blockers.length) {
        const names = blockers.map((b) => '"' + b.title + '"').join(', ');

        if (NH.store.state.settings.blockedCompletion === 'prevent')
          throw new Error(
            NH.tr('Blocked by {names}, which is still open. Complete that first, or change this in Settings.', { names: names })
          );

        if (
          !(await NH.ui.confirm(
            NH.tr('This task is blocked by {names}, which is still open. Complete it anyway?', { names: names }),
            NH.tr('Complete anyway')
          ))
        )
          return api.items.get(id);
      }
    }

    const result = await rawUpdate(id, patch);

    // Ticking a task also ticked the checkbox lines linked to it in these notes and tasks; an open page merges that in.
    if (result && result.syncedSources && result.syncedSources.length)
      window.dispatchEvent(
        new CustomEvent('nh:linked-checkboxes', { detail: { ids: result.syncedSources, taskId: id, done: !!patch.done } })
      );

    return result;
  };
  api.pathForFile = (file) => (bridge ? bridge.pathForFile(file) : file.name);
  NH.api = api;
  NH.on = (ch, cb) => (bridge ? bridge.on(ch, cb) : () => {});
})();
