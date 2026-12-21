const { tr } = require('../../shared/i18n');
const fs = require('fs');
const path = require('path');

// Diagrams embedded in notes are Excalidraw files under the base folder (for example diagrams/diagram-k3f9.excalidraw).
// The note only keeps the relative path. Paths cannot leave the diagrams folder.
module.exports = function createDiagrams({ config }) {
  const root = () => config.dir('diagrams');
  const file = (rel) => {
    const r = String(rel || '').replace(/\\/g, '/');

    if (!/^diagrams\/[\w.-]+\.excalidraw$/.test(r)) throw new Error(tr('Not a diagram file: {r}', { r: r }));

    return path.join(root(), path.basename(r));
  };
  const MAX = 200 * 1024 * 1024;
  return {
    list() {
      try {
        return fs
          .readdirSync(root())
          .filter((n) => /\.excalidraw$/.test(n))
          .map((n) => ({ file: 'diagrams/' + n, mtime: fs.statSync(path.join(root(), n)).mtimeMs }))
          .sort((a, b) => b.mtime - a.mtime);
      } catch (e) {
        return [];
      }
    },
    read(rel) {
      try {
        return fs.readFileSync(file(rel), 'utf8');
      } catch (e) {
        return null;
      }
    },
    write(rel, json) {
      const text = String(json),
        f = file(rel),
        tmp = f + '.tmp';

      if (Buffer.byteLength(text) > MAX) throw new Error(tr('This diagram is larger than 200 MB. Remove some images.'));

      JSON.parse(text);
      fs.mkdirSync(root(), { recursive: true });
      fs.writeFileSync(tmp, text);
      fs.renameSync(tmp, f);
      return { bytes: Buffer.byteLength(text) };
    }
  };
};
