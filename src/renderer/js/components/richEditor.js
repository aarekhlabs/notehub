// The Visual editor: TipTap (ProseMirror) editing a document built from the note's Markdown (shared/richSchema.js),
// written back to Markdown after each pause in typing. Used by components/markdownEditor.js for the Visual tab.
// It draws images and blocks (charts, tables, forms, diagrams, Mermaid, PlantUML) with the same code as Preview.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    U = NH.util,
    MD = NH.markdown,
    TF = NH.textFormat,
    RS = NH.richSchema,
    ui = NH.ui;
  const T = window.NHTiptap;
  const LINKSEL = '.wikilink,.wikipage,.nodelink,.itemlink,.reslink,.filelink,.toclink';
  const SAFE = /^(https?:|mailto:|slack:|msteams:|ms-outlook:|outlook:|file:|nh:\/\/|#)/i;
  const IC = NH.iconSets.blockTools;
  const live = new Set();

  // Images and blocks need the app's look-ups (resource previews in the browser preview).
  const fillImages = (root) => {
    if (NH.isElectron) return;

    root.querySelectorAll('img[data-res]').forEach((img) => {
      if (!img.getAttribute('src'))
        NH.api.documents
          .preview(+img.dataset.res)
          .then((r) => {
            if (r.kind === 'image') img.src = r.src;
          })
          .catch(() => {});
    });
  };
  const mountBlocks = (root, options) => {
    NH.sourceDiagrams.mount(root, options);
    NH.diagram.mount(root);
    NH.dataEmbed.mount(root);
  };
  const imageParts = (src) => {
    const m = /^([^#]*)(?:#(.*))?$/.exec(src || ''),
      out = { base: m[1], w: '', a: '' };
    (m[2] || '').split('&').forEach((kv) => {
      const [k, v] = kv.split('=');

      if (k === 'w') out.w = v || '';

      if (k === 'a') out.a = v || '';
    });
    return out;
  };
  const imageSrc = (p) => {
    const f = [p.w ? 'w=' + p.w : '', p.a ? 'a=' + p.a : ''].filter(Boolean).join('&');
    return p.base + (f ? '#' + f : '');
  };
  const readStyle = (css) => {
    const out = {};
    MD.cleanStyle(css)
      .split('; ')
      .filter(Boolean)
      .forEach((rule) => {
        const i = rule.indexOf(': ');
        out[rule.slice(0, i)] = rule.slice(i + 2);
      });
    return out;
  };
  const BLOCK_ATTR = { mermaid: 'mermaid', plantuml: 'plantuml', diagram: 'diagram', table: 'data', form: 'data', chart: 'data' };

  NH.RichEditor = function ({ renderOpts, onChange, openLink, onFile, diagramContext }) {
    // Editors whose page is gone are closed, so they do not stay in memory.
    NH.RichEditor.release();
    let dirty = false,
      loaded = null,
      menu = null,
      onContext = null,
      sourceVersion = 0;
    const refinementOrigins = [];
    const env = () => renderOpts();

    // Images: drawn by the Markdown renderer; a click opens the size and alignment popup.
    const imageView = ({ node, getPos }) => {
      const dom = h('span', { class: 'nh-img', contenteditable: 'false' });
      const draw = (n) => {
        dom.innerHTML = MD.render('![' + String(n.attrs.alt || '').replace(/[[\]]/g, '\\$&') + '](' + n.attrs.src + ')', env())
          .replace(/^<p>/, '')
          .replace(/<\/p>\n?$/, '');
        fillImages(dom);
      };
      draw(node);
      dom.addEventListener('click', (e) => {
        e.preventDefault();
        imagePopup(dom, getPos());
      });
      return {
        dom,
        update(n) {
          if (n.type !== node.type) return false;

          if (n.attrs.src !== node.attrs.src || n.attrs.alt !== node.attrs.alt) draw(n);

          node = n;
          return true;
        },
        ignoreMutation: () => true
      };
    };
    // Blocks: drawn by the same code as Preview, with an edit (settings) and a delete button.
    const embedView = ({ node, getPos }) => {
      const holder = h('div'),
        bEdit = h('button', { type: 'button', class: 'bt-b', html: IC.edit, title: NH.tr('Edit the settings') }),
        bDel = h('button', { type: 'button', class: 'bt-b', html: IC.del, title: NH.tr('Delete') }),
        bar = h('div', { class: 'bt rich-bt' }, bEdit, bDel),
        dom = h('div', { class: 'rich-embed', contenteditable: 'false' }, bar, holder);
      let editing = null;
      const setSource = (source) => {
        const pos = getPos();

        if (typeof pos !== 'number' || source === node.attrs.source) return;

        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, source }));
      };
      const draw = (n) => {
        if (editing) return;

        const fence = /```/.test(n.attrs.source) ? '````' : '```';
        holder.innerHTML = MD.render(fence + n.attrs.kind + (n.attrs.options || '') + '\n' + n.attrs.source + '\n' + fence, env());
        mountBlocks(holder, { context: diagramContext, onChange: (block, info, source) => {
          const pos = getPos(), kind = info.split(/\s+/)[0], options = info.slice(kind.length);
          if (typeof pos !== 'number' || editor.state.doc.nodeAt(pos)?.type !== node.type ||
              block.dataset.info !== node.attrs.kind + (node.attrs.options || '') ||
              (block.dataset[block.dataset.engine] || '').replace(/\n$/, '') !== node.attrs.source)
            throw new Error(NH.tr('This diagram is no longer in the note. Reopen its editor.'));
          editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, kind, options, source }));
        } });
      };
      // Diagrams and data blocks change their own source (a saved drawing, a new view); it is taken from the block.
      holder.addEventListener('input', () => {
        const b = holder.firstElementChild,
          attr = BLOCK_ATTR[node.attrs.kind];

        if (b && attr && b.dataset[attr] != null) setSource(b.dataset[attr].replace(/\n+$/, ''));
      });
      bEdit.addEventListener('click', () => {
        if (MD.diagramInfo(node.attrs.kind)) {
          NH.sourceDiagrams.edit(holder.firstElementChild);
          return;
        }
        if (editing) {
          editing = null;
          bEdit.innerHTML = IC.edit;
          draw(node);
          return;
        }

        editing = h('textarea', { class: 'bt-src', spellcheck: false, rows: Math.min(18, node.attrs.source.split('\n').length + 2) });
        editing.value = node.attrs.source;
        editing.addEventListener('input', () => setSource(editing.value.replace(/\n+$/, '')));
        holder.replaceChildren(editing);
        bEdit.innerHTML = IC.done;
        editing.focus();
      });
      bDel.addEventListener('click', () => {
        const pos = getPos();

        if (typeof pos === 'number') editor.view.dispatch(editor.state.tr.delete(pos, pos + node.nodeSize));
      });
      draw(node);
      return {
        dom,
        update(n) {
          if (n.type !== node.type) return false;

          const changed = n.attrs.source !== node.attrs.source || n.attrs.kind !== node.attrs.kind || n.attrs.options !== node.attrs.options;
          node = n;

          if (changed) draw(n);

          return true;
        },
        stopEvent: (e) => !!(e.target.closest && e.target.closest('textarea,input,select,button,.de-tools,a')),
        ignoreMutation: () => true
      };
    };

    // Headings with the ids Preview gives them (a repeated heading gets -2, -3 ...), for [[_TOC_]] and links to a part.
    const headings = () => {
      const out = [],
        seen = {};
      editor.state.doc.descendants((n, pos) => {
        if (n.type.name !== 'heading') return true;

        let slug = MD.slug(n.textContent);
        seen[slug] = (seen[slug] || 0) + 1;

        if (seen[slug] > 1) slug += '-' + seen[slug];

        out.push({ level: n.attrs.level, text: n.textContent, slug, pos });
        return false;
      });
      return out;
    };
    // Page lists ([[_TOC_]], [[_TOSP_]]) are drawn by the same code as Preview; contents lists follow the headings.
    const pageLists = new Set();
    let headingKey = '';
    const pageListView = ({ node }) => {
      const dom = h('div', { class: 'rich-pagelist', contenteditable: 'false' }),
        view = {
          node,
          draw: () => {
            dom.innerHTML =
              view.node.type.name === 'toc'
                ? MD.tocHtml(headings())
                : MD.subPagesHtml(env().subPages, view.node.attrs.options);
          }
        };
      view.draw();
      pageLists.add(view);
      return {
        dom,
        update(n) {
          if (n.type !== view.node.type) return false;

          const changed = n.attrs.options !== view.node.attrs.options;
          view.node = n;

          if (changed) view.draw();

          return true;
        },
        destroy: () => pageLists.delete(view),
        stopEvent: (e) => !!(e.target.closest && e.target.closest('a')),
        ignoreMutation: () => true
      };
    };
    const refreshPageLists = () => {
      if (!pageLists.size) return;

      const key = headings()
        .map((x) => x.level + ' ' + x.text)
        .join('\n');

      if (key === headingKey) return;

      headingKey = key;
      pageLists.forEach((view) => view.node.type.name === 'toc' && view.draw());
    };

    // Code blocks are colored with Prism (loaded the first time a block has a language).
    const codeKey = new T.PluginKey('codeColors');
    const tokenLength = (t) =>
      typeof t === 'string' ? t.length : Array.isArray(t.content) ? t.content.reduce((n, c) => n + tokenLength(c), 0) : tokenLength(t.content);
    const codeDecorations = (doc) => {
      const decorations = [],
        P = window.Prism;
      let wanted = false;
      doc.descendants((node, pos) => {
        if (node.type.name !== 'codeBlock') return true;

        const lang = NH.highlight.canon ? NH.highlight.canon(node.attrs.language || '') : node.attrs.language;

        if (!lang) return false;

        if (!P || !P.languages || !P.tokenize) {
          wanted = true;
          return false;
        }

        const grammar = P.languages[lang];

        if (!grammar) return false;

        const paint = (tokens, start) => {
          let at = start;
          tokens.forEach((t) => {
            const len = tokenLength(t);

            if (typeof t !== 'string') {
              decorations.push(T.Decoration.inline(at, at + len, { class: 'token ' + t.type + (t.alias ? ' ' + t.alias : '') }));

              if (Array.isArray(t.content)) paint(t.content, at);
            }

            at += len;
          });
        };
        paint(P.tokenize(node.textContent, grammar), pos + 1);
        return false;
      });

      if (wanted) NH.highlight.ensure(() => editor && !editor.isDestroyed && editor.view.dispatch(editor.state.tr.setMeta(codeKey, true)));

      return T.DecorationSet.create(doc, decorations);
    };
    const CodeColors = T.Extension.create({
      name: 'codeColors',
      addProseMirrorPlugins() {
        return [
          new T.Plugin({
            key: codeKey,
            state: {
              init: (_, s) => codeDecorations(s.doc),
              apply: (tr, old) => (tr.docChanged || tr.getMeta(codeKey) ? codeDecorations(tr.doc) : old)
            },
            props: {
              decorations(s) {
                return this.getState(s);
              }
            }
          })
        ];
      }
    });
    // Keys the menus (/ @ # [[) already handled are not handled again; Cmd/Ctrl+K adds a link.
    const AppKeys = T.Extension.create({
      name: 'appKeys',
      priority: 1000,
      addProseMirrorPlugins() {
        return [new T.Plugin({ props: { handleKeyDown: (view, e) => e.defaultPrevented } })];
      },
      addKeyboardShortcuts() {
        return {
          'Mod-k': () => {
            link();
            return true;
          }
        };
      }
    });

    const editor = new T.Editor({
      extensions: [
        ...RS.extensions(T, {
          cleanStyle: MD.cleanStyle,
          linkAttrs: MD.linkAttrs,
          safeLink: (url) => SAFE.test(String(url).trim()),
          undoDepth: Math.max(10, Number(NH.store.state.settings.undoSteps) || 300),
          formatDate: MD.formatDate,
          nodeViews: { image: () => imageView, embed: () => embedView, toc: () => pageListView, tosp: () => pageListView }
        }),
        CodeColors,
        AppKeys
      ],
      editorProps: {
        attributes: {
          class: 'md-prev md-visual',
          spellcheck: 'true',
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': NH.tr('Visual editor')
        },
        // A date in the text opens the calendar on that date; the pick replaces it (Enter on a selected date too).
        handleClickOn: (view, pos, node, nodePos) => {
          if (node.type.name !== 'dateChip' || !view.editable) return false;

          changeDate(nodePos);
          return true;
        },
        handleKeyDown: (view, e) => {
          const sel = view.state.selection;

          if (e.key !== 'Enter' || !sel.node || sel.node.type.name !== 'dateChip') return false;

          changeDate(sel.from);
          return true;
        },
        handlePaste: (view, e) => {
          const files = Array.from((e.clipboardData && e.clipboardData.files) || []);

          if (!files.length || !onFile) return false;

          e.preventDefault();
          const { from } = view.state.selection;
          (async () => {
            for (const f of files) {
              const snippet = await onFile(f);

              if (snippet) {
                editor.commands.setTextSelection(from);
                insertMarkdown(snippet);
              }
            }
          })();
          return true;
        }
      },
      onUpdate: () => {
        sourceVersion++;
        dirty = true;
        save();
        refreshPageLists();

        if (menu) menu.check();
      },
      onSelectionUpdate: () => onContext && onContext(context())
    });
    const conv = RS.converter(T, editor.schema, MD);
    function changeDate(pos) {
      const node = editor.state.doc.nodeAt(pos),
        chip = editor.view.nodeDOM(pos);

      if (!node || node.type.name !== 'dateChip' || !chip) return;

      editor.commands.setNodeSelection(pos);
      NH.datePicker(
        {
          el: editor.view.dom,
          rect: () => chip.getBoundingClientRect(),
          save: () => () => editor.commands.focus()
        },
        {
          date: node.attrs.date,
          format: node.attrs.format,
          onPick: (date, format) => {
            const now = editor.state.doc.nodeAt(pos);

            if (!now || now.type.name !== 'dateChip') return;

            editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, null, { ...now.attrs, date, format }));
            editor.commands.focus();
          }
        }
      );
    }
    const save = U.debounce(() => flush(), 300);
    const entry = { root: null, editor, made: Date.now() };
    live.add(entry);

    function flush() {
      if (!dirty || editor.isDestroyed) return;

      dirty = false;
      const original = refinementOrigins.find((entry) => entry.doc.eq(editor.state.doc));
      loaded = original ? original.markdown : conv.serialize(editor.state.doc);
      onChange(loaded);
    }
    // Shows a note's Markdown; the editor's own undo history does not include this step.
    function load(markdown) {
      if (markdown === loaded && !dirty) return;

      sourceVersion++;
      const doc = conv.parse(markdown, env());
      editor
        .chain()
        .command(({ tr }) => {
          tr.setMeta('addToHistory', false);
          return true;
        })
        .setContent(doc.toJSON(), { emitUpdate: false })
        .run();
      loaded = markdown;
      dirty = false;
    }
    function refinementSnapshot(markdown, previewRange) {
      flush();
      const { doc } = editor.state;
      let selection = editor.state.selection;
      if (previewRange) {
        const positions = [];
        let projected = '';
        doc.descendants((node, pos) => {
          if (!node.isText) return;
          for (let index = 0; index < node.text.length; index++) {
            if (/\s/.test(node.text[index])) continue;
            projected += node.text[index];
            positions.push(pos + index);
          }
        });
        const { root, range } = previewRange,
          before = range.cloneRange(),
          through = range.cloneRange(),
          compact = (value) => value.replace(/\s/g, '');
        before.selectNodeContents(root);
        before.setEnd(range.startContainer, range.startOffset);
        through.selectNodeContents(root);
        through.setEnd(range.endContainer, range.endOffset);
        const start = compact(before.toString()).length, end = compact(through.toString()).length;
        // Compare the complete projection, not a word search: repeated words retain their exact scope.
        if (compact(root.textContent) !== projected || end <= start || !positions[end - 1])
          throw new Error(NH.tr('This preview selection includes a rendered block. Select the text in Visual or Markdown instead.'));
        selection = T.TextSelection.create(doc, positions[start], positions[end - 1] + 1);
      }
      const version = sourceVersion,
        selected = !selection.empty,
        sameTextblock = selected && selection.$from.sameParent(selection.$to) && selection.$from.parent.isTextblock,
        fragment = selected ? doc.slice(selection.from, selection.to, !sameTextblock) : null,
        content = sameTextblock ? T.Fragment.from(selection.$from.parent.copy(fragment.content))
          : fragment?.content.firstChild?.isInline
            ? T.Fragment.from(editor.schema.nodes.paragraph.create(null, fragment.content)) : fragment?.content;
      return {
        text: selected ? conv.serialize(editor.schema.topNodeType.create(null, content)) : markdown,
        selection: selected,
        valid: () => !editor.isDestroyed && sourceVersion === version && editor.state.doc.eq(doc),
        replace: (proposal) => {
          if (editor.isDestroyed || sourceVersion !== version || !editor.state.doc.eq(doc))
            throw new Error(NH.tr('The editor changed. Close this preview and refine the current text.'));
          const parsed = conv.parse(proposal, env());
          let transaction = editor.state.tr;
          if (selected) {
            const inline = parsed.childCount === 1 && parsed.firstChild.isTextblock &&
              selection.$from.sameParent(selection.$to) && selection.$from.parent.isTextblock;
            const slice = inline ? new T.Slice(parsed.firstChild.content, 0, 0) : T.Slice.maxOpen(parsed.content);
            transaction = transaction.replaceRange(selection.from, selection.to, slice);
          } else transaction = transaction.replaceWith(0, doc.content.size, parsed.content);
          refinementOrigins.unshift({ doc, markdown });
          refinementOrigins.length = Math.min(refinementOrigins.length, Number(NH.store.state.settings.undoSteps) || 300);
          let bytes = 0;
          for (let index = 0; index < refinementOrigins.length; index++) {
            bytes += refinementOrigins[index].markdown.length;
            if (bytes > 20 * 1024 * 1024) {
              refinementOrigins.length = index;
              break;
            }
          }
          // Keep refinement separate from typing on both sides of the transaction.
          if (T.closeHistory) transaction = T.closeHistory(transaction);
          editor.view.dispatch(transaction);
          if (T.closeHistory) editor.view.dispatch(T.closeHistory(editor.state.tr));
          flush();
          editor.commands.focus();
        }
      };
    }
    function insertMarkdown(md) {
      const doc = conv.parse(md, env()),
        one = doc.childCount === 1 && doc.firstChild.type.name === 'paragraph';
      const { $from, empty } = editor.state.selection;
      if (empty && doc.childCount === 1 && doc.firstChild.type.name === 'embed' &&
          $from.depth > 1 && /^(listItem|taskItem)$/.test($from.node($from.depth - 1).type.name)) {
        editor.chain().focus().insertContentAt($from.after(), doc.firstChild.toJSON()).run();
        return;
      }
      editor
        .chain()
        .focus()
        .insertContent(one ? doc.firstChild.content.toJSON() : doc.content.toJSON())
        .run();
    }
    // The checkbox item the caret is in: its position, first line's text, whether it is ticked and whether that line is
    // already a link to a task (Make a task in the context bar).
    function taskAt($from) {
      for (let d = $from.depth; d > 0; d--) {
        const node = $from.node(d);

        if (node.type.name !== 'taskItem') continue;

        const first = node.firstChild,
          links = [];
        first &&
          first.forEach((child) =>
            child.marks.forEach((mark) => mark.type.name === 'link' && links.push(mark.attrs.href || ''))
          );
        return {
          pos: $from.before(d),
          text: first ? first.textContent.trim() : '',
          checked: !!node.attrs.checked,
          linked: links.some((href) => /^nh:\/\/item\/\d+$/.test(href))
        };
      }
      return null;
    }
    function context() {
      const s = editor.state;
      return {
        inTable: T.isInTable(s),
        inCode: editor.isActive('codeBlock'),
        inList: RS.inListItem(s.selection.$from),
        task: taskAt(s.selection.$from),
        language: editor.getAttributes('codeBlock').language || ''
      };
    }
    async function link() {
      const { from, to, empty } = editor.state.selection,
        current = editor.getAttributes('link').href;
      const url = await ui.prompt(NH.tr('Link address'), current || 'https://');

      if (!url) return;

      if (!/^(https?:|mailto:)/i.test(url)) return ui.toast(NH.tr('Use an address starting with https:// or mailto:'), true);

      const chain = editor.chain().focus().setTextSelection({ from, to });

      if (empty && !current)
        chain.insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] }).run();
      else chain.extendMarkRange('link').setLink({ href: url }).run();
    }

    // Size, alignment and delete for an image (stored in its address, as Preview reads it).
    const pop = h('div', { class: 'it-pop', contenteditable: 'false' });
    const outside = (e) => {
      if (!pop.contains(e.target)) closeImage();
    };
    const closeImage = () => {
      pop.remove();
      document.removeEventListener('mousedown', outside, true);
    };
    function imagePopup(dom, pos) {
      const node = editor.state.doc.nodeAt(pos);

      if (!node) return;

      const parts = imageParts(node.attrs.src);
      const set = (patch) => {
        const next = { ...parts, ...patch };
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: imageSrc(next) }));
        closeImage();
      };
      const chip = (label, on, fn, title) =>
        h(
          'button',
          {
            type: 'button',
            class: 'chip' + (on ? ' on' : ''),
            title: title || label,
            'aria-label': title || label,
            html: /^<svg/.test(label) ? label : null,
            onmousedown: (e) => e.preventDefault(),
            onclick: fn
          },
          /^<svg/.test(label) ? null : label
        );
      pop.replaceChildren(
        h(
          'div',
          { class: 'row wrap' },
          h('span', { class: 'm sm it-label' }, NH.tr('Size')),
          [
            ['25p', '25%'],
            ['50p', '50%'],
            ['75p', '75%'],
            ['100p', '100%'],
            ['', NH.tr('Auto')]
          ].map(([w, l]) => chip(l, parts.w === w, () => set({ w }), NH.tr('Width {l}', { l: l })))
        ),
        h(
          'div',
          { class: 'row' },
          h('span', { class: 'm sm it-label' }, NH.tr('Align')),
          ['left', 'center', 'right'].map((a) =>
            chip(IC[a], parts.a === a, () => set({ a: parts.a === a ? '' : a }), NH.tr('Align {a}', { a: a }))
          ),
          h('span', { class: 'grow' }),
          ui.btn(
            NH.tr('Delete'),
            () => {
              editor.view.dispatch(editor.state.tr.delete(pos, pos + node.nodeSize));
              closeImage();
            },
            { sm: true, kind: 'danger' }
          )
        )
      );
      document.body.append(pop);
      const r = dom.getBoundingClientRect();
      pop.style.position = 'fixed';
      pop.style.display = 'grid';
      pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8)) + 'px';
      pop.style.top = Math.min(r.bottom + 6, window.innerHeight - pop.offsetHeight - 8) + 'px';
      document.addEventListener('mousedown', outside, true);
    }

    // Links open on click, as in Preview.
    editor.view.dom.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest(LINKSEL);

      if (a && editor.view.dom.contains(a)) {
        e.preventDefault();
        openLink(a);
      }
    });
    // Electron owns text menus so Chromium retains the misspelling target. Preview uses a fallback.
    editor.view.dom.addEventListener('contextmenu', (e) => {
      if (window.nhBridge) return;

      if (e.target.closest && e.target.closest('.rich-embed,.nh-img')) return;

      e.preventDefault();
      const has = !editor.state.selection.empty,
        key = (action) => NH.shortcuts.keyFor(action, { mac: NH.shortcuts.isMac(navigator.platform) });
      const run = (command) => () => {
        editor.commands.focus();
        document.execCommand(command);
      };
      ui.menu(e.clientX, e.clientY, [
        { label: NH.tr('Cut'), shortcut: key('cut'), disabled: !has, onClick: run('cut') },
        { label: NH.tr('Copy'), shortcut: key('copy'), disabled: !has, onClick: run('copy') },
        {
          label: NH.tr('Paste'),
          shortcut: key('paste'),
          onClick: async () => {
            editor.commands.focus();

            if (document.execCommand('paste')) return;

            try {
              editor.commands.insertContent(await navigator.clipboard.readText());
            } catch (err) {
              ui.toast(NH.tr('Press Ctrl+V to paste. The clipboard could not be read from here.'), true);
            }
          }
        },
        { sep: true },
        { label: NH.tr('Select all'), shortcut: key('selectAll'), onClick: () => editor.chain().focus().selectAll().run() }
      ]);
    });

    // What the / @ # [[ nh: menus need from an editor.
    const adapter = {
      el: editor.view.dom,
      before: () => {
        const { $from, empty } = editor.state.selection;
        return empty ? $from.parent.textBetween(0, $from.parentOffset, '\n', '\ufffc') : '';
      },
      deleteBack: (n) => {
        const { from } = editor.state.selection;
        editor.view.dispatch(editor.state.tr.delete(Math.max(0, from - n), from));
      },
      insertMd: (md) => insertMarkdown(md),
      rect: () => {
        const c = editor.view.coordsAtPos(editor.state.selection.from);
        return { left: c.left, bottom: c.bottom };
      },
      save: () => {
        const { from, to } = editor.state.selection;
        return () => editor.chain().focus().setTextSelection({ from, to }).run();
      },
      // The / menu shows Visual-only keys (headings, lists) only here.
      visual: true,
      exec: ([command, value]) => {
        const chain = editor.chain().focus();
        const run = {
          insertUnorderedList: () => chain.toggleBulletList(),
          insertOrderedList: () => chain.toggleOrderedList(),
          insertHTML: () => chain.toggleTodoItem(),
          formatBlock: () =>
            value === 'p'
              ? chain.setParagraph()
              : value === 'blockquote'
                ? chain.toggleBlockquote()
                : RS.inListItem(editor.state.selection.$from)
                  ? chain
                  : chain.toggleHeading({ level: +String(value).slice(1) })
        }[command];

        if (run) run().run();
      }
    };

    return {
      el: editor.view.dom,
      editor,
      adapter,
      load,
      flush,
      insertMarkdown,
      refinementSnapshot,
      link,
      context,
      setRoot: (root) => (entry.root = root),
      setMenu: (m) => (menu = m),
      onContext: (fn) => (onContext = fn),
      focus: () => editor.commands.focus(),
      // A heading is not allowed in a list item; toggleHeading would lift the item out of its list instead.
      run: (name, ...args) =>
        name === 'toggleHeading' && RS.inListItem(editor.state.selection.$from)
          ? false
          : editor.chain().focus()[name](...args).run(),
      currentAlign: () => {
        const { $from } = editor.state.selection;

        for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === 'alignBlock') return $from.node(d).attrs.align;

        return 'left';
      },
      style: (anchor) => {
        const { from, to } = editor.state.selection;
        TF.stylePopup(anchor, readStyle(editor.getAttributes('styled').style || ''), {
          onApply: (style) => {
            const css = TF.styleText(style),
              chain = editor.chain().setTextSelection({ from, to });
            (css ? chain.setMark('styled', { style: css }) : chain.unsetMark('styled')).run();
          },
          onClear: () => editor.chain().setTextSelection({ from, to }).unsetMark('styled').run(),
          onClose: () => editor.chain().focus().setTextSelection({ from, to }).run()
        });
      },
      // Turns the first line of the checkbox item at pos into a link to task id (one undo step).
      linkTask: (pos, id) => {
        const node = editor.state.doc.nodeAt(pos);

        if (!node || node.type.name !== 'taskItem' || !node.firstChild) return false;

        const start = pos + 2,
          end = start + node.firstChild.content.size,
          title = node.firstChild.textContent.trim(),
          link = editor.schema.marks.link.create({ href: 'nh://item/' + id });
        editor.view.dispatch(editor.state.tr.replaceWith(start, end, editor.schema.text(title, [link])));
        // The caret has not moved, so the context bar would not hear that the line is linked now.
        if (onContext) onContext(context());

        return true;
      },
      tableOp: (op) => {
        const chain = editor.chain().focus();

        if (op === 'exit') {
          const { $from } = editor.state.selection;

          for (let d = $from.depth; d > 0; d--)
            if ($from.node(d).type.name === 'table') {
              const after = $from.after(d),
                next = editor.state.doc.nodeAt(after);

              if (next && next.type.name === 'paragraph') chain.setTextSelection(after + 1).run();
              else chain.insertContentAt(after, { type: 'paragraph' }).setTextSelection(after + 1).run();

              return;
            }

          return;
        }

        const run = { row: 'addRowAfter', col: 'addColumnAfter', delrow: 'deleteRow', delcol: 'deleteColumn', deltable: 'deleteTable' }[op];

        if (run) chain[run]().run();
      },
      setLanguage: (lang) => editor.chain().focus().updateAttributes('codeBlock', { language: lang || null }).run(),
      // The heading a link to a part of a note (nh://item/12#agenda) points at.
      heading: (part) => {
        const found = headings().find((x) => x.slug === part),
          el = found && editor.view.nodeDOM(found.pos);
        return el instanceof HTMLElement ? el : null;
      }
    };
  };
  // Closes editors whose page is gone (their ProseMirror view listens on the document while open). Editors made in the
  // last moments are left alone: their page may not be on screen yet.
  NH.RichEditor.release = () =>
    live.forEach((entry) => {
      if (entry.root && !entry.root.isConnected && Date.now() - entry.made > 2000) {
        entry.editor.destroy();
        live.delete(entry);
      }
    });
})();
