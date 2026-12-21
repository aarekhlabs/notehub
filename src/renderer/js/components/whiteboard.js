// Whiteboard: Excalidraw embedded in a page. Local only: collaboration is off and nothing is sent anywhere.
// The library is loaded the first time a whiteboard opens. The drawing is saved to a file about a second after you stop drawing.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    api = NH.api,
    ui = NH.ui;
  NH.whiteboardActionButton = (React, action, className, onClick, attrs = {}) => {
    const label = ui.actText(action);
    return React.createElement('button', {
      type: 'button',
      className: 'btn sm icon wb-action ' + className,
      title: label,
      'aria-label': label,
      dangerouslySetInnerHTML: { __html: ui.actIcon(action) },
      onClick,
      ...attrs
    });
  };
  let loading = null;

  function load() {
    if (window.ExcalidrawLib) return Promise.resolve();

    if (!loading) {
      const add = (src) =>
        new Promise((res, rej) => {
          const s = document.createElement('script');
          s.src = src;
          s.onload = res;
          s.onerror = () => rej(new Error(NH.tr('Could not load {src}', { src: src })));
          document.head.append(s);
        });
      loading = add('build/excalidraw.js?v=0.18.1')
        .catch((e) => {
          loading = null;
          throw e;
        });
    }

    return loading;
  }
  NH.excalLoad = load;
  const theme = () => (document.documentElement.classList.contains('dark') ? 'dark' : 'light');

  NH.Whiteboard = function (item) {
    const box = h('div', { class: 'wb-board' }, h('div', { class: 'empty' }, NH.tr('Loading whiteboard\u2026')));
    let excal = null,
      root = null,
      baseline = null,
      timer = null,
      dirty = false,
      saving = null,
      sceneState = null,
      imageSession = null;

    async function save() {
      clearTimeout(timer);

      if (saving) {
        await saving;
        if (dirty) return save();
        return;
      }

      if (!excal || !dirty || !sceneState) return;

      const L = window.ExcalidrawLib;
      const expected = sceneState;
      const json = L.serializeAsJSON(
        excal.getSceneElementsIncludingDeleted(),
        excal.getAppState(),
        excal.getFiles(),
        'local'
      );
      dirty = false;

      saving = (async () => {
        let failed = false;
        try {
          sceneState = await api.whiteboards.writeState(item.id, json, expected);
        } catch (e) {
          dirty = true;
          failed = true;
          ui.fail(e);
        } finally {
          saving = null;
          if (dirty && !failed) {
            clearTimeout(timer);
            timer = setTimeout(save, 1000);
          }
        }
      })();
      await saving;
    }
    const onChange = (elements, appState, files) => {
      if (imageSession) imageSession.refreshUI();
      const sig = window.ExcalidrawLib.getSceneVersion(elements) + ':' + Object.keys(files || {}).length;

      if (baseline === null) {
        baseline = sig;
        return;
      }

      if (sig === baseline) return;

      baseline = sig;
      dirty = true;
      clearTimeout(timer);
      timer = setTimeout(save, 1000);
    };

    (async () => {
      try {
        const [state] = await Promise.all([api.whiteboards.readState(item.id), load()]);
        const librarySession = await NH.whiteboardLibraries.connect();
        imageSession = NH.whiteboardImages.connect({
          item,
          board: box,
          getExcal: () => excal,
          getSceneState: () => sceneState,
          setSceneState: (state) => {
            sceneState = state;
          },
          save
        });
        const mermaidSession = NH.whiteboardMermaid.connect({
          item,
          board: box,
          getExcal: () => excal,
          getSceneState: () => sceneState,
          setSceneState: (state) => {
            sceneState = state;
          },
          save
        });
        const L = window.ExcalidrawLib,
          R = L.React,
          scene = state.json ? JSON.parse(state.json) : {},
          st = scene.appState || {};
        sceneState = state;
        box.replaceChildren();
        root = L.ReactDOM.createRoot(box);
        const TopRightUI = () => {
          const [, refresh] = R.useState(0),
            [actionsCollapsed, setActionsCollapsed] = R.useState(false);
          imageSession.setRefreshUI(() => refresh((value) => value + 1));
          return R.createElement(
            R.Fragment,
            null,
            R.createElement(
              'div',
              {
                id: 'notehub-whiteboard-tools',
                className: 'Island wb-action-block' + (actionsCollapsed ? ' is-collapsed' : ''),
                'aria-label': NH.tr('Notehub whiteboard tools')
              },
              imageSession.button(R),
              mermaidSession.button(R),
              mermaidSession.aiButton(R),
              librarySession.managerButton(R)
            ),
            NH.whiteboardActionButton(
              R,
              actionsCollapsed ? 'expandWhiteboardTools' : 'collapseWhiteboardTools',
              'wb-action-toggle',
              () => setActionsCollapsed(!actionsCollapsed),
              { 'aria-expanded': String(!actionsCollapsed), 'aria-controls': 'notehub-whiteboard-tools' }
            ),
            imageSession.sourceButtons(R),
          );
        };
        root.render(
          R.createElement(
            'div',
            { style: { height: '100%' } },
            R.createElement(L.Excalidraw, {
              initialData: {
                elements: scene.elements || [],
                files: scene.files || {},
                libraryItems: librarySession.initialItems,
                appState: { viewBackgroundColor: st.viewBackgroundColor || '#ffffff', gridSize: st.gridSize || null },
                scrollToContent: true
              },
              theme: theme(),
              langCode: 'en',
              isCollaborating: false,
              onChange,
              onLibraryChange: librarySession.onLibraryChange,
              renderTopRightUI: () => R.createElement(TopRightUI),
              excalidrawAPI: (a) => {
                excal = a;
                librarySession.ready(a);
                mermaidSession.ready();
              },
              UIOptions: {
                canvasActions: {
                  toggleTheme: false,
                  saveToActiveFile: false,
                  loadScene: true,
                  saveAsImage: true,
                  clearCanvas: true,
                  changeViewBackgroundColor: true,
                  export: { saveFileToDisk: true }
                }
              }
            })
          )
        );
        // Follow the app's light and dark theme.
        new MutationObserver(() => {
          if (excal) excal.updateScene({ appState: { theme: theme() } });
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        // When the page is gone, save and let go of the editor.
        const poll = setInterval(() => {
          if (!box.isConnected) {
            clearInterval(poll);
            save().finally(() => {
              try {
                root.unmount();
              } catch (e) {
                /* already gone */
              }
            });
          }
        }, 3000);
      } catch (e) {
        box.replaceChildren(h('div', { class: 'empty' }, NH.tr('The whiteboard could not be opened: {message}', { message: e.message })));
      }
    })();

    box.flush = save;
    box.refresh = () => {
      if (excal && excal.refresh) excal.refresh();
    };
    return box;
  };
})();
