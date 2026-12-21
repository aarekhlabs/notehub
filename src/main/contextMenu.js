// Native spelling retains Chromium's right-click target; history actions use the focused editor.
const { tr } = require('../shared/i18n');
module.exports = function contextMenu(contents, params, onDictionaryError, platform = process.platform) {
  if (!params.isEditable && !params.selectionText) return [];

  const menu = [];
  if (params.isEditable && params.misspelledWord) {
    const suggestions = [...new Set(params.dictionarySuggestions || [])].slice(0, 5);
    menu.push(...suggestions.map((word) => ({
      label: word,
      click: () => contents.replaceMisspelling(word)
    })));
    if (!suggestions.length) menu.push({ label: tr('No suggestions available'), enabled: false });

    menu.push({
      label: tr('Add to dictionary'),
      click: () => {
        try {
          if (!contents.session.addWordToSpellCheckerDictionary(params.misspelledWord))
            onDictionaryError('The word could not be saved to the spelling dictionary.');
        } catch (error) {
          onDictionaryError('The word could not be saved to the spelling dictionary: ' + error.message);
        }
      }
    });
    menu.push({ type: 'separator' });
  }
  if (platform === 'darwin' && (params.selectionText || params.misspelledWord)) {
    menu.push({ label: tr('Look up word'), click: () => contents.showDefinitionForSelection() });
    menu.push({ type: 'separator' });
  }
  menu.push(...(params.isEditable
    ? [
        { label: tr('Undo'), accelerator: 'CommandOrControl+Z', registerAccelerator: false,
          click: () => contents.send('editor:shortcut', 'undo') },
        { label: tr('Redo'), accelerator: 'CommandOrControl+Shift+Z', registerAccelerator: false,
          click: () => contents.send('editor:shortcut', 'redo') },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    // Outside a text field Select all would take the whole window (sidebar, buttons and all), so only Copy is offered.
    : [{ role: 'copy' }]));
  return menu;
};
