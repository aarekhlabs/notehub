// Bundles Tabulator and its MIT notice for the offline renderer.
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..');
const build = path.join(root, 'src', 'renderer', 'build');
const vendor = path.join(root, 'src', 'renderer', 'vendor', 'tabulator');

fs.mkdirSync(vendor, { recursive: true });

esbuild
  .build({
    entryPoints: [path.join(root, 'src', 'renderer', 'table', 'entry.js')],
    outfile: path.join(build, 'tabulator.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'chrome120',
    minify: true,
    legalComments: 'eof',
    logLevel: 'warning'
  })
  .then(() => {
    fs.copyFileSync(path.join(root, 'node_modules', 'tabulator-tables', 'dist', 'css', 'tabulator.min.css'), path.join(vendor, 'tabulator.css'));
    fs.copyFileSync(path.join(root, 'node_modules', 'tabulator-tables', 'LICENSE'), path.join(vendor, 'LICENSE'));
    console.log('Tabulator bundle written to src/renderer/build/tabulator.js');
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });