# Development

## Requirements

- Node.js 26 LTS for development and builds. Electron 45.2.1 embeds Node 24.22.1 in the packaged app; Electron controls its Node runtime, and end users do not need a separate Node installation.
- A C/C++ toolchain for `better-sqlite3` (prebuilt binaries are used when available)
  - Windows: Visual Studio Build Tools
  - macOS: Xcode command line tools
  - Linux (development only, no installer yet): `build-essential`, `python3`

## Run

```bash
cd notehub
npm install
npm run vendor   # copies the browser builds of the libraries into src/renderer/vendor
npm start        # builds local editor, calendar, table, diagram, spreadsheet and positioning bundles, then starts the app
```

`npm install` runs `electron-rebuild` for `better-sqlite3` (see `postinstall`). If you see a `NODE_MODULE_VERSION` error, run `npx electron-rebuild -f -w better-sqlite3`.

The Visual editor (TipTap and ProseMirror) and Markdown source editor (CodeMirror 6) are bundled by `scripts/build-editor.js` and `scripts/build-codemirror.js` into `src/renderer/build/`. FullCalendar Standard and Tabulator are bundled locally by `scripts/build-fullcalendar.js` and `scripts/build-tabulator.js`. Floating UI, ExcelJS and the diagram engines have separate builds; the diagram engines are loaded only when needed. `npm start`, `npm run pack` and every `npm run dist` command build these assets first. Run `npm run build:editor`, `npm run build:codemirror`, `npm run build:fullcalendar`, `npm run build:tabulator`, `npm run build:floating`, `npm run build:xlsx` or `npm run build:diagrams` by hand when changing the corresponding dependencies or source, then reload the window (or open `src/renderer/index.html` in a browser for the preview with mock data).

## Test

```bash
npm test
```

Runs `node --test` on `test/`. Tests cover the pure shared code (markdown, wiki links, search queries, tables, charts, formulas, navigation and more) and the file-based services that need no database (backup and restore, diagram files, libraries, attachments). Tests that create symlinks are skipped, with the reason shown, on a computer that cannot create them (Windows without Developer Mode); CI runs them. Repositories and services take plain dependencies and can be tested the same way once `better-sqlite3` is built for Node rather than Electron.

## Package

```bash
npm run dist:win   # on Windows: NSIS installer and portable zip (x64)
npm run dist:store # on Windows: MSIX package for the Microsoft Store (x64)
npm run dist:mac   # on a Mac: dmg for Intel and Apple silicon
npm run pack       # unpacked app for a quick check
```

For local macOS updates, use `npm run pack -- --mac --arm64` on Apple silicon (or `--x64` on Intel), install the resulting `dist/mac-arm64/Note Hub.app` (or `dist/mac/Note Hub.app`), and verify its build number in Settings > About. This builds the app without a DMG or download archive. Quit the installed app before replacing it; its data is stored separately from the app bundle. Old DMGs, blockmaps and obsolete app output folders can be deleted after the new installation is verified.

Turndown and its GFM plugin are retired: they are absent from dependencies and vendor-copy steps, and their protected historical browser files are explicitly excluded from packaged apps. Other vendored libraries have runtime consumers, including lazy-loaded diagrams, whiteboards, syntax coloring and file previews.

### Microsoft Store package

`npm run dist:store` writes `dist/NoteHub-<version>-x64.msix`, which you upload in Partner Center under Packages. The Store signs it, so it needs no certificate. The package identity comes from the product's Partner Center page Product management > Product identity and is not kept in the repository: `package.json` holds placeholders, and the Release workflow passes the real values from the secrets `STORE_IDENTITY_NAME` (Package/Identity/Name), `STORE_PUBLISHER` (Package/Identity/Publisher, `CN=...`) and `STORE_PUBLISHER_DISPLAY_NAME` (Package/Properties/PublisherDisplayName, matching its case exactly). To build one locally, pass them yourself: `npm run dist:store -- -c.appx.identityName=<name> -c.appx.publisher=CN=<id> -c.appx.publisherDisplayName=<name>`. `displayName` in `build.appx` must be a name reserved for the product. The package version is `major.minor.build.0`, so each new build can be submitted. The tile images in `build/appx/` are made from `build/icon.png`; make them again if the icon changes. An unsigned MSIX cannot be installed by double-clicking. To try one locally, turn on Developer Mode in Windows Settings, extract the package to a folder and run `Add-AppxPackage -Register <folder>\AppxManifest.xml` in PowerShell.

Uses `electron-builder` with the `build` section of `package.json` and the icon in `build/icon.png`. Installers are written to `dist/`. A local build is signed only if a signing certificate is installed on that machine. `npm run build:bundles` rebuilds the editor and library bundles in `src/renderer/build/`; `npm start`, `npm run pack` and every `npm run dist` command run it first.

### Releases

GitHub Actions builds the installers that are published:

