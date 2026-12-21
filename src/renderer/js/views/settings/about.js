// Settings > About: version, platform, paths, and the licence list.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    api = NH.api;
  NH.settingsSections.about = function () {
    const box = h('div', { class: 'tree' }, NH.tr('Loading…'));
    const timer = setTimeout(() => {
      if (box.textContent === 'Loading…') box.textContent = NH.tr('App details did not load. Try reloading Note Hub.');
    }, 5000);
    api.app
      .info()
      .then(
        (i) => {
          box.textContent =
            NH.tr('Version   {value}\nPlatform  {platform}\nBase      {baseDir}\nDatabase  {dbFile}', { value: (i.fullVersion || i.version), platform: i.platform, baseDir: i.baseDir, dbFile: i.dbFile });
        },
        (e) => {
          box.textContent = NH.tr('App details unavailable: {value}', { value: (e && e.message ? e.message : NH.tr('unknown error')) });
        }
      )
      .finally(() => clearTimeout(timer));
    // Licences: Note Hub's own and the libraries it uses (data loaded when this page opens).
    const lic = h(
      'div',
      { class: 'stack-12' },
      h('div', { class: 'm' }, NH.tr('Loading licences\u2026'))
    );
    const libLink = (href, label) => h('a', { href, title: href, target: '_blank', rel: 'noreferrer' }, label);
    const show = () => {
      const d = window.NH_LICENSES;
      clear(lic);
      const text = (t) =>
        h(
          'pre',
          { class: 'fp-text', style: { maxHeight: '260px', marginTop: '6px' } },
          t || NH.tr('No licence text was found. See the project link.')
        );
      lic.append(
        h('h3', { style: { margin: '8px 0 0' } }, NH.tr('Licence')),
        h('div', null, ...NH.trParts('Note Hub is released under the {licence} licence.', { licence: h('b', null, d.app.license) })),
        h(
          'details',
          null,
          h('summary', { class: 'pointer' }, NH.tr('Show the licence text')),
          text(d.app.text)
        ),
        h('h3', { style: { margin: '14px 0 0' } }, NH.tr('Third-party libraries')),
        h(
          'div',
          { class: 'm sm' },
          NH.tr('Note Hub is built on these open-source libraries. Each keeps its own licence, and all allow commercial use.')
        ),
        // By name, as people look them up; the catalog keeps its own grouping by purpose.
        ...[...d.libs].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })).map((l) =>
          h(
            'details',
            { class: 'card', style: { padding: '8px 12px' } },
            h(
              'summary',
              {
                style: { cursor: 'pointer', display: 'flex', gap: '8px', alignItems: 'baseline', flexWrap: 'wrap' }
              },
              h('b', null, l.name),
              h('span', { class: 'm sm' }, l.version),
              h('span', { class: 'right sm' }, l.license)
            ),
            h('div', { class: 'm sm mt-6' }, l.use),
            h(
              'div',
              { class: 'lib-links sm' },
              // A project whose website is its repository gets one link.
              l.url !== l.repository ? libLink(l.url, NH.tr('Website')) : null,
              libLink(l.repository, NH.tr('Source code'))
            ),
            text(l.text)
          )
        )
      );
    };

    if (window.NH_LICENSES) show();
    else {
      const s = document.createElement('script');
      s.src = 'licenses/data.js?v=5';
      s.onload = show;
      s.onerror = () => {
        lic.textContent = NH.tr('The licence list could not be loaded.');
      };
      document.head.append(s);
    }

    return [h('h2', null, NH.tr('About')), box, lic];
  };
})();
