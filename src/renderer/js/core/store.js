// Shared UI state (lists, tags, people, settings, vault, counts) with a subscribe hook.
(function () {
  const NH = window.NH;
  const subs = new Set();
  const store = {
    state: { lists: [], tags: [], people: [], settings: {}, vault: {} },
    set(patch) {
      Object.assign(store.state, patch);
      subs.forEach((f) => f(store.state));
    },
    on(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    async refreshMeta() {
      const a = NH.api;
      const [lists, tags, people, dash, resourceCounts, docFolders] = await Promise.all([
        a.lists.list(),
        a.tags.list(),
        a.people.list(),
        a.dashboard.summary(),
        a.resources.counts(),
        a.resources.folders()
      ]);
      store.set({ lists, tags, people, resourceCounts, docFolders, counts: dash.counts });
    },
    async saveSettings(patch) {
      store.set({ settings: await NH.api.settings.set(patch) });

      if (patch.documentTypes) NH.util.setCustomKinds(patch.documentTypes);

      NH.applyTheme && NH.applyTheme();
    },
    listName(id) {
      const l = store.state.lists.find((x) => x.id === id);
      return l ? l.name : '';
    }
  };
  NH.store = store;
})();
