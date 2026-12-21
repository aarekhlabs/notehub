# Vendored libraries

- `prism.js`: Prism 1.29.0 (MIT), https://prismjs.com. Colors code blocks. Core with markup, CSS, JavaScript, plus TypeScript, JSON, Python, Bash, SQL, YAML, Java, C#, C, C++, Go, Rust, diff and markdown.
- `turndown.js`, `turndown-plugin-gfm.js`: Turndown 7.2.4 and its GFM plugin (MIT), https://github.com/mixmark-io/turndown. Turn the Visual editor's formatted text back into markdown.
- `gantt/`: Frappe Gantt 1.2.2 (MIT), https://github.com/frappe/gantt. The Gantt chart view. Loaded only when the Gantt page opens.
- `fullcalendar/`: FullCalendar 7.1.3 (MIT), https://fullcalendar.io/. Month, week and day views for tasks, notes and whiteboards; bundled locally with its MIT notice.
- CodeMirror 6 (MIT) is bundled by `npm run build:codemirror` into `src/renderer/build/codemirror.js`, including Markdown, search, folding, offline fence-language parsers and their license notices.
- Tabulator 6.7.1 (MIT) is bundled by `npm run build:tabulator` into `src/renderer/build/tabulator.js`; its base CSS and MIT license are copied into `vendor/tabulator/`.
- `plantuml/`: @plantuml/core 1.2026.9 (MIT, versions 1.2026.6 and later), PlantUML compiled to JavaScript with Viz.js. Draws ```plantuml blocks. About 5 MB, loaded only when a note has one. See its own README and LICENSE.
- `mermaid.min.js`: Mermaid 12.2.0 (MIT), https://github.com/mermaid-js/mermaid. Draws ```mermaid blocks in Preview. About 2.5 MB, so it is loaded only when a note contains a diagram.
- `chart.umd.js`: Chart.js 4.6.1 (MIT), https://github.com/chartjs/Chart.js. Draws the charts on a table's Charts tab and in `chart` blocks. Created by `npm run vendor` and loaded from the app folder only (the CDN fallback and its CSP entry were removed). If it is missing, a simpler built-in drawing is used.
- `wunderbaum/`: Wunderbaum 0.15.0 (MIT), https://github.com/mar10/wunderbaum. The folder tree on Documents > All documents (Tree view). Created by `npm run vendor`. Until it is there, the Tree view uses a simpler built-in tree.
- `bootstrap-icons/`: Bootstrap Icons 1.13.2 (MIT), https://github.com/twbs/icons. The icon font used by Wunderbaum (expand arrows, folder and file icons). The CSS and the `fonts/` folder are copied together by `npm run vendor`.
- `markdown-it.min.js`: markdown-it 15.0.3 (MIT), https://github.com/markdown-it/markdown-it. Browser build used by the renderer. `npm run vendor` copies `node_modules/markdown-it/dist/browser/markdown-it.umd.min.js` here; the same version is listed in `package.json` for Node and tests.

- `gantt/frappe-gantt.umd.js` has two local patches: wider resize handles and drag movement measured from the SVG's left edge. `npm run vendor` reapplies them and fails if the upstream bundle no longer matches; verify dragging after updating Frappe Gantt.

The versions above are the ones in `package-lock.json`. The copies in this folder are refreshed by `npm run vendor`; run it after `npm install` or after changing a dependency, so the browser build and the version used by Node and the tests match.
