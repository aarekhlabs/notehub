// Builds Excalidraw's ESM package and stylesheet into offline browser assets.
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const bundle = path.join(__dirname, '..', 'src', 'renderer', 'build', 'excalidraw.js');

esbuild
  .build({
    entryPoints: [path.join(__dirname, '..', 'src', 'renderer', 'editor', 'excalidrawEntry.js')],
    outdir: path.dirname(bundle),
    entryNames: 'excalidraw',
    assetNames: 'excalidraw-assets/[name]-[hash]',
    loader: { '.woff2': 'file' },
    bundle: true,
    format: 'iife',
    platform: 'browser',
    conditions: ['production'],
    target: 'chrome120',
    minify: true,
    legalComments: 'eof',
    logLevel: 'warning'
  })
  .then(() => {
    fs.writeFileSync(bundle, fs.readFileSync(bundle, 'utf8').replace(/[ \t]+$/gm, ''));
    console.log('Excalidraw bundle written to src/renderer/build/excalidraw.js');
  })
  .catch(() => process.exit(1));