1. Work through the [desktop test checklist](desktop-test-checklist.md).
2. In GitHub, open Actions > Release > Run workflow, keep the branch `main`, tick "Create a draft release" and run it. `.github/workflows/release.yml` runs the unit tests, raises the minor version on `main` (see the version notes below), builds the macOS disk images (Intel and Apple silicon), the Windows installer and the portable Windows zip, and creates a draft release `v<version>` with the installers, `SHA256SUMS.txt` and `docs/public/release-notes.md` as its text: the workflow drops its first heading and puts a Download table with the real file names where the `<!-- downloads -->` line is. Its title is `Note Hub Desktop <version>`, with ` beta` below 1.0. Before each release, update that file: the opening paragraph says what is new. Versions below 1.0 are marked as pre-releases, and their installer names include `-beta` (`NoteHub-0.3.129-beta-win-x64.exe`).
3. Download the installers from the draft, try them, then publish the release on GitHub. Publishing creates the tag.

Only a repository admin can create a release: the workflow refuses a draft release for anyone else, and the "Protect release tags" rule lets only admins create, move or delete `v*` tags.

Signing comes from repository secrets; without them the installers are unsigned and the run shows a warning. macOS: `MAC_CERTIFICATE` (the Developer ID Application certificate as a base64 `.p12`) and `MAC_CERTIFICATE_PASSWORD`; for notarization also `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID`. Windows: `WINDOWS_CERTIFICATE` (a base64 `.pfx`) and `WINDOWS_CERTIFICATE_PASSWORD`. When the secrets `STORE_IDENTITY_NAME`, `STORE_PUBLISHER` and `STORE_PUBLISHER_DISPLAY_NAME` hold the Partner Center identity, the run also builds the Microsoft Store MSIX as a workflow artifact named `store-package`, kept for 7 days, for upload to Partner Center. They are secrets rather than variables so that the values stay out of the public run logs.

To build installers without making a release, run the workflow without the tick; the installers are kept as workflow artifacts.

## Changing main

`main` is protected: every change reaches it through a pull request, and the CI unit tests on Linux and Windows must pass before it can be merged. No review approval is needed. `main` cannot be deleted or force-pushed. Only the deploy key used by the Version and Release workflows pushes to it directly, to commit a raised version. Only invited collaborators can open pull requests, and only the repository admin can merge them; anyone can fork. Work on a branch, push it, open a pull request (`gh pr create`), and merge it once the checks are green.

## Screenshots in the user guide

