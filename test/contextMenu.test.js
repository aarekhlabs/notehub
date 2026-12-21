const test = require('node:test');
const assert = require('node:assert/strict');
const contextMenu = require('../src/main/contextMenu');

function fixture(patch = {}, platform = 'darwin', saved = true) {
  const calls = [], errors = [];
  const contents = {
    replaceMisspelling: (word) => calls.push(['replace', word]),
    send: (channel, action) => calls.push([channel, action]),
    showDefinitionForSelection: () => calls.push(['lookup']),
    session: { addWordToSpellCheckerDictionary: (word) => {
      calls.push(['dictionary', word]);
      if (saved instanceof Error) throw saved;
      return saved;
    } }
  };
  const params = {
    isEditable: true, spellcheckEnabled: true, misspelledWord: 'speling',
    dictionarySuggestions: ['spelling'], selectionText: '', ...patch
  };
  return { menu: contextMenu(contents, params, (message) => errors.push(message), platform), calls, errors };
}

test('spelling uses native clicked-word replacement, dictionary and macOS lookup', () => {
  const { menu, calls, errors } = fixture();
  menu.find((item) => item.label === 'spelling').click();
  menu.find((item) => item.label === 'Add to dictionary').click();
  menu.find((item) => item.label === 'Look up word').click();
  assert.deepEqual(calls, [['replace', 'spelling'], ['dictionary', 'speling'], ['lookup']]);
  assert.deepEqual(errors, []);
  assert.deepEqual(menu.filter((item) => item.role).map((item) => item.role),
    ['cut', 'copy', 'paste', 'selectAll']);
  menu.find((item) => item.label === 'Undo').click();
  menu.find((item) => item.label === 'Redo').click();
  assert.deepEqual(calls.slice(-2), [['editor:shortcut', 'undo'], ['editor:shortcut', 'redo']]);
});

test('suggestions are unique and capped at five; empty suggestions have an explicit state', () => {
  const { menu } = fixture({ dictionarySuggestions: ['a', 'a', 'b', 'c', 'd', 'e', 'f'] });
  assert.deepEqual(menu.slice(0, 5).map((item) => item.label), ['a', 'b', 'c', 'd', 'e']);
  assert.equal(menu.some((item) => item.label === 'f'), false);
  assert.deepEqual(fixture({ dictionarySuggestions: [] }).menu[0],
    { label: 'No suggestions available', enabled: false });
});

test('correct text has no spelling actions; native misspelling wins over the unreliable enabled flag', () => {
  assert.ok(fixture({ spellcheckEnabled: false }).menu.some((item) => item.label === 'Add to dictionary'));
  for (const patch of [{ misspelledWord: '' }, { isEditable: false, selectionText: 'word' }])
    assert.equal(fixture(patch).menu.some((item) => item.label === 'Add to dictionary'), false);
  assert.equal(fixture({}, 'win32').menu.some((item) => item.label === 'Look up word'), false);
  assert.deepEqual(fixture({ isEditable: false, selectionText: '', misspelledWord: '' }).menu, []);
  assert.deepEqual(fixture({ isEditable: false, selectionText: 'word' }, 'linux').menu,
    [{ role: 'copy' }]);
});

test('dictionary rejection and exception surface errors, not successful fallbacks', () => {
  for (const saved of [false, new Error('Disk unavailable')]) {
    const { menu, errors } = fixture({}, 'darwin', saved);
    menu.find((item) => item.label === 'Add to dictionary').click();
    assert.equal(errors.length, 1);
    assert.match(errors[0], /could not be saved/);
  }
});
