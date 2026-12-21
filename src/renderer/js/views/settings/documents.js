// Settings > Documents: where new documents are stored, custom document types and the folders page.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    U = NH.util,
    ui = NH.ui;
  const { row, segmented } = NH.settingsUi;
  NH.settingsSections.documents = function (ctx) {
    const { S, save, draw } = ctx;
    const types = S().documentTypes || [],
      name = h('input', { type: 'text', placeholder: NH.tr('Name, for example Contract'), class: 'w-200' }),
      ext = h('input', {
        type: 'text',
        placeholder: NH.tr('Extensions, for example docx, pdf'),
        class: 'w-260'
      });
    const put = async (arr) => {
      await save({ documentTypes: arr });
      await NH.store.refreshMeta();
      draw();
    };
    const addType = () => {
      const n = name.value.trim(),
        e = ext.value.trim();

      if (!n || !e) return ui.toast(NH.tr('Give the type a name and at least one file extension.'), true);

      if (Object.values(U.RESOURCE_KINDS).some((k) => k.one.toLowerCase() === n.toLowerCase()))
        return ui.toast(NH.tr('A type with that name exists already.'), true);

      put([...types, { label: n, ext: e }]);
    };
    return [
      h('h2', null, NH.t('settings.documents')),
      row(
        NH.tr('Default storage for new documents'),
        segmented(
          [
            ['link', NH.tr('Link only')],
            ['copy', NH.tr('Copy to docs')],
            ['vault', NH.tr('Vault')]
          ],
          S().defaultStorageMode,
          (v) => save({ defaultStorageMode: v })
        ),
        NH.tr('Also used for files you drop onto the window or paste outside a note.')
      ),
      row(
        NH.tr('Document types'),
        h(
          'div',
          { class: 'stack-8' },
          h(
            'div',
            { class: 'm' },
            NH.tr('Built in: {value}.', { value: Object.values(U.RESOURCE_KINDS)
                .filter((k) => !k.custom)
                .map((k) => k.one)
                .join(', ') })
          ),
          ...types.map((x, i) =>
            h(
              'div',
              { class: 'row' },
              h('b', null, x.label),
              h('span', { class: 'm grow' }, x.ext),
              ui.btn(NH.tr('Remove'), () => put(types.filter((_, j) => j !== i)), { sm: true })
            )
          ),
          h('div', { class: 'row wrap' }, name, ext, ui.btn(NH.tr('Add type'), addType, { sm: true, kind: 'primary' }))
        ),
        NH.tr('A type groups documents by file extension and appears in the sidebar under Documents. It takes priority over the built-in types, so files already added are sorted into it straight away.')
      ),
      row(
        NH.tr('Folders'),
        h(
          'div',
          { class: 'row wrap' },
          ui.btn(NH.tr('Open All documents'), () => NH.router.go('resource', 'all'), { sm: true }),
          h('span', { class: 'm' }, NH.tr('{n} folders', { n: (NH.store.state.docFolders || []).length }))
        ),
        NH.tr('Folders group documents and links like a file tree and are managed on the All documents page. Switch it to Tree to see folders with their documents: make, rename and delete folders there, and drag documents onto them. Moving a document into a folder never moves its file.')
      )
    ];
  };
})();
