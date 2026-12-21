// Guided tips: balloons that point at parts of the screen, one after another, the first time you see them.
// Every tip has an id. Once a tip has been shown, its id is remembered (in the app settings, for every workspace)
// and it never appears again. A tip added in a later version has a new id, so it shows up once, on its own.
// Settings > Guided tips turns tips off or on and starts them again from the beginning.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    t = NH.t;
  const q = (sel) => document.querySelector(sel);
  // The first element whose text starts with the given words, among the elements matching sel.
  const byText = (sel, text) =>
    Array.from(document.querySelectorAll(sel)).find((e) => e.textContent.trim().toLowerCase().startsWith(text));
  const lastOf = (sel) => {
    const all = document.querySelectorAll(sel);
    return all[all.length - 1] || null;
  };
  const ITEM_PAGES = ['all', 'type', 'person', 'tag'];

  // The tips, in the order they appear. `route` is a view name (or a list of them, or '*' for every view).
  // `target` is a selector or a function that finds the element; a tip whose target is not on screen is skipped for now
  // and shown later, when the target appears. `side` is the preferred side of the target for the balloon.
  // Text lives in the language strings (tip.<id>.title and tip.<id>.text), so packs can translate it.
  const STEPS = [
    {
      id: 'ai.prompt-images',
      route: '*',
      target: '.ai-image-hint',
      side: 'left',
      title: 'Images in chat',
      text: 'Paste or attach several images and check the thumbnails before sending. Images use the active model and follow this workspace\'s chat history setting.'
    },
    {
      id: 'nav.history',
      route: '*',
      target: '.nav-hist',
      side: 'bottom',
      title: 'Back and Next',
      text: 'Go back to the pages and items you opened, with Alt+Left and Alt+Right (Cmd+[ and Cmd+] on macOS) or the mouse side buttons. Right-click either button for the list of pages.'
    },
    {
      id: 'nav.breadcrumb',
      route: '*',
      target: '.crumbs button.crumb',
      side: 'bottom',
      title: 'Where you are',
      text: 'The path to this page. Click a folder, list or wiki page in it to go straight there; in a long path, … lists the parts that do not fit.'
    },
    {
      id: 'editor.ai-refine',
      route: '*',
      target: '.ai-refine-button',
      side: 'bottom',
      title: 'Refine text',
      text: 'Use the assistant to refine selected text, or the whole body when nothing is selected. Review the proposal and choose Replace; Undo restores your original text.'
    },
    {
      id: 'editor.spelling',
      route: '*',
      target: '.md-visual, .md-src',
      side: 'top',
      title: 'Spelling',
      text: 'In the desktop app, right-click an underlined word for corrections or Add to dictionary. On macOS, Look up word opens the system dictionary.'
    },
    {
      id: 'editor.source-diagrams',
      route: '*',
      target: '.source-diagram-tools',
      side: 'bottom',
      title: 'Diagram source and files',
      text: 'Use Edit source for a live preview, or Create diagram file to keep large diagrams beside the note. Graphviz, WaveDrom, Vega-Lite, nomnoml, svgbob, Bytefield, Mermaid and PlantUML run locally.'
    },
    {
      id: 'editor.page-lists',
      route: '*',
      target: '.nh-pagelist',
      side: 'right',
      title: 'Contents and sub-pages',
      text: 'This list follows the page as you edit: /toc lists its headings and /tosp lists the pages, lists or items under it. Click an entry to go there.'
    },
    {
      id: 'whiteboard.tools',
      route: '*',
      target: '.wb-action-toggle',
      side: 'bottom',
      title: 'Whiteboard tools',
      text: 'The four Notehub icons search saved images, import Mermaid, generate diagrams with AI and manage libraries. Collapse or expand the group to make room.'
    },
    {
      id: 'whiteboard.local-libraries',
      route: '*',
      target: '.wb-library-manager',
      side: 'bottom',
      title: 'Local libraries',
      text: 'Manage reusable Excalidraw libraries here. Enabled libraries appear in the Library panel, and items already placed stay on the drawing if a library is disabled or removed.'
    },
    {
      id: 'whiteboard.images',
      route: '*',
      target: '.wb-image-search',
      side: 'bottom',
      title: 'Images on whiteboards',
      text: 'Search saved Notehub images here. Use Excalidraw’s image tool for local files. Select an inserted image to open its source or refresh it; refresh is one undoable change.'
    },
    {
      id: 'whiteboard.mermaid-import',
      route: '*',
      target: '.wb-mermaid-import',
      side: 'bottom',
      title: 'Import Mermaid',
      text: 'Paste Mermaid source and preview the conversion before inserting it. Flowchart, sequence, class, entity-relationship and state diagrams become editable shapes; other supported types are labeled images.'
    },
    {
      id: 'whiteboard.mermaid-ai',
      route: '*',
      target: '.wb-mermaid-ai',
      side: 'bottom',
      title: 'Generate Mermaid with AI',
      text: 'Describe a diagram and choose the current or a new whiteboard. Review the local preview before inserting it.'
    },
    // Anywhere in the app
    {
      id: 'app.sidebar',
      route: '*',
      target: '.sidebar .brand',
      side: 'right',
      title: 'Your sidebar',
      text: 'Everything is reachable from here: the dashboard, your lists, wikis, documents, people and tags. Sections appear once there is something in them.'
    },
    {
      id: 'app.workspace',
      route: '*',
      target: '.ws-switch',
      side: 'right',
      title: 'Workspaces',
      text: 'A workspace is a separate collection with its own notes, documents and settings. Switch, add or start one from a template here.'
    },
    {
      id: 'app.lists',
      route: '*',
      target: () => byText('.sidebar .nav-sec', 'lists'),
      side: 'right',
      title: 'Lists and folders',
      text: 'Lists hold your notes and tasks. Use + to add a list or a folder. With a list or folder selected, + adds inside it.'
    },
    {
      id: 'app.all-facets',
      route: '*',
      target: '.sidebar .all-tags, .sidebar .all-people',
      side: 'right',
      title: 'All tags and people',
      text: 'People and Tags keep the few you use most, plus starred ones. Open All tags or All people to search the rest.'
    },
    {
      id: 'app.search',
      route: '*',
      target: '.topbar .search',
      side: 'bottom',
      title: 'Search everything',
      text: 'Press Ctrl+K from anywhere, type what you remember, and press Enter. Notes, documents and wiki pages are all searched.'
    },
    {
      id: 'app.assistant',
      route: '*',
      target: '.ai-toggle',
      side: 'bottom',
      title: 'AI assistant',
      text: 'Chat with your own AI about the page you have open, or ask it to set things up. You pick the provider and keep your own key in Settings > AI; Settings > Features can switch AI off.'
    },
    {
      id: 'ai.whiteboard-tools',
      route: '*',
      target: '.ai-input',
      side: 'top',
      title: 'AI whiteboard tools',
      text: 'Ask the assistant to inspect the open whiteboard, insert a library item, or make a canvas change. Changes follow your AI approval settings and can be undone.'
    },
    {
      id: 'app.settings',
      route: '*',
      target: () => lastOf('.sidebar .nav'),
      side: 'right',
      title: 'Settings',
      text: 'Turn on Tables, Wiki and Project management, change the look, and set up backups. Guided tips can be turned off or restarted here.'
    },

    // Dashboard
    {
      id: 'dashboard.today',
      route: 'dashboard',
      target: '.content .page .card',
      side: 'bottom',
      title: 'Today at a glance',
      text: 'Tasks due today, anything overdue, and what you edited recently. Click an item to open it.'
    },
    {
      id: 'dashboard.general',
      route: 'dashboard',
      target: () => byText('.content .page .card', 'recent lists'),
      side: 'top',
      title: 'New notes',
      text: 'Press Ctrl+N (Cmd+N on a Mac) for a new note in the list you have open. With no list open it goes to General. Drop files onto the window to add documents.'
    },

    // Everything, types, people and tags: a list of items beside the open item
    {
      id: 'items.list',
      route: ITEM_PAGES,
      target: '.ws-items',
      side: 'right',
      title: 'Items',
      text: 'The items in this view. Filter and sort them from the bar above, and click one to open it on the right.'
    },
    {
      id: 'items.page',
      route: ITEM_PAGES,
      target: '.ws-detail .detail',
      side: 'left',
      title: 'The item page',
      text: 'Write in the editor and use / to insert a block: a table, a chart, a diagram, an image or a date. Click a date later to change it.'
    },
    {
      id: 'items.noteTemplate',
      route: ITEM_PAGES.concat('list'),
      target: '.note-template',
      side: 'bottom',
      title: 'Note templates',
      text: 'Choose a template to insert its content above your existing text. Nothing is selected by default.'
    },
    {
      id: 'items.uncheckedTasks',
      route: ITEM_PAGES.concat('list'),
      target: '.note-task-action button',
      side: 'top',
      title: 'Tasks from unchecked items',
      text: 'Choose unchecked items to turn into tasks. Each line becomes a link to its task and is ticked when the task is done. In Visual, Make a task does the same for the line you are on.'
    },
    {
      id: 'items.milestones',
      route: ITEM_PAGES.concat('list'),
      target: '.ms-head',
      side: 'top',
      title: 'Milestones',
      text: 'Press + to mark a date between the start and due dates, with a name if you like. They show as diamonds on the Gantt chart, and on the calendar if you turn them on in Settings > Calendar.'
    },
    {
      id: 'items.linkPreview',
      route: ITEM_PAGES.concat('list', 'wiki'),
      target: '.md-prev a.reslink',
      side: 'bottom',
      title: 'Link previews',
      text: 'Point at a document link to see its name, size and a picture preview. Web links can show the page title and picture too: turn on Link previews in Settings > Editor.'
    },
    {
      id: 'items.textStyle',
      route: ITEM_PAGES,
      target: '.md-tools button[aria-label^="Text style"]',
      side: 'bottom',
      title: 'Text style and alignment',
      text: 'Select text and pick its font, size, color and background here; the button beside it aligns paragraphs. Type ==text== to highlight.'
    },
    {
      id: 'items.sections',
      route: ITEM_PAGES.concat('list'),
      target: '.detail .sec-aside, .detail .sections',
      side: 'left',
      title: 'Sections',
      text: 'Checklist, documents, linked items, fields and tags for the open item. Each section can be folded away.'
    },
    {
      id: 'search.syntax',
      route: 'search',
      target: '.search-hint',
      side: 'bottom',
      title: 'Search tricks',
      text: 'Quote words for an exact phrase, put - before a word to leave it out, and narrow with #tag, @person, type: or in:. Wiki pages are searched too.'
    },
    {
      id: 'facets.search',
      route: ['tags', 'people'],
      target: '.facet-q',
      side: 'bottom',
      title: 'Find a tag or person',
      text: 'Type to filter and press Enter to open the first match. Star one to keep it in the sidebar.'
    },
    {
      id: 'person.actions',
      route: 'person',
      target: '.person-actions',
      side: 'bottom',
      title: 'Person actions',
      text: 'Rename a person or delete them here. Deleting a person removes them from their items.'
    },

    // A list or folder
    {
      id: 'list.tree',
      route: 'list',
      target: '.ws-list .ws-items',
      side: 'right',
      title: 'What is in this list',
      text: 'Items and folders inside the list. Right-click a row for more actions, and drag to reorder.'
    },
    {
      id: 'list.page',
      route: 'list',
      target: '.ws-detail .detail',
      side: 'left',
      title: 'Details',
      text: 'The notes for the list or folder itself, and a place for its own documents, links and tags.'
    },

    // Documents
    {
      id: 'docs.bar',
      route: 'resource',
      target: '.dbr-bar',
      side: 'bottom',
      title: 'Documents and folders',
      text: 'Switch between a list and a tree, and make folders. Moving a document into a folder never moves its file.'
    },
    {
      id: 'docs.body',
      route: 'resource',
      target: '.dbr-body',
      side: 'top',
      title: 'Add documents',
      text: 'Drop files here or onto the window. You choose whether a file is copied, linked or kept in the encrypted vault.'
    },

    // Tables (on any page that shows one)
    {
      id: 'table.tabs',
      route: '*',
      target: '.tbl-tabs',
      side: 'bottom',
      title: 'Data, form and charts',
      text: 'Edit rows in a grid, fill them in with a form, and turn the data into charts. Each part has its own tab.'
    },
    {
      id: 'table.look',
      route: '*',
      target: '.tbl-seg',
      side: 'bottom',
      title: 'Grid or sheet',
      text: 'Grid keeps the table readable. Sheet behaves like a spreadsheet, with arrow keys, copy and paste. Nested fields can be shown flat or grouped.'
    },
    {
      id: 'table.filter',
      route: '*',
      target: '.tbl-filter',
      side: 'bottom',
      title: 'Filter rows',
      text: 'Type to narrow the rows. Click a column heading to sort. Tables export to Excel or CSV.'
    },
    {
      id: 'chart.fields',
      route: '*',
      target: '.chb-fields',
      side: 'left',
      title: 'Dimensions and metrics',
      text: 'Drag a green field into Dimension to group rows by it, and a blue one into Metrics to add up a number. Calculated field makes a new value from a formula.'
    },
    {
      id: 'chart.setup',
      route: '*',
      target: '.chb-tabs',
      side: 'left',
      title: 'Setup and style',
      text: 'Setup picks the chart type, the data source, sorting and filters. Style sets stacking, colors, the legend, the axis range and a target line.'
    },

    // Board and calendar
    {
      id: 'board.columns',
      route: ['board', 'upcoming'],
      target: '.bv-main',
      side: 'top',
      title: 'Board view',
      text: 'Tasks arranged in columns. Drag a card to another column to change its status.'
    },
    {
      id: 'calendar.grid',
      route: 'calendar',
      target: '.cal-page .cal',
      side: 'top',
      title: 'Calendar',
      text: 'Tasks sit on their due dates; notes appear on the day they were last updated. Click a day to see everything on it.'
    },
    {
      id: 'calendar.bar',
      route: 'calendar',
      target: '.cal-page .row.wrap',
      side: 'bottom',
      title: 'Move through time',
      text: 'Change the month here. Settings > Calendar chooses which kinds of items appear.'
    },

    // Gantt
    {
      id: 'gantt.chart',
      route: 'gantt',
      target: '.gantt-holder',
      side: 'top',
      title: 'Gantt chart',
      text: 'Tasks drawn from their start date to their due date. Drag a bar to reschedule it, and drag its edge to change the length.'
    },
    {
      id: 'gantt.bar',
      route: 'gantt',
      target: '.gantt-page .row.wrap',
      side: 'bottom',
      title: 'Choose what to plan',
      text: 'Pick the project folder, the zoom level, and whether finished tasks stay on the chart.'
    },

    // Wiki
    {
      id: 'wiki.tree',
      route: 'wiki',
      target: '.ws-list',
      side: 'right',
      title: 'Pages',
      text: 'Wiki pages nest like folders. Add a page inside another page to build a tree.'
    },
    {
      id: 'wiki.sections',
      route: 'wiki',
      target: '.wk-people',
      side: 'top',
      title: 'Tags, people and links',
      text: 'Pages have tags, people and linked items like notes and tasks. Typing @Name or #tag in the page adds them here.'
    },
    {
      id: 'wiki.search',
      route: 'wiki',
      target: '.wk-search',
      side: 'bottom',
      title: 'Search this wiki',
      text: 'Searches only this wiki. To link a page from any note, type [[ or use /wiki.'
    },

    // Weekly review
    {
      id: 'review.steps',
      route: 'review',
      target: '.stepper',
      side: 'bottom',
      title: 'Weekly review',
      text: 'A short walk through last week and the next one: check open tasks and what is overdue, and plan what is next.'
    },

    // Settings
    {
      id: 'settings.menu',
      route: 'settings',
      target: '.set > div:first-child',
      side: 'right',
      title: 'Settings sections',
      text: 'Storage and backup, appearance, language, documents and more. Changes apply as soon as you make them.'
    },
    {
      id: 'settings.features',
      route: 'settings',
      target: '.set .nav[data-k="features"]',
      side: 'right',
      title: 'Optional features',
      text: 'Tables, Wiki, Project management and AI are off until you switch them on here. Switching one off only hides it.'
    },
    {
      id: 'settings.ai',
      route: 'settings',
      target: '.set .nav[data-k="ai"]',
      side: 'right',
      title: 'AI assistant',
      text: 'Switch AI on, then follow the three steps: set up a provider (a key and a model), choose it, and use it. The key is stored by your operating system.'
    },
    {
      id: 'settings.tips',
      route: 'settings',
      target: '.set .nav[data-k="tips"]',
      side: 'right',
      title: 'Guided tips',
      text: 'Turn these balloons off, or start them again from the beginning.'
    }
  ];

  const EN = {
    'tips.ask.title': 'Take a quick tour?',
    'tips.ask.text': 'Short balloons point out what each page does. Each one shows once. You can turn them off any time in Settings.',
    'tips.ask.start': 'Start the tour',
    'tips.ask.no': 'No thanks',
    'tips.next': 'Next',
    'tips.back': 'Back',
    'tips.done': 'Done',
    'tips.skip': 'Skip this page',
    'tips.off': 'Turn off tips',
    'tips.count': '{n} of {total}',
    'settings.tips': 'Guided tips'
  };
  STEPS.forEach((s) => {
    EN['tip.' + s.id + '.title'] = s.title;
    EN['tip.' + s.id + '.text'] = s.text;
  });
  Object.assign(NH.i18n.EN, EN);

  const state = () => NH.store.state.settings.tips || {};
  const cfg = () => ({ enabled: true, asked: false, ...state(), seen: { ...(state().seen || {}) } });
  const persist = (c) => NH.store.saveSettings({ tips: c }).catch(() => {});
  const routeName = () => NH.router.parse().name || NH.store.state.settings.startView || 'dashboard';
  const onRoute = (s, name) => s.route === '*' || [].concat(s.route).includes(name);
  const find = (s) => (typeof s.target === 'function' ? s.target() : q(s.target));
  // A target counts when it has a size and is at least partly on screen.
  const visible = (el) => {
    if (!el || !el.isConnected) return false;

    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };

  let box = null,
    ring = null,
    run = null,
    timer = null,
    routeKey = '';

  const close = () => {
    if (box) box.remove();

    if (ring) ring.remove();

    box = ring = run = null;
  };
  // Put the balloon beside its target, on the preferred side if it fits, and aim the arrow at the target.
  function place(side) {
    const el = find(run.steps[run.i]);

    if (!visible(el)) return false;

    const r = el.getBoundingClientRect(),
      b = box.getBoundingClientRect(),
      gap = 14,
      pad = 8,
      clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
    const fits = {
      right: r.right + gap + b.width <= innerWidth - pad,
      left: r.left - gap - b.width >= pad,
      bottom: r.bottom + gap + b.height <= innerHeight - pad,
      top: r.top - gap - b.height >= pad
    };
    const order = [side, 'bottom', 'right', 'top', 'left'];
    const use = order.find((k) => fits[k]) || 'in';
    let x,
      y;

    if (use === 'right' || use === 'left') {
      x = use === 'right' ? r.right + gap : r.left - gap - b.width;
      y = clamp(r.top + r.height / 2 - b.height / 2, pad, innerHeight - b.height - pad);
      box.style.setProperty('--arrow', clamp(r.top + r.height / 2 - y, 18, b.height - 18) + 'px');
    } else if (use === 'bottom' || use === 'top') {
      y = use === 'bottom' ? r.bottom + gap : r.top - gap - b.height;
      x = clamp(r.left + r.width / 2 - b.width / 2, pad, innerWidth - b.width - pad);
      box.style.setProperty('--arrow', clamp(r.left + r.width / 2 - x, 18, b.width - 18) + 'px');
    } else {
      x = clamp(r.left + 16, pad, innerWidth - b.width - pad);
      y = clamp(r.top + 16, pad, innerHeight - b.height - pad);
    }

    box.dataset.side = use;
    box.style.left = Math.round(x) + 'px';
    box.style.top = Math.round(y) + 'px';
    Object.assign(ring.style, {
      left: r.left - 4 + 'px',
      top: r.top - 4 + 'px',
      width: r.width + 8 + 'px',
      height: r.height + 8 + 'px'
    });
    return true;
  }
  // Show the current step of the running sequence. The tip counts as seen from the moment it appears.
  function show() {
    const s = run.steps[run.i],
      last = run.i === run.steps.length - 1,
      c = cfg();
    c.seen[s.id] = true;
    persist(c);

    if (box) box.remove();

    box = h(
      'div',
      { class: 'tipb', role: 'dialog', 'aria-label': t('tip.' + s.id + '.title', s.title) },
      h(
        'div',
        { class: 'tipb-head' },
        h('b', null, t('tip.' + s.id + '.title', s.title)),
        run.steps.length > 1
          ? h(
              'span',
              { class: 'tipb-n' },
              t('tips.count').replace('{n}', run.i + 1).replace('{total}', run.steps.length)
            )
          : null
      ),
      h('div', { class: 'tipb-text' }, t('tip.' + s.id + '.text', s.text)),
      h(
        'div',
        { class: 'tipb-foot' },
        h(
          'span',
          { class: 'tipb-links' },
          h('button', { type: 'button', class: 'tipb-link', onclick: skipPage }, t('tips.skip')),
          h('button', { type: 'button', class: 'tipb-link', onclick: turnOff }, t('tips.off'))
        ),
        h(
          'span',
          { class: 'tipb-btns' },
          run.i > 0
            ? h('button', { type: 'button', class: 'btn sm', onclick: () => go(-1) }, t('tips.back'))
            : null,
          h(
            'button',
            { type: 'button', class: 'btn sm primary', onclick: () => go(1) },
            last ? t('tips.done') : t('tips.next')
          )
        )
      )
    );

    if (!ring) {
      ring = h('div', { class: 'tipb-ring' });
      document.body.append(ring);
    }

    document.body.append(box);

    if (!place(s.side)) go(1);
  }
  function go(dir) {
    if (!run) return;

    const next = run.i + dir;

    if (next < 0) return;

    if (next >= run.steps.length) return close();

    run.i = next;
    show();
  }
  function skipPage() {
    const c = cfg();
    run.steps.forEach((s) => {
      c.seen[s.id] = true;
    });
    persist(c);
    close();
  }
  function turnOff() {
    const c = cfg();
    c.enabled = false;
    persist(c);
    close();
  }
  // Ask once, before the first tip, whether to take the tour.
  function ask() {
    if (box) return;

    const answer = (on) => {
      const c = cfg();
      c.asked = true;
      c.enabled = on;
      persist(c);
      close();
    };
    box = h(
      'div',
      { class: 'tipb tipb-ask', role: 'dialog', 'aria-label': t('tips.ask.title') },
      h('div', { class: 'tipb-head' }, h('b', null, t('tips.ask.title'))),
      h('div', { class: 'tipb-text' }, t('tips.ask.text')),
      h(
        'div',
        { class: 'tipb-foot' },
        h('span'),
        h(
          'span',
          { class: 'tipb-btns' },
          h('button', { type: 'button', class: 'btn sm', onclick: () => answer(false) }, t('tips.ask.no')),
          h('button', { type: 'button', class: 'btn sm primary', onclick: () => answer(true) }, t('tips.ask.start'))
        )
      )
    );
    document.body.append(box);
  }
  // Runs every second or so: start a sequence when this page has tips that have not been shown yet.
  function tick() {
    const c = cfg(),
      name = routeName(),
      key = name + '/' + NH.router.parse().arg;

    // Leaving the page ends its sequence.
    if (run && key !== routeKey) close();

    routeKey = key;

    if (!c.enabled) return close();

    // Not while a dialog or menu is open, so a tip never covers something being filled in.
    if (q('.modal, .ctxmenu, .pick-pop, .cmd-menu')) return;

    if (run) {
      if (!place(run.steps[run.i].side)) go(1);

      return;
    }

    const todo = STEPS.filter((s) => !c.seen[s.id] && onRoute(s, name) && visible(find(s)));

    if (!todo.length) return;

    if (!c.asked) return ask();

    run = { steps: todo, i: 0 };
    show();
  }
  const setEnabled = async (on) => {
    const c = cfg();
    c.enabled = !!on;
    c.asked = true;
    close();
    await NH.store.saveSettings({ tips: c });
  };
  const reset = async () => {
    close();
    await NH.store.saveSettings({ tips: { enabled: true, asked: true, seen: {} } });
  };

  NH.tips = {
    start() {
      clearInterval(timer);
      timer = setInterval(tick, 900);
      window.addEventListener('resize', () => run && place(run.steps[run.i].side));
      window.addEventListener('hashchange', () => run && close());
    },
    enabled: () => cfg().enabled,
    setEnabled,
    reset,
    // How many tips have been shown, out of all of them.
    progress: () => ({ seen: STEPS.filter((s) => cfg().seen[s.id]).length, total: STEPS.length })
  };
})();
