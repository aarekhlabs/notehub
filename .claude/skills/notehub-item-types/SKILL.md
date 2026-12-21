---
name: notehub-item-types
description: Checklist for adding or changing an item type in Note Hub (like note, task, whiteboard, table). Every file a type touches, feature switches, badges, creation menus, calendar, templates. Read before adding a type.
---

# Item types

Types: `note`, `task`, `whiteboard`, `table` (content types), plus `link` and `document` (kept in Documents). Lists and folders are tree nodes, not item types. Prefer a note template and custom fields over a new type: meeting notes, for example, are notes with the Meeting notes template and a date field. Dependencies connect tasks only.

`src/shared/util.js` is the registry: `TYPES` (label, plural, glyph), `CONTENT_TYPES`, `RESOURCE_KINDS` (link, pdf, doc, sheet, slides, image, other, and custom kinds from Settings), `isResource(item)`.

## Checklist for a new content type (call it `x`)

Search the code for `whiteboard` and `table`; those two are the model (an optional type with its own data). Every place that mentions them needs an `x` equivalent, or a reason it does not.

1. **Registry.** `shared/util.js`: add to `TYPES` and `CONTENT_TYPES`.
2. **Storage.** Items are `items/<id>.md` files (front matter, then text) with the database as an index (`notehub-data-and-ipc`). If `x` needs extra data, give it its own folder and repo (like `repos/tables.js`, `repos/whiteboards.js`) and add channels. If the database needs a new column, append a migration in `db/migrations.js`; never edit an earlier one. `repos/items.js` has the allowed types and the `MAP` of columns.
3. **Feature switch (optional types).** Add `xEnabled` to `DEFAULTS` in `main/config.js` and a switch in `views/settings/features.js`. Every place that lists types must honour it, following the existing pattern: `(t !== 'x' || NH.store.state.settings.xEnabled === true)`. These places are `app/sidebar.js` (`NH.enabledTypes`, which other code reads), `components/nodeMenu.js` (new-item label, plus menu, move or convert menu), `components/commands.js` (`/` commands), `app/firstRun.js` (the first-run feature choice) and `views/settings/features.js`. Search for `whiteboardsEnabled` to find them all.
4. **Page.** `components/itemDetail.js`: add the branch that draws `x` in `render()`. Keep the shared header, meta grid, sections and tags. Put a big editor of its own in a component (`components/xEditor.js`), not inside `itemDetail.js`.
5. **Badge and color.** Add the icon to `iconSets.badges` in `core/icons.js` and the badge class `.tb-x` in `app.css` (follow `.tb-task` and the others). See `notehub-icons`.
6. **Lists and search.** `components/itemList.js` rows work for any type through `ui.typeBadge`. Check `repos/search.js` indexes what `x` stores.
7. **Calendar.** If `x` has a date, add it to `calendarTypes` handling in `views/calendar.js` and the choices in `views/settings/calendar.js`.
8. **Fields.** `shared/fields.js` has per-type labels for custom fields; add `x`.
9. **Browser mock.** `core/mock.js`: sample item and handlers for any new channel.
10. **Templates.** `main/services/templates.js` seeds items by type; support `x` and add one to a template if it helps.
11. **Tips and docs.** A step in `components/tips.js` (see `notehub-tips`), `docs/developer/data-model.md`, `docs/public/reference/items-and-types.md`, the user guide.
12. **Tests.** Logic goes in `src/shared` with a test in `test/`.

## Rules

- A type never changes the sidebar layout by itself; it appears under "Types" when it is enabled and has items (or Settings > General > Show all sections).
- Optional types are off or on from Settings > Features; switching off only hides, nothing is deleted.
- Names are singular in code (`x`), plural only in labels (`TYPES.x.plural`).
- Labels and creation menu text are sentence case ("New whiteboard").
