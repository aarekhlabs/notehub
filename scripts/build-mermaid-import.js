// Builds the lazy-loaded, offline Mermaid-to-Excalidraw converter with its full notices.
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const outfile = path.join(__dirname, '..', 'src', 'renderer', 'build', 'mermaid-to-excalidraw.js');
fs.mkdirSync(path.dirname(outfile), { recursive: true });

function bundleNotices(metafile) {
  const directories = new Set();
  for (const input of Object.keys(metafile.inputs)) {
    if (!input.includes('node_modules/')) continue;
    let directory = path.dirname(path.resolve(input));
    while (!fs.existsSync(path.join(directory, 'package.json'))) {
      const parent = path.dirname(directory);
      if (parent === directory) throw new Error(`Cannot identify bundled package: ${input}`);
      directory = parent;
    }
    directories.add(directory);
  }
  return [...directories].sort().map((directory) => {
    const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
    const files = fs.readdirSync(directory).filter((name) => /^(licen[sc]e|copying)([._-].*)?$/i.test(name));
    if (!files.length) throw new Error(`Missing installed Mermaid converter licence: ${manifest.name}`);
    const text = files.map((file) => fs.readFileSync(path.join(directory, file), 'utf8'))
      .join('\n\n').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '');
    return `\n/*!\n${manifest.name} ${manifest.version}\n${text.replace(/\*\//g, '* /')}\n*/\n`;
  }).join('');
}

esbuild.build({
  entryPoints: [path.join(__dirname, '..', 'src', 'renderer', 'editor', 'mermaidImport.js')],
  outfile,
  bundle: true,
  format: 'iife',
  globalName: 'NHMermaidToExcalidraw',
  platform: 'browser',
  target: 'chrome120',
  minify: true,
  legalComments: 'eof',
  metafile: true,
  logLevel: 'warning'
}).then((result) => {
  fs.appendFileSync(outfile, bundleNotices(result.metafile));
  console.log('Offline Mermaid converter and full installed notices written to src/renderer/build/mermaid-to-excalidraw.js');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
