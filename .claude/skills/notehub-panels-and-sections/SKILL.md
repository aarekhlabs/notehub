---
name: notehub-panels-and-sections
description: How panes, splitters, fold buttons, side panels and page sections behave in Note Hub. ui.splitter, ui.rowSplitter, ui.edgeToggle, SidePanel, mountSections, the document page. Read before adding or changing any resizable or collapsible area.
---

# Panels, splitters and sections

Every pane in the app resizes and folds the same way. Do not invent a new behavior; use the helpers.

## The behavior (all panes)

1. A **border** on the pane edge.
2. A **drag bar** on that edge (`ui.splitter`, vertical bar; `ui.rowSplitter`, horizontal bar). Double-click resets to the default size. Size is remembered in `localStorage`.
3. A **round fold button** on the edge (`ui.edgeToggle`). Folding leaves a **thin rail** (about 36 to 44 px) with the same button to unfold it. The button never sits inside the content it is hiding, and it sits above the drag bar (`z-index` over the `.splitter`'s 10), so the bar never covers or steals its clicks.
4. Dragging a pane well below its minimum folds it (the `fold` option of `ui.splitter`).
5. Narrow containers (`@container detail (max-width: 680px)`) stack into one column and hide bars and fold buttons.
6. The fold state is remembered (`nh-...-collapsed` keys).

## Helpers (`components/ui.js`)

- `ui.splitter({ target, cssVar, min, max, def, style, invert, cls, fold })`: a vertical drag bar. It sets the CSS variable `cssVar` (on `<html>`) to the pane's width in px, keeps it in `localStorage` (`nh-w<cssVar>`), and returns the bar element. `target` is a function returning the pane; `invert: true` when the pane is to the right of the bar; `style` places the bar (the base `.splitter` is `position: absolute; top: 0; bottom: 0`); `fold: { host, cls, btn }` folds the pane when dragged under `min - 50`.
- `ui.rowSplitter({ target, host, key, min, max })`: a horizontal bar that sets the height of `target`. It puts `--pv-h` and the class `sized` on `host`, and stores the height under `key`.
- `ui.edgeToggle({ key, cls, host, label, extra, align })`: the round button. It toggles class `cls` on `host`, stores state under `key`, sets the title "Hide <label>" or "Show <label>", and flips the arrow with the `.collapsed` class. `extra` is a CSS class for placing it (`sb-toggle`, `list-toggle`, `doc-toggle`).

CSS variable names: `--sb-w` (sidebar), `--list-w` (list pane), `--sp-w` (side panel), `--doc-info-w` (document details), `--pv-h` (preview height), `--rail-w`.

## Where the panes are

| Pane | Files |
| --- | --- |
| Sidebar | `app/sidebar.js`, `js/app.js` (splitter, toggle) |
| List and detail pages | `views/workspace.js`, `views/lists.js`, `views/wiki.js` (`ws-list`, `ws-detail`) |
| Side panel beside chart or calendar | `components/sidePanel.js` (`NH.SidePanel({ onChanged, onSelect })`) |
| Sections panel on a page | `components/sections.js` (`NH.mountSections(root, cards)`) |
| Document page: preview and details | `itemDetail.js` `docPanel()`, `styles/docbox.css` |
| AI assistant panel (right, under the top bar, toggled by the button after the search box) | `components/aiChat.js`, `styles/ai.css` (`--ai-w`) |

## Sections on a page

`NH.mountSections(root, cards)` places the cards (checklist, documents, linked items, planning, fields, tags) in a panel on the right when Settings > Appearance > Sections on a page is "In a pane on the right" (`sectionsLayout: 'side'`, the default), or below the description (`'bottom'`). Read it with the fallback `|| 'side'`. The right panel has a border, a fold button and a drag bar like the left one, and never gets narrower than one section header needs (MIN 280, MAX 560, DEF 340). The description and editor are never moved. When the page (`root.clientWidth`, watched by a `ResizeObserver`) is at most `NARROW` (900 px) the panel keeps its rail (`.sec-narrow.sec-collapsed`) and its button opens the sections as an overlay (`.sec-peek`, the `.sec-body` positioned to the left of the rail), closed by the button, Escape or a click outside; the saved fold (`nh-sec-collapsed`) is not changed. Do not stack the panel below the description in a narrow container query: the editor fills the height, so anything below it is out of sight. `e2e/page-layout.js` checks the strip, the overlay and the room below the editor at 1000 px. A section is a `.card` made with `NH.collapsible`; the fold arrow is the same filled triangle as everywhere (see `notehub-tree-view`).

The cards are grid items of `.sec-body`, which keeps `min-width: 0` on them: without it a card grows to its widest row and pushes the whole panel past the window. Rows inside a card must fit any width from 280 px: give a row's text `min-width: 0` with `overflow: hidden`, `text-overflow: ellipsis` and `white-space: nowrap`, and let secondary text shrink first (a link's host name has `flex-shrink: 2`, so the title keeps the room). Buttons in a row stay `flex: none`. Check a new card with long titles at 280 px, in the overlay, and with sections below the description.

## The document page

`docPanel()` returns `.docbox`: `.doc-main` (preview plus `ui.rowSplitter`) on the left, a `.doc-splitter`, `.doc-info` (details) on the right, a `.doc-rail` shown when folded, and the fold button. The details column is `min(--doc-info-w, 45%)`. Equal space on both sides of the bar (`--doc-gap`). When folded the preview uses the full width and the rail with the unfold button stays at the right.

## Adding a new pane

1. Wrap the pane and its content in a host element with a class that can carry `...-collapsed`.
2. Add `ui.splitter` (and `ui.edgeToggle`) as children of the host; give the bar a `cls` and place it with CSS or the `style` option.
3. Write the rules in the area's stylesheet: the grid with `var(--x-w, default)`, the folded rule with a rail column, hide bars in the narrow-container query.
4. Choose `min`, `max`, `def` so content is never clipped; keep the pane at 45% of its row at most when it is beside primary content.
5. Test: drag, double-click reset, fold, reload (state remembered), narrow width, light and dark themes.

## Page layout (every page)

- **Title row:** give a page's title row the class `page-head`. Everything in it (the type icon or a task's checkbox, the `.ttl-in` title or a read-only `h1.page-title`, the buttons) is `--hdr-h` (38 px) tall, like the top bar's search box and buttons. Put the buttons in one `span.page-acts`, so on a narrow pane they wrap below the title as a group instead of one at a time. Title rows: item (`itemDetail.header`), whiteboard full panel (`.wb-head`), list and folder (`nodePage.js`), wiki page (`wiki.js`). A wiki page does not repeat its path above the title; the path row shows it.
- **Pane tops:** every pane's first row starts `--pane-top` (16 px) below the path row: the left pane (`.tree-head`, `.ws-head`, first child at least `--hdr-h` tall and centred) and the detail (`.detail`, `.sec-main`, `.sec-aside`). So the left pane's title and the page title are level. With the sections on the right, `.sec-main` and `.sec-aside` also leave `--pane-top` below, so the editor ends 16 px above the window edge. A row that may be empty (like `.note-task-action`) must be hidden when empty, or the column gap adds space. The rules are the "Page layout" block at the end of `app.css`; change the variables, not individual pages.
- **Description and Graph** (`NH.descCard`) are the page's main content: no card frame, no fold. The two titles sit above the editor, which spans the column. Sections (checklist, documents, ...) stay `.card`s.
- **Sidebar:** the same padding on both sides (`--s3`); only the brand row keeps clear of the fold button on the border.
- `e2e/page-layout.js` measures all of this in three themes and a narrow window.
