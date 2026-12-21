---
name: notehub-conventions
description: General rules for every Note Hub change. Code layout, the NH global, script loading and cache numbers, DOM building, formatting, tests, docs, and the checklist to run before finishing. Read first for any task.
---

# Conventions

## Layout

```
src/main/        Electron main process (CommonJS): main.js, preload.js, ipc.js, config.js, db/, repos/, services/
src/shared/      Pure code used by main, renderer and tests. UMD wrapper, no DOM, no Electron
src/renderer/
  index.html     Loads every script and stylesheet in a fixed order
  styles/        brightaccess.css (tokens), tokens.css (aliases), themes.css, app.css, tips.css, docbox.css, utilities.css
  js/core/       dom, icons, store, i18n, mock, api, router
  js/components/ Reusable pieces (ui, editors, tables, panels, dialogs ...)
  js/views/      One file per page; settings/ holds one file per Settings section
  js/app/        Shell pieces: tooltips, sidebar, workspaces, folders, firstRun, globalEvents
  js/app.js      Start-up and routing only
  vendor/        Third-party code. Never edit
templates/       workspaces/<name>/ starter packages; notes/<name>.json body templates
contrib/         Library catalog and the unchanged third-party licence texts
test/            node --test unit tests for src/shared and file services
docs/public/     Help for people using the app (no implementation details)
docs/developer/  Architecture, data model, settings reference and development notes
```

## Renderer code

- Classic scripts in an IIFE: `(function () { const NH = window.NH, { h } = NH.dom; ... })();`. Export by assigning to `NH` (`NH.Thing = ...`). No `import`, no `require` in app scripts.
- The Visual editor libraries (TipTap, ProseMirror, DOMPurify) are imported in `src/renderer/editor/entry.js` and bundled by esbuild (`scripts/build-editor.js`) into `src/renderer/build/tiptap.js`, a classic script setting `window.NHTiptap`.
- Floating UI is bundled by `scripts/build-floating.js` into `src/renderer/build/floating.js` and exposed as `window.NHFloating`; `ui.js` and `pickField.js` use its positioning functions without its interaction or popup abstractions.
- ExcelJS's local browser distribution is copied by `scripts/build-xlsx.js` into `src/renderer/build/exceljs.js`. `shared/xlsx.js` uses it for workbooks and keeps the existing JSZip helper for CSV archives.
- Dagre is bundled by `scripts/build-dagre.js` into `src/renderer/build/dagre.js`; only `components/depGraph.js` uses its graph layout for task dependencies.
- Build DOM with `NH.dom.h(tag, attrs, ...children)`. Attribute keys: `class`, `style` (object), `html` (only for trusted strings such as icons from `core/icons.js`), `onclick` style handlers, anything else is set as a property or attribute. Never put user text through `html`.
- Heavy text-diagram libraries are kept separate from app startup: `editor/diagramEngines.js` builds to `build/diagrams.js` with `npm run build:diagrams`, installed with all local assets and loaded only for diagrams. The official Excalidraw Mermaid converter has its own `editor/mermaidImport.js` entry and `build/mermaid-to-excalidraw.js` bundle, loaded only when a whiteboard import is requested. Start/pack/dist build the local bundles; never download executable code at runtime.
- Excalidraw's pinned ESM package is bundled offline by `scripts/build-excalidraw.js` to `build/excalidraw.js`, `build/excalidraw.css` and local font assets. Keep these generated files outside `renderer/vendor/`; start/pack/dist run the build.
- Every new script goes in `index.html` in the right place (core, then components, then views, then app shell) with a `?v=NN` number. When you edit a script or stylesheet, raise its `?v=` number so the app does not run a cached copy.
- Shared state is `NH.store.state` (settings, lists, tags, people, counts). Change settings with `NH.store.saveSettings(patch)`, which redraws the sidebar. Do not mutate `state` directly.
- Anything that takes a file or data goes through `NH.api.<area>.<method>`; see `notehub-data-and-ipc`.
- Remember UI choices in `localStorage` with keys that start with `nh-` (for example `nh-doc-info-collapsed`). Wrap reads and writes in `try/catch`.

## Style of code

- Format like the existing code: 2 spaces, single quotes, semicolons, 120 columns, a blank line after a block before the next statement (Prettier style).
- Names say what they are: `workspaceSwitch`, not `ws`; `settings`, not `s`. One-letter names only for `h`, loop indexes and short callbacks (`e` for an event). Do not abbreviate new names.
- One responsibility per file. A file over about 600 lines should be split before it grows. Start each file with a comment that says what it owns.
- Comments explain why or give a map, not what the next line does.
- Do not leave dead code, commented-out code or unused variables.
- Static look belongs in CSS classes, not inline styles (see `notehub-design-system`). Icons belong in `core/icons.js` (see `notehub-icons`).

## Data and dates

- Due and event dates are `YYYY-MM-DD`. Timestamps are ISO 8601.
- Items are files first (`items/*.md`), the SQLite database is only an index. See `notehub-data-and-ipc`.

## Tests and docs

- `npm test` must pass. Logic that has no DOM goes in `src/shared` so it can be tested; add a test in `test/`.
- `npm run test:e2e` starts the real app with isolated data and runs every script in `e2e/`. Run a single script with `node e2e/<name>.js`. On Windows, run them from a path that starts with an uppercase drive letter (`C:\`): the app checks the sender's path, and a lowercase drive is refused.
- In e2e tests, size the window with `resizeWindow(app, page, w, h)` from `e2e/windowHelpers.js`, never `page.setViewportSize`. Viewport emulation fixes the page width whatever the window is, so on a scaled display or a smaller window the right side is cut off and the test no longer sees what a person would.
- Update the docs when behavior changes. User help in `docs/public/` (`user-guide.md`, `reference/*.md`) says what the user sees and does, never how it is built. Developer docs in `docs/developer/`: `settings-reference.md` for settings, `data-model.md` for schema, `architecture.md` for new files or folders.
- After a visible change, recapture the user guide's screenshots with `node scripts/capture-doc-screenshots.js [name ...]`. It photographs a throwaway Product launch workspace; never capture or edit them by hand.
- A new library needs entries in `contrib/libraries.json` (with `url` and `repository`, its source code address) and `contrib/README.md`, then `npm run licenses`. Settings > About sorts the list by name.
- Never edit `contrib/licenses/`. For packages installed from npm (DOMPurify, Ajv, the MCP SDK), `scripts/licenses.js` reads the licence text from the installed package into the generated About notices; generation fails if a listed package has no licence file.

## Browser preview

Opening `src/renderer/index.html` in a browser uses `core/mock.js` with sample data. Anything that needs a new channel must also exist in the mock, or the preview breaks.

## Before you finish

1. No console errors when `index.html` loads in the browser preview.
2. Check light, dark and Solarized themes for any visual change.
3. Check narrow widths and the collapsed state of any panel you touched.
4. Every new or changed script and stylesheet has a raised `?v=` number.
5. Every visible text goes through `NH.tr` / `tr` with the English as the key, and `npm run i18n` has been run (see `notehub-copy-and-i18n`).
6. Docs and the matching skill are updated.
7. `npm test` passes, and the e2e scripts for the area you changed pass.
8. After a visible change, the user guide's screenshots are recaptured.
9. The change is on a branch and goes to `main` through a pull request; never push to `main` directly. Leave the version alone: merging raises the build number and a release raises the minor version (see "Changing main" in `docs/developer/development.md`).
