// Window-wide keys and events: Ctrl+K, Ctrl+N, pasted files, drag and drop of files, and the other window-wide events.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;

  // Pasted or dropped files. The desktop app adds them by path; the browser preview has no paths, so it saves the bytes.
  async function addDropped(list) {
    if (NH.isElectron) {
      const paths = filesFrom(list);

      if (paths.length) NH.dialogs.addDocuments({ paths });

      return;
    }

    for (const f of Array.from(list || [])) {
      try {
        await NH.resources.pasteFile(f, {});
      } catch (e) {
        ui.fail(e);
      }
    }

    NH.store.refreshMeta();
    NH.router.refresh();
  }
  function filesFrom(list) {
    return Array.from(list || [])
      .map((f) => api.pathForFile(f))
      .filter(Boolean);
  }

  // Read-only text people copy from; Ctrl/Cmd+A inside one selects just it (see wireGlobal).
  NH.SELECTABLE_CONTENT = '.md-prev:not(.md-visual), .fp-doc, .fp-slide, .fp-note, .fp pre, .ai-msg';

  function wireGlobal() {
    NH.tooltips.wireGlobal();
    document.addEventListener('keydown', (e) => {
      if (
        !e.defaultPrevented &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'k' &&
        !(e.target.closest && e.target.closest('.wb-board'))
      ) {
        e.preventDefault();
        NH.app.searchInput.focus();
        NH.app.searchInput.select();
      }
    });
    // Ctrl/Cmd+A selects inside a text field or editor only. In read-only content (Preview, a document preview) it
    // selects that content; anywhere else it does nothing, rather than selecting the whole window as a web page would.
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'a') return;

      const target = e.target instanceof Element ? e.target : document.activeElement;

      if (target && target.closest('input, textarea, select, [contenteditable="true"], .cm-editor, .wb-board, .tabulator'))
        return;

      e.preventDefault();
      const anchor = window.getSelection().anchorNode,
        from = anchor && (anchor.nodeType === 1 ? anchor : anchor.parentElement),
        content = from && from.closest(NH.SELECTABLE_CONTENT);

      if (content) window.getSelection().selectAllChildren(content);
    });
    // Ctrl/Cmd+N: a new note in the open list, or in General.
    document.addEventListener('keydown', (e) => {
      if (
        !e.defaultPrevented &&
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'n' &&
        !document.querySelector('.modal') &&
        !(e.target.closest && e.target.closest('.wb-board'))
      ) {
        e.preventDefault();
        NH.nodeMenu.quickNote();
      }
    });
    // A shortcut the window took from the app menu (see main.js): it goes to the editor that has focus, else it reloads.
    NH.on('editor:shortcut', (key) => {
      const el = document.activeElement;
      const history = key === 'undo' || key === 'redo';

      if (el && el.closest && el.closest('.md-visual, .md-src')) {
        const mac = /Mac/.test(navigator.platform);
        el.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: history ? 'z' : key,
            shiftKey: history ? key === 'redo' : true,
            ctrlKey: !mac,
            metaKey: mac,
            bubbles: true,
            cancelable: true
          })
        );
      } else if (history) {
        document.execCommand(key);
      } else location.reload();
    });
    NH.on('data:changed', () => {
      NH.store.refreshMeta();
      NH.router.refresh();
    });
    document.addEventListener('paste', (e) => {
      const t = e.target;

      if (
        t &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable || (t.closest && t.closest('.wb-board')))
      )
        return;

      const cd = e.clipboardData;

      // Pasted files are added as documents; pasted text outside a text box is left alone.
      if (cd && cd.files && cd.files.length) {
        e.preventDefault();
        addDropped(cd.files);
      }
    });
    let zone = null,
      depth = 0;
    const hasFiles = (e) =>
      e.dataTransfer &&
      Array.from(e.dataTransfer.types || []).includes('Files') &&
      !(e.target.closest && e.target.closest('.wb-board'));
    document.addEventListener('dragenter', (e) => {
      if (hasFiles(e)) {
        depth++;

        if (!zone) {
          zone = h('div', { class: 'dropzone' }, NH.tr('Drop to add documents'));
          document.body.append(zone);
        }
      }
    });
    document.addEventListener('dragleave', (e) => {
      if (hasFiles(e) && --depth <= 0 && zone) {
        zone.remove();
        zone = null;
        depth = 0;
      }
    });
    document.addEventListener('dragover', (e) => {
      if (hasFiles(e)) e.preventDefault();
    });
    document.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;

      e.preventDefault();

      if (zone) {
        zone.remove();
        zone = null;
      }

      depth = 0;
      addDropped(e.dataTransfer.files);
    });

    if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', NH.applyTheme);
  }
  NH.wireGlobal = wireGlobal;
})();
