// Bundles Dagre locally for the dependency graph renderer.
const path = require('path');
const esbuild = require('esbuild');

esbuild
  .build({
    stdin: {
      contents:
        "import { graphlib, layout } from '@dagrejs/dagre';\n" +
        'window.NHDagre = { graphlib, layout };',
      resolveDir: path.join(__dirname, '..'),
      sourcefile: 'dagre-entry.js',
      loader: 'js'
    },
    outfile: path.join(__dirname, '..', 'src', 'renderer', 'build', 'dagre.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'chrome120',
    minify: true,
    legalComments: 'eof',
    logLevel: 'warning'
  })
  .then(() => console.log('Dagre bundle written to src/renderer/build/dagre.js'))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
