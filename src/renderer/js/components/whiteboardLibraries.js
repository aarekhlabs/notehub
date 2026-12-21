// Connects Excalidraw's native library panel to app-wide, IPC-backed local catalogs.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    api = NH.api,
    ui = NH.ui,
    t = NH.t;

  const copy = (value) => JSON.parse(JSON.stringify(value));
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

  function combine(state) {
    const owners = new Map(),
      hidden = {},
      libraryItems = [];
    let targetId = null;
    (state.catalogs || [])
      .filter((catalog) => catalog.enabled)
      .forEach((catalog) => {
        targetId = targetId || catalog.id;
        hidden[catalog.id] = [];
        (catalog.libraryItems || []).forEach((item) => {
          if (owners.has(item.id)) hidden[catalog.id].push(item);
          else {
            owners.set(item.id, catalog.id);
            libraryItems.push(item);
          }
        });
      });
    return { hidden, libraryItems, owners, targetId };
  }

  NH.whiteboardLibraries = {
    async connect() {
      let state,
        available = true,
        isReady = false,
        suppress = false,
        saveQueue = Promise.resolve();
      let excal = null;
      try {
        state = await api.libraries.read();
      } catch (error) {
        ui.fail(error);
        available = false;
        state = { catalogs: [], version: null };
      }
      let indexed = combine(state),
        appliedVersion = state.version;

      const onLibraryChange = (items) => {
        if (!available || !isReady || suppress || !Array.isArray(items)) return;
        let snapshot;
        try {
          snapshot = copy(items);
        } catch (error) {
          ui.fail(error);
          return;
        }
        saveQueue = saveQueue
          .then(async () => {
            const grouped = new Map();
            state.catalogs
              .filter((catalog) => catalog.enabled)
              .forEach((catalog) => grouped.set(catalog.id, [...(indexed.hidden[catalog.id] || [])]));
            const newLibraryItems = [];
            snapshot.forEach((item) => {
              const owner = indexed.owners.get(item.id);
              if (owner && grouped.has(owner)) grouped.get(owner).push(item);
              else newLibraryItems.push(item);
            });
            const updates = state.catalogs
              .filter((catalog) => catalog.enabled)
              .map((catalog) => ({ id: catalog.id, libraryItems: grouped.get(catalog.id) }))
              .filter((update) => {
                const current = state.catalogs.find((catalog) => catalog.id === update.id);
                return !same(current.libraryItems, update.libraryItems);
              });
            if (!updates.length && !newLibraryItems.length) return;

            state = await api.libraries.save({
              updates,
              newLibraryItems: indexed.targetId ? [] : newLibraryItems,
              expectedVersion: state.version
            });
            if (indexed.targetId && newLibraryItems.length) {
              const target = state.catalogs.find((catalog) => catalog.id === indexed.targetId);
              if (target) {
                state = await api.libraries.save({
                  updates: [{ id: target.id, libraryItems: [...target.libraryItems, ...newLibraryItems] }],
                  expectedVersion: state.version
                });
              }
            }
            indexed = combine(state);
          })
          .catch((error) => ui.fail(error));
      };

      const refresh = async () => {
        await saveQueue;
        state = await api.libraries.read();
        available = true;
        indexed = combine(state);
        if (excal && typeof excal.updateLibrary === 'function' && state.version !== appliedVersion) {
          suppress = true;
          try {
            await excal.updateLibrary({ libraryItems: indexed.libraryItems, merge: false, prompt: false });
            isReady = true;
            appliedVersion = state.version;
          } finally {
            suppress = false;
          }
        }
        return state;
      };

      const mutate = async (action, updateCanvas = true) => {
        try {
          await saveQueue;
          state = await action(state.version);
          indexed = combine(state);
          if (updateCanvas && excal && typeof excal.updateLibrary === 'function') {
            suppress = true;
            try {
              await excal.updateLibrary({ libraryItems: indexed.libraryItems, merge: false, prompt: false });
              isReady = true;
              appliedVersion = state.version;
            } finally {
              suppress = false;
            }
          }
          render();
        } catch (error) {
          ui.fail(error);
          try {
            await refresh();
            render();
          } catch (refreshError) {
            ui.fail(refreshError);
          }
        }
      };

      let list = null;
      const render = () => {
        if (!list) return;
        list.replaceChildren();
        if (!state.catalogs.length) {
          list.append(h('div', { class: 'empty' }, t('whiteboard.libraries.empty')));
          return;
        }

        state.catalogs.forEach((catalog) => {
          const actions = h(
            'div',
            { class: 'wb-lib-actions' },
            ui.btn(
              catalog.enabled ? t('whiteboard.libraries.disable') : t('whiteboard.libraries.enable'),
              () => mutate((version) => api.libraries.setEnabled(catalog.id, !catalog.enabled, version)),
              { sm: true }
            ),
            ui.btn(t('whiteboard.libraries.rename'), async () => {
              const name = await ui.prompt(
                t('whiteboard.libraries.renameTitle'),
                t('whiteboard.libraries.namePlaceholder'),
                catalog.name
              );
              if (name) await mutate((version) => api.libraries.rename(catalog.id, name, version));
            }, { sm: true }),
            ui.btn(t('whiteboard.libraries.export'), async () => {
              try {
                const result = await api.libraries.export(catalog.id);
                if (result) ui.toast(t('whiteboard.libraries.exported'));
              } catch (error) {
                ui.fail(error);
              }
            }, { sm: true }),
            ui.btn(t('whiteboard.libraries.remove'), async () => {
              if (
                await ui.confirm(
                  t(
                    'whiteboard.libraries.removeConfirm',
                    'Remove "{name}"? Items already on whiteboards stay in place.'
                  )
                    .replace('{name}', catalog.name),
                  t('whiteboard.libraries.remove')
                )
              )
                await mutate((version) => api.libraries.remove(catalog.id, version));
            }, { sm: true })
          );
          list.append(
            h(
              'div',
              { class: 'wb-lib-row' },
              h(
                'div',
                { class: 'wb-lib-info' },
                h('strong', null, catalog.name),
                h(
                  'span',
                  { class: 'm sm' },
                  t('whiteboard.libraries.itemCount', 'Items: {n}').replace(
                    '{n}',
                    String(catalog.itemCount == null ? (catalog.libraryItems || []).length : catalog.itemCount)
                  ),
                  ' · ',
                  catalog.enabled ? t('whiteboard.libraries.enabled') : t('whiteboard.libraries.disabled')
                )
              ),
              actions
            )
          );
        });
      };

      const openManager = async () => {
        await saveQueue;
        const body = h(
          'div',
          { class: 'wb-lib-manager' },
          h('p', null, t('whiteboard.libraries.help')),
          h('div', { class: 'wb-lib-toolbar' }, importButton()),
          h('div', { class: 'wb-lib-list' })
        );
        list = body.querySelector('.wb-lib-list');
        ui.modal({
          title: t('whiteboard.libraries.title'),
          width: 720,
          body,
          actions: [{ label: t('whiteboard.libraries.close'), kind: 'primary' }]
        });
        try {
          await refresh();
          render();
        } catch (error) {
          ui.fail(error);
        }
      };

      const importLibrary = async () => {
        try {
          await saveQueue;
          const imported = await api.libraries.import();
          if (!imported) return;
          state = imported;
          indexed = combine(state);
          suppress = true;
          try {
            await excal.updateLibrary({ libraryItems: indexed.libraryItems, merge: false, prompt: false });
            isReady = true;
            appliedVersion = state.version;
          } finally {
            suppress = false;
          }
          render();
        } catch (error) {
          ui.fail(error);
        }
      };

      const managerButton = (React) =>
        NH.whiteboardActionButton(React, 'whiteboardLibraries', 'wb-library-manager', openManager);

      const markReady = (instance) => {
        excal = instance;
        isReady = true;
        appliedVersion = state.version;
      };

      const importButton = () => ui.btn(t('whiteboard.libraries.import'), importLibrary, { kind: 'primary' });

      return { initialItems: indexed.libraryItems, managerButton, onLibraryChange, ready: markReady };
    }
  };
})();
