// Copies browser builds of the vendored libraries from node_modules into src/renderer/vendor. Run: npm run vendor
const fs = require('fs');
const path = require('path');
const nm = (...p) => path.join(__dirname, '..', 'node_modules', ...p);
const out = (...p) => path.join(__dirname, '..', 'src', 'renderer', 'vendor', ...p);
const copy = (from, to) => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
};

copy(nm('markdown-it', 'dist', 'browser', 'markdown-it.umd.min.js'), out('markdown-it.min.js'));
copy(nm('mermaid', 'dist', 'mermaid.min.js'), out('mermaid.min.js'));
const ganttFile = out('gantt', 'frappe-gantt.umd.js');
copy(nm('frappe-gantt', 'dist', 'frappe-gantt.umd.js'), ganttFile);
copy(nm('frappe-gantt', 'dist', 'frappe-gantt.css'), out('gantt', 'frappe-gantt.css'));
copy(nm('frappe-gantt', 'license.txt'), out('gantt', 'LICENSE'));
const replaceRequired = (source, before, after) => {
  if (!source.includes(before)) throw new Error('Could not apply Frappe Gantt patch: ' + before);

  return source.replace(before, after);
};
let gantt = fs.readFileSync(ganttFile, 'utf8');
gantt = replaceRequired(gantt, 'const t=this.$bar,e=3;', 'const t=this.$bar,e=12;');
gantt = replaceRequired(
  gantt,
  'Math.abs((l.offsetX||l.layerX)-g)>10',
  'Math.abs((l.clientX-this.$svg.getBoundingClientRect().left)-g)>10'
);
fs.writeFileSync(ganttFile, gantt);

for (const f of ['plantuml.js', 'viz-global.js', 'LICENSE']) copy(nm('@plantuml', 'core', f), out('plantuml', f));

copy(nm('chart.js', 'dist', 'chart.umd.js'), out('chart.umd.js'));
copy(nm('chart.js', 'LICENSE.md'), out('chart.umd.LICENSE.txt'));
// Wunderbaum (the folder tree) and the Bootstrap Icons font it draws its icons with.
const firstOf = (dir, names) => names.map((n) => path.join(dir, n)).find((p) => fs.existsSync(p));
copy(nm('wunderbaum', 'dist', 'wunderbaum.umd.min.js'), out('wunderbaum', 'wunderbaum.umd.min.js'));
copy(nm('wunderbaum', 'dist', 'wunderbaum.css'), out('wunderbaum', 'wunderbaum.css'));
const wl = firstOf(nm('wunderbaum'), ['LICENSE', 'LICENSE.txt', 'LICENSE.md']);

if (wl) copy(wl, out('wunderbaum', 'LICENSE'));

copy(nm('bootstrap-icons', 'font', 'bootstrap-icons.min.css'), out('bootstrap-icons', 'bootstrap-icons.min.css'));

for (const f of ['bootstrap-icons.woff2', 'bootstrap-icons.woff'])
  copy(nm('bootstrap-icons', 'font', 'fonts', f), out('bootstrap-icons', 'fonts', f));

const bl = firstOf(nm('bootstrap-icons'), ['LICENSE', 'LICENSE.txt', 'LICENSE.md']);

if (bl) copy(bl, out('bootstrap-icons', 'LICENSE'));

console.log('Vendored libraries updated.');
