// Settings > Editor: note text, image types, remote images, link previews, editor modes and mentions.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    ui = NH.ui;
  const { row, segmented } = NH.settingsUi;
  const ALL_IMG = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif'],
    DEF_IMG = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'];
  NH.settingsSections.editor = function (ctx) {
    const { S, save } = ctx;
    const s = S();
    const e = NH.editorText(),
      setE = (p) => save({ editorText: { ...e, ...p } });
    const sample = h(
      'div',
      { class: 'ap-sample md-prev' },
      h('h3', null, NH.tr('Sample')),
      h(
        'p',
        null,
        NH.tr('The quick brown fox jumps over the lazy dog. This paragraph shows the font, the size and the space between lines.')
      ),
      h(
        'p',
        null,
        ...NH.trParts('A second paragraph shows the space between paragraphs and the {highlight} color.', {
          highlight: h('mark', null, NH.tr('highlight'))
        })
      )
    );
    return [
      h('h2', null, NH.tr('Editor')),
      row(
        NH.tr('Text size'),
        ui.select(
          [
            { value: '', label: NH.tr('Same as the app') },
            ...[12, 13, 14, 15, 16, 18, 20, 22, 24].map((n) => ({ value: n, label: NH.tr('{n} px', { n: n }) }))
          ],
          e.fontSize || '',
          (v) => setE({ fontSize: v ? Number(v) : null })
        ),
        NH.tr('Applies to Visual, Markdown and Preview.')
      ),
      row(
        NH.tr('Font'),
        ui.select(
          [{ value: '', label: NH.tr('Same as the app') }, ...NH.FONTS.map(([k, l]) => ({ value: k, label: l }))],
          e.fontFace || '',
          (v) => setE({ fontFace: v || null })
        ),
        NH.tr('Fonts that come with the operating system, plus the app font.')
      ),
      row(
        NH.t('appearance.lineHeight'),
        ui.select(
          [1.2, 1.35, 1.5, 1.65, 1.8, 2].map((n) => ({ value: n, label: n + (n === 1.5 ? ' (default)' : '') })),
          e.lineHeight,
          (v) => setE({ lineHeight: Number(v) })
        ),
        NH.tr('The space between lines of text in Visual, Markdown and Preview.')
      ),
      row(
        NH.t('appearance.paraSpacing'),
        ui.select(
          [0, 0.25, 0.5, 0.75, 1, 1.5].map((n) => ({
            value: n,
            label: (n === 0.5 ? NH.tr('{n} line (default)', { n }) : NH.tr('{n} line', { n }))
          })),
          e.paraSpacing,
          (v) => setE({ paraSpacing: Number(v) })
        ),
        NH.tr('The gap above and below each paragraph in Visual and Preview.')
      ),
      row(
        NH.tr('Highlight color'),
        h(
          'div',
          { class: 'swatches set-swatches' },
          NH.textFormat.HIGHLIGHTS.map((c) =>
            h('button', {
              type: 'button',
              class: 'swatch' + (e.highlight === c ? ' on' : ''),
              title: c,
              'aria-label': NH.tr('Highlight color {c}', { c: c }),
              style: { background: c },
              onclick: () => setE({ highlight: c })
            })
          )
        ),
        NH.tr('The color of ==highlighted== text in Visual and Preview. Light yellow by default.')
      ),
      sample,
      h(
        'div',
        null,
        ui.btn(NH.tr('Reset editor text to defaults'), () => save({ editorText: { ...NH.EDITOR_TEXT } }), {
          sm: true,
          text: true
        })
      ),
      row(
        NH.tr('Undo history'),
        ui.select(
          [50, 100, 300, 1000].map((n) => ({ value: n, label: (n === 300 ? NH.tr('{n} steps (default)', { n }) : NH.tr('{n} steps', { n })) })),
          s.undoSteps || 300,
          (v) => save({ undoSteps: Number(v) })
        ),
        NH.tr('How many changes Undo can go back while a note is open. History is also capped at 20 MB of text, so very large notes keep fewer steps. It is cleared when you leave the note.')
      ),
      row(
        NH.tr('Large notes'),
        ui.select(
          [
            { value: 0, label: NH.tr('No warning') },
            { value: 500, label: NH.tr('Above 500 KB') },
            { value: 1024, label: NH.tr('Above 1 MB (default)') },
            { value: 2048, label: NH.tr('Above 2 MB') },
            { value: 5120, label: NH.tr('Above 5 MB') }
          ],
          s.largeNoteKB ?? 1024,
          (v) => save({ largeNoteKB: Number(v) })
        ),
        NH.tr('A note above this size shows a warning and opens in the Markdown tab without colors, because the Visual editor is slow with very large notes. If only Visual is on, you are asked whether to turn Markdown on.')
      ),
      row(
        NH.tr('Image types'),
        h(
          'div',
          { class: 'row wrap' },
          ALL_IMG.map((ext) =>
            h(
              'label',
              { class: 'row' },
              h('input', {
                type: 'checkbox',
                checked: (s.imageTypes || DEF_IMG).includes(ext),
                onchange: (e) => {
                  const cur = new Set(S().imageTypes || DEF_IMG);

                  if (e.target.checked) cur.add(ext);
                  else cur.delete(ext);

                  save({ imageTypes: [...cur] });
                }
              }),
              ext
            )
          )
        ),
        NH.tr('Images of these types can be pasted into notes and shown in Preview. Other image types are saved as files and open in their own app. Web images of other types become links that open in your browser.')
      ),
      row(
        NH.tr('Remote images'),
        h(
          'label',
          { class: 'row' },
          h('input', {
            type: 'checkbox',
            checked: !!s.allowRemoteImages,
            onchange: async (e) => {
              await save({ allowRemoteImages: e.target.checked });

              if (NH.isElectron) {
                ui.toast(NH.tr('Reloading to apply\u2026'));
                setTimeout(() => location.reload(), 700);
              }
            }
          }),
          NH.tr('Show images from web addresses')
        ),
        NH.tr('Off by default. Remote images reveal your IP address to the site and need a connection. When off, they appear as links that open in your browser.')
      ),
      row(
        NH.tr('Link previews'),
        h(
          'label',
          { class: 'row' },
          h('input', {
            type: 'checkbox',
            checked: !!s.linkPreviews,
            onchange: (e) => save({ linkPreviews: e.target.checked })
          }),
          NH.tr('Show the title, description and picture of web links on hover')
        ),
        NH.tr('Off by default. When on, pointing at a web link in a note reads that page from the site, which reveals your IP address to it. Only public web addresses are read. Document links always show a preview.')
      ),
      row(
        NH.tr('Editor'),
        segmented(
          [
            ['visual', NH.tr('Visual')],
            ['markdown', NH.tr('Markdown')],
            ['both', NH.tr('Both')]
          ],
          S().editorModes || 'visual',
          (v) => save({ editorModes: v })
        ),
        NH.tr('Visual lets you write without markdown syntax. Markdown adds the markdown source and a Preview tab. Both shows Visual, Markdown and Preview.')
      ),
      row(
        NH.tr('@ mentions'),
        h(
          'label',
          { class: 'row' },
          h('input', {
            type: 'checkbox',
            checked: S().mentionAddsPerson !== false,
            onchange: (e) => save({ mentionAddsPerson: e.target.checked })
          }),
          NH.tr('Mentioning a person adds them to the item\'s People')
        ),
        NH.tr('Applies to @name and /person in the editor. Turn off to only insert the name.')
      ),
      row(
        NH.tr('Markdown view'),
        segmented(
          [
            ['tabs', NH.tr('Tabs (Markdown, Preview)')],
            ['split', NH.tr('Split (side by side)')]
          ],
          S().editorView,
          (v) => save({ editorView: v })
        ),
        NH.tr('The Markdown tab is always editable. You can also switch from the toggle on any note.')
      )
    ];
  };
})();
