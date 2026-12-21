---
name: notehub-wiki
description: How the Wiki works in Note Hub: files, names, nesting, links, the sidebar section, favorites, the view, channels and the feature switch. Read before changing or extending the wiki.
---

# Wiki

A wiki is a folder of nested Markdown pages, linked from any note, task or list. It is an optional feature (`wikiEnabled`, off by default, switched on in Settings > Features).

## Storage

- `<workspace>/wikis/<wiki>/<page>.md`. Sub-pages live in a folder named like the parent page. Page order is in `.order.json` in that folder.
- `main/repos/wiki.js` reads and writes the files directly. The database holds only a search index of the pages (`wiki_fts`, `wiki_index`), rebuilt from file times (see `notehub-data-and-ipc`, Search). Names are validated by `shared/wiki.js` (same code in the renderer and tests).
- Moving or renaming a page keeps links working through `wiki:renamePage` (it updates references).
- A page's tags, people (ids) and linked items (ids) live in `<wiki>/.meta.json` (`{ pages: { <path>: { tags, people, links } } }`), never in the page file. All changes go through `shared/wikiMeta.js` (repo and mock): `renamePage`/`deletePage` move or drop entries with the file, unknown keys are kept, an empty file is removed. Tag rename/delete, person delete and item delete reach it through the hooks in `repos/index.js`; `taxonomy.tags.list` adds wiki counts, and a wiki tag gets its `tags` row (`ensure`) for color and favorite. Channels `wiki:pageMeta`, `wiki:setPageMeta`, `wiki:pagesWith`.
- The page's Tags, People and Linked items cards are `components/pageSections.js` (`NH.wikiPageSections`), built from `NH.tagBar`, `NH.PickField` and the link picker; it also gives the editor `ctx.addPerson` and `ctx.addTag`, so `@mention` and `#tag` behave as on items. Reuse it for any other page kind that gets these sections.

## Links

- `[[Page title]]` links inside Markdown; `nh://wiki/<wiki>/<path>` is the link form. The editor inserts these with `/wiki`, `[[` and `nh:` (see `notehub-editor`).
- `shared/markdown.js` renders them and `shared/wiki.js` extracts them for backlinks (`wiki:backlinks`).
- Opening a link: `NH.wikiOpen(wiki, path)`.

## UI

- `views/wiki.js` (`NH.views.wiki`) is the two-pane page: the page tree on the left (`.ws-list`, search box `.wk-search`, filter), the page on the right (`.ws-detail`) with the Markdown editor. Panes follow `notehub-panels-and-sections`.
- The sidebar has a **Wiki** section (only when enabled) listing wikis, favorites first, then name, with `+` to create (`app/sidebar.js`: `newWiki`, `wikiSorted`).
- Favorites: `NH.wikiFav` and the `wikiFav` setting (`{ wikis: [], pages: [] }`).
- Search: `wiki:search`; the global search page also lists wiki matches.

## Channels

`wiki:wikis, meta, find, createWiki, renameWiki, deleteWiki, tree, read, write, createPage, renamePage, deletePage, reorder, backlinks, search`. A new wiki capability adds a channel in all three places (`notehub-data-and-ipc`) and a mock handler.

## Rules

- Files are the source of truth. Never store wiki content in the database beyond the search index.
- Page names follow `shared/wiki.js` rules; always validate there, not ad hoc.
- A wiki change must work with the feature off (hidden everywhere: sidebar, `/wiki` command, settings) and on.
- Pages use the same editor as notes; do not build a second editor.
- Backup, export and templates include `wikis/`; keep them in sync when the layout changes (`services/backup.js`, `services/templates.js`).
- Docs: `docs/public/reference/wiki.md`.
