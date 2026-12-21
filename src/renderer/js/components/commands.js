// The / menu (commands), @ (people and items) and # (tags) in both editors. An editor gives an adapter (where the caret is, how to delete and insert);
// everything inserted is markdown, so the Visual editor renders it and the Markdown editor shows it as text.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    api = NH.api,
    ui = NH.ui;
  const MERMAID =
    '\n```mermaid\nflowchart LR\n  A[Start] --> B{Decision}\n  B -->|Yes| C[Do it]\n  B -->|No| D[Skip]\n```\n';
  const has = (s, q) => !q || String(s).toLowerCase().includes(q.toLowerCase());
  const linkMd = (x) =>
    x.node
      ? '[' + x.title + '](nh://node/' + x.id + ')'
      : U.isResource(x)
        ? '[' + x.title + '](nh://res/' + x.id + ')'
        : '[[' + x.title + ']]';
  const findAny = async (q) =>
    (q ? await api.search.query(q) : await api.items.list({ limit: 8 })).slice(0, 8).map((x) => ({
      label: x.title,
      sub: x.node ? (x.type === 'folder' ? NH.tr('Folder') : NH.tr('List')) : (U.TYPES[x.type] || {}).label,
      badge: x.node ? x.type : x.type,
      md: linkMd(x),
      node: !!x.node
    }));
  const people = (q, ctx) =>
    NH.store.state.people
      .filter((p) => has(p.name, q))
      .slice(0, 8)
      .map((p) => ({
        label: p.name,
        sub: NH.tr('Person'),
        badge: 'person',
        md: '@' + p.name,
        after: () => ctx.addPerson && ctx.addPerson(p.id)
      }));
  const tags = (q, ctx) => {
    const t = NH.store.state.tags
      .filter((x) => has(x.name, q))
      .slice(0, 8)
      .map((x) => ({
        label: '#' + x.name,
        sub: NH.tr('Tag'),
        badge: 'tag',
        md: '#' + x.name,
        after: () => ctx.addTag && ctx.addTag(x.name)
      }));
    const n = String(q || '')
      .trim()
      .replace(/\s+/g, '-');

    if (n && !NH.store.state.tags.some((x) => x.name.toLowerCase() === n.toLowerCase()))
      t.push({
        label: NH.tr('Create "#{n}"', { n: n }),
        sub: NH.tr('New tag'),
        badge: 'tag',
        md: '#' + n,
        after: () => ctx.addTag && ctx.addTag(n)
      });

    return t;
  };
  // nh: links to anything (an item, list, document, wiki page) or to a heading inside an item: nh:Meeting#Agenda
  const lab = (s) => String(s).replace(/[\[\]]/g, '\\$&');
  async function deepLinks(q) {
    const hash = q.indexOf('#'),
      name = hash < 0 ? q : q.slice(0, hash),
      part = hash < 0 ? null : q.slice(hash + 1);
    const res = (name ? await api.search.query(name) : await api.items.list({ limit: 8 })).slice(0, 8);

    if (part !== null) {
      const it = res.find((x) => !x.node && !U.isResource(x));

      if (!it) return [];

      const full = await api.items.get(it.id);
      return NH.markdown
        .outline((full && full.body) || '')
        .filter((x) => has(x.text, part))
        .slice(0, 10)
        .map((x) => ({
          label: it.title + ' \u203a ' + x.text,
          sub: NH.tr('Part of {value}', { value: (U.TYPES[it.type] || {}).label }),
          badge: it.type,
          md:
            '[' + lab(it.title + ' \u203a ' + x.text) + '](nh://item/' + it.id + '#' + encodeURIComponent(x.slug) + ')'
        }));
    }

    const rows = res.map((x) =>
      x.node
        ? {
            label: x.title,
            sub: x.type === 'folder' ? NH.tr('Folder') : NH.tr('List'),
            badge: x.type,
            md: '[' + lab(x.title) + '](nh://node/' + x.id + ')'
          }
        : U.isResource(x)
          ? { label: x.title, sub: NH.tr('Document'), badge: x.type, md: '[' + lab(x.title) + '](nh://res/' + x.id + ')' }
          : {
              label: x.title,
              sub: NH.tr('{type} \u00b7 add # for a heading', { type: (U.TYPES[x.type] || {}).label }),
              badge: x.type,
              md: '[' + lab(x.title) + '](nh://item/' + x.id + ')'
            }
    );

    if (NH.store.state.settings.wikiEnabled && name)
      (await api.wiki.search(name)).slice(0, 4).forEach((r) =>
        rows.push({
          label: r.title,
          sub: NH.tr('Wiki \u00b7 {path}', { path: r.path }),
          badge: 'note',
          md: NH.wikiLib.link(r.wiki, r.path, r.title)
        })
      );

    return rows;
  }
  const make = (type, ctx) => (q) =>
    q.trim()
      ? [
          {
            label: NH.tr('Create {type} "{value}"', { type: type, value: q.trim() }),
            sub: NH.tr('Added in this list and linked here'),
            badge: type,
            md: async () => {
              const it = await ctx.create(type, q.trim());
              return '[[' + it.title + ']]';
            }
          }
        ]
      : [{ label: NH.tr('Type a title for the new {type}', { type: type }), sub: '', badge: type, md: null }];
  const COMMANDS = (ctx) => [
    ...['graphviz', 'wavedrom', 'vegalite', 'nomnoml', 'svgbob', 'bytefield'].map((kind) => ({
      name: kind, desc: NH.tr('Insert a {value} diagram', { value: NH.sourceDiagrams.LABELS[kind] }),
      md: '\n```' + kind + '\n' + NH.sourceDiagrams.EXAMPLES[kind] + '\n```\n'
    })),
    { name: 'link', desc: NH.tr('Link to an item, document, list or folder'), src: findAny },
    {
      name: 'nh',
      desc: NH.tr('Deep link to any item, list, document, wiki page or heading (or type nh:)'),
      src: async (q) => deepLinks(q)
    },
    {
      name: 'list',
      desc: NH.tr('Link to a list or folder'),
      src: async (q) =>
        NH.store.state.lists
          .filter((l) => has(l.path, q))
          .slice(0, 8)
          .map((l) => ({
            label: l.path,
            sub: l.kind === 'folder' ? NH.tr('Folder') : NH.tr('List'),
            badge: l.kind,
            md: '[' + l.name + '](nh://node/' + l.id + ')'
          }))
    },
    ...(NH.store.state.settings.wikiEnabled
      ? [
          {
            name: 'wiki',
            desc: NH.tr('Link to a wiki page'),
            src: async (q) =>
              (await api.wiki.search(q)).map((r) => ({
                label: r.title,
                sub: r.wiki + ' / ' + r.path,
                badge: 'note',
                md: NH.wikiLib.link(r.wiki, r.path, r.title)
              }))
          }
        ]
      : []),
    { name: 'person', desc: NH.tr('Mention a person'), src: async (q) => people(q, ctx) },
    { name: 'tag', desc: NH.tr('Add a tag'), src: async (q) => tags(q, ctx) },
    { name: 'task', desc: NH.tr('Create a task here'), src: async (q) => make('task', ctx)(q) },
    { name: 'note', desc: NH.tr('Create a note here'), src: async (q) => make('note', ctx)(q) },
    { name: 'date', desc: NH.tr('Pick a date from a calendar'), calendar: true },
    { name: 'toc', desc: NH.tr('Table of contents: the headings of this page'), md: '\n[[_TOC_]]\n' },
    { name: 'tosp', desc: NH.tr('Sub-pages: what is under this wiki page or list'), md: '\n[[_TOSP_]](depth=1)\n' },
    {
      name: 'checklist',
      desc: NH.tr('Checkbox list'),
      md: '- [ ] ',
      v: ['insertHTML', '<ul><li class="task"><input type="checkbox"> </li></ul>']
    },
    { name: 'bullets', desc: NH.tr('Bulleted list'), md: '- ', v: ['insertUnorderedList'], key: 'bullets' },
    { name: 'numbers', desc: NH.tr('Numbered list'), md: '1. ', v: ['insertOrderedList'], key: 'numbers' },
    { name: 'h1', desc: NH.tr('Heading 1'), md: '# ', v: ['formatBlock', 'h1'], key: 'h1' },
    { name: 'h2', desc: NH.tr('Heading 2'), md: '## ', v: ['formatBlock', 'h2'], key: 'h2' },
    { name: 'h3', desc: NH.tr('Heading 3'), md: '### ', v: ['formatBlock', 'h3'], key: 'h3' },
    { name: 'quote', desc: NH.tr('Quote'), md: '> ', v: ['formatBlock', 'blockquote'], key: 'quote' },
    { name: 'table', desc: NH.tr('Table'), md: '\n| Column | Column |\n| --- | --- |\n|  |  |\n' },
    {
      name: 'code',
      desc: NH.tr('Code block'),
      src: async (q) =>
        [
          ['', NH.tr('Plain text')],
          ['javascript', NH.tr('JavaScript')],
          ['typescript', NH.tr('TypeScript')],
          ['json', 'JSON'],
          ['html', 'HTML'],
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
          ['diff', NH.tr('Diff')]
        ]
          .filter(([k, l]) => has(l + k, q))
          .map(([k, l]) => ({ label: l, sub: NH.tr('Code block'), badge: 'note', md: '\n```' + k + '\n\n```\n' }))
    },
    { name: 'divider', desc: NH.tr('Divider'), md: '\n---\n' },
    { name: 'kbd', desc: NH.tr('Keyboard key'), md: '<kbd>Ctrl</kbd>' },
    { name: 'abbr', desc: NH.tr('Abbreviation with a tooltip'), md: '<abbr title="Full name">ABBR</abbr>' },
    { name: 'q', desc: NH.tr('Short quotation in a line'), md: '<q>quote</q>' },
    { name: 'cite', desc: NH.tr('Title of a work'), md: '<cite>Title</cite>' },
    { name: 'dfn', desc: NH.tr('Term being defined'), md: '<dfn>term</dfn>' },
    { name: 'var', desc: NH.tr('Variable'), md: '<var>x</var>' },
    { name: 'samp', desc: NH.tr('Sample output'), md: '<samp>output</samp>' },
    { name: 'mermaid', desc: NH.tr('Mermaid diagram'), md: MERMAID },
    {
      name: 'plantuml',
      desc: NH.tr('PlantUML diagram'),
      md: '\n```plantuml\n@startuml\nAlice -> Bob: Hello\nBob --> Alice: Hi\n@enduml\n```\n'
    },
    { name: 'diagram', desc: NH.tr('Drawing (Excalidraw)'), src: async (q) => NH.diagram.options(q) },
    ...(NH.store.state.settings.tablesEnabled
      ? [
          { name: 'table', desc: NH.tr('Show a table (view only)'), src: async (q) => NH.dataEmbed.options('table', q) },
          { name: 'form', desc: NH.tr('Show a form record (view only)'), src: async (q) => NH.dataEmbed.options('form', q) },
          { name: 'chart', desc: NH.tr('Show a chart (view only)'), src: async (q) => NH.dataEmbed.options('chart', q) }
        ]
      : []),
    ...(ctx.pickImage ? [{ name: 'image', desc: NH.tr('Insert an image'), md: () => ctx.pickImage() }] : [])
  ];

  NH.CommandMenu = function (ad, ctx0) {
    const ctx = { ...ctx0 };
    ctx.create = async (type, title) => {
      const it = await api.items.create({ type, title, listId: ctx0.listId || null });

      if (ctx0.itemId) await api.links.add(ctx0.itemId, it.id);

      await NH.store.refreshMeta();
      ui.toast(NH.tr('Created {type} "{title}"', { type: type, title: title }));
      return it;
    };
    const list = h('div'),
      box = h('div', { class: 'cmd-menu', role: 'listbox' }, list);
    box.style.display = 'none';
    let st = null,
      sel = 0,
      rows = [],
      seq = 0,
      restore = null,
      input = null,
      inserting = false,
      quiet = null;
    const close = () => {
      seq++;
      box.style.display = 'none';
      box.remove();
      st = null;
    };
    const place = () => {
      if (!box.isConnected) document.body.append(box);

      const r = ad.rect(),
        w = 320;
      box.style.display = 'block';
      box.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
      const hgt = box.offsetHeight,
        below = r.bottom + 6;
      box.style.top = (below + hgt > window.innerHeight - 8 ? Math.max(8, r.bottom - hgt - 30) : below) + 'px';
    };
    const draw = () => {
      // The search box stays in place while the results are redrawn, so typing keeps its focus.
      Array.from(box.children).forEach((c) => {
        if (c !== list && c !== input) c.remove();
      });

      if (input && input.parentNode !== box) box.insertBefore(input, list);

      clear(list);

      if (!rows.length)
        list.append(
          h('div', { class: 'm sm', style: { padding: '8px 10px' } }, st && st.panel ? NH.tr('No matches') : NH.tr('No matches'))
        );

      rows.forEach((r, i) =>
        list.append(
          h(
            'div',
            {
              class: 'cmd-row' + (i === sel ? ' on' : ''),
              role: 'option',
              onmousedown: (e) => {
                e.preventDefault();
                accept(i);
              }
            },
            r.cmd
              ? null
              : r.badge && U.TYPES[r.badge]
                ? ui.typeBadge(r.badge)
                : r.badge === 'list' || r.badge === 'folder'
                  ? ui.nodeBadge(r.badge)
                  : h('span', { class: 'cmd-dot' }, r.badge === 'person' ? '@' : r.badge === 'tag' ? '#' : '/'),
            h('span', { class: 'cmd-t' + (r.cmd ? ' cmd-name' : '') }, r.label),
            r.sub ? h('span', { class: 'm sm cmd-s' }, r.sub) : null,
            r.key ? h('kbd', { class: 'cmd-key' }, r.key) : null
          )
        )
      );
      place();
    };
    async function load() {
      const my = ++seq;
      let out = [];

      if (st.stage === 'cmds')
        out = COMMANDS(ctx)
          .filter((c) => has(c.name, st.q))
          .map((c) => ({
            label: '/' + c.name,
            sub: c.desc,
            badge: '/',
            cmd: c,
            key: c.key ? NH.shortcuts.keyFor(c.key, { visual: !!ad.visual, mac: NH.shortcuts.isMac(navigator.platform) }) : ''
          }));
      else if (st.stage === 'live' && st.trig === 'nh:') out = await deepLinks(st.q);
      else if (st.stage === 'live' && st.trig === '@')
        out = [...people(st.q, ctx), ...(st.q ? await findAny(st.q) : [])].slice(0, 9);
      else if (st.stage === 'live') out = tags(st.q, ctx);
      else out = await st.cmd.src(st.q);

      if (my !== seq || !st) return;

      rows = out;
      sel = Math.min(sel, Math.max(0, rows.length - 1));

      if (!rows.length && st.stage !== 'pick') return close();

      draw();
    }
    async function accept(i) {
      const r = rows[i];

      if (!r || !st) return;

      const s = st;

      if (s.stage === 'cmds') {
        ad.deleteBack(s.len);

        if (r.cmd.calendar) {
          close();
          return NH.datePicker(ad);
        }

        if (r.cmd.src) {
          close();
          return openPanel(r.cmd);
        }

        close();

        if (r.cmd.v && ad.exec) return ad.exec(r.cmd.v);

        const md = typeof r.cmd.md === 'function' ? await r.cmd.md() : r.cmd.md;

        if (md) ad.insertMd(md);

        return;
      }

      if (s.stage === 'live') ad.deleteBack(s.len);
      else if (restore) restore();

      close();

      if (r.md == null) return;

      try {
        const md = typeof r.md === 'function' ? await r.md() : r.md;
        inserting = true;
        try {
          ad.insertMd(md);
        } finally {
          inserting = false;
        }

        // The text before the caret now ends with what was picked (@Ana, #tag, nh:...), which matches the trigger again.
        // Remember it so check() keeps the menu closed until the reader types or moves.
        quiet = ad.before();

        if (r.after) r.after();
      } catch (e) {
        ui.fail(e);
      }
    }
    function openPanel(cmd) {
      restore = ad.save();
      st = { stage: 'pick', panel: true, cmd, q: '' };
      sel = 0;
      input = h('input', {
        type: 'text',
        class: 'cmd-in',
        placeholder: cmd.desc + '. Type to search',
        'aria-label': cmd.desc
      });
      input.addEventListener('input', () => {
        st.q = input.value;
        sel = 0;
        load();
      });
      input.addEventListener('keydown', (e) => key(e, true));
      input.addEventListener('blur', () =>
        setTimeout(() => {
          if (st && st.panel && document.activeElement !== input) {
            input = null;
            close();
          }
        }, 150)
      );
      load().then(() => input && input.focus());
      draw();
      setTimeout(() => input && input.focus(), 0);
    }
    function key(e, panel) {
      if (!st || (st.panel && !panel)) return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % Math.max(1, rows.length);
        draw();

        if (input) input.focus();
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        if (!rows.length) return;

        e.preventDefault();
        const had = input;
        input = null;
        accept(sel);

        if (had) had.blur = null;
      } else if (e.key === 'Escape') {
        e.preventDefault();
        const had = st.panel;
        input = null;
        close();

        if (had && restore) restore();
      }
    }
    ad.el.addEventListener('keydown', (e) => key(e, false), true);
    return {
      close: () => {
        input = null;
        close();
      },
      check() {
        if (inserting) return;

        if (!ad.el.isConnected) return close();

        if (st && st.panel) return;

        if (quiet != null) {
          if (ad.before() === quiet) return close();

          quiet = null;
        }

        const nh = /(^|\s)nh:([^\s]{0,40})$/.exec(ad.before());

        if (nh && !/^\/\//.test(nh[2])) {
          const keep0 = st && st.trig === 'nh:' ? sel : 0;
          st = { stage: 'live', trig: 'nh:', q: nh[2], len: nh[2].length + 3 };
          sel = keep0;
          load();
          return;
        }

        const m = /(^|\s)([\/@#])([^\s\/@#]{0,30})$/.exec(ad.before());

        if (!m) return close();

        const keep = st && st.trig === m[2] ? sel : 0;
        st = { stage: m[2] === '/' ? 'cmds' : 'live', trig: m[2], q: m[3], len: m[3].length + 1 };
        sel = keep;
        load();
      }
    };
  };
})();
