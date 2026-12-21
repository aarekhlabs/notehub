// Markdown note editor. The Markdown tab is always editable; Preview is rendered HTML.
// A Tabs / Split toggle switches layout. [[ opens an item-title autocomplete.
// Paste: an image or file becomes a resource (onFile), a web URL becomes a link resource (onUrl).
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    MD = NH.markdown,
    TF = NH.textFormat,
    CM = window.NHCodeMirror;
  const label = (s) => String(s).replace(/[\[\]]/g, '\\$&');
  const renderOpts = () => {
    const s = NH.store.state.settings;
    return {
      allowRemoteImages: !!s.allowRemoteImages,
      imageTypes: s.imageTypes,
      resourceSrc: NH.isElectron,
      people: (NH.store.state.people || []).map((p) => p.name)
    };
  };

  // Toolbar buttons show icons (with the name as a tooltip) instead of text.
  const ICON = NH.iconSets.editor;
  const TIP = {
    B: NH.tr('Bold'),
    I: NH.tr('Italic'),
    S: NH.tr('Strikethrough'),
    H: NH.tr('Heading'),
    H1: NH.tr('Heading 1'),
    H2: NH.tr('Heading 2'),
    H3: NH.tr('Heading 3'),
    Text: NH.tr('Normal text'),
    '\u2022 List': NH.tr('Bulleted list'),
    '1. List': 'Numbered list',
    '\u2610 Task': NH.tr('Task list'),
    Quote: NH.tr('Quote'),
    Link: NH.tr('Link'),
    Undo: NH.tr('Undo'),
    Redo: NH.tr('Redo'),
    '</>': NH.tr('Code'),
    '[[ ]]': NH.tr('Link to an item'),
    Diagram: NH.tr('Diagram'),
    'Image\u2026': NH.tr('Image')
  };
  Object.assign(TIP, {
    '</>': NH.tr('Inline code'),
    'Code block': NH.tr('Code block'),
    Table: NH.tr('Table'),
    Divider: NH.tr('Divider line'),
    'Row below': NH.tr('Add a row below'),
    'Col right': NH.tr('Add a column on the right'),
    'Del row': NH.tr('Delete this row'),
    'Del col': NH.tr('Delete this column'),
    'Del table': NH.tr('Delete the table'),
    'Text style': NH.tr('Text style: font, size, color and background'),
    Align: NH.tr('Align text')
  });
  // Both toolbars offer the same buttons in the same order.
  const KEYS = [
    'B',
    'I',
    'S',
    '</>',
    NH.trKey('Text style'),
    NH.trKey('Align'),
    'H1',
    'H2',
    'H3',
    NH.trKey('Text'),
    '\u2022 List',
    '1. List',
    '\u2610 Task',
    NH.trKey('Quote'),
    NH.trKey('Code block'),
    NH.trKey('Link'),
    '[[ ]]',
    NH.trKey('Image\u2026'),
    NH.trKey('Table'),
    NH.trKey('Divider'),
    NH.trKey('Diagram'),
    NH.trKey('Undo'),
    NH.trKey('Redo')
  ];
  TIP['Exit table'] = NH.tr('Add a paragraph below the table and go there'); // i18n-ignore
  const KEYS_FOR = NH.shortcuts,
    mac = KEYS_FOR.isMac(navigator.platform);
  // Toolbar label to shortcut action (shared/shortcuts.js); a label missing here has no key.
  const ACTION = {
    B: 'bold',
    I: 'italic',
    S: 'strike',
    '</>': 'code',
    H1: 'h1',
    H2: 'h2',
    H3: 'h3',
    Text: 'text',
    '\u2022 List': 'bullets',
    '1. List': 'numbers',
    Quote: 'quote',
    'Code block': 'codeBlock',
    Link: 'link',
    Undo: 'undo',
    Redo: 'redo'
  };
  // Keys that need more than one shortcut in their tooltip.
  const keyList = (actions) => actions.map((action) => KEYS_FOR.keyFor(action, { mac })).join(', ');
  const tooltip = (label, visual) => {
    if (label === 'Align')
      return NH.tr('Align text (left, center, right, justify: {keyList})', { keyList: keyList(['alignLeft', 'alignCenter', 'alignRight', 'alignJustify']) });

    if (label === 'Text style')
      return NH.tr('Text style: font, size, color and background. Highlight {highlight}, underline {underline}, superscript {superscript}, subscript {subscript}', {
        highlight: keyList(['highlight']),
        underline: keyList(['underline']),
        superscript: keyList(['superscript']),
        subscript: keyList(['subscript'])
      });

    return KEYS_FOR.withKey(TIP[label] || NH.tr(label), ACTION[label], { mac, visual });
  };
  const TABLE = '\n| Column | Column | Column |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\n';
  const MERMAID_MD =
    '\n```mermaid\nflowchart LR\n  A[Start] --> B{Decision}\n  B -->|Yes| C[Do it]\n  B -->|No| D[Skip]\n```\n';
  const tbtn = (l, fn, visual) =>
    h(
      'button',
      {
        type: 'button',
        class: 'md-ib',
        title: tooltip(l, visual),
        'aria-label': TIP[l] || NH.tr(l),
        onclick: fn,
        onmousedown: (e) => e.preventDefault(),
        html: ICON[l] || null
      },
      ICON[l] ? null : NH.tr(l)
    );

  /** Creates the visual, Markdown, preview, and split editing interface for a Markdown body. */
  NH.MarkdownEditor = function ({
    value,
    view,
    onInput,
    onViewChange,
    onWikiClick,
    onResourceClick,
    onNodeClick,
    onFile,
    onUrl,
    onPickImage,
    subPages,
    ctx
  }) {
    let text = value || '',
      modes = NH.store.state.settings.editorModes || 'visual',
      tab = modes === 'markdown' ? 'md' : 'visual',
      mode = modes !== 'visual' && view === 'split' ? 'split' : 'tabs',
      plain = false,
      sourceVersion = 0,
      viewVersion = 0,
      cmView = null,
      updatingSource = false,
      mm = null;
    // What Preview and Visual render with; wiki and list pages also pass what is under them for [[_TOSP_]].
    const renderWith = () => ({ ...renderOpts(), subPages: subPages ? subPages() : null });
    // Large notes (Settings > Editor > Large notes) open in the Markdown tab, without colors, because Visual and
    // coloring redo the whole note on every change. With only Visual on, the editor first asks to turn Markdown on.
    const largeKB = Number(NH.store.state.settings.largeNoteKB ?? 1024),
      noteBytes = largeKB > 0 ? new Blob([text]).size : 0,
      large = largeKB > 0 && noteBytes > largeKB * 1024;
    let askLarge = large && modes === 'visual';

    if (large && !askLarge) {
      tab = 'md';
      mode = 'tabs';
    }
    // Undo and redo for the whole editor: snapshots of the markdown, kept across Visual, Markdown and Preview until you leave the page.
    // At most the number of steps in Settings > Editor, and never more than HIST_BYTES of text in all, so large notes stay light.
    const HIST_BYTES = 20 * 1024 * 1024;
    const hist = [text];
    let hi = 0,
      ht = null,
      histSize = text.length;
    const snap = () => {
      if (text === hist[hi]) return;

      hist.splice(hi + 1).forEach((s) => (histSize -= s.length));
      hist.push(text);
      histSize += text.length;
      const steps = Math.max(10, Number(NH.store.state.settings.undoSteps) || 300);

      while (hist.length > 1 && (hist.length > steps || histSize > HIST_BYTES)) histSize -= hist.shift().length;

      hi = hist.length - 1;
    };
    const live = () => {
      clearTimeout(ht);

      if (tab === 'visual' && mode === 'tabs') rich.flush();
      else if (ta) text = ta.value;
    };
    const mark = () => {
      live();
      snap();
    };
    const root = h('div', { class: 'md' });
    const body = h('div');
    const suggest = h('div', { class: 'suggest', style: { display: 'none' } });
    const prev = h('div', { class: 'md-prev' });
    const sourceMount = h('div', { class: 'md-src' }),
      taBox = h('div', { class: 'md-source-wrap' + (large ? ' md-plain' : '') }, sourceMount);
    const setSource = (next) => {
      if (!cmView || cmView.state.doc.toString() === next) return;

      updatingSource = true;
      cmView.dispatch({ changes: { from: 0, to: cmView.state.doc.length, insert: next } });
      updatingSource = false;
    };
    const ta = {
      get value() {
        return cmView.state.doc.toString();
      },
      set value(next) {
        setSource(String(next ?? ''));
      },
      get selectionStart() {
        return cmView.state.selection.main.from;
      },
      get selectionEnd() {
        return cmView.state.selection.main.to;
      },
      get isConnected() {
        return cmView.dom.isConnected;
      },
      focus: () => cmView.focus(),
      setSelectionRange: (start, end) => {
        const size = cmView.state.doc.length,
          anchor = Math.max(0, Math.min(start, size)),
          head = Math.max(0, Math.min(end, size));
        cmView.dispatch({ selection: { anchor, head } });
      },
      getBoundingClientRect: () => cmView.dom.getBoundingClientRect(),
      addEventListener: (type, listener) => {
        const target = type === 'blur' ? cmView.dom : cmView.contentDOM;
        target.addEventListener(type, listener, ['beforeinput', 'blur', 'keydown', 'paste'].includes(type));
      }
    };
    const changed = () => {
      sourceVersion++;
      onInput && onInput(text);
      clearTimeout(ht);
      ht = setTimeout(snap, 500);

      if (mode === 'split' || tab === 'preview') renderPrev();
    };
    const sourceExtensions = [
      CM.lineWrapping,
      CM.foldGutter(),
      // The line with the caret is shaded: with no outline round the box, it shows where typing goes.
      CM.highlightActiveLine(),
      CM.highlightActiveLineGutter(),
      ...(!large ? [CM.listWrapping] : []),
      CM.indentOnInput(),
      CM.search(),
      CM.keymap.of([...CM.defaultKeymap, ...CM.foldKeymap, ...CM.searchKeymap, CM.indentWithTab]),
      CM.placeholder(
        NH.tr('Write markdown. [[Title]] links to another item. "- [ ]" makes a checkbox. Paste an image, file or link to save it as a document.')
      ),
      CM.EditorView.contentAttributes.of({ spellcheck: 'true', 'aria-label': NH.tr('Markdown source') }),
      // Ctrl/Cmd+click on a [YYYY-MM-DD|format] date opens the calendar on it; the pick replaces the date.
      CM.EditorView.domEventHandlers({
        mousedown: (e, view) => {
          if (!(e.ctrlKey || e.metaKey) || e.button !== 0) return false;

          const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });

          if (pos == null) return false;

          const line = view.state.doc.lineAt(pos),
            hit = MD.dateTokenAt(line.text, pos - line.from);

          if (!hit) return false;

          e.preventDefault();
          const from = line.from + hit.from,
            to = line.from + hit.to;
          view.dispatch({ selection: { anchor: from, head: to } });
          NH.datePicker(
            {
              el: view.contentDOM,
              rect: () => {
                const c = view.coordsAtPos(from);
                return { left: c.left, bottom: c.bottom };
              },
              save: () => () => view.focus()
            },
            {
              date: hit.date,
              format: hit.format,
              onPick: (date, format) => {
                const now = MD.dateTokenAt(view.state.doc.sliceString(from, to), 0);

                if (!now) return;

                view.dispatch({ changes: { from, to, insert: '[' + date + '|' + format + ']' } });
                view.focus();
              }
            }
          );
          return true;
        }
      }),
      CM.EditorView.theme({
        '&': { backgroundColor: 'var(--bg-page)', color: 'var(--foreground)' },
        '.cm-scroller': {
          fontFamily: 'var(--mono)',
          fontSize: 'var(--ed-fs, var(--ui-fs, 13px))',
          lineHeight: 'var(--ed-lh, 1.5)',
          overflow: 'visible'
        },
        '.cm-content': { padding: 'var(--s3) var(--s4) var(--s3) 0' },
        '.cm-gutters': { backgroundColor: 'var(--bg-page)', color: 'var(--fg-muted)', border: '0' },
        '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--surface-hover)' },
        '.cm-cursor': { borderLeftColor: 'var(--foreground)' }
      }),
      ...(!large ? [CM.markdown({ codeLanguages: CM.languages }), CM.syntaxHighlighting(CM.defaultHighlightStyle)] : []),
      CM.EditorView.updateListener.of((update) => {
        if (!update.docChanged || updatingSource) return;

        text = update.state.doc.toString();
        changed();
        checkSuggest();
        if (mm) mm.check();
      })
    ];
    cmView = CM.createView({ state: CM.EditorState.create({ doc: text, extensions: sourceExtensions }), parent: sourceMount }, root);
    const renderPrev = () => {
      prev.innerHTML = MD.render(text, renderWith()) || '<p class="m">Nothing to preview.</p>';
      NH.sourceDiagrams.mount(prev, { context: ctx, onChange: (block, info, source) => {
        const start = +block.dataset.sourceStart, end = +block.dataset.sourceEnd;
        const lines = text.split('\n'), original = lines.slice(start, end).join('\n');
        const token = MD.parse(original).find((part) => part.type === 'fence');
        if (!token || token.info.trim() !== block.dataset.info ||
            token.content !== (block.dataset[block.dataset.engine] || ''))
          throw new Error(NH.tr('The note changed while editing this diagram. Reopen its editor.'));
        const fence = source.includes('```') ? '~~~~' : '```';
        lines.splice(start, end - start, fence + info + '\n' + source.replace(/\n$/, '') + '\n' + fence);
        text = lines.join('\n');
        ta.value = text;
        changed();
      } });
      NH.diagram.mount(prev);
      NH.dataEmbed.mount(prev);
      NH.highlight.root(prev);
      // Links to lists and folders show the current name.
      prev.querySelectorAll('.nodelink').forEach((a) => {
        const l = NH.store.state.lists.find((x) => x.id === +a.dataset.node);

        if (l) a.textContent = l.name;
        else {
          a.textContent += ' (deleted)';
          a.classList.add('gone');
        }
      });

      if (!NH.isElectron)
        prev.querySelectorAll('img[data-res]').forEach((img) => {
          NH.api.documents
            .preview(+img.dataset.res)
            .then((r) => {
              if (r.kind === 'image') img.src = r.src;
            })
            .catch(() => {});
        });
    };

    // Every kind of link in a note: [[title]], wiki page, list, item (nh://item/ID#heading), document and local file.
    const LINKSEL = '.wikilink,.wikipage,.nodelink,.itemlink,.reslink,.filelink,.toclink';
    function openLink(a) {
      if (a.classList.contains('toclink')) {
        NH.pendingPart = a.dataset.slug;
        applyPart();
      } else if (a.classList.contains('wikilink')) onWikiClick && onWikiClick(a.dataset.wiki);
      else if (a.classList.contains('wikipage')) NH.wikiOpen(a.dataset.wiki, a.dataset.path);
      else if (a.classList.contains('nodelink')) onNodeClick && onNodeClick(+a.dataset.node);
      else if (a.classList.contains('itemlink')) NH.openItem(+a.dataset.item, a.dataset.part);
      else if (a.classList.contains('reslink')) onResourceClick && onResourceClick(+a.dataset.res);
      else if (a.classList.contains('filelink')) NH.resources.open({ type: 'link', url: a.dataset.file });
    }
    ta.addEventListener('blur', () =>
      setTimeout(() => {
        suggest.style.display = 'none';
      }, 150)
    );
    prev.addEventListener('click', (e) => {
      const lk = e.target.closest(LINKSEL);

      if (lk) {
        e.preventDefault();
        openLink(lk);
        return;
      }

      const cb = e.target.closest('input[type=checkbox]');

      if (cb) {
        text = MD.toggleTask(text, +cb.dataset.line);
        ta.value = text;
        onInput && onInput(text);
        renderPrev();
        return;
      }

      const a = e.target.closest('a[href^="#"]');

      if (a) e.preventDefault();
    });

    function insertAt(pos, str) {
      mark();
      if (/^\n```(?:mermaid|plantuml|puml|graphviz|wavedrom|vegalite|nomnoml|svgbob|bytefield|diagram)\b/.test(str)) {
        const start = text.lastIndexOf('\n', pos - 1) + 1,
          match = /^([ \t]*(?:[-+*]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)/.exec(text.slice(start, pos));
        if (match) {
          const columns = [...match[1]].reduce((n, ch) => ch === '\t' ? n + 4 - n % 4 : n + 1, 0),
            indent = ' '.repeat(columns);
          str = str.split('\n').map((line, i) => i && line ? indent + line : line).join('\n');
        }
      }
      text = text.slice(0, pos) + str + text.slice(pos);
      ta.value = text;
      ta.focus();
      ta.setSelectionRange(pos + str.length, pos + str.length);
      changed();
      return str.length;
    }
    function wrap(a, b, ph) {
      mark();
      const s = ta.selectionStart,
        e = ta.selectionEnd,
        sel = text.slice(s, e) || ph;
      text = text.slice(0, s) + a + sel + b + text.slice(e);
      ta.value = text;
      ta.focus();
      ta.setSelectionRange(s + a.length, s + a.length + sel.length);
      changed();
    }
    function prefix(p) {
      mark();
      const s = ta.selectionStart,
        ls = text.lastIndexOf('\n', s - 1) + 1;
      text = text.slice(0, ls) + p + text.slice(ls);
      ta.value = text;
      ta.focus();
      ta.setSelectionRange(s + p.length, s + p.length);
      changed();
    }

    // Ctrl/Cmd+Shift+V pastes plain text with no resource handling.
    ta.addEventListener('keydown', (e) => {
      plain = (e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'v';
    });
    ta.addEventListener('paste', async (e) => {
      const cd = e.clipboardData;

      if (!cd || plain) return;

      const files = Array.from(cd.files || []);

      if (files.length && onFile) {
        e.preventDefault();
        const at = ta.selectionStart,
          parts = [];

        for (const f of files) {
          const s = await onFile(f);

          if (s) parts.push(s);
        }

        if (parts.length) insertAt(at, parts.join('\n'));

        return;
      }

      const t = (cd.getData('text/plain') || '').trim();

      if (onUrl && U.isUrl(t)) {
        e.preventDefault();
        const at = ta.selectionStart,
          ph = U.hostOf(t) || t,
          first = '[' + label(ph) + '](' + t + ')';
        insertAt(at, first);

        try {
          const title = await await onUrl(t);
          const i = text.indexOf(first);

          if (title && i >= 0) {
            text = text.slice(0, i) + '[' + label(title) + '](' + t + ')' + text.slice(i + first.length);
            ta.value = text;
            changed();
          }
        } catch (err) {
          /* keep the host name */
        }
      }
    });

    const heading = (n) => {
      const s0 = ta.selectionStart,
        ls = text.lastIndexOf('\n', s0 - 1) + 1,
        nl = text.indexOf('\n', s0),
        le = nl < 0 ? text.length : nl;
      const line = text.slice(ls, le).replace(/^#{1,6}\s+/, ''),
        pre = n ? '#'.repeat(n) + ' ' : '';
      text = text.slice(0, ls) + pre + line + text.slice(le);
      ta.value = text;
      ta.focus();
      ta.setSelectionRange(ls + pre.length + line.length, ls + pre.length + line.length);
      changed();
    };
    const block = (str, back) => {
      const at = ta.selectionStart;
      const length = insertAt(at, str);
      ta.setSelectionRange(at + length - back, at + length - back);
    };
    const mdImpl = {
      B: () => wrap('**', '**', 'bold'),
      I: () => wrap('*', '*', 'italic'),
      S: () => wrap('~~', '~~', 'text'),
      '</>': () => wrap('`', '`', 'code'),
      H1: () => heading(1),
      H2: () => heading(2),
      H3: () => heading(3),
      Text: () => heading(0),
      '\u2022 List': () => prefix('- '),
      '1. List': () => prefix('1. '),
      '\u2610 Task': () => prefix('- [ ] '),
      Quote: () => prefix('> '),
      'Code block': () => block('\n```\n\n```\n', 5),
      Link: () => wrap('[', '](https://)', 'text'),
      '[[ ]]': () => wrap('[[', ']]', NH.tr('Item title')),
      'Image\u2026': async () => {
        const at = ta.selectionStart,
          sn = await onPickImage();

        if (sn) insertAt(at, sn);
      },
      Table: () => block(TABLE, 0),
      Divider: () => block('\n---\n', 0),
      Diagram: () => block(MERMAID_MD, 0),
      'Text style': (e) => styleMarkdown(e.currentTarget),
      Align: (e) => alignMenu(e.currentTarget, null, alignMarkdown),
      Undo: () => go(-1),
      Redo: () => go(1)
    };
    const tools = h(
      'div',
      { class: 'md-tools' },
      KEYS.filter((k) => k !== 'Image\u2026' || onPickImage).map((k) => tbtn(k, mdImpl[k]))
    );
    // Ctrl/Cmd+B, I and K work in the box like in the Visual editor.
    ta.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;

      const k = e.key.toLowerCase();

      if (k === 'b') {
        e.preventDefault();
        mdImpl.B();
      } else if (k === 'i') {
        e.preventDefault();
        mdImpl.I();
      } else if (k === 'k') {
        e.preventDefault();
        mdImpl.Link();
      }
    });

    let sugSeq = 0;
    async function checkSuggest() {
      // "/" after a space or at the start of a line: link to a list or folder
      const sm = null;

      if (sm) {
        const q = sm[2].toLowerCase(),
          found = NH.store.state.lists.filter((l) => !q || l.path.toLowerCase().includes(q)).slice(0, 8);

        if (found.length) {
          clear(suggest);
          found.forEach((l) =>
            suggest.append(
              h(
                'div',
                {
                  onmousedown: (e) => {
                    e.preventDefault();
                    const s = ta.selectionStart,
                      start = s - sm[2].length - 1,
                      snip = '[' + label(l.name) + '](nh://node/' + l.id + ')';
                    text = text.slice(0, start) + snip + text.slice(s);
                    ta.value = text;
                    ta.setSelectionRange(start + snip.length, start + snip.length);
                    suggest.style.display = 'none';
                    changed();
                  }
                },
                NH.ui.nodeBadge(l.kind),
                l.path
              )
            )
          );
          suggest.style.display = 'block';
          return;
        }
      }

      const m = text.slice(0, ta.selectionStart).match(/\[\[([^\]\n]*)$/);

      if (!m || !m[1].trim()) {
        suggest.style.display = 'none';
        return;
      }

      const seq = ++sugSeq,
        res = (await NH.api.search.query(m[1])).filter((x) => !x.node).slice(0, 6),
        wk = NH.store.state.settings.wikiEnabled ? (await NH.api.wiki.search(m[1])).slice(0, 4) : [];

      if (seq !== sugSeq || !(res.length || wk.length)) {
        suggest.style.display = 'none';
        return;
      }

      clear(suggest);
      res.forEach((r) =>
        suggest.append(
          h(
            'div',
            {
              onmousedown: (e) => {
                e.preventDefault();
                const s = ta.selectionStart,
                  start = s - m[0].length;
                text = text.slice(0, start) + '[[' + r.title + ']]' + text.slice(s);
                ta.value = text;
                const pos = start + r.title.length + 4;
                ta.setSelectionRange(pos, pos);
                suggest.style.display = 'none';
                changed();
              }
            },
            NH.ui.typeBadge(r.type),
            r.title
          )
        )
      );
      wk.forEach((r) =>
        suggest.append(
          h(
            'div',
            {
              onmousedown: (e) => {
                e.preventDefault();
                const s = ta.selectionStart,
                  start = s - m[0].length,
                  snip = NH.wikiLib.link(r.wiki, r.path, r.title);
                text = text.slice(0, start) + snip + text.slice(s);
                ta.value = text;
                ta.setSelectionRange(start + snip.length, start + snip.length);
                suggest.style.display = 'none';
                changed();
              }
            },
            NH.ui.typeBadge('note'),
            r.title,
            h('span', { class: 'm sm', style: { marginLeft: '8px' } }, NH.tr('Wiki \u00b7 {path}', { path: r.path }))
          )
        )
      );
      suggest.style.display = 'block';
    }

    // ---- Visual editor (components/richEditor.js): edits a document made from the Markdown, written back after each pause.
    // Nothing is rewritten until you actually edit in this tab.
    const rich = NH.RichEditor({
      renderOpts: renderWith,
      diagramContext: ctx,
      openLink,
      onFile,
      onChange: (md) => {
        sourceVersion++;
        text = md;
        ta.value = text;
        onInput && onInput(text);
        snap();
      }
    });
    rich.setRoot(root);
    const visual = rich.el;
    const pickItemLink = () => {
      const back = rich.adapter.save();
      NH.dialogs.linkPicker({
        only: 'items',
        onPick: (it) => {
          back();
          rich.insertMarkdown('[[' + it.title + ']]');
        }
      });
    };
    const pickImageVisual = async () => {
      const back = rich.adapter.save(),
        snippet = await onPickImage();

      if (snippet) {
        back();
        rich.insertMarkdown(snippet);
      }
    };
    const vImpl = {
      B: () => rich.run('toggleBold'),
      I: () => rich.run('toggleItalic'),
      S: () => rich.run('toggleStrike'),
      '</>': () => rich.run('toggleCode'),
      'Text style': (e) => rich.style(e.currentTarget),
      Align: (e) => alignMenu(e.currentTarget, rich.currentAlign(), (kind) => rich.run('setAlign', kind)),
      H1: () => rich.run('toggleHeading', { level: 1 }),
      H2: () => rich.run('toggleHeading', { level: 2 }),
      H3: () => rich.run('toggleHeading', { level: 3 }),
      Text: () => rich.run('setParagraph'),
      '\u2022 List': () => rich.run('toggleBulletList'),
      '1. List': () => rich.run('toggleOrderedList'),
      '\u2610 Task': () => rich.run('toggleTodoItem'),
      Quote: () => rich.run('toggleBlockquote'),
      'Code block': () => rich.run('toggleCodeBlock'),
      Link: () => rich.link(),
      '[[ ]]': pickItemLink,
      'Image\u2026': pickImageVisual,
      Table: () => rich.run('insertTable', { rows: 3, cols: 3, withHeaderRow: true }),
      Divider: () => rich.run('setHorizontalRule'),
      Diagram: () => rich.insertMarkdown(MERMAID_MD),
      Undo: () => rich.run('undo'),
      Redo: () => rich.run('redo')
    };
    const vtools = h(
      'div',
      { class: 'md-tools' },
      KEYS.filter((k) => k !== 'Image\u2026' || onPickImage).map((k) => {
        const button = tbtn(k, vImpl[k], true);
        button.dataset.tool = k;
        return button;
      })
    );
    // With Visual as the only mode there is no tab bar: the AI button sits at the right end of this toolbar instead.
    const vtoolsEnd = h('span', { class: 'md-tools-end' });
    vtools.append(vtoolsEnd);
    // Headings are not allowed in a list item, so their buttons are off while the caret is in one.
    const headingButtons = [...vtools.querySelectorAll('[data-tool="H1"], [data-tool="H2"], [data-tool="H3"]')];
    // Context bar: table editing while the cursor is in a table, and the language while it is in a code block.
    const LANGS = [
      ['', NH.tr('Plain text')],
      ['javascript', NH.tr('JavaScript')],
      ['typescript', NH.tr('TypeScript')],
      ['json', 'JSON'],
      ['markup', 'HTML / XML'],
      ['css', 'CSS'],
      ['python', NH.tr('Python')],
      ['bash', NH.tr('Bash')],
      ['sql', 'SQL'],
      ['yaml', 'YAML'],
      ['java', NH.tr('Java')],
      ['csharp', 'C#'],
      ['c', 'C'],
      ['cpp', 'C++'],
      ['go', NH.tr('Go')],
      ['rust', NH.tr('Rust')],
      ['diff', NH.tr('Diff')],
      ['markdown', NH.tr('Markdown')]
    ];
    const langSel = h(
      'select',
      { class: 'md-lang', 'aria-label': NH.tr('Code language'), onchange: () => rich.setLanguage(langSel.value) },
      LANGS.map(([k, l]) => h('option', { value: k }, l))
    );
    const tblGroup = h(
      'div',
      { class: 'md-tools', style: { borderBottom: '0', padding: '0' } },
      ['Row below', 'Col right', 'Del row', 'Del col', 'Del table', 'Exit table'].map((k, i) => // i18n-ignore
        tbtn(k, () => rich.tableOp(['row', 'col', 'delrow', 'delcol', 'deltable', 'exit'][i]))
      )
    );
    const codeGroup = h(
      'div',
      { class: 'row', style: { gap: '6px', padding: '2px 8px' } },
      h('span', { class: 'm sm' }, NH.tr('Code language')),
      langSel
    );
    // Make a task: on an unticked checkbox line, creates a task with that text (in this page's list, or General) and turns the
    // line into a link to it; the checkbox then follows the task. Linked to the note or task it came from.
    let taskHere = null;
    const makeTask = async () => {
      const at = taskHere;

      if (!at || !at.text) return;

      // One task per line, even on a double click while the first is being made.
      taskHere = null;
      taskGroup.style.display = 'none';

      try {
        const task = await NH.api.items.create({ type: 'task', title: at.text, listId: (ctx && ctx.listId) || null });

        if (ctx && ctx.itemId) await NH.api.links.add(ctx.itemId, task.id);

        rich.linkTask(at.pos, task.id);
        await NH.store.refreshMeta();
        NH.ui.toast(NH.tr('Created task "{title}"', { title: task.title }));
      } catch (err) {
        NH.ui.fail(err);
      }
    };
    const taskGroup = h(
      'div',
      { class: 'row', style: { gap: '6px', padding: '2px 8px' } },
      NH.ui.btn(NH.tr('Make a task'), makeTask, { sm: true, title: NH.tr('Create a task from this line and link the line to it') })
    );
    const ctxBar = h('div', { class: 'md-ctx', style: { display: 'none' } }, tblGroup, codeGroup, taskGroup);
    rich.onContext((c) => {
      taskHere = c.task && !c.task.checked && !c.task.linked && c.task.text ? c.task : null;
      tblGroup.style.display = c.inTable ? '' : 'none';
      codeGroup.style.display = c.inCode ? '' : 'none';
      taskGroup.style.display = taskHere ? '' : 'none';
      ctxBar.style.display = c.inTable || c.inCode || taskHere ? '' : 'none';
      headingButtons.forEach((button) => (button.disabled = !!c.inList));

      if (c.inCode) langSel.value = c.language;
    });

    // The / @ # menus, for the Markdown box and for the Visual editor.
    const cx = { ...(ctx || {}), pickImage: onPickImage };
    mm = NH.CommandMenu(
      {
        el: cmView.dom,
        before: () => ta.value.slice(0, ta.selectionStart),
        deleteBack: (n) => {
          const s = ta.selectionStart;
          text = ta.value.slice(0, s - n) + ta.value.slice(s);
          ta.value = text;
          ta.setSelectionRange(s - n, s - n);
        },
        insertMd: (md) => insertAt(ta.selectionStart, md),
        rect: () => {
          const r = ta.getBoundingClientRect();
          return { left: r.left + 12, bottom: r.top + 56 };
        },
        save: () => {
          const s = ta.selectionStart;
          return () => {
            ta.focus();
            ta.setSelectionRange(s, s);
          };
        }
      },
      cx
    );
    const mv = NH.CommandMenu(rich.adapter, cx);
    rich.setMenu(mv);
    // ---- Highlight, underline, superscript, subscript, text style and alignment (components/textFormat.js)
    const alignMarkdown = (kind) => {
      mark();
      const r = MD.alignLines(text, ta.selectionStart, ta.selectionEnd, kind);
      text = r.text;
      ta.value = text;
      ta.focus();
      ta.setSelectionRange(r.start, r.end);
      changed();
    };
    const alignMenu = (anchor, current, apply) => {
      const r = anchor.getBoundingClientRect();
      NH.ui.menu(
        r.left,
        r.bottom + 4,
        [
          ['left', NH.tr('Left')],
          ['center', NH.tr('Center')],
          ['right', NH.tr('Right')],
          ['justify', NH.tr('Justify')]
        ].map(([kind, label]) => ({
          label,
          shortcut: KEYS_FOR.keyFor('align' + label, { mac }),
          checked: current === kind,
          onClick: () => apply(kind)
        }))
      );
    };
    function styleMarkdown(anchor) {
      const start = ta.selectionStart,
        inner = text.slice(start, ta.selectionEnd) || 'text';
      let placed = [start, ta.selectionEnd];
      mark();
      const put = (snippet) => {
        text = text.slice(0, placed[0]) + snippet + text.slice(placed[1]);
        ta.value = text;
        placed = [placed[0], placed[0] + snippet.length];
        changed();
      };
      TF.stylePopup(anchor, {}, {
        onApply: (style) => {
          const css = TF.styleText(style);
          put(css ? '<span style="' + css + '">' + inner + '</span>' : inner);
        },
        onClear: () => put(inner),
        onClose: () => {
          ta.focus();
          ta.setSelectionRange(placed[0], placed[1]);
        }
      });
    }
    ta.addEventListener('keydown', (e) => {
      const action = !e.defaultPrevented && TF.keyAction(e);

      if (!action) return;

      e.preventDefault();

      if (action.align) alignMarkdown(action.align);
      else wrap(action.md, action.md, 'text');
    });

    function go(d) {
      mark();
      const n = hi + d;

      if (n < 0 || n >= hist.length) return;

      hi = n;
      sourceVersion++;
      text = hist[hi];
      ta.value = text;
      onInput && onInput(text);
      draw();
      const f = tab === 'visual' && mode === 'tabs' ? visual : ta;

      if (f.isConnected) {
        f.focus();

        if (f === ta) ta.setSelectionRange(text.length, text.length);
      }
    }
    const histKey = (e) => {
      const k = e.key.toLowerCase(),
        mod = e.ctrlKey || e.metaKey;

      if (mod && k === 'z') {
        e.preventDefault();
        go(e.shiftKey ? 1 : -1);
      } else if (mod && k === 'y') {
        e.preventDefault();
        go(1);
      }
    };
    const histInput = (e) => {
      if (e.inputType === 'historyUndo') {
        e.preventDefault();
        go(-1);
      } else if (e.inputType === 'historyRedo') {
        e.preventDefault();
        go(1);
      }
    };
    // The Visual editor keeps its own undo history (capped by the same setting).
    ta.addEventListener('keydown', histKey);
    ta.addEventListener('beforeinput', histInput);

    function refinementSnapshot() {
      live();
      const original = text,
        version = sourceVersion,
        drawn = viewVersion,
        route = location.hash,
        workspace = NH.store.state.workspace?.id,
        visualMode = tab === 'visual' && mode === 'tabs',
        browserSelection = window.getSelection(),
        previewRange = tab === 'preview' && browserSelection?.rangeCount && !browserSelection.isCollapsed &&
          prev.contains(browserSelection.anchorNode) && prev.contains(browserSelection.focusNode)
          ? browserSelection.getRangeAt(0).cloneRange() : null;
      if (previewRange) rich.load(original);
      const visualSnapshot = visualMode || previewRange
          ? rich.refinementSnapshot(original, previewRange ? { root: prev, range: previewRange } : null) : null,
        start = tab === 'preview' ? 0 : ta.selectionStart,
        end = tab === 'preview' ? 0 : ta.selectionEnd,
        selected = start !== end;
      const valid = () => root.isConnected && version === sourceVersion && drawn === viewVersion &&
        route === location.hash && workspace === NH.store.state.workspace?.id &&
        (visualSnapshot ? visualSnapshot.valid() : ta.value === original);
      return {
        text: visualSnapshot ? visualSnapshot.text : selected ? original.slice(start, end) : original,
        selection: visualSnapshot ? visualSnapshot.selection : selected,
        valid,
        replace: (proposal) => {
          if (!valid()) throw new Error(NH.tr('The editor changed. Close this preview and refine the current text.'));
          if (visualSnapshot) {
            if (!visualMode) mark();
            visualSnapshot.replace(proposal);
            if (tab === 'preview') renderPrev();
            return;
          }
          mark();
          text = selected ? original.slice(0, start) + proposal + original.slice(end) : proposal;
          ta.value = text;
          changed();
          snap();
          if (tab === 'preview') renderPrev();
          else {
            ta.focus();
            ta.setSelectionRange(selected ? start : 0, (selected ? start : 0) + proposal.length);
          }
        }
      };
    }
    function refineButton() {
      let snapshot = null;
      const button = NH.ui.act('ai', async () => {
        const taken = snapshot;
        snapshot = null;

        if (!(await NH.aiReady(button))) return;

        try {
          NH.aiRefine.open(taken || refinementSnapshot());
        } catch (err) {
          NH.ui.fail(err);
        }
      });
      const label = NH.t('refine.open', 'Refine text with AI');
      button.title = label;
      button.setAttribute('aria-label', label);
      button.classList.add('ai-refine-trigger', 'ai-refine-button');
      button.addEventListener('mousedown', (e) => {
        e.preventDefault();
        try {
          snapshot = refinementSnapshot();
        } catch (err) {
          snapshot = null;
          NH.ui.fail(err);
        }
      });
      return button;
    }

    function draw() {
      viewVersion++;
      mm.close();
      mv.close();
      rich.flush();
      clear(root);
      clear(body);
      const toggle = h('button', {
        type: 'button',
        class: 'chip',
        title: mode === 'tabs' ? NH.tr('Switch to split view') : NH.tr('Switch to tabs view'),
        'aria-label': mode === 'tabs' ? NH.tr('Switch to split view') : NH.tr('Switch to tabs view'),
        onclick: () => {
          mode = mode === 'tabs' ? 'split' : 'tabs';
          tab = 'md';
          onViewChange && onViewChange(mode);
          draw();
        }
      }, mode === 'tabs' ? NH.tr('Tabs') : NH.tr('Split'));
      const bar = h(
        'div',
        { class: 'md-bar' },
        modes === 'visual'
          ? null
          : mode === 'tabs'
            ? h(
                'div',
                { class: 'tabs' },
                modes === 'markdown'
                  ? null
                  : h(
                      'button',
                      {
                        type: 'button',
                        class: 'tab' + (tab === 'visual' ? ' on' : ''),
                        onclick: () => {
                          tab = 'visual';
                          draw();
                        }
                      },
                      NH.tr('Visual')
                    ),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'tab' + (tab === 'md' ? ' on' : ''),
                    onclick: () => {
                      tab = 'md';
                      draw();
                    }
                  },
                  NH.tr('Markdown')
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'tab' + (tab === 'preview' ? ' on' : ''),
                    onclick: () => {
                      tab = 'preview';
                      draw();
                    }
                  },
                  NH.tr('Preview')
                )
              )
            : h('div', { class: 'grow m sm', style: { padding: '6px 0' } }, NH.tr('Markdown \u00b7 Preview')),
        modes === 'visual' ? null : refineButton(),
        modes === 'visual' ? null : toggle
      );

      if (large)
        root.append(
          h(
            'div',
            { class: 'md-warn', role: 'status' },
            NH.tr('Large note ({value}). {value2} Settings > Editor > Large notes sets the size.', { value: U.fmtSize(noteBytes), value2: (tab === 'md' && !askLarge
                ? NH.tr('It opened in Markdown, without colors, because Visual and coloring are slow at this size.')
                : NH.tr('The Visual editor can be slow at this size.')) })
          )
        );

      // Visual only: the bar would hold just the AI button, so the button moves into the Visual toolbar.
      const barless = modes === 'visual';
      clear(vtoolsEnd);

      if (barless) vtoolsEnd.append(refineButton());
      else root.append(bar);

      if (askLarge) {
        body.append(
          h(
            'div',
            { class: 'md-ask' },
            h('p', null, NH.tr('Only the Visual editor is on. Turn on the Markdown editor and open this note there?')),
            h(
              'div',
              { class: 'row' },
              NH.ui.btn(
                NH.tr('Turn on Markdown and open'),
                async () => {
                  await NH.store.saveSettings({ editorModes: 'both' });
                  modes = 'both';
                  tab = 'md';
                  askLarge = false;
                  draw();
                },
                { kind: 'primary', sm: true }
              ),
              NH.ui.btn(
                NH.tr('Open in Visual anyway'),
                () => {
                  askLarge = false;
                  draw();
                },
                { sm: true }
              )
            )
          )
        );
        root.append(body);
        return;
      }

      if (mode === 'split') {
        renderPrev();
        body.append(tools, h('div', { class: 'md-split' }, taBox, prev));
      } else if (tab === 'visual') {
        rich.load(text);
        body.append(vtools, ctxBar, visual);
      } else if (tab === 'md') body.append(tools, taBox);
      else {
        renderPrev();
        body.append(prev);
      }

      root.append(body, suggest);
      setTimeout(() => cmView.requestMeasure(), 0);

      if (NH.pendingPart) setTimeout(applyPart, 120);
    }
    // A link to a part of a note (nh://item/12#agenda) scrolls to that heading.
    function applyPart() {
      const p = NH.pendingPart,
        host = tab === 'visual' && mode === 'tabs' ? visual : prev;

      if (!p || !host.isConnected) return;

      const el =
        host === visual ? rich.heading(p) : Array.from(host.querySelectorAll('[data-slug]')).find((x) => x.dataset.slug === p);

      if (!el) return;

      NH.pendingPart = null;
      let sc = el.parentNode;

      while (sc && sc !== document.body) {
        const o = getComputedStyle(sc).overflowY;

        if ((o === 'auto' || o === 'scroll') && sc.scrollHeight > sc.clientHeight) break;

        sc = sc.parentNode;
      }

      if (sc && sc !== document.body)
        sc.scrollTop += el.getBoundingClientRect().top - sc.getBoundingClientRect().top - 16;

      flash(el);
    }
    // Marks the heading for a moment. Visual's headings belong to ProseMirror, which undoes any class put on them, so
    // there the mark is a separate box laid over the heading (it has just been scrolled into place).
    function flash(el) {
      if (!visual.contains(el)) {
        el.classList.add('flash');
        return setTimeout(() => el.classList.remove('flash'), 1600);
      }

      const r = el.getBoundingClientRect(),
        mark = h('div', {
          class: 'flash-mark',
          style: { top: r.top + 'px', left: r.left + 'px', width: r.width + 'px', height: r.height + 'px' }
        });
      document.body.append(mark);
      requestAnimationFrame(() => mark.classList.add('out'));
      setTimeout(() => mark.remove(), 1600);
    }
    // Go to a heading by its slug (an "On this page" row): Visual and Preview scroll to it; the Markdown tab on its own
    // puts the caret at the start of the heading line.
    root.goTo = (slug) => {
      NH.pendingPart = slug;

      if (!(tab === 'md' && mode === 'tabs')) return applyPart();

      NH.pendingPart = null;
      live();
      const heading = MD.outline(text).find((x) => x.slug === slug);

      if (!heading || !cmView) return;

      const line = cmView.state.doc.line(Math.min(heading.line + 1, cmView.state.doc.lines));
      cmView.dispatch({
        selection: { anchor: line.from },
        effects: CM.EditorView.scrollIntoView(line.from, { y: 'start', yMargin: 16 })
      });
      cmView.focus();
    };
    draw();
    return root;
  };
})();
