// Builds the lazy-loaded, app-owned diagram bundle, including offline Graphviz and Svgbob WASM.
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const outfile = path.join(__dirname, '..', 'src', 'renderer', 'build', 'diagrams.js');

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
    if (!files.length) throw new Error(`Missing installed diagram licence: ${manifest.name}`);
    const text = files.map((file) => fs.readFileSync(path.join(directory, file), 'utf8'))
      .join('\n\n').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '');
    return `\n/*!\n${manifest.name} ${manifest.version}\n${text.replace(/\*\//g, '* /')}\n*/\n`;
  }).join('');
}

const inlineSvgbob = {
  name: 'inline-svgbob-wasm',
  setup(build) {
    build.onResolve({ filter: /^wavedrom\/lib\/render-any\.js$/ }, () => {
      return { path: path.join(path.dirname(require.resolve('wavedrom')), 'render-any.js') };
    });
    // Nomnoml's unused Node-only compileFile helper shares its browser distribution with renderSvg.
    build.onResolve({ filter: /^(fs|path)$/ }, ({ path: name }) => ({ path: name, namespace: 'no-node-files' }));
    build.onLoad({ filter: /.*/, namespace: 'no-node-files' }, () => ({
      contents: `const deny = () => { throw new Error('Diagram filesystem imports are disabled.'); };
module.exports = { readFileSync: deny, resolve: deny, join: deny, dirname: deny };`,
      loader: 'js'
    }));
    build.onLoad({ filter: /svgbob_wasm_bg\.wasm$/ }, ({ path: filename }) => {
      const bytes = fs.readFileSync(filename);
      const module = new WebAssembly.Module(bytes);
      if (WebAssembly.Module.imports(module).length) throw new Error('Svgbob WASM unexpectedly has external imports.');
      const exports = WebAssembly.Module.exports(module).map(({ name }) => {
        return `export const ${name} = instance.exports.${name};`;
      }).join('\n');
      return {
        contents: `const bytes = Uint8Array.from(atob(${JSON.stringify(bytes.toString('base64'))}), c => c.charCodeAt(0));
const instance = new WebAssembly.Instance(new WebAssembly.Module(bytes), {});
${exports}`,
        loader: 'js'
      };
    });
  }
};

esbuild.build({
  entryPoints: [path.join(__dirname, '..', 'src', 'renderer', 'editor', 'diagramEngines.js')],
  outfile,
  bundle: true,
  format: 'iife',
  globalName: 'NHDiagramEngines',
  platform: 'browser',
  target: 'chrome120',
  minify: true,
  legalComments: 'eof',
  metafile: true,
  plugins: [inlineSvgbob],
  logLevel: 'warning'
}).then((result) => {
  fs.appendFileSync(outfile, bundleNotices(result.metafile));
  console.log('Offline diagram bundle and full installed notices written to src/renderer/build/diagrams.js');
})
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
