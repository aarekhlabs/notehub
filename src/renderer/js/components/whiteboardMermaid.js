// Imports local Mermaid source into a whiteboard as one previewed, undoable operation.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    api = NH.api,
    ui = NH.ui,
    t = NH.t;
  const MAX_SOURCE_LENGTH = 50000,
    MAX_ELEMENTS = 2000,
    MAX_IMAGE_BYTES = 10 * 1024 * 1024;
  let loading = null,
    pendingImport = null;

  function loadConverter() {
    if (window.NHMermaidToExcalidraw) return Promise.resolve(window.NHMermaidToExcalidraw);
    if (!loading) {
      loading = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'build/mermaid-to-excalidraw.js?v=1';
        script.onload = () => {
          if (window.NHMermaidToExcalidraw) resolve(window.NHMermaidToExcalidraw);
          else reject(new Error(t('whiteboard.mermaid.loadMissing')));
        };
        script.onerror = () => reject(new Error(t('whiteboard.mermaid.loadError')));
        document.head.append(script);
      }).catch((error) => {
        loading = null;
        throw error;
      });
    }
    return loading;
  }

  function filesFrom(parsed) {
    const files = Array.isArray(parsed.files)
      ? Object.fromEntries(parsed.files.map((file) => [file.id, file]))
      : parsed.files || {};
    if (!files || typeof files !== 'object' || Array.isArray(files))
      throw new Error(t('whiteboard.mermaid.invalidData'));
    return files;
  }

  function svgSource(dataURL) {
    const match = /^data:image\/svg\+xml(?:;charset=[^;,]+)?(;base64)?,(.*)$/is.exec(dataURL);
    if (!match) return null;
    const bytes = match[1] ? atob(match[2]) : null,
      source = match[1]
        ? new TextDecoder().decode(Uint8Array.from(bytes, (character) => character.charCodeAt(0)))
        : decodeURIComponent(match[2]);
    if (
      source.length > MAX_IMAGE_BYTES ||
      /<script\b|<foreignObject\b|\b(?:href|src)\s*=\s*["']\s*(?:https?:|\/\/|file:)|url\(\s*["']?\s*(?:https?:|\/\/|file:)|@import\b/i.test(
        source
      )
    )
      throw new Error(t('whiteboard.mermaid.externalImage'));
    return source;
  }

  async function rasterizeSvg(dataURL) {
    const source = svgSource(dataURL);
    if (source === null) return dataURL;
    const image = new Image();
    image.src = dataURL;
    try {
      await image.decode();
    } catch (error) {
      throw new Error(t('whiteboard.mermaid.decodeImage'));
    }
    const width = image.naturalWidth,
      height = image.naturalHeight;
    if (!width || !height || width > 12000 || height > 12000 || width * height > 40000000)
      throw new Error(t('whiteboard.mermaid.imageLimit'));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas.toDataURL('image/png');
  }

  async function normalizeFiles(parsed) {
    const files = filesFrom(parsed),
      normalized = {},
      imageResource = NH.imageResource;
    let totalBytes = 0;
    for (const [fileId, input] of Object.entries(files)) {
      if (!input || typeof input.dataURL !== 'string')
        throw new Error(t('whiteboard.mermaid.invalidImage'));
      const dataURL = await rasterizeSvg(input.dataURL),
        info = imageResource.inspectDataURL(dataURL);
      totalBytes += info.size;
      if (totalBytes > MAX_IMAGE_BYTES)
        throw new Error(t('whiteboard.mermaid.imageSize'));
      normalized[fileId] = {
        ...input,
        id: String(input.id || fileId),
        dataURL,
        mimeType: info.mimeType
      };
    }
    return normalized;
  }

  function bounds(elements) {
    if (!elements.length) throw new Error(t('whiteboard.mermaid.noElements'));
    const points = elements.map((element) => {
      const x = Number(element.x),
        y = Number(element.y),
        width = Number(element.width) || 0,
        height = Number(element.height) || 0;
      if (![x, y, width, height].every(Number.isFinite))
        throw new Error(t('whiteboard.mermaid.invalidPositions'));
      return [Math.min(x, x + width), Math.min(y, y + height), Math.max(x, x + width), Math.max(y, y + height)];
    });
    return [
      Math.min(...points.map((point) => point[0])),
      Math.min(...points.map((point) => point[1])),
      Math.max(...points.map((point) => point[2])),
      Math.max(...points.map((point) => point[3]))
    ];
  }

  function center(elements, state, board) {
    const [left, top, right, bottom] = bounds(elements),
      appState = state || {},
      zoom = Math.max(0.1, Math.min(10, Number(appState.zoom && appState.zoom.value) || 1)),
      offsetX = board.getBoundingClientRect().width / (2 * zoom) - (Number(appState.scrollX) || 0) - (left + right) / 2,
      offsetY =
        board.getBoundingClientRect().height / (2 * zoom) - (Number(appState.scrollY) || 0) - (top + bottom) / 2;
    return elements.map((element) => ({ ...element, x: element.x + offsetX, y: element.y + offsetY }));
  }

  function svgSize(svg) {
    const viewBox = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number);
    if (viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0) {
      svg.setAttribute('width', viewBox[2]);
      svg.setAttribute('height', viewBox[3]);
    }
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', t('whiteboard.mermaid.previewLabel'));
  }

  async function prepareDefinition(definition) {
    if (!definition) throw new Error(t('whiteboard.mermaid.sourceRequired'));
    if (definition.length > MAX_SOURCE_LENGTH) throw new Error(t('whiteboard.mermaid.sourceLimit'));
    const converter = await loadConverter();
    await NH.excalLoad();
    const L = window.ExcalidrawLib,
      parsed = await converter.parseMermaidToExcalidraw(definition, {
        maxEdges: 500,
        maxTextSize: MAX_SOURCE_LENGTH
      });
    if (!parsed || !Array.isArray(parsed.elements)) throw new Error(t('whiteboard.mermaid.invalidElements'));
    let elements = L.convertToExcalidrawElements(parsed.elements);
    if (!Array.isArray(elements) || !elements.length) throw new Error(t('whiteboard.mermaid.noElements'));
    const files = await normalizeFiles(parsed),
      fallbackImages = elements.filter((element) => element.type === 'image');
    if (fallbackImages.length) {
      fallbackImages.forEach((element) => {
        element.customData = { ...(element.customData || {}), notehubMermaidFallback: true };
      });
      const [left, top] = bounds(fallbackImages),
        label = L.convertToExcalidrawElements([
          {
            type: 'text',
            x: left,
            y: top - 32,
            text: t('whiteboard.mermaid.fallbackLabel'),
            fontSize: 18
          }
        ]);
      elements = [...elements, ...label];
    }
    if (elements.length > MAX_ELEMENTS) throw new Error(t('whiteboard.mermaid.elementLimit'));
    const svg = await L.exportToSvg({
      elements,
      files,
      appState: {
        exportBackground: false,
        exportWithDarkMode: document.documentElement.classList.contains('dark'),
        viewBackgroundColor: '#ffffff'
      }
    });
    svgSize(svg);
    return { definition, elements, files, svg, fallback: fallbackImages.length > 0 };
  }

  function extractDefinition(text) {
    if (typeof text !== 'string' || !text.trim()) throw new Error(t('whiteboard.mermaid.ai.noSource'));
    const fenced = text.match(/```(?:mermaid)?[^\r\n]*\r?\n([\s\S]*?)```/i);
    return (fenced ? fenced[1] : text.replace(/^```mermaid\s*/i, '').replace(/```\s*$/, '')).trim();
  }

  NH.whiteboardMermaid = {
    connect({ item, board, getExcal, getSceneState, setSceneState, save }) {
      const openImport = ({
        definition,
        prepared,
        destination = { mode: 'current' },
        expectedWorkspace
      } = {}) => {
        const source = h('textarea', {
            class: 'source-diagram-input',
            spellcheck: false,
            maxLength: MAX_SOURCE_LENGTH,
            'aria-label': t('whiteboard.mermaid.source')
          }),
          preview = h('div', { class: 'source-diagram-preview wb-mermaid-preview' }),
          status = h('div', { class: 'm sm wb-mermaid-status', role: 'status' });
        source.value = definition || 'flowchart LR\n  A[Start] --> B{Ready?}\n  B -->|Yes| C[Done]';
        let current = null,
          insertButton = null,
          sequence = 0,
          busy = false,
          closed = false;

        const modal = ui.modal({
          title: t('whiteboard.mermaid.title'),
          width: 960,
          body: h(
            'div',
            { class: 'source-diagram-dialog wb-mermaid-dialog' },
            h('p', { class: 'm sm' }, t('whiteboard.mermaid.help')),
            h('div', { class: 'source-diagram-panes' }, source, preview),
            status
          ),
          onClose: () => {
            closed = true;
            sequence++;
          },
          actions: [
            { label: t('act.cancel', 'Cancel') },
            {
              label: t('whiteboard.mermaid.preview'),
              onClick: async () => {
                if (busy) return false;
                const request = ++sequence,
                  definition = source.value.trim();
                busy = true;
                current = null;
                source.disabled = true;
                insertButton.disabled = true;
                preview.replaceChildren();
                status.textContent = '';
                try {
                  const result = await prepareDefinition(definition);
                  if (closed || request !== sequence) return false;
                  showPrepared(result);
                } catch (error) {
                  if (!closed && request === sequence) {
                    status.textContent = String(error.message || error).slice(0, 240);
                    ui.fail(error);
                  }
                } finally {
                  busy = false;
                  if (!closed) source.disabled = false;
                }
                return false;
              }
            },
            {
              label: destination.mode === 'new'
                ? t('whiteboard.mermaid.openNew')
                : t('whiteboard.mermaid.insert'),
              kind: 'primary',
              onClick: async () => {
                if (busy) return false;
                if (!current || current.definition !== source.value.trim()) {
                  status.textContent = t('whiteboard.mermaid.previewFirst');
                  insertButton.disabled = true;
                  return false;
                }
                busy = true;
                source.disabled = true;
                insertButton.disabled = true;
                const preparedResult = current;
                try {
                  const beforeSave = getSceneState();
                  if (
                    expectedWorkspace &&
                    (!board.isConnected || !beforeSave || beforeSave.workspace !== expectedWorkspace)
                  )
                    throw new Error(t('whiteboard.mermaid.ai.stale'));
                  await save();
                  if (destination.mode === 'new') {
                    if (expectedWorkspace && (!board.isConnected || getSceneState()?.workspace !== expectedWorkspace))
                      throw new Error(t('whiteboard.mermaid.ai.stale'));
                    const created = await api.items.create({
                      type: 'whiteboard',
                      title: destination.title || t('whiteboard.mermaid.newTitle')
                    });
                    await NH.store.refreshMeta();
                    pendingImport = {
                      itemId: String(created.id),
                      definition: preparedResult.definition,
                      prepared: preparedResult,
                      expires: Date.now() + 60000
                    };
                    NH.openItem(created.id);
                    return true;
                  }
                  const excal = getExcal(),
                    currentState = getSceneState();
                  if (!excal || !currentState) throw new Error(t('whiteboard.mermaid.reopen'));
                  const elements = center(preparedResult.elements, excal.getAppState(), board),
                    saved = await api.whiteboards.applyOperation(
                      item.id,
                      { type: 'add', elements, files: preparedResult.files, source: { kind: 'mermaid' } },
                      currentState
                    );
                  setSceneState({ workspace: saved.workspace, version: saved.version });
                  const files = Object.values(preparedResult.files);
                  if (files.length) excal.addFiles(files);
                  excal.updateScene({
                    elements: [...excal.getSceneElementsIncludingDeleted(), ...elements],
                    captureUpdate: window.ExcalidrawLib.CaptureUpdateAction.IMMEDIATELY
                  });
                  return true;
                } catch (error) {
                  status.textContent = String(error.message || error).slice(0, 240);
                  ui.fail(error);
                  return false;
                } finally {
                  busy = false;
                  if (!closed) {
                    source.disabled = false;
                    insertButton.disabled = !current;
                  }
                }
              }
            }
          ]
        });
        const actions = modal.box.querySelector('.modal-actions');
        insertButton = actions && actions.lastElementChild;
        if (insertButton) insertButton.disabled = true;
        source.addEventListener('input', () => {
          sequence++;
          current = null;
          if (insertButton) insertButton.disabled = true;
          preview.replaceChildren();
          status.textContent = '';
        });
        if (prepared) showPrepared(prepared);
        source.focus();

        function showPrepared(result) {
          current = result;
          preview.replaceChildren(result.svg);
          status.textContent = result.fallback
            ? t('whiteboard.mermaid.fallbackNotice')
            : t('whiteboard.mermaid.ready').replace('{n}', String(result.elements.length));
          insertButton.disabled = false;
        }
      };

      const openAi = () => {
        const prompt = h('textarea', {
            class: 'source-diagram-input',
            maxLength: 4000,
            'aria-label': t('whiteboard.mermaid.ai.prompt')
          }),
          target = ui.select(
            [
              { value: 'current', label: t('whiteboard.mermaid.ai.current') },
              { value: 'new', label: t('whiteboard.mermaid.ai.new') }
            ],
            'current',
            () => {
              titleLabel.hidden = target.value !== 'new';
              status.textContent = '';
            }
          ),
          title = h('input', {
            type: 'text',
            maxlength: 200,
            value: t('whiteboard.mermaid.newTitle'),
            'aria-label': t('whiteboard.mermaid.ai.newTitle')
          }),
          titleLabel = h('label', { class: 'wb-mermaid-ai-title' }, t('whiteboard.mermaid.ai.newTitle'), title),
          status = h('div', { class: 'm sm wb-mermaid-ai-status', role: 'status', 'aria-live': 'polite' });
        target.setAttribute('aria-label', t('whiteboard.mermaid.ai.target'));
        titleLabel.hidden = true;
        let busy = false,
          closed = false,
          request = 0,
          requestId = null;
        const modal = ui.modal({
          title: t('whiteboard.mermaid.ai.title'),
          width: 560,
          body: h(
            'div',
            { class: 'source-diagram-dialog wb-mermaid-ai-dialog' },
            h('p', { class: 'm sm' }, t('whiteboard.mermaid.ai.help')),
            h('label', { class: 'wb-mermaid-ai-prompt' }, t('whiteboard.mermaid.ai.prompt'), prompt),
            h('label', { class: 'wb-mermaid-ai-target' }, t('whiteboard.mermaid.ai.target'), target),
            titleLabel,
            status
          ),
          onClose: () => {
            closed = true;
            request++;
            if (requestId) api.ai.refineStop(requestId).catch(() => {});
          },
          actions: [
            { label: t('act.cancel', 'Cancel') },
            {
              label: t('whiteboard.mermaid.ai.generate'),
              kind: 'primary',
              onClick: async () => {
                if (busy) return false;
                const description = prompt.value.trim(),
                  destination = {
                    mode: target.value === 'new' ? 'new' : 'current',
                    title: title.value.trim()
                  };
                const startingState = getSceneState();
                if (!startingState || !board.isConnected) {
                  status.textContent = t('whiteboard.mermaid.ai.stale');
                  return false;
                }
                if (!description) {
                  status.textContent = t('whiteboard.mermaid.ai.promptRequired');
                  return false;
                }
                if (description.length > 4000) {
                  status.textContent = t('whiteboard.mermaid.ai.promptLimit');
                  return false;
                }
                if (destination.mode === 'new' && !destination.title) {
                  status.textContent = t('whiteboard.mermaid.ai.titleRequired');
                  return false;
                }
                busy = true;
                const generation = ++request,
                  actions = modal.box.querySelector('.modal-actions'),
                  generateButton = actions && actions.lastElementChild;
                prompt.disabled = true;
                target.disabled = true;
                title.disabled = true;
                if (generateButton) generateButton.disabled = true;
                status.textContent = t('whiteboard.mermaid.ai.checking');
                try {
                  const provider = await api.ai.status();
                  if (closed || generation !== request) return false;
                  if (provider?.unavailable) throw new Error(t('whiteboard.mermaid.ai.unavailable'));
                  if (!provider?.active) throw new Error(t('whiteboard.mermaid.ai.noProvider'));
                  let correction = '';
                  for (let attempt = 0; attempt < 2; attempt++) {
                    const id = 'mermaid-ai-' + requestIdValue();
                    requestId = id;
                    status.textContent = t('whiteboard.mermaid.ai.generating');
                    let response;
                    try {
                      response = await api.ai.refine({
                        id,
                        text: description,
                        action: 'custom',
                        timeoutMs: 5 * 60 * 1000,
                        instruction:
                          'Create a Mermaid diagram that represents the user description. Return only Mermaid source, without a Markdown fence or explanation. Preserve named entities and relationships, do not invent facts, and use Mermaid syntax supported by the local Excalidraw converter. ' +
                          correction
                      });
                    } finally {
                      if (requestId === id) requestId = null;
                    }
                    if (closed || generation !== request) return false;
                    const generated = extractDefinition(response && response.text);
                    status.textContent = t('whiteboard.mermaid.ai.converting');
                    let result;
                    try {
                      result = await prepareDefinition(generated);
                    } catch (error) {
                      if (attempt === 1) throw error;
                      correction = t('whiteboard.mermaid.ai.retryInstruction').replace(
                        '{error}',
                        String(error.message || error).slice(0, 500)
                      );
                      status.textContent = t('whiteboard.mermaid.ai.retry');
                      continue;
                    }
                    if (closed || generation !== request) return false;
                    if (!board.isConnected || getSceneState()?.workspace !== startingState.workspace)
                      throw new Error(t('whiteboard.mermaid.ai.stale'));
                    openImport({
                      definition: generated,
                      prepared: result,
                      destination,
                      expectedWorkspace: startingState.workspace
                    });
                    return true;
                  }
                } catch (error) {
                  if (!closed && generation === request) {
                    status.textContent = String(error.message || error).slice(0, 240);
                    ui.fail(error);
                  }
                } finally {
                  busy = false;
                  if (!closed) {
                    prompt.disabled = false;
                    target.disabled = false;
                    title.disabled = false;
                    const actions = modal.box.querySelector('.modal-actions');
                    if (actions && actions.lastElementChild) actions.lastElementChild.disabled = false;
                  }
                }
                return false;
              }
            }
          ]
        });
        prompt.focus();
      };

      const ready = () => {
        if (!pendingImport) return;
        if (pendingImport.expires < Date.now()) {
          pendingImport = null;
          return;
        }
        if (pendingImport.itemId !== String(item.id)) return;
        const pending = pendingImport;
        pendingImport = null;
        setTimeout(() => openImport(pending), 0);
      };
      const button = (React) =>
        NH.whiteboardActionButton(React, 'whiteboardMermaid', 'wb-mermaid-import', () => openImport());
      const aiButton = (React) =>
        NH.whiteboardActionButton(React, 'whiteboardAi', 'wb-mermaid-ai ai-entry', (e) => {
          const anchor = e.currentTarget;
          NH.aiReady(anchor).then((ready) => ready && openAi());
        });
      return { button, aiButton, ready };
    }
  };

  function requestIdValue() {
    return window.crypto && typeof window.crypto.randomUUID === 'function'
      ? window.crypto.randomUUID()
      : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  }
})();
