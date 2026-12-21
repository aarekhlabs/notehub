// Bundles the editor libraries (src/renderer/editor/entry.js) into one classic script, src/renderer/build/tiptap.js,
// which sets window.NHTiptap. Runs before start, pack and dist. Run it by hand with: npm run build:editor
const path = require('path');
const esbuild = require('esbuild');

esbuild
  .build({
    entryPoints: [path.join(__dirname, '..', 'src', 'renderer', 'editor', 'entry.js')],
    outfile: path.join(__dirname, '..', 'src', 'renderer', 'build', 'tiptap.js'),
    bundle: true,
    format: 'iife',
    globalName: 'NHTiptap',
    platform: 'browser',
    target: 'chrome120',
    minify: true,
    legalComments: 'eof',
    logLevel: 'warning'
  })
  .then(() => console.log('Editor bundle written to src/renderer/build/tiptap.js'))
  .catch(() => process.exit(1));