The images in `docs/public/images/` come from `node scripts/capture-doc-screenshots.js` (close Note Hub first; on Windows run it from a path that starts with an uppercase `C:\`). It creates a throwaway data folder (`C:\NoteHub sample` on Windows, `/tmp/notehub-sample` elsewhere, so no user name appears in a path), builds the Product launch template workspace, adds a few tasks, links, a shortcut and a wiki, and captures each view at 1280 x 820. Pass names, such as `board-view search`, to capture only those. Recapture after any visible change.

## Preview the interface without Electron

Open `src/renderer/index.html` in a browser. The renderer detects that the preload bridge is missing and uses `core/mock.js` with sample data stored in `localStorage` (key `nh-mock-v11`).

## Adding a feature

Example: add a `starred` flag to items.

1. **Schema.** Append a migration string in `db/migrations.js`: `ALTER TABLE items ADD COLUMN starred INTEGER NOT NULL DEFAULT 0;`. Never edit earlier migrations.
2. **Repo.** Add the column to `MAP` in `repos/items.js`, and to `list()` filters if needed.
3. **Channel (only if new behaviour).** Add the name to `shared/channels.js`, a handler in `ipc.js`, and an entry in `renderer/js/core/mock.js`. Startup fails loudly if a channel has no handler.
4. **UI.** Add a control in `components/itemDetail.js` using `change({ starred: true })`, and show it in `components/itemList.js`.
5. **Text.** Write every visible text as `NH.tr('English text')` (window) or `tr(...)` (main and shared), with named placeholders, then run `npm run i18n` to refresh the catalog. `npm test` fails on unwrapped text. See the `notehub-copy-and-i18n` skill.
6. **Docs.** Update `docs/developer/data-model.md`.

## Conventions

- Plain JavaScript, no transpiler. Main process uses CommonJS. Renderer files are classic scripts that register on the global `NH` object.
- Renderer DOM is built with `NH.dom.h(tag, attrs, ...children)`. Do not build HTML strings from user content. The only `innerHTML` uses are the markdown renderer (which escapes first) and search snippets (escaped, then marked).
- Dates are stored as `YYYY-MM-DD` for due and event dates, ISO 8601 for timestamps.
- Styling follows the BrightAccess design system. `styles/brightaccess.css` is a copy of its tokens (warm neutrals, ink brand and action colors, gold focus ring, status colors, Geist type). `styles/tokens.css` maps the app's variable names onto those tokens, the `dark` class on `<html>` is dark mode, and `data-theme` on `<html>` names the theme (light, dark, solarized; `styles/themes.css` holds Solarized). Status colors are used only for state, buttons are ink, and the interface typeface is Geist.
- UI text is sentence case, with uppercase reserved for short eyebrow labels.

## Project skills (rules for people and AI assistants)

The design and coding rules for each area are written down in `notehub/.claude/skills/notehub-*/SKILL.md`: conventions, design system, icons, item types, views and pages, panels and sections, tree views, settings, wiki, tables, editor, editor embeds, data and IPC, guided tips, and copy and translation. `notehub/CLAUDE.md` says which one to read for which task. Read the matching skill before changing an area, and update it in the same change when a convention changes.

## Known limits

- Item files are written after changes with a short delay. To edit them from outside while the app is open, turn on Settings > Storage > **Watch files** (off by default). Otherwise edit them with the app closed, then start it and use Rebuild index from files.
- Whiteboards use Excalidraw 0.18.1. Its production ESM package is bundled locally with esbuild; `npm run build:excalidraw` writes the browser bundle, stylesheet and font assets under `src/renderer/build/`. Start, pack and dist run this build automatically. Drawings remain portable with other Excalidraw versions. After changing the whiteboard item type the database must be recreated once (delete `notehub.db` and its `-wal` and `-shm` files in the workspace folder), since there is no migration for it.

- Markdown footnotes are not supported (their links point inside the page).
- Update markdown-it, Mermaid or Chart.js by changing the version in `package.json`, running `npm install` and then `npm run vendor` (the browser copies in `src/renderer/vendor` are only refreshed by that command), then `npm run licenses`. Update TipTap, ProseMirror or prosemirror-markdown with `npm install` and `npm run build:editor`, then run `npm test` (`test/rich.test.js` checks the Markdown round trip). Commit `package-lock.json`: it records the exact versions installed.

- Link titles are read by the main process with a plain HTTP request (8 second timeout, first 256 KB). Pages behind a sign-in return the sign-in page's title. In the browser preview, titles are made up from the URL because the real fetch needs Electron.

- Files are read fully into memory for hashing-free operations such as vault encrypt, and preview. Very large vault files are slow.
- Text extraction covers plain-text formats only. PDF, Word and Excel contents are not indexed.
- There is no quick capture; a floating capture box is on the roadmap.
- The browser mock's search is substring matching, not FTS5.

## Workspaces in development

The base folder (default `~/.notehub`) holds `app.json` and `workspaces/<name>/`. A development run (`npm start`, not packaged) always starts from `~/.notehub-dev` and keeps its own `location.json`, AI keys and window state in the `Note Hub Dev` app data folder, so it never touches the installed app's data and both can run at once. Make a workspace for testing from the switcher under the logo. `Config` (in `main/config.js`) is the only code that knows the layout; everything else uses `config.baseDir` (the current workspace's folder) and `config.dir(name)`.

## Adding or updating a library

The library catalog lives inside the app folder: `notehub/contrib/libraries.json`, `notehub/contrib/README.md` and `notehub/contrib/licenses/` (paths relative to the repository root). Run `npm run licenses` from `notehub/` to refresh the list shown in Settings > About. Keep protected licence texts and vendor files unchanged; installed package licences are read directly where configured in `scripts/licenses.js`.

## Tests

- `npm test` runs the unit tests, including `test/templates.test.js` (template packages, seeding, path safety) and `test/note-workflows.test.js` (note actions, note templates and rebuilding the index from the files) and `test/db.test.js` (the schema, and refusing a database from a newer build).

- `npm run test:e2e` starts the real app with Playwright in a temporary user-data folder (`NOTEHUB_TEST_USER_DATA_DIR`) and installs a template through the workspace menu. Run `npx playwright install` once if it asks for browsers. Tests that need a particular window size resize the real window with `resizeWindow` (`e2e/windowHelpers.js`) rather than emulating a viewport, so the layout reflows exactly as it does for a person.
- The version in `package.json` is `major.minor.build`, for example `0.2.127`, and Settings > About and the installer file names show it. After every merge to `main`, `.github/workflows/version.yml` raises the build number by one (`0.2.127` to `0.2.128`) and commits it as "Version <version> [skip ci]". The minor number goes up when a release is created: the Release workflow raises it (`0.2.128` to `0.3.129`), commits that to `main` and builds the release from it. The build number never goes back, so every version is higher than the last, which the Microsoft Store requires. To change major or minor yourself (`1.0`), set it in a pull request; the next release then keeps it instead of raising the minor number. Add `[skip version]` to a commit message on `main` to leave the version alone. Local builds (`npm run pack`, `npm run dist`) use the version as it is and change nothing. `scripts/bump-version.js` does the raising (`npm run bump-version -- minor` or `-- build`).
