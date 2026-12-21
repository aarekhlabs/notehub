// Languages in the window. English is built in and is the fallback for anything a pack leaves out.
// Text is looked up by its English: NH.tr('Save key'), with named placeholders NH.tr('Installed {name}', { name }).
// Older code uses dotted keys through NH.t(key, english); a pack may translate either the key or its English.
// Packs are files in <root>/languages (services/languages.js); the active one is mirrored in local storage by the core.
(function () {
  const NH = window.NH;
  const EN = {
    'app.search': 'Search everything (Ctrl+K)',
    'app.help': 'Help',
    'app.theme': 'Theme',
    'theme.light': 'Light',
    'theme.dark': 'Dark',
    'theme.solarized': 'Solarized',
    'theme.system': 'Match system',
    'nav.documents': 'Documents',
    'nav.allDocuments': 'All documents',
    'nav.folders': 'Folders',
    'help.title': 'Quick help',
    'settings.appearance': 'Appearance',
    'settings.language': 'Language',
    'settings.documents': 'Documents',
    'people.deleteConfirm': 'Delete {name}? This removes the person from their items and clears their custom field values.',
    'appearance.textSize': 'Text size',
    'appearance.font': 'Font',
    'appearance.lineHeight': 'Line height',
    'appearance.paraSpacing': 'Space between paragraphs',
    'appearance.reset': 'Reset to defaults',
    'whiteboard.libraries.manage': 'Manage libraries',
    'whiteboard.libraries.title': 'Local libraries',
    'whiteboard.libraries.help': 'Enabled libraries appear in Excalidraw’s Library panel. Items already placed on a whiteboard stay there if you disable or remove a library.',
    'whiteboard.libraries.import': 'Import library',
    'whiteboard.libraries.empty': 'No local libraries yet. Import an .excalidrawlib file to start.',
    'whiteboard.libraries.enable': 'Enable',
    'whiteboard.libraries.disable': 'Disable',
    'whiteboard.libraries.rename': 'Rename',
    'whiteboard.libraries.renameTitle': 'Rename library',
    'whiteboard.libraries.namePlaceholder': 'Library name',
    'whiteboard.libraries.export': 'Export',
    'whiteboard.libraries.exported': 'Library exported',
    'whiteboard.libraries.remove': 'Remove',
    'whiteboard.libraries.removeConfirm': 'Remove “{name}”? Items already on whiteboards stay in place.',
    'whiteboard.libraries.itemCount': 'Items: {n}',
    'whiteboard.libraries.enabled': 'Enabled',
    'whiteboard.libraries.disabled': 'Disabled',
    'whiteboard.libraries.close': 'Close',
    'whiteboard.image.insert': 'Insert image',
    'whiteboard.image.search': 'Search Notehub images',
    'whiteboard.image.searchTitle': 'Choose a Notehub image',
    'whiteboard.image.searchPlaceholder': 'Search by image name, file, or folder',
    'whiteboard.image.loading': 'Loading saved images…',
    'whiteboard.image.count': 'Showing {shown} of {total} images',
    'whiteboard.image.empty': 'No saved images match your search.',
    'whiteboard.image.more': 'Show more images',
    'whiteboard.image.loadError': 'Could not load saved images.',
    'whiteboard.image.openSource': 'Open source',
    'whiteboard.image.refresh': 'Refresh image',
    'whiteboard.image.vaultConfirm': 'This vault image will be copied unencrypted into the whiteboard file. Continue?',
    'whiteboard.mermaid.import': 'Import Mermaid',
    'whiteboard.mermaid.title': 'Import Mermaid source',
    'whiteboard.mermaid.help': 'Paste a Mermaid diagram, preview the conversion, then insert it on this whiteboard.',
    'whiteboard.mermaid.source': 'Mermaid source',
    'whiteboard.mermaid.preview': 'Create preview',
    'whiteboard.mermaid.previewLabel': 'Preview of the converted Mermaid diagram',
    'whiteboard.mermaid.insert': 'Insert diagram',
    'whiteboard.mermaid.ready': 'Preview ready. {n} elements.',
    'whiteboard.mermaid.fallbackNotice':
      'This diagram type is not supported as editable shapes. It will be inserted as a labeled image.',
    'whiteboard.mermaid.fallbackLabel': 'Mermaid diagram image fallback',
    'whiteboard.mermaid.previewFirst': 'Create a preview before inserting the diagram.',
    'whiteboard.mermaid.loadError': 'The local Mermaid converter could not load.',
    'whiteboard.mermaid.loadMissing': 'The local Mermaid converter did not load.',
    'whiteboard.mermaid.sourceRequired': 'Paste Mermaid source before creating a preview.',
    'whiteboard.mermaid.sourceLimit': 'Mermaid source is limited to 50,000 characters.',
    'whiteboard.mermaid.invalidData': 'The Mermaid converter returned invalid image data.',
    'whiteboard.mermaid.invalidImage': 'The Mermaid converter returned an invalid image.',
    'whiteboard.mermaid.externalImage': 'The Mermaid image fallback contains unsupported external content.',
    'whiteboard.mermaid.decodeImage': 'The Mermaid image fallback could not be decoded.',
    'whiteboard.mermaid.imageLimit': 'The Mermaid image fallback exceeds the whiteboard image limits.',
    'whiteboard.mermaid.imageSize': 'The Mermaid image fallback is larger than 10 MB.',
    'whiteboard.mermaid.noElements': 'No diagram elements were produced.',
    'whiteboard.mermaid.invalidPositions': 'The Mermaid converter returned invalid element positions.',
    'whiteboard.mermaid.invalidElements': 'The Mermaid converter returned invalid elements.',
    'whiteboard.mermaid.elementLimit': 'This Mermaid diagram exceeds the 2,000-element import limit.',
    'whiteboard.mermaid.reopen': 'Reopen this whiteboard before importing Mermaid.',
    'whiteboard.mermaid.openNew': 'Open new whiteboard',
    'whiteboard.mermaid.newTitle': 'Mermaid diagram',
    'whiteboard.mermaid.ai.generate': 'Generate with AI',
    'whiteboard.mermaid.ai.title': 'Generate a Mermaid diagram',
    'whiteboard.mermaid.ai.help':
      'Your description and diagram instructions are sent to the active AI provider. The result is converted locally; nothing is inserted until you review the preview.',
    'whiteboard.mermaid.ai.prompt': 'Diagram request',
    'whiteboard.mermaid.ai.target': 'Create the diagram in',
    'whiteboard.mermaid.ai.current': 'Current whiteboard',
    'whiteboard.mermaid.ai.new': 'New whiteboard',
    'whiteboard.mermaid.ai.newTitle': 'New whiteboard title',
    'whiteboard.mermaid.ai.promptRequired': 'Describe the diagram you want to generate.',
    'whiteboard.mermaid.ai.promptLimit': 'Diagram requests are limited to 4,000 characters.',
    'whiteboard.mermaid.ai.titleRequired': 'Enter a title for the new whiteboard.',
    'whiteboard.mermaid.ai.checking': 'Checking the AI provider…',
    'whiteboard.mermaid.ai.unavailable': 'AI generation is available in the desktop app.',
    'whiteboard.mermaid.ai.noProvider': 'No AI provider is active. Set one up in Settings > AI assistant.',
    'whiteboard.mermaid.ai.generating': 'Generating Mermaid source…',
    'whiteboard.mermaid.ai.converting': 'Converting Mermaid source locally…',
    'whiteboard.mermaid.ai.retry':
      'The generated source did not convert. Retrying once with the local converter error.',
    'whiteboard.mermaid.ai.retryInstruction':
      'Your previous Mermaid source failed local conversion. Correct it using this converter error: {error}. Return only Mermaid source, without a Markdown fence or explanation.',
    'whiteboard.mermaid.ai.noSource': 'The AI provider returned no Mermaid source.',
    'whiteboard.mermaid.ai.stale':
      'The whiteboard or workspace changed while the diagram was being prepared. Reopen this whiteboard and try again.'
  };
  const core = NH.i18nCore,
    ACTIVE = 'nh-lang-active';

  // An older dotted key: the pack's entry for the key, or for its English text, or the English itself.
  const t = (key, fallback) => {
    const own = core.lookup(key);

    if (own != null) return own;

    return core.tr(EN[key] || fallback || key);
  };
  const mirror = (p) => {
    try {
      if (p) localStorage.setItem(ACTIVE, JSON.stringify({ code: p.code, strings: p.strings }));
      else localStorage.removeItem(ACTIVE);
    } catch (e) {
      /* quota */
    }
  };
  const stored = () => {
    try {
      return JSON.parse(localStorage.getItem(ACTIVE));
    } catch (e) {
      return null;
    }
  };
  NH.i18n = {
    t,
    tr: core.tr,
    fill: core.fill,
    EN,
    current: core.current,
    // For dates and numbers: the pack's language, or the computer's when English is chosen.
    locale: core.locale,
    // At start: makes the window use the saved language. True when it changed, and the window must reload to show it.
    async sync(code) {
      code = code || 'en';

      const before = stored();
      let p = null;

      if (code !== 'en')
        try {
          p = await NH.api.languages.get(code);
        } catch (e) {
          p = null;
        }

      const same = p ? !!before && before.code === p.code && JSON.stringify(before.strings) === JSON.stringify(p.strings) : !before;
      mirror(p);
      core.use(p ? p.code : 'en', p ? p.strings : null);
      document.documentElement.lang = p ? p.code : 'en';
      return !same;
    },
    async list() {
      return [{ code: 'en', name: 'English', builtIn: true }, ...(await NH.api.languages.list())];
    },
    install: (json) => NH.api.languages.install(json),
    remove: (code) => NH.api.languages.remove(code),
    // Every text there is to translate: the older dotted keys with their English, then each English text as its own key.
    template() {
      const strings = {};
      Object.keys(EN)
        .sort()
        .forEach((k) => {
          strings[k] = EN[k];
        });
      (NH.i18nCatalog || []).forEach((text) => {
        strings[text] = text;
      });
      return JSON.stringify({ code: 'xx', name: 'Language name', version: 1, strings }, null, 2);
    }
  };
  NH.t = t;
  NH.tr = core.tr;
  // A translated sentence with formatted pieces inside it: NH.trParts('Did you mean {word}?', { word: button }) gives
  // ['Did you mean ', button, '?'] to pass to h(). Pieces may be nodes or text.
  NH.trParts = (text, parts) =>
    core
      .tr(text)
      .split(/\{([A-Za-z0-9_]+)\}/)
      .map((piece, i) => (i % 2 ? (parts && piece in parts ? parts[piece] : '{' + piece + '}') : piece))
      .filter((piece) => piece !== '');
})();
