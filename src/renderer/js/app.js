// App shell: routing and start-up. The pieces live in js/app/ (icons, tooltips, sidebar, workspaces, folders,
// first run, global events); this file loads the settings, builds the page frame and starts the router.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    ui = NH.ui,
    api = NH.api;
  let content,
    current = null;
  NH.app = { searchInput: null };

  NH.applyTheme = () => {
    // light, dark, solarized, or system (follows the operating system until a theme is chosen).
    const t = NH.store.state.settings.theme || 'system';
    const name =
      t === 'system' ? (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t;
    document.documentElement.dataset.theme = name;
    document.documentElement.classList.toggle('dark', name === 'dark');
    // Settings > Features > AI assistant: off hides every AI button (CSS) and closes the assistant's panel.
    const aiOff = NH.store.state.settings.aiEnabled !== true;
    document.documentElement.classList.toggle('ai-off', aiOff);
    if (aiOff && NH.app && NH.app.assistant) NH.app.assistant.close();
    NH.applyAppearance && NH.applyAppearance();
  };

  function render(route) {
    if (current && current.cleanup) current.cleanup();

    document.body.classList.remove('wb-full');
    const name = route.name || NH.store.state.settings.startView || 'dashboard';
    const V = NH.views;
    const map = {
      dashboard: () => V.dashboard(route),
      wiki: () => V.wiki(route),
      gantt: () => V.gantt(route),
      board: () => V.board(route),
      calendar: () => V.calendar(route),
      upcoming: () => V.board(route),
      review: () => V.review(route),
      search: () => V.search(route),
      settings: () => V.settings(route),
      list: () => V.lists(route),
      tags: () => V.tags(route),
      people: () => V.people(route)
    };
    current = (map[name] || (() => V.workspace({ ...route, name })))();
    clear(content);
    content.append(current);
    NH.ui.releaseDetached();
    NHCodeMirror.releaseDetached();
    NH.resources.prune();
    NH.sidebar.draw();
  }

  async function boot() {
    const [settings, vault] = await Promise.all([api.settings.get(), api.vault.status()]);
    NH.store.set({ settings, vault });

    const w = await api.workspaces.list();
    NH.store.set({ workspace: w.current, workspaces: w.workspaces });

    // A language changed or updated since the last start needs one reload, so text built while scripts load follows it.
    if (await NH.i18n.sync(settings.language)) return location.reload();
    NH.util.setCustomKinds(settings.documentTypes);
    api.app
      .info()
      .then((i) => {
        if (i.firstRun) NH.firstRunDialog(i);
        else if (i.workspace && !i.workspaceNamed) NH.nameWorkspaceDialog(i);
        // Files the start-up rebuild could not load; nothing is shown when everything loaded.
        else NH.rebuildReport.check();
      })
      .catch(() => {});
    NH.applyTheme();
    await NH.store.refreshMeta();
    const searchInput = h('input', {
      class: 'search',
      type: 'search',
      placeholder: NH.t('app.search'),
      onkeydown: (e) => {
        if (e.key === 'Enter' && e.target.value.trim()) {
          NH.router.go('search', e.target.value.trim());
          e.target.value = '';
        }
      }
    });
    const sidebar = NH.sidebar.create();
    const nav = NH.navBar();
    NH.app.searchInput = searchInput;
    content = h('div', { class: 'content' });
    // The page and the assistant's panel sit side by side under the top bar.
    const mainBody = h('div', { class: 'main-body' }, content);
    const assistant = NH.aiChat.create(mainBody);
    NH.app.assistant = assistant;
    mainBody.append(assistant.splitter, assistant.panel);
    const sbSplit = ui.splitter({
      target: () => sidebar,
      cssVar: '--sb-w',
      min: 170,
      max: 440,
      def: 240,
      style: { left: 'calc(var(--sb-w, 240px) - 4px)' },
      fold: { host: () => document.querySelector('.app'), cls: 'sb-collapsed', btn: '.sb-toggle' }
    });
    document.getElementById('app').append(
      h(
        'div',
        { class: 'app' },
        sidebar,
        sbSplit,
        h(
          'main',
          { class: 'main' },
          h(
            'div',
            { class: 'topbar' },
            nav.group,
            searchInput,
            h(
              'span',
              { class: 'right' },
              assistant.button,
              NH.helpButton(),
              NH.themeButton(),
              ui.act('settings', () => NH.router.go('settings'))
            )
          ),
          nav.bar,
          mainBody
        )
      )
    );
    NH.wireGlobal();
    NH.navBar.wire();
    {
      const appEl = document.querySelector('.app');
      appEl.append(
        ui.edgeToggle({
          key: 'nh-sb-collapsed',
          cls: 'sb-collapsed',
          host: appEl,
          label: NH.tr('the sidebar'),
          extra: 'sb-toggle'
        })
      );
    }
    NH.store.on(() => NH.sidebar.draw());
    NH.router.start((r) => render(r));
    NH.tips.start();
  }
  boot().catch((e) => {
    document.getElementById('app').textContent = NH.tr('Failed to start: {message}', { message: e.message });
    console.error(e);
  });
})();
