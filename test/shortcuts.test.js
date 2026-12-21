const test = require('node:test');
const assert = require('node:assert');
const K = require('../src/shared/shortcuts');

test('shortcuts are written for the keyboard in use', () => {
  assert.equal(K.format('Mod+Shift+Z', false), 'Ctrl+Shift+Z');
  assert.equal(K.format('Mod+Shift+Z', true), 'Cmd+Shift+Z');
  assert.equal(K.format('Mod+Alt+1', true), 'Cmd+Option+1');
  assert.equal(K.format('Mod+.', false), 'Ctrl+.');
  assert.ok(K.isMac('MacIntel') && K.isMac('darwin') && !K.isMac('Win32'));
});

test('Visual-only keys are shown only for the Visual editor', () => {
  assert.equal(K.keyFor('bold', {}), 'Ctrl+B');
  assert.equal(K.keyFor('h2', {}), '');
  assert.equal(K.keyFor('h2', { visual: true }), 'Ctrl+Alt+2');
  assert.equal(K.keyFor('nothing', { visual: true }), '');
});

test('tooltips end with the key', () => {
  assert.equal(K.withKey('Bold', 'bold', { mac: true }), 'Bold (Cmd+B)');
  assert.equal(K.withKey('Table', undefined, {}), 'Table');
  assert.equal(K.withKey('Quote', 'quote', {}), 'Quote');
  assert.equal(K.withKey('Quote', 'quote', { visual: true }), 'Quote (Ctrl+Shift+B)');
});

test('every key the text format handler accepts has an entry', () => {
  for (const action of ['highlight', 'underline', 'superscript', 'subscript', 'alignLeft', 'alignCenter', 'alignRight', 'alignJustify'])
    assert.ok(K.keyFor(action, {}), action);
});
