// Adds local image snapshots to whiteboards and manages their explicit sources.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    api = NH.api,
    ui = NH.ui,
    t = NH.t;

  const id = () =>
    window.crypto && typeof window.crypto.randomUUID === 'function'
      ? window.crypto.randomUUID()
      : 'img-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  const nonce = () => Math.floor(Math.random() * 0x7fffffff);
  const sourceOf = (element) => element && element.customData && element.customData.notehubSource;

  async function decodeImage(data) {
    if (!window.Image) return null;
    const image = new window.Image();
    image.src = data.dataURL;
    try {
      await image.decode();
    } catch (error) {
      throw new Error(NH.tr('The image could not be decoded. Choose a valid PNG, JPEG or WebP file.'));
    }
    const sameSize = image.naturalWidth === data.width && image.naturalHeight === data.height;
    const orientedSize = image.naturalWidth === data.height && image.naturalHeight === data.width;
    if (!sameSize && !orientedSize)
      throw new Error(NH.tr('The image dimensions do not match its file data.'));
    return { width: image.naturalWidth, height: image.naturalHeight };
  }

  function imageElement(data, state, board, elementId, fileId) {
    const appState = state || {},
      zoom = Math.max(0.1, Math.min(10, Number(appState.zoom && appState.zoom.value) || 1)),
      bounds = board.getBoundingClientRect(),
      scale = Math.min(1, 700 / data.width, 500 / data.height),
      width = Math.max(1, data.width * scale),
      height = Math.max(1, data.height * scale);
    return {
      id: elementId,
      type: 'image',
      x: bounds.width / (2 * zoom) - (Number(appState.scrollX) || 0) - width / 2,
      y: bounds.height / (2 * zoom) - (Number(appState.scrollY) || 0) - height / 2,
      width,
      height,
      angle: 0,
      strokeColor: 'transparent',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 1,
      strokeStyle: 'solid',
      roughness: 1,
      opacity: 100,
      groupIds: [],
      frameId: null,
      roundness: null,
      seed: nonce(),
      version: 1,
      versionNonce: nonce(),
      isDeleted: false,
      boundElements: null,
      updated: Date.now(),
      link: null,
      locked: false,
      fileId,
      status: 'saved',
      scale: [1, 1]
    };
  }

  NH.whiteboardImages = {
    connect({ item, board, getExcal, getSceneState, setSceneState, save }) {
      let busy = false,
        refreshUI = () => {};

      const selectedImage = () => {
        const excal = getExcal();
        if (!excal) return null;
        const selected = Object.keys(excal.getAppState().selectedElementIds || {}).filter(
          (elementId) => excal.getAppState().selectedElementIds[elementId]
        );
        if (selected.length !== 1) return null;
        const element = excal.getSceneElements().find((entry) => entry.id === selected[0]);
        const source = sourceOf(element);
        return element && element.type === 'image' && source && source.kind === 'image' ? { element, source } : null;
      };

      const persist = async (data, target) => {
        if (busy) throw new Error(NH.tr('Wait for the current image operation to finish.'));
        busy = true;
        try {
          const decodedSize = await decodeImage(data);
          if (decodedSize) data = { ...data, ...decodedSize };
          await save();
          const excal = getExcal(),
            currentState = getSceneState();
          if (!excal || !currentState) throw new Error(NH.tr('Reopen this whiteboard before adding an image.'));
          const fileId = id(),
            file = { id: fileId, dataURL: data.dataURL, mimeType: data.mimeType, created: Date.now() };
          let operation, element;
          if (target) {
            const current = excal.getSceneElementsIncludingDeleted().find((entry) => entry.id === target.element.id);
            if (!current || current.isDeleted) throw new Error(NH.tr('The selected image no longer exists.'));
            element = {
              ...current,
              fileId,
              status: 'saved',
              version: Math.max(0, Number(current.version) || 0) + 1,
              versionNonce: nonce(),
              updated: Date.now(),
              customData: { ...(current.customData || {}), notehubSource: data.source }
            };
            operation = {
              type: 'replaceImage',
              id: element.id,
              fileId,
              file,
              source: data.source
            };
          } else {
            const elementId = id();
            element = imageElement(data, excal.getAppState(), board, elementId, fileId);
            element.customData = { notehubSource: data.source };
            operation = {
              type: 'add',
              elements: [element],
              files: { [fileId]: file },
              source: data.source
            };
          }
          const saved = await api.whiteboards.applyOperation(item.id, operation, currentState);
          setSceneState({ workspace: saved.workspace, version: saved.version });
          excal.addFiles([file]);
          const elements = excal.getSceneElementsIncludingDeleted();
          const nextElements = target
            ? elements.map((entry) => (entry.id === element.id ? element : entry))
            : [...elements, element];
          excal.updateScene({
            elements: nextElements,
            appState: target ? undefined : { selectedElementIds: { [element.id]: true } },
            captureUpdate: window.ExcalidrawLib.CaptureUpdateAction.IMMEDIATELY
          });
        } finally {
          busy = false;
        }
      };

      const chooseDocument = async (target, documentId) => {
        if (!documentId) return;
        try {
          const result = await vaultApproval(
            await api.whiteboards.readImageDocument(Number(documentId)),
            documentId
          );
          if (result) await persist(result, target);
        } catch (error) {
          ui.fail(error);
        }
      };

      const chooseSaved = async (target) => {
        const PAGE_SIZE = 60;
        let images = [], visibleLimit = PAGE_SIZE;
        const search = h('input', {
            type: 'search',
            class: 'wb-image-search-input',
            placeholder: t('whiteboard.image.searchPlaceholder'),
            'aria-label': t('whiteboard.image.search')
          }),
          count = h('div', { class: 'm sm wb-image-count', role: 'status' }, t('whiteboard.image.loading')),
          grid = h('div', { class: 'wb-image-grid' }),
          more = ui.btn(t('whiteboard.image.more'), () => {
            visibleLimit += PAGE_SIZE;
            render();
          }, { sm: true }),
          body = h('div', { class: 'wb-image-dialog' }, search, count, grid, more);
        const modal = ui.modal({
          title: t('whiteboard.image.searchTitle'),
          body,
          width: 760,
          actions: [{ label: t('act.cancel', 'Cancel') }]
        });
        const render = () => {
          const query = search.value.trim().toLocaleLowerCase(),
            filtered = images.filter((image) => {
              const filename = image.document && image.document.file_name;
              return [image.title, filename, image.folder].some((value) =>
                String(value || '').toLocaleLowerCase().includes(query)
              );
            });
          grid.replaceChildren();
          count.textContent = t('whiteboard.image.count')
            .replace('{shown}', String(Math.min(visibleLimit, filtered.length)))
            .replace('{total}', String(filtered.length));
          if (!filtered.length) grid.append(ui.empty(t('whiteboard.image.empty')));
          filtered.slice(0, visibleLimit).forEach((image) => {
            const filename = image.document && image.document.file_name;
            grid.append(
              h(
                'button',
                {
                  type: 'button',
                  class: 'wb-image-result',
                  title: image.title,
                  onclick: () => {
                    modal.close();
                    return chooseDocument(target, image.id);
                  }
                },
                h('img', { src: 'nh://res/' + image.id, alt: '', loading: 'lazy' }),
                h('span', { class: 'wb-image-result-title' }, image.title),
                filename ? h('span', { class: 'm sm wb-image-result-file' }, filename) : null
              )
            );
          });
          more.hidden = filtered.length <= visibleLimit;
        };
        search.addEventListener('input', () => {
          visibleLimit = PAGE_SIZE;
          render();
        });
        try {
          const result = await api.items.list({ resource: 'image', limit: 5000 });
          images = Array.isArray(result) ? result : [];
          render();
          search.focus();
        } catch (error) {
          count.textContent = t('whiteboard.image.loadError');
          ui.fail(error);
        }
      };

      const vaultApproval = async (result, documentId) => {
        if (!result || !result.needsVaultConfirmation) return result;
        const approved = await ui.confirm(
          t(
            'whiteboard.image.vaultConfirm',
            'This vault image will be copied unencrypted into the whiteboard file. Continue?'
          ),
          t('whiteboard.image.insert')
        );
        return approved ? api.whiteboards.readImageDocument(Number(documentId), true) : null;
      };

      const openSource = async (target) => {
        try {
          await api.whiteboards.openImageSource(target.source);
        } catch (error) {
          ui.fail(error);
        }
      };

      const refresh = async (target) => {
        try {
          const result = await vaultApproval(
            await api.whiteboards.refreshImage(target.source),
            target.source.id
          );
          if (result) await persist(result, target);
        } catch (error) {
          ui.fail(error);
        }
      };

      const button = (React) =>
        NH.whiteboardActionButton(React, 'whiteboardImages', 'wb-image-search', () => chooseSaved(null));

      const sourceButtons = (React) => {
        const target = selectedImage();
        if (!target) return null;
        return React.createElement(
          React.Fragment,
          null,
          NH.whiteboardActionButton(React, 'whiteboardImageOpenSource', 'wb-image-open-source', () => openSource(target)),
          NH.whiteboardActionButton(React, 'whiteboardImageRefresh', 'wb-image-refresh', () => refresh(target))
        );
      };

      return {
        button,
        sourceButtons,
        refreshUI: () => refreshUI(),
        setRefreshUI: (refresh) => {
          refreshUI = refresh;
        }
      };
    }
  };
})();
