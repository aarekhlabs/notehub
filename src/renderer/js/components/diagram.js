// Diagrams in notes. A ```diagram block holds three lines (type, name, diagramFile). The drawing itself is an Excalidraw file stored next to the notes.
// The block shows a picture of the drawing. Clicking it opens Excalidraw in a dialog; the file is saved when the dialog closes.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    api = NH.api,
    ui = NH.ui;
  const cache = new Map();
  const dark = () => document.documentElement.classList.contains('dark');
  const EMPTY = JSON.stringify({
    type: 'excalidraw',
    version: 2,
    source: 'notehub',
    elements: [],
    appState: {},
    files: {}
  });

  const parse = (src) => {
    const o = {};
    String(src || '')
      .split(/\r?\n/)
      .forEach((l) => {
        const m = /^\s*([A-Za-z]+)\s*:\s*(.*?)\s*$/.exec(l);

        if (m) o[m[1].toLowerCase()] = m[2];
      });
    return {
      wb: Number(o.whiteboardid) || 0,
      file: o.diagramfile || '',
      name: o.name || o.whiteboard || '',
      size: ['fit', '100%', '50%', 'original'].includes(o.size) ? o.size : 'fit'
    };
  };
  const SIZES = [
    ['fit', NH.tr('Fit to width')],
    ['100%', '100%'],
    ['50%', '50%'],
    ['original', NH.tr('Original size')]
  ];
  const blockMd = (file, name) =>
    '\n```diagram\ntype: excalidraw\nname: ' + name + '\ndiagramFile: ' + file + '\n```\n';
  const base = (f) => f.replace(/^.*\//, '').replace(/\.excalidraw$/, '');
  const wbBlockMd = (id, name) => '\n```diagram\ntype: excalidraw\nname: ' + name + '\nwhiteboardId: ' + id + '\n```\n';
  const srcKey = (d) => (d.wb ? 'wb:' + d.wb : d.file);
  const readSrc = async (d) => {
    if (d.wb) {
      const state = await api.whiteboards.readState(d.wb);
      return { json: state.json, state };
    }
    return { json: await api.diagrams.read(d.file), state: null };
  };
  const writeSrc = (d, json, state) =>
    d.wb ? api.whiteboards.writeState(d.wb, json, state) : api.diagrams.write(d.file, json);
  const newBlock = (name) => {
    const file = 'diagrams/diagram-' + Date.now().toString(36) + '.excalidraw';
    return api.diagrams.write(file, EMPTY).then(() => blockMd(file, name || NH.tr('Diagram')));
  };

  async function draw(block) {
    const d = parse(block.dataset.diagram);

    if (d.wb) {
      try {
        const it = await api.items.get(d.wb);

        if (it && it.type === 'whiteboard') d.name = it.title;
        else d.name = '';

        if (!it || it.type !== 'whiteboard') d.gone = true;
      } catch (e) {
        d.gone = true;
      }
    }

    const sel = h(
      'select',
      {
        class: 'dg-size',
        title: NH.tr('Size'),
        'aria-label': NH.tr('Diagram size'),
        onclick: (e) => e.stopPropagation(),
        onchange: (e) => setSize(block, e.target.value)
      },
      SIZES.map(([v, l]) => h('option', { value: v, selected: v === d.size }, l))
    );
    const cap = h('div', { class: 'dg-cap' }, h('span', null, d.name || ''), sel);
    const show = (...n) => block.replaceChildren(cap, ...n);

    if (d.gone) {
      show(h('div', { class: 'mmd-err' }, NH.tr('Whiteboard not found. It may have been deleted.')));
      return;
    }

    if (!d.file && !d.wb) {
      show(h('div', { class: 'mmd-err' }, NH.tr('Diagram error: diagramFile is missing')));
      return;
    }

    const key = srcKey(d) + '\u0000' + (dark() ? 'd' : 'l');

    if (d.wb) cache.delete(key);

    try {
      if (!cache.has(key)) {
        const { json } = await readSrc(d),
          sc = json ? JSON.parse(json) : {},
          els = (sc.elements || []).filter((e) => !e.isDeleted);

        if (!els.length) cache.set(key, null);
        else {
          await NH.excalLoad();
          const svg = await window.ExcalidrawLib.exportToSvg({
            elements: els,
            files: sc.files || {},
            appState: { exportBackground: false, exportWithDarkMode: dark(), viewBackgroundColor: '#ffffff' }
          });
          const vb = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number);

          if (vb.length === 4 && vb[2] > 0) {
            svg.setAttribute('width', vb[2]);
            svg.setAttribute('height', vb[3]);
          }

          cache.set(key, svg.outerHTML);
        }
      }

      const html = cache.get(key);

      if (html === null) show(h('div', { class: 'm' }, NH.tr('Empty diagram. Click to draw.')));
      else {
        const box = h('div', {
          class: 'dg-img dg-' + (d.size === '100%' ? 'w100' : d.size === '50%' ? 'w50' : d.size)
        });
        box.innerHTML = html;
        show(box);
      }

      block.classList.add('rendered');
    } catch (e) {
      show(h('div', { class: 'mmd-err' }, NH.tr('Diagram error: {String}', { String: String(e.message || e).slice(0, 160) })));
    }
  }

  function edit(block) {
    const d = parse(block.dataset.diagram);

    if (!d.file && !d.wb) return;

    const box = h(
      'div',
      { class: 'wb-board', style: { height: 'min(72vh, 680px)' } },
      h('div', { class: 'empty' }, NH.tr('Loading\u2026'))
    );
    let excal = null,
      root = null,
      base = null,
      sourceState = null,
      librarySession = null;
    const theme = () => (dark() ? 'dark' : 'light');
    (async () => {
      try {
        const [stored] = await Promise.all([readSrc(d), NH.excalLoad()]);
        librarySession = await NH.whiteboardLibraries.connect();
        const L = window.ExcalidrawLib,
          R = window.React,
          sc = stored.json ? JSON.parse(stored.json) : {},
          st = sc.appState || {};
        sourceState = stored.state;
        box.replaceChildren();
        root = window.ReactDOM.createRoot(box);
        root.render(
          R.createElement(
            'div',
            { style: { height: '100%' } },
            R.createElement(L.Excalidraw, {
              initialData: {
                elements: sc.elements || [],
                files: sc.files || {},
                libraryItems: librarySession.initialItems,
                appState: { viewBackgroundColor: st.viewBackgroundColor || '#ffffff' },
                scrollToContent: true
              },
              theme: theme(),
              langCode: 'en',
              isCollaborating: false,
              onLibraryChange: librarySession.onLibraryChange,
              renderTopRightUI: () => librarySession.managerButton(R),
              onChange: (els, _a, files) => {
                const s = L.getSceneVersion(els) + ':' + Object.keys(files || {}).length;

                if (base === null) base = s;
              },
              excalidrawAPI: (a) => {
                excal = a;
                librarySession.ready(a);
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
      } catch (e) {
        box.replaceChildren(h('div', { class: 'empty' }, NH.tr('The diagram could not be opened: {message}', { message: e.message })));
      }
    })();
    ui.modal({
      title: d.name || NH.tr('Diagram'),
      width: 1100,
      body: box,
      actions: [{ label: NH.tr('Done'), kind: 'primary' }],
      onClose: async () => {
        try {
          if (excal) {
            const L = window.ExcalidrawLib;
            await writeSrc(
              d,
              L.serializeAsJSON(
                excal.getSceneElementsIncludingDeleted(),
                excal.getAppState(),
                excal.getFiles(),
                'local'
              ),
              sourceState
            );
            cache.delete(srcKey(d) + '\u0000d');
            cache.delete(srcKey(d) + '\u0000l');
          }
        } catch (e) {
          ui.fail(e);
        }

        try {
          root && root.unmount();
        } catch (e) {
          /* already gone */
        }

        document.querySelectorAll('.diagram-block').forEach((b) => {
          if (srcKey(parse(b.dataset.diagram)) === srcKey(d)) draw(b);
        });
      }
    });
  }

  // Writes the chosen size into the block's text, so the note keeps it.
  function setSize(block, size) {
    const src =
      block.dataset.diagram.replace(/^\s*size\s*:.*\n?/im, '').replace(/\n*$/, '\n') +
      (size === 'fit' ? '' : 'size: ' + size + '\n');
    block.dataset.diagram = src;
    draw(block);
    block.dispatchEvent(new Event('input', { bubbles: true }));
  }

  NH.diagram = {
    newBlock,
    // Choices for the /diagram menu: a new drawing, or one already in the diagrams folder.
    async options(q) {
      const has = (s) => !q || s.toLowerCase().includes(q.toLowerCase()),
        out = [];

      if (has('new diagram drawing'))
        out.push({ label: NH.tr('New diagram'), sub: NH.tr('Blank drawing'), badge: 'note', md: () => newBlock() });

      (await api.diagrams.list())
        .filter((x) => has(base(x.file)))
        .slice(0, 12)
        .forEach((x) =>
          out.push({ label: base(x.file), sub: NH.tr('Embed existing'), badge: 'note', md: blockMd(x.file, base(x.file)) })
        );

      if (NH.store.state.settings.whiteboardsEnabled !== false)
        (await api.items.list({ type: 'whiteboard' }))
          .filter((w) => has(w.title))
          .slice(0, 12)
          .forEach((w) =>
            out.push({ label: w.title, sub: NH.tr('Embed whiteboard'), badge: 'whiteboard', md: wbBlockMd(w.id, w.title) })
          );

      return out;
    },
    mount(root) {
      root.querySelectorAll('.diagram-block').forEach((b) => {
        if (!b.dataset.dgBound) {
          b.dataset.dgBound = '1';
          b.setAttribute('tabindex', '0');
          b.setAttribute('role', 'button');
          b.setAttribute('title', 'Click to edit this diagram');
          b.addEventListener('click', () => edit(b));
          b.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') edit(b);
          });
        }

        draw(b);
      });
    }
  };
})();
