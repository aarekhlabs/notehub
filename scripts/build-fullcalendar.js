// Bundles FullCalendar Standard and its local layout CSS for the offline renderer.
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..');
const out = path.join(root, 'src', 'renderer', 'vendor', 'fullcalendar');
fs.mkdirSync(out, { recursive: true });

esbuild
  .build({
    entryPoints: [path.join(root, 'src', 'renderer', 'calendar', 'entry.js')],
    outfile: path.join(out, 'fullcalendar.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'chrome120',
    minify: true,
    legalComments: 'eof',
    logLevel: 'warning'
  })
  .then(() => {
    fs.copyFileSync(path.join(root, 'node_modules', 'fullcalendar', 'skeleton.css'), path.join(out, 'fullcalendar.css'));
    fs.copyFileSync(path.join(root, 'node_modules', 'fullcalendar', 'LICENSE.md'), path.join(out, 'LICENSE.md'));
    console.log('FullCalendar bundle written to src/renderer/vendor/fullcalendar/fullcalendar.js');
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });