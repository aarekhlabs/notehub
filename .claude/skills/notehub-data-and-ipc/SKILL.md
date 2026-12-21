---
name: notehub-data-and-ipc
description: How data and IPC work in Note Hub: the three-place channel rule, repos and services, files versus the SQLite index, workspaces, config and global settings, migrations, templates, the browser mock. Read before adding a channel, storage, a migration or anything that reads or writes files.
---

# Data and IPC

## Storage model

- **Files are the source of truth.** Items are `items/<id>.md` (front matter, then text); lists, people, tags, links, checklists, fields are `data/*.json`; wikis, tables, whiteboards, diagrams, documents, vault, backups each have a folder. The SQLite database (`notehub.db`) is only an **index** and can be deleted (it is rebuilt from the files).
- A **workspace** is a complete folder: `<root>/workspaces/<id>/` with `notehub.db`, `items/`, `data/`, `docs/`, `wikis/`, `tables/`, `whiteboards/`, `diagrams/`, `vault/`, `backups/`, `config.json`, `workspace.json`. `<root>` (default `~/.notehub`; `~/.notehub-dev` for development runs, which also use their own `Note Hub Dev` user-data folder) also holds `app.json` (settings that apply everywhere), `templates/` and `languages/` (language packs, one `<code>.json` each, through `services/languages.js`; see `notehub-copy-and-i18n`).
- `main/config.js` (`Config`) is the only code that knows this layout. Everything else uses `config.baseDir` (the workspace folder) and `config.dir(name)`. Settings with their defaults are `DEFAULTS` there; app-wide ones are listed in `GLOBAL` and go to `app.json`.
- Paths stored in the database are relative to the workspace folder (`config.toStored` / `resolve`).
- Dates: `YYYY-MM-DD` for due and event dates, ISO 8601 for timestamps.
- **Every note, task, whiteboard and table has a list** (`list_id` is never null for them; links and documents have none and use Documents folders). `items.create` and `items.update` put an item with no list into the top-level General list, and an item given a folder id into the General list inside that folder (`items.generalIn(parentId)`: the list named General at that level in any case, a shortcut counts, made on first use). General is not a reserved name: any list may be called General (names are unique per parent anyway); only a folder may not (`tree.js`). The renderer never looks General up itself; it passes `listId: null` or the folder id. An item file with no list, or whose list is gone (after an outside edit), is moved into the top-level General by `items.adoptOrphans()`, which `fileStore` runs through its `afterLoad` hook at start-up, after a rebuild and after outside changes are loaded. The browser mock does the same.

## The three-place channel rule

A channel is `area:method`. Adding one means:

1. **Name** in `src/shared/channels.js` (single list shared by main, renderer and mock).
2. **Handler** in `src/main/ipc.js` (calls a repo or service). Startup fails if a channel has no handler. `ipc.js` also checks the sender is the app window.
3. **Mock** entry in `src/renderer/js/core/mock.js` (`'area:method': (args) => ...`) so the browser preview works.

The renderer calls it as `NH.api.<area>.<method>(args)`; `core/api.js` builds that from the channel list and `preload.js` exposes `invoke`, `on` and `pathForFile`. Never call `ipcRenderer` directly. Never add a channel without all three.

Return plain JSON. Throw `Error` with a message a person can read; the renderer shows it with `ui.fail`.

## Layers in `src/main`

- `repos/` data access (items, tasks, tree, taxonomy, documents, wiki, tables, whiteboards, diagrams, fields, search). Take plain dependencies so they can be tested.
- `services/` files, vault encryption, backup and restore, templates, list export, page titles.
- `db/migrations.js`: an ordered list of SQL strings. **Append only, never edit an earlier entry.** The first entry is the schema of the first public release; every later change is a new entry, because people have data in the released shape. Add a column in a new entry with a default, and add it to the expected columns in `test/db.test.js`. Update the repo `MAP` and `docs/developer/data-model.md`. A table rebuild is `{ sql, fkOff: true }`. `db/index.js` sets aside an index that does not match (a higher version, other tables, a damaged file) as `notehub.db.previous` and makes a new one, which the file store rebuilds from the files.
- **Never harm a file the app could not fully read** (`services/fileStore.js`): a rebuild skips a bad item file or data row and reports it (`index_state` `report`, `files:report`, `components/rebuildReport.js`, shown only when something was skipped); a skipped item file is never deleted or overwritten and its id stays free (`items.setReserved`); an unreadable data file is never rewritten; skipped rows and unknown fields are written back; only item files the index has had are deleted. `test/rebuildSafety.test.js` covers it.
- A change to the shape of stored data gets a migration entry (database) or a reader that accepts both shapes (files), with a test. Note it in `data-model.md`, including when the old shape can stop being read.
- Write files, then tell the database; item files are written shortly after changes. "Watch files" (off by default) reloads outside edits; "Rebuild index from files" repairs the index.

## Rules

- Do not add a second source of truth. If it matters after the database is deleted, it is in a file.
- Never read or write outside the workspace and the user's chosen folders; check paths (`templates.test.js` shows the checks).
- Large data is read on demand (`documents:bytes` is size-capped); do not load whole folders into memory.
- Whiteboards remain one authoritative `.excalidraw` file per item. Use `whiteboards:readState/writeState` for editor saves; the state includes the active workspace and a content hash, and writes reject stale workspaces or scenes instead of overwriting them. Shared `whiteboardOps` validates atomic add/update/remove/confirmed-replace operations and returns one prior-scene snapshot for undo. The plain `whiteboards:read/write` channels are for callers outside the editor; the editor always saves through the state channels.
- Whiteboard image operations use `whiteboards:applyOperation` and `main/services/whiteboardImages.js`; the mock has all image channels too. The main process constructs this service once and injects it into both IPC and AI tools. Keep image bytes embedded in the scene, validate PNG/JPEG/WebP content, byte size and pixel dimensions in shared code, and never fetch until the reader explicitly enters a public URL. Revalidate each redirect and DNS result, pin the resolved address for the request, and reject private/local networks. Saved Documents go through the documents repo so locked-vault content cannot be read; ask before copying an unlocked vault image into the unencrypted whiteboard. Do not let the renderer read files or fetch image URLs directly.
- Web link previews (`resources:linkPreview`, `main/services/linkPreview.js`) reuse the same guards: `parsePublicUrl` and `ipIsPublic` from `whiteboardImages.js`, a DNS lookup that rejects any private answer, the address pinned for the request, every redirect checked again, 512 KB of page and 1 MB of picture, 8 s. The service returns `{ error }` (never throws) while the workspace setting `linkPreviews` is off, and caches 100 results for 30 minutes. Any new feature that reads a web address the user did not ask to open must go through it, or follow the same rules; Link titles use the same service (`linkPreview.title`); `pageTitle.js` only parses the page. A pinned `lookup` callback must answer in both shapes: a list when `options.all` is set (Node 20 and later always ask for one) and `(address, family)` otherwise; answering with one address when a list was asked fails every request with "Invalid IP address: undefined". Try IPv4 addresses first, then the others.
- App-wide Excalidraw libraries live under `config.rootDir/libraries/excalidraw/` in a manifest and ID-named `.excalidrawlib` files. Access them only through `repos/libraries.js` and registered IPC channels; validate file size, entries and content, reject storage symlinks, and use version checks for updates. They are outside workspace backups, so expose explicit export.
- `diagramFiles:read/create/write/data` use `services/diagramFiles.js` with an item/wiki context, resolving beside its authoritative Markdown file. Keep source extensions allow-listed, workspace/vault and symlink restrictions intact, exclusive creation, atomic version-checked saving, and 2 MB source/5 MB local data limits. Diagram files are not separate database items; backup already copies their workspace folders.
- Anything user-visible about storage updates `docs/developer/storage-and-vault.md`.
- Workspace templates (`templates/workspaces/<name>/<name>.json` plus `datasets/`, `documents/`, `images/`, `drawings/`) are seeded by `services/templates.js` with relative dates. Custom field definitions use `fields`; each item's `fields` maps names to values, with date values accepting relative offsets.
- Note body templates live in `templates/notes/<name>.json` with `id`, `name` and Markdown `body`. `templates:listNotes` serves them to the renderer; missing bundled files are added without replacing edits.
- `templates.seed` (at startup) creates `templates/workspaces/` and `templates/notes/`, copies the bundled packages, and replaces a bundled package only when its `revision` is higher. Raise `revision` when you change a bundled template.
- Backup and export must include a new folder (`services/backup.js`).
- Saved AI chat references (`ai-chat.json`) and images (`ai-chat/files/`) are workspace data and included in backups; temporary attachments are not. Attachment/refinement IPC extends the existing AI service and retains main-process validation and workspace isolation. Provider secrets remain outside workspace backups.
- Item order has one definition, `shared/itemOrder.js` (`NH.itemOrder`): `CHOICES` (recent, title, due, created), `sql(order)` for `repos/items.js` and `compare(order)` for the mock. Add a sort choice there, never as a second `ORDER BY` elsewhere.
- Task milestones live in the `items.milestones` column as JSON (`[{ date, label }]`), so they reach the task's front matter like any column; `fileStore` stores a hand-written array there as JSON text. Clean and check them only through `shared/milestones.js` (`normalize`, `serialize`, `outside`, `inRange`): the repo, mock, Planning card, Gantt rows (`shared/gantt.js`) and calendar (`items.calendar` type `milestone`, shown when `calendarTypes` includes it) all use it.
- Linked checkboxes: a line `- [ ] [text](nh://item/ID)` made by Create tasks or Make a task (`markdown.linkTaskLines`). When a task's done state changes, `items.update` runs `tickLinkedCheckboxes` over note and task bodies and returns `syncedSources`; `core/api.js` fires `nh:linked-checkboxes` so an open editor merges the change (`markdown.setLinkedTaskDone`) instead of overwriting it. Wiki pages are not updated.
- Search: one query syntax, `shared/searchQuery.js` (`parse`, `fts`, `suggest`), used by `repos/search.js`, `repos/wiki.js` and the mock. `search:query` (pickers, AI tool, Ctrl+K) returns items; `search:full` (the Search page) merges items, lists and wiki pages, with `sort`, `since`, `type`, `listId` and a `suggestion`. Text that lives outside the item (table cells, whiteboard text) reaches the index through `search.setContent` in `repos/index.js`; a channel that saves such a file calls `search.reindexSoon(id)`. Wiki pages are indexed in `wiki_fts`/`wiki_index`, kept in step from file times by `wiki.refreshIndex()`, never by hooks in each write path. `test/search.test.js` and `e2e/search.js` cover it.
- Tests: logic in `src/shared` or a service that needs no database, in `test/` (`npm test`).

## Secrets

Never store a key, token or password in a workspace, `config.json`, `app.json`, a template, a backup or a log. Use `safeStorage` through `services/ai/keys.js` (file in the per-user data folder) and keep secrets in the main process: the window may learn that one exists, never its value. See `notehub-ai`.
Anything that reads a web page from the main process goes through `services/linkPreview.js` (`preview` for hover cards, `title` for link names) or `whiteboardImages.js`: public addresses only, DNS pinned to the checked address, each redirect checked, size and time limits. Never call `fetch` on a user's URL directly. The AI provider endpoint is the one exception: it is configured on purpose and may be local.
