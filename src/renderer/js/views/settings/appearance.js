// Settings > Appearance: theme, message position, sections layout, text size and font.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    ui = NH.ui;
  const { row, segmented } = NH.settingsUi;
  NH.settingsSections.appearance = function (ctx) {
    const { S, save } = ctx;
    const s = S(),
      a = { ...NH.APPEARANCE, ...(s.appearance || {}) },
      set = (p) => save({ appearance: { ...a, ...p } }),
      tt = NH.t;
    return [
      h('h2', null, tt('settings.appearance')),
      row(
        tt('app.theme'),
        segmented(
          [
            ['light', tt('theme.light')],
            ['dark', tt('theme.dark')],
            ['solarized', tt('theme.solarized')],
            ['system', tt('theme.system')]
          ],
          s.theme || 'system',
          (v) => save({ theme: v })
        ),
        NH.tr('Match system follows the operating system until you choose a theme. The theme button at the top right changes it too.')
      ),
      row(
        NH.tr('Message position'),
        h(
          'div',
          { class: 'row wrap' },
          ui.select(
            [
              ['bottom-right', NH.tr('Bottom right')],
              ['bottom-center', NH.tr('Bottom center')],
              ['bottom-left', NH.tr('Bottom left')],
              ['top-right', NH.tr('Top right')],
              ['top-center', NH.tr('Top center')],
              ['top-left', NH.tr('Top left')]
            ].map(([value, label]) => ({ value, label })),
            s.toastPosition || 'bottom-right',
            async (v) => {
              await save({ toastPosition: v });
              ui.toast(NH.tr('Messages appear here.'));
            }
          )
        ),
        NH.tr('Where messages such as Saved, and errors, appear on the screen.')
      ),
      row(
        NH.tr('Sections on a page'),
        segmented(
          [
            ['bottom', NH.tr('Below the description')],
            ['side', NH.tr('In a pane on the right')]
          ],
          s.sectionsLayout || 'side',
          (v) => save({ sectionsLayout: v })
        ),
        NH.tr('Checklist, documents, linked items, planning, fields and tags. The right pane can be folded away. Applies to items, lists, folders and wiki pages. The default is the pane on the right, which leaves the description the full height of the window.')
      ),
      row(
        tt('appearance.textSize'),
        ui.select(
          [12, 13, 14, 15, 16, 18, 20].map((n) => ({
            value: n,
            label: (n === 14 ? NH.tr('{n} px (default)', { n }) : NH.tr('{n} px', { n }))
          })),
          a.fontSize,
          (v) => set({ fontSize: Number(v) })
        ),
        NH.tr('The text of the whole app. The text of notes has its own settings under Editor.')
      ),
      row(
        tt('appearance.font'),
        ui.select(
          NH.FONTS.map(([k, l]) => ({ value: k, label: l })),
          a.fontFace,
          (v) => set({ fontFace: v })
        ),
        NH.tr('Fonts that come with the operating system, plus the app font.')
      ),
      h(
        'div',
        null,
        ui.btn(tt('appearance.reset'), () => save({ appearance: { ...NH.APPEARANCE } }), { sm: true, text: true })
      )
    ];
  };
})();
