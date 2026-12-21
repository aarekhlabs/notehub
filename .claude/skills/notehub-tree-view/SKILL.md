---
name: notehub-tree-view
description: Tree views in Note Hub: the Documents browser (list, tree, folders, details), the Wunderbaum tree, folders, the fold triangle, drag and drop, context menus. Read before changing or adding any tree or folder UI.
---

# Tree views

## The Documents browser

`components/docBrowser.js` (`NH.DocBrowser`) shows documents and links four ways, chosen with the view buttons: **List**, **Tree**, **Folders** (tiles) and **Details** (a table). List and Tree show every document; Folders and Details browse one folder at a time with a path bar (`.dbr-crumbs`). The choice is the `docView` setting.

- Items carry an optional folder path (`items.folder`, for example `Contracts/2026`). Folders live in `documentFolders` (settings) plus every folder used by an item.
- Moving a document into a folder never moves its file on disk.
- Folder operations are in `app/folders.js` (`NH.docFolders.create/menu`): new, rename, delete (documents inside move up one level).
- The tree uses **Wunderbaum** (vendored, never edited). If it fails to load, a simple fallback tree (`.dbr-row` rows) is drawn instead. A change to tree behavior must work in both.
- Open folders are remembered in `localStorage` (`nh-doc-open`); the view and last folder are kept too.

## Drag and drop

Documents and folders drag onto folders (and onto a name in the path bar) to move them. Folder rows are drop targets; drag data types are `text/nh-folder` and the document id. Dropping adds the target to the open set so it stays visible.

## Context menus

Right-click on a row or folder opens `ui.menu` with: Open, Move to, Rename, Delete for documents; New subfolder, Rename, Delete folder for folders. Same menu on keyboard (Enter opens; arrow keys move inside the tree).

## Looks (important)

- **One fold arrow everywhere.** A filled triangle, 11 px, drawn with `clip-path: polygon(18% 0, 100% 50%, 18% 100%)` and `background: currentColor`. Points right when folded, rotated 90 degrees when open, `transition: transform 0.18s`. It is used by sidebar headings (`.nav-sec .chev`), section cards (`h3::before`), the simple tree (`.dbr-row .chev`), the Wunderbaum tree, and submenu rows in context menus (`.ctxmenu .mi.sub::after`, always pointing right). Never use a thin chevron or the browser disclosure triangle for folding.
- Wunderbaum draws its own font chevrons (`i.wb-expander.bi-chevron-right|down`); `app.css` replaces them with the triangle above. Restyle with CSS; never edit the library.
- Icons in the tree come from `NH.icons` (`app-ic-folder`, `app-ic-all` classes map to the same shapes). Row text color is `--foreground`, selected row `--surface-active`, hover `--surface-hover`, radius `--r-sm`.
- The Lists page tree (`views/lists.js`, `.trow` rows, `indent(depth)`) lines up with the pane header: the first thing in a top-level row (the arrow's triangle, or the icon when no top-level row can expand) starts at the same x as the header icon and hint text, and each level moves 20 px so a child's arrow sits under its parent's icon. Items keep a 24 px slot for the arrow they do not have, so their icons line up with sibling lists. Check it by measuring, not by eye.
- **Fold triangle spacing in rows** (`.chev2`, used by the wiki tree, list trees and the board): a 12 px slot pulled 3 px towards the icon, so the gap from the triangle to the icon equals the gap from the icon to the text (about 12 px). Rows without children keep the same slot (`.chev2.none`), so names line up. Wiki pages use one page icon whether or not they have sub-pages; the triangle shows which do.
- Row height and indent are fixed by the library's variables (`--wb-row-inner-height`, `--wb-icon-outer-width`); `app.css` already sets them. Change them in one place.

## Adding a new tree

1. Prefer reusing `DocBrowser` (add a view or a column) over a new tree.
2. If you need another tree, build it with the simple `.dbr-row` pattern first (role `tree` and `treeitem`, `aria-expanded`, keyboard), remember open nodes in `localStorage` (`nh-...-open`), use the fold triangle, and add Wunderbaum only for large or drag-heavy trees.
3. Persist expanded state, never reset it on redraw.
4. Support drag and a context menu only if the data can be moved or changed; use the existing menu helper.

## Checklist

Fold triangle matches the sidebar, state remembered, keyboard works, works without Wunderbaum, themes (light, dark, Solarized), narrow width.
