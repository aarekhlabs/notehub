// Translation: every visible text goes through tr(), the catalog lists them all, packs are files, and the core fills placeholders.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const L = require('../scripts/i18n-lib');
const X = require('../scripts/i18n-extract');
const core = require('../src/shared/i18n');
const createLanguages = require('../src/main/services/languages');

// The browser mock and the guided tips keep their own texts (the tips use tip.* keys); the core itself has none.
const OWN_TEXTS = /(core[\\/]mock\.js|components[\\/]tips\.js|shared[\\/]i18n\.js)$/;

test('every interface text in the app goes through tr()', () => {
  const missed = [];

  L.files()
    .filter((f) => !OWN_TEXTS.test(f))
    .forEach((f) => {
      L.scan(fs.readFileSync(f, 'utf8'), f).forEach((l) =>
        missed.push(path.relative(L.ROOT, f) + ':' + l.line + '  ' + JSON.stringify(l.value))
      );
    });
  assert.deepEqual(
    missed,
    [],
    'Wrap these in NH.tr() (window) or tr() (main and shared), or mark a line that is not interface text with // i18n-ignore'
  );
});

test('the catalog of texts is up to date', () => {
  assert.equal(
    fs.readFileSync(X.OUT, 'utf8').replace(/\r\n/g, '\n'),
    X.render(X.catalog()).replace(/\r\n/g, '\n'),
    'Run: node scripts/i18n-extract.js'
  );
});

test('the scanner finds interface text and leaves data alone', () => {
  const found = (src, file = path.join(L.ROOT, 'src/renderer/js/views/x.js')) => L.scan(src, file).map((l) => l.value);

  assert.deepEqual(found("ui.toast('Saved the page');"), ['Saved the page']);
  assert.deepEqual(found("h('button', { title: 'Delete this list' });"), ['Delete this list']);
  assert.deepEqual(found("NH.tr('Saved the page');"), []);
  assert.deepEqual(found("if (mode === 'Visual editor') go();"), []);
  assert.deepEqual(found("el.classList.add('side-pane');"), []);
  assert.deepEqual(found("ui.toast('Saved the page'); // i18n-ignore"), []);
});

test('tr returns the English, or the pack text, and fills named placeholders', () => {
  try {
    assert.equal(core.tr('Save key'), 'Save key');
    assert.equal(core.tr('{n} items', { n: 3 }), '3 items');
    assert.equal(core.fill('{a} and {b}', { a: 'x' }), 'x and {b}');

    core.use('fr', { 'Save key': 'Enregistrer la clé', '{n} items': '{n} éléments', 'Empty': '' });
    assert.equal(core.current(), 'fr');
    assert.equal(core.tr('Save key'), 'Enregistrer la clé');
    assert.equal(core.tr('{n} items', { n: 2 }), '2 éléments');
    assert.equal(core.tr('Empty'), 'Empty', 'an empty translation falls back to English');
    assert.equal(core.tr('Not translated'), 'Not translated');
    assert.equal(core.locale(), 'fr', 'dates follow the pack');

    core.use('en', { 'Save key': 'x' });
    assert.equal(core.tr('Save key'), 'Save key', 'English ignores pack strings');
    assert.equal(core.locale(), undefined, 'English uses the computer language for dates');
  } finally {
    core.use('en');
  }
});

test('only well-formed packs are accepted, keeping text values only', () => {
  assert.equal(core.clean(null), null);
  assert.equal(core.clean({ code: 'fr', name: 'Français' }), null, 'needs strings');
  assert.equal(core.clean({ code: '../x', name: 'X', strings: {} }), null, 'code must be a language code');
  assert.equal(core.clean({ code: 'fr', name: ' ', strings: {} }), null, 'needs a name');
  assert.deepEqual(core.clean({ code: 'pt-BR', name: 'Português', version: '2', strings: { a: 'b', n: 3, o: {} } }), {
    code: 'pt-BR',
    name: 'Português',
    version: 2,
    strings: { a: 'b' }
  });
});

test('language packs are files in the languages folder and the main process follows the active one', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-lang-'));
  const langs = createLanguages({ rootDir: () => root });

  try {
    assert.deepEqual(langs.list(), []);

    const info = langs.install({ code: 'de', name: 'Deutsch', version: 1, strings: { 'English is built in.': 'Englisch ist eingebaut.' } });
    assert.deepEqual(info, { code: 'de', name: 'Deutsch', version: 1, count: 1 });
    assert.ok(fs.existsSync(path.join(root, 'languages', 'de.json')));
    assert.deepEqual(langs.list().map((p) => p.code), ['de']);
    assert.equal(langs.get('de').strings['English is built in.'], 'Englisch ist eingebaut.');

    assert.throws(() => langs.install({ code: 'en', name: 'English', strings: {} }), /English is built in/);
    assert.throws(() => langs.install({ code: 'de', name: 'Deutsch' }), /not a language pack/);
    assert.equal(langs.get('../../app'), null, 'paths outside the folder are refused');

    assert.equal(langs.apply('de'), 'de');
    assert.throws(() => langs.install({ code: 'en', name: 'English', strings: {} }), /Englisch ist eingebaut/);
    assert.equal(langs.apply('xx'), 'en', 'a missing pack means English');
    assert.equal(core.tr('English is built in.'), 'English is built in.');

    // Asked for before the pack is there: it applies once installed, and English returns when it is removed.
    langs.apply('it');
    assert.equal(core.current(), 'en');
    langs.install({ code: 'it', name: 'Italiano', strings: { 'English is built in.': 'L’inglese è incluso.' } });
    assert.equal(core.current(), 'it');
    assert.equal(core.tr('English is built in.'), 'L’inglese è incluso.');
    langs.remove('it');
    assert.equal(core.current(), 'en');

    assert.deepEqual(langs.remove('de'), []);
    assert.equal(langs.get('de'), null);
  } finally {
    core.use('en');
    fs.rmSync(root, { recursive: true, force: true });
  }
});
