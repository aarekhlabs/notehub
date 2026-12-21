// Text diagram blocks: offline engines, sanitized previews and conflict-safe file/source editing in every editor mode.
(function () {
  const NH = window.NH, { h } = NH.dom, ui = NH.ui, MD = NH.markdown;
  const LABELS = { graphviz: NH.tr('Graphviz'), wavedrom: NH.tr('WaveDrom'), vegalite: NH.tr('Vega-Lite'), nomnoml: 'nomnoml',
    svgbob: 'svgbob', bytefield: NH.tr('Bytefield'), plantuml: NH.tr('PlantUML'), mermaid: NH.tr('Mermaid') };
  const EXTENSIONS = { graphviz: 'dot', wavedrom: 'json', vegalite: 'json', nomnoml: 'nomnoml',
    svgbob: 'bob', bytefield: 'edn', plantuml: 'puml', mermaid: 'mmd' };
  const EXAMPLES = {
    graphviz: 'digraph G {\n  rankdir=LR;\n  Start -> Decision;\n  Decision -> Finish;\n}',
    wavedrom: '{\n  "signal": [\n    { "name": "clock", "wave": "p......." },\n    { "name": "data", "wave": "x.345x..", "data": ["A", "B", "C"] }\n  ]\n}',
    vegalite: '{\n  "data": { "values": [{ "name": "A", "value": 3 }, { "name": "B", "value": 7 }] },\n  "mark": "bar",\n  "encoding": { "x": { "field": "name", "type": "nominal" }, "y": { "field": "value", "type": "quantitative" } }\n}',
    nomnoml: '[User] -> [Application]\n[Application] -> [Database]',
    svgbob: '+-------+     +--------+\n| Start | --> | Finish |\n+-------+     +--------+',
    bytefield: '(draw-column-headers)\n(draw-box "Header" {:span 4})\n(draw-box "Payload" {:span 12})',
    plantuml: '@startuml\nAlice -> Bob: Hello\nBob --> Alice: Hi\n@enduml',
    mermaid: 'flowchart LR\n  A[Start] --> B{Decision}\n  B -->|Yes| C[Do it]\n  B -->|No| D[Skip]'
  };
  const contexts = new WeakMap(), jobs = new WeakMap(), timers = new WeakMap(), cache = new Map(), exportTargets = new WeakSet();
  let loading = null, svgSequence = 0;
  const translated = (key, fallback) => NH.t('diagrams.' + key, fallback);
  Object.assign(NH.i18n.EN, {
    'diagrams.create': 'Create diagram file', 'diagrams.edit': 'Edit source',
    'diagrams.cancel': 'Cancel', 'diagrams.save': 'Save', 'diagrams.source': 'Diagram source',
    'diagrams.created': 'Diagram file created'
  });
  function engines() {
    if (window.NHDiagramEngines) return Promise.resolve(window.NHDiagramEngines);
    if (!loading)
      loading = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'build/diagrams.js?v=1';
        script.onload = () => window.NHDiagramEngines ? resolve(window.NHDiagramEngines) : reject(new Error(NH.tr('The diagram engines did not load.')));
        script.onerror = () => reject(new Error(NH.tr('Could not load the bundled diagram engines.')));
        document.head.append(script);
      }).catch((error) => { loading = null; throw error; });
    return loading;
  }
  function settings() {
    const style = getComputedStyle(document.body);
    // Diagram engines need portable RGB values; theme tokens may resolve to modern CSS color spaces.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const drawing = canvas.getContext('2d');
    const color = (value) => {
      drawing.clearRect(0, 0, 1, 1);
      drawing.fillStyle = value;
      drawing.fillRect(0, 0, 1, 1);
      const pixel = drawing.getImageData(0, 0, 1, 1).data;
      return '#' + Array.from(pixel.slice(0, 3)).map((channel) => channel.toString(16).padStart(2, '0')).join('');
    };
    return {
      dark: document.documentElement.classList.contains('dark'),
      foreground: color(style.color),
      background: color(style.getPropertyValue('--surface').trim())
    };
  }
  function contextFor(block) {
    for (let parent = block; parent; parent = parent.parentElement)
      if (contexts.has(parent)) return contexts.get(parent);
    return {};
  }
  const requireContext = (context) => {
    if (!context || (!context.itemId && !(context.wiki && context.path)))
      throw new Error(NH.tr('Save this note or open a wiki page before using diagram files.'));
    return context;
  };
  const fileContext = (context) => context?.itemId ? { itemId: context.itemId } :
    context?.wiki && context?.path ? { wiki: context.wiki, path: context.path } : undefined;
  const cleanMessage = (error) => String(error?.message || error)
    .replace(/^Error invoking remote method '[^']+': (Error: )?/, '').split('\n')[0].slice(0, 300);
  // The main process reports in the active language, which the window shares, so its messages are matched translated.
  const isMissing = (error) => [NH.tr('File not found'), NH.tr('Note not found')].some((m) => cleanMessage(error).includes(m));
  const isTaken = (error) => cleanMessage(error).includes(NH.tr('A file already exists at this path; nothing was overwritten'));
  function errorView(target, error, source) {
    target.replaceChildren(h('div', { class: 'mmd-err', role: 'status' }, NH.tr('Diagram error: {cleanMessage}', { cleanMessage: cleanMessage(error) })),
      h('pre', null, source));
  }
  function showSvg(target, svg) {
    target.innerHTML = svg;
    const prefix = 'nh-diagram-' + ++svgSequence + '-', ids = new Map();
    target.querySelectorAll('[id]').forEach((node) => {
      ids.set(node.id, prefix + node.id);
      node.id = prefix + node.id;
    });
    const reference = (value) => value.replace(/url\(\s*(['"]?)#([^)'"\s]+)\1\s*\)/g,
      (match, quote, id) => ids.has(id) ? 'url(#' + ids.get(id) + ')' : match);
    target.querySelectorAll('*').forEach((node) => {
      for (const attribute of Array.from(node.attributes)) {
        if (attribute.name === 'id') continue;
        let value = reference(attribute.value);
        if (['href', 'xlink:href'].includes(attribute.name) && value.startsWith('#') && ids.has(value.slice(1)))
          value = '#' + ids.get(value.slice(1));
        if (['aria-labelledby', 'aria-describedby'].includes(attribute.name))
          value = value.split(/\s+/).map((id) => ids.get(id) || id).join(' ');
        if (value !== attribute.value) node.setAttribute(attribute.name, value);
      }
      if (node.localName === 'style') node.textContent = reference(node.textContent).replace(
        /#([a-zA-Z_][\w-]*)/g, (match, id) => ids.has(id) ? '#' + ids.get(id) : match);
    });
    if (NH.exportSvg && !exportTargets.has(target)) {
      NH.exportSvg.attach(target, 'diagram');
      exportTargets.add(target);
    }
  }
  async function render(kind, source, context, file = '') {
    if (new Blob([source]).size > 2 * 1024 * 1024) throw new Error(NH.tr('Diagram source exceeds 2 MB. Reduce the file size.'));
    const options = settings(), policy = NH.store.state.settings;
    const key = JSON.stringify([kind, source, options, !!policy.allowRemoteImages, policy.imageTypes]);
    const cacheable = kind !== 'vegalite';
    if (cacheable && cache.has(key)) return cache.get(key);
    options.loadData = async (relativePath) => {
      const folder = file.includes('/') ? file.slice(0, file.lastIndexOf('/') + 1) : '';
      return NH.api.diagramFiles.data(requireContext(context), folder + relativePath);
    };
    const raw = kind === 'plantuml' || kind === 'mermaid'
      ? await NH[kind].renderSvg(source, options)
      : await (await engines()).render(kind, source, options);
    const result = NH.sanitize.svg(raw);
    if (cacheable) {
      // Keep the captured theme, but use the policy that actually sanitized this result.
      const current = NH.store.state.settings;
      cache.set(JSON.stringify([kind, source, optionsWithoutLoader(options), !!current.allowRemoteImages, current.imageTypes]), result);
      if (cache.size > 64) cache.delete(cache.keys().next().value);
    }
    return result;
  }
  function optionsWithoutLoader(options) {
    return { dark: options.dark, foreground: options.foreground, background: options.background };
  }
  const infoOf = (block) => MD.diagramInfo(block.dataset.info);
  const sourceOf = (block) => block.dataset[block.dataset.engine] || '';
  async function sourceFile(block, info, context) {
    requireContext(context);
    try {
      return await NH.api.diagramFiles.read(context, info.file);
    } catch (error) {
      if (!isMissing(error) || !sourceOf(block).trim()) throw error;
      try {
        const created = await NH.api.diagramFiles.create(context, info.file, sourceOf(block));
        const host = contextFor(block);
        if (host.onChange) host.onChange(block, block.dataset.info, '');
        return created;
      } catch (creationError) {
        // Two views can seed the same reference concurrently; an existing file always wins.
        if (!isTaken(creationError)) throw creationError;
        return NH.api.diagramFiles.read(context, info.file);
      }
    }
  }
  function notify(block, info, source) {
    const host = contextFor(block);
    if (!host.onChange) throw new Error(NH.tr('This diagram is read-only. Open it in its note editor.'));
    return host.onChange(block, info, source);
  }
  async function createFile(block) {
    try {
      const info = infoOf(block), host = contextFor(block);
      requireContext(host.context);
      if (info.error) throw new Error(info.error);
      const path = await ui.prompt(translated('create', 'Create diagram file'), 'architecture.' + EXTENSIONS[info.kind]);
      if (!path) return;
      if (/["\r\n]/.test(path)) throw new Error(NH.tr('The file name cannot contain quotes or line breaks.'));
      await NH.api.diagramFiles.create(host.context, path, sourceOf(block));
      notify(block, info.kind + ' file="' + path + '"', '');
      ui.toast(translated('created', 'Diagram file created'));
    } catch (error) { ui.fail(error); }
  }
  async function edit(block) {
    try {
      const info = infoOf(block), host = contextFor(block);
      if (!info || info.error) throw new Error(info?.error || NH.tr('Unknown diagram language.'));
      let file = null;
      if (info.file) {
        requireContext(host.context);
        try { file = await NH.api.diagramFiles.read(host.context, info.file); }
        catch (error) {
          if (!isMissing(error)) throw error;
        }
      }
      const textarea = h('textarea', { class: 'source-diagram-input', spellcheck: false,
        'aria-label': translated('source', 'Diagram source') });
      textarea.value = file ? file.source : sourceOf(block) || EXAMPLES[info.kind];
      const preview = h('div', { class: 'source-diagram-preview md-prev' }),
        status = h('div', { class: 'm sm', role: 'status' });
      let sequence = 0, timer = null, closed = false, saving = false;
      const paint = async () => {
        const current = ++sequence;
        try {
          const svg = await render(info.kind, textarea.value, host.context, info.file);
          if (!closed && current === sequence) showSvg(preview, svg);
        } catch (error) {
          if (!closed && current === sequence) errorView(preview, error, '');
        }
      };
      textarea.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(paint, 300); });
      ui.modal({
        title: LABELS[info.kind] + (info.file ? ' \u2014 ' + info.file : ''),
        width: 960,
        body: h('div', { class: 'source-diagram-dialog' },
          h('p', { class: 'm sm' }, info.file ? NH.tr('Source is saved beside the note unless a relative folder is specified.') :
            NH.tr('Edit the source here, or create a diagram file from the block.')),
          h('div', { class: 'source-diagram-panes' }, textarea, preview), status),
        onClose: () => { closed = true; ++sequence; clearTimeout(timer); },
        actions: [
          { label: translated('cancel', 'Cancel') },
          { label: translated('save', 'Save'), kind: 'primary', onClick: async () => {
            if (saving) return false;
            saving = true;
            try {
              if (info.file) {
                if (file) await NH.api.diagramFiles.write(host.context, info.file, textarea.value, file.version);
                else await NH.api.diagramFiles.create(host.context, info.file, textarea.value);
                if (host.onChange && sourceOf(block)) notify(block, block.dataset.info, '');
                mount(block.parentElement);
              } else notify(block, block.dataset.info, textarea.value);
              return true;
            } catch (error) {
              status.textContent = cleanMessage(error);
              ui.fail(error);
              return false;
            } finally { saving = false; }
          } }
        ]
      });
      paint();
      textarea.focus();
    } catch (error) { ui.fail(error); }
  }
  function controls(block, info) {
    const buttons = [ui.btn(translated('edit', 'Edit source'), () => edit(block), { sm: true })];
    if (!info.file) buttons.push(ui.btn(translated('create', 'Create diagram file'), () => createFile(block), { sm: true }));
    const bar = h('div', { class: 'source-diagram-tools' }, ...buttons);
    if (info.file) {
      const link = ui.btn(info.file, () => edit(block), { sm: true });
      link.classList.add('source-diagram-file');
      bar.append(link);
    }
    return bar;
  }
  async function draw(block) {
    const sequence = (jobs.get(block) || 0) + 1;
    jobs.set(block, sequence);
    const info = infoOf(block), host = contextFor(block), source = sourceOf(block);
    const preview = h('div', { class: 'source-diagram-content' });
    try {
      if (!info || info.error) throw new Error(info?.error || NH.tr('Unknown diagram language.'));
      const actual = info.file ? (await sourceFile(block, info, host.context)).source : source;
      const svg = await render(info.kind, actual, host.context, info.file);
      if (jobs.get(block) !== sequence || !block.isConnected) return;
      showSvg(preview, svg);
      block.replaceChildren(controls(block, info), preview);
      block.classList.add('rendered');
      block.classList.remove('failed');
    } catch (error) {
      if (jobs.get(block) !== sequence || !block.isConnected) return;
      errorView(preview, error, source);
      block.replaceChildren(info ? controls(block, info) : h('div'), preview);
      block.classList.add('failed');
      block.classList.remove('rendered');
    } finally {
      if (jobs.get(block) === sequence) block.classList.remove('pending');
    }
  }
  function mount(root, options = {}) {
    if (!root) return;
    if (options.context || options.onChange) contexts.set(root, { ...options, context: fileContext(options.context) });
    const blocks = Array.from(root.querySelectorAll('.source-diagram-block'))
      .filter((block) => !options.kind || block.dataset.engine === options.kind);
    blocks.forEach((block) => block.classList.add('pending'));
    clearTimeout(timers.get(root));
    timers.set(root, setTimeout(() => blocks.forEach((block) => {
      if (block.isConnected) draw(block);
    }), 350));
  }
  NH.sourceDiagrams = { mount, edit, render, EXAMPLES, LABELS };
})();
