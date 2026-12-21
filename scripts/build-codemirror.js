// Bundles CodeMirror 6 and Markdown language support into an offline renderer script.
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

function bundleNotices(metafile) {
  const directories = new Set();

  for (const input of Object.keys(metafile.inputs)) {
    if (!input.includes('node_modules/')) continue;

    let directory = path.dirname(path.resolve(input));

    while (!fs.existsSync(path.join(directory, 'package.json'))) {
      const parent = path.dirname(directory);

      if (parent === directory) throw new Error('Cannot identify bundled CodeMirror package: ' + input);

      directory = parent;
    }

    directories.add(directory);
  }

  return [...directories]
    .sort()
    .map((directory) => {
      const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8')),
        files = fs.readdirSync(directory).filter((name) => /^(licen[sc]e|copying)([._-].*)?$/i.test(name));

      if (!files.length) throw new Error('Missing installed CodeMirror licence: ' + manifest.name);

      const text = files
        .map((file) => fs.readFileSync(path.join(directory, file), 'utf8'))
        .join('\n\n')
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t]+$/gm, '');
      return '\n/*!\n' + manifest.name + ' ' + manifest.version + '\n' + text.replace(/\*\//g, '* /') + '\n*/\n';
    })
    .join('');
}

esbuild
  .build({
    entryPoints: [path.join(__dirname, '..', 'src', 'renderer', 'editor', 'codemirrorEntry.js')],
    outfile: path.join(__dirname, '..', 'src', 'renderer', 'build', 'codemirror.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'chrome120',
    minify: true,
    legalComments: 'eof',
    metafile: true,
    logLevel: 'warning'
  })
  .then((result) => {
    fs.appendFileSync(path.join(__dirname, '..', 'src', 'renderer', 'build', 'codemirror.js'), bundleNotices(result.metafile));
    console.log('CodeMirror bundle and installed licence notices written to src/renderer/build/codemirror.js');
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });