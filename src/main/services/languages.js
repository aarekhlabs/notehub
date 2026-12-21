// Language packs, kept as files in <root>/languages/<code>.json next to app.json, so they apply to every workspace and are
// not lost with the window's storage. The main process uses the active pack for its own messages (errors, menus).
const fs = require('fs');
const path = require('path');
const core = require('../../shared/i18n');
const { tr } = core;

module.exports = function createLanguages({ rootDir }) {
  const dir = () => path.join(rootDir(), 'languages');
  // The language the settings ask for, kept so a pack installed or removed later takes effect at once.
  let wanted = 'en';
  const file = (code) => {
    if (!core.CODE.test(String(code || ''))) throw new Error(tr('That is not a language code.'));

    return path.join(dir(), code + '.json');
  };
  const read = (code) => {
    try {
      return core.clean(JSON.parse(fs.readFileSync(file(code), 'utf8')));
    } catch (e) {
      return null;
    }
  };

  return {
    list() {
      let names = [];

      try {
        names = fs.readdirSync(dir()).filter((n) => /\.json$/.test(n));
      } catch (e) {
        names = [];
      }

      return names
        .map((n) => read(n.slice(0, -5)))
        .filter(Boolean)
        .map((p) => ({ code: p.code, name: p.name, version: p.version, count: Object.keys(p.strings).length }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    get(code) {
      return read(code);
    },
    install(json) {
      const p = core.clean(json);

      if (!p) throw new Error(tr('This is not a language pack. It needs a code, a name and a strings list.'));

      if (p.code === 'en') throw new Error(tr('English is built in.'));

      fs.mkdirSync(dir(), { recursive: true });
      fs.writeFileSync(file(p.code), JSON.stringify(p, null, 2));

      if (p.code === wanted) this.apply(wanted);

      return { code: p.code, name: p.name, version: p.version, count: Object.keys(p.strings).length };
    },
    remove(code) {
      try {
        fs.rmSync(file(code), { force: true });
      } catch (e) {
        /* already gone */
      }

      if (code === wanted) this.apply(wanted);

      return this.list();
    },
    // Makes the main process speak the given language (English when the pack is missing).
    apply(code) {
      wanted = code || 'en';
      const p = code && code !== 'en' ? read(code) : null;
      core.use(p ? p.code : 'en', p ? p.strings : null);
      return p ? p.code : 'en';
    }
  };
};
