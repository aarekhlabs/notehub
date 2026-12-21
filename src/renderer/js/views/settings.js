// Settings page: a menu of sections on the left and the chosen section on the right.
// Each section is its own file in views/settings/ and registers itself in NH.settingsSections.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    ui = NH.ui;
  // [route name, menu label], in menu order.
  const SECTIONS = [
    ['general', NH.tr('General')],
    ['tips', NH.tr('Guided tips')],
    ['language', NH.tr('Language')],
    ['appearance', NH.tr('Appearance')],
    ['storage', NH.tr('Storage')],
    ['editor', NH.tr('Editor')],
    ['ai', NH.tr('AI assistant')],
    ['features', NH.tr('Features')],
    ['documents', NH.tr('Documents')],
    ['calendar', NH.tr('Calendar')],
    ['fields', NH.tr('Fields')],
    ['vault', NH.tr('Vault')],
    ['backup', NH.tr('Backup')],
    ['about', NH.tr('About')]
  ];
  // The breadcrumb names a Settings section with the same label as this menu.
  NH.settingsSectionLabel = (key) => (SECTIONS.find(([k]) => k === key) || [key, key])[1];

  NH.views.settings = function (route) {
    const current = route.arg || 'storage',
      S = () => NH.store.state.settings;
    const page = h('div', { class: 'page' }),
      body = h('div', { class: 'set-sec' });
    const save = async (patch) => {
      try {
        await NH.store.saveSettings(patch);
        draw();
      } catch (e) {
        ui.fail(e);
      }
    };
    const section = NH.settingsSections[current] || NH.settingsSections.storage;

    function draw() {
      clear(body);
      body.append(...section({ S, save, draw }));
      page.querySelectorAll('.nav').forEach((n) => n.classList.toggle('on', n.dataset.k === current));
    }

    const menu = h(
      'div',
      { class: 'set-menu' },
      SECTIONS.map(([key, label]) =>
        h(
          'button',
          { class: 'nav' + (key === current ? ' on' : ''), 'data-k': key, onclick: () => NH.router.go('settings', key) },
          label
        )
      )
    );
    // One grid: eyebrow, title and menu on the left; the section on the right, starting on the title's line.
    page.append(
      h('div', { class: 'set' }, h('div', { class: 'eyebrow set-eyebrow' }, NH.tr('Application')), h('h1', { class: 'set-title' }, NH.tr('Settings')), menu, body)
    );
    draw();
    return page;
  };
})();
