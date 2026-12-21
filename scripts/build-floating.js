// Bundles Floating UI locally for context-menu and picker positioning.
const path = require('path');
const esbuild = require('esbuild');

esbuild
  .build({
    stdin: {
      contents:
        "import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';\n" +
        'window.NHFloating = { autoUpdate, computePosition, flip, offset, shift };',
      resolveDir: path.join(__dirname, '..'),
      sourcefile: 'floating-ui-entry.js',
      loader: 'js'
    },
    outfile: path.join(__dirname, '..', 'src', 'renderer', 'build', 'floating.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'chrome120',
    minify: true,
    legalComments: 'eof',
    logLevel: 'warning'
  })
  .then(() => console.log('Floating UI bundle written to src/renderer/build/floating.js'))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
