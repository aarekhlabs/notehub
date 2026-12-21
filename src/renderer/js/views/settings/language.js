// Settings > Language: choose a language and install or remove language packs (files in <root>/languages).
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    ui = NH.ui;
  const { row } = NH.settingsUi;
  NH.settingsSections.language = function (ctx) {
    const { S, draw } = ctx;
    const s = S();
    const box = h('div', { class: 'stack-10' }, h('div', { class: 'm' }, NH.tr('Loading...')));
    // Saving the language makes the main process switch; the window reloads so every text follows.
    const choose = async (code) => {
      await NH.store.saveSettings({ language: code });
      location.reload();
    };
    const install = () => {
      const inp = h('input', { type: 'file', accept: '.json,application/json' });
      inp.addEventListener('change', async () => {
        try {
          const p = await NH.i18n.install(JSON.parse(await inp.files[0].text()));
          ui.toast(NH.tr('Installed {name} ({count} texts)', { name: p.name, count: p.count }));

          // Reinstalling the pack in use shows the new text straight away.
          if ((S().language || 'en') === p.code) return location.reload();

          draw();
        } catch (e) {
          ui.fail(e instanceof SyntaxError ? new Error(NH.tr('This file is not valid JSON.')) : e);
        }
      });
      inp.click();
    };
    const template = () => {
      const a = h('a', {
        href: URL.createObjectURL(new Blob([NH.i18n.template()], { type: 'application/json' })),
        download: 'language-pack-template.json'
      });
      document.body.append(a);
      a.click();
      a.remove();
    };
    const total = (NH.i18nCatalog || []).length + Object.keys(NH.i18n.EN).length;

    NH.i18n
      .list()
      .then((langs) => {
        box.replaceChildren(
          row(
            NH.tr('Language'),
            ui.select(
              langs.map((l) => ({ value: l.code, label: l.name })),
              s.language || 'en',
              choose
            ),
            NH.tr(
              'English is built in. Anything a pack does not translate is shown in English. Dates follow the pack’s language. The app reloads when you change it.'
            )
          ),
          row(
            NH.tr('Language packs'),
            h(
              'div',
              { class: 'row wrap' },
              ui.btn(NH.tr('Install a pack from a file…'), install, { sm: true }),
              ui.btn(NH.tr('Download the English template'), template, { sm: true })
            ),
            NH.tr(
              'A pack is a JSON file with a language code (such as fr or pt-BR), a name and the translated text. The template lists all {total} texts: translate the values and keep the English keys. Packs are kept as files in the languages folder of your data folder, for every workspace.',
              { total }
            )
          ),
          ...langs
            .filter((l) => !l.builtIn)
            .map((l) =>
              row(
                l.name,
                h(
                  'div',
                  { class: 'row' },
                  h('span', { class: 'm grow lang-count' }, NH.tr('{code} · {count} of {total} texts', { code: l.code, count: l.count, total })),
                  ui.btn(
                    NH.tr('Remove'),
                    async () => {
                      if (!(await ui.confirm(NH.tr('Remove the {name} pack?', { name: l.name }), NH.tr('Remove')))) return;

                      try {
                        await NH.i18n.remove(l.code);
                      } catch (e) {
                        return ui.fail(e);
                      }

                      if ((S().language || 'en') === l.code) await choose('en');
                      else draw();
                    },
                    { sm: true, kind: 'danger' }
                  )
                )
              )
            )
        );
      })
      .catch((e) => box.replaceChildren(h('div', { class: 'm' }, e.message)));

    return [h('h2', null, NH.t('settings.language')), box];
  };
})();
