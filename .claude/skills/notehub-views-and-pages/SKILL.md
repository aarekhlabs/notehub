---
name: notehub-views-and-pages
description: How to add or change a page (view) in Note Hub. Router, view registration, sidebar entry, page structure, tips and docs. Read before adding a page or a sidebar item.
---

# Views and pages

## How a page appears

- The router (`core/router.js`) uses the URL hash: `#/<name>/<arg>?sel=<id>&page=<wiki path>&node=<tree key>`. `NH.router.go(name, arg, sel, { page, node })` navigates, `NH.router.refresh()` redraws the current page, `NH.router.parse()` returns `{ name, arg, sel, page, node }`. Hashes are built and read by `shared/navigation.js` (`routeHash`, `parseHash`); do not build them by hand.
- To open an item, call `NH.openItem(id, part)` (in `core/router.js`), never `router.go('all', '', id)`: it opens the item on its own list's page (`list/<list_id>?sel=<id>`), and only items with no list (links and documents) in Everything. `part` is a heading to scroll to.
- **Back and Next.** Every route change is a history step (`shared/navigation.js`, drawn by `app/navbar.js`). A page that changes what it shows without a route change (selecting an item in its list, a wiki page, a tree row) must call `NH.router.note(name, arg, sel, extra, { replace })` from the place it draws the selection: `replace: false` when the reader picked it, `replace: true` when the page picked it itself (the first item, after a delete), so Back never returns to a page that immediately moves forward again. `note()` uses `history.pushState`, so the page is not redrawn. When Back returns to that route, the view must open with the same selection from `route.sel`, `route.page` or `route.node`.
- **Breadcrumb.** The row under the top bar (`.crumbbar`) shows the trail for the current route; crumbs that do not fit fold into a "…" menu from the middle, keeping the first crumb and the page. It is built by `NAV.trail(route, ctx)` in `shared/navigation.js`. A new route name needs a branch there (and a test in `test/navigation.test.js`), or it shows only its name.
- `js/app.js` `render(route)` maps the name to a view in a table and puts the returned element in `.content`. Names not in the table go to `NH.views.workspace` (the list-and-detail page used by Everything, types, people, tags, documents).
- A view is a function that returns an element: `NH.views.<name> = function (route) { ... return page; }`. It may return an object with `cleanup` as a property of the element for teardown.

## Adding a page

1. Create `js/views/<name>.js` that sets `NH.views.<name>`. Start with a comment on what the page is.
2. Add it to the table in `js/app.js` `render()` and to `index.html` (views section, with a `?v=` number).
3. Add a sidebar entry in `js/app/sidebar.js` (`item(label, name)`), using the visibility rules there: Board, Calendar, Review, Documents, People, Tags appear once there is something in them, unless "Show all sections" is on. Optional features (Gantt, Wiki) appear only when switched on.
4. Add a guided-tip step or two (`notehub-tips`), a user-guide section, and a reference page in `docs/public/reference/` if it is a feature.
5. If it needs data, follow `notehub-data-and-ipc`.

## Structure of a page

```js
const page = h('div', { class: 'page' },
  h('div', { class: 'eyebrow' }, 'Section name'),
  h('h1', null, 'Page title'),
  ...content
);
```

- Page title is an `h1`, section titles `h2`/`h3` (`.card` for grouped content). Keep whitespace; do not add boxes to fill space.
- Two-pane pages (a list and the open item) use the `ws-list`/`ws-detail` pattern with `ui.splitter` and `ui.edgeToggle` (see `notehub-panels-and-sections`).
- Redraw by rebuilding the page's inner elements (`clear(el)` then append), not by reloading.
- Remember per-page UI choices in `localStorage` (`nh-...`).
- Item lists get their sort control from `ui.sortButton({ key, fallback, onChange })` (stored as `nh-sort-<key>`, choices from `NH.itemOrder`); pass `sort.value()` as `order` when loading. Put it in a `.list-sort` row under the title.
- Listen for data changes: `NH.on('data:changed', ...)` is handled globally in `app/globalEvents.js`; views usually only need to render from `NH.store.state` and the api.

## Do not

- Do not call `location.reload()` to refresh a view (settings that change language are the one exception).
- Do not put start-up logic in a view; it belongs in `js/app.js`.

## Notes on specific pages

- People and Tags in the sidebar never page: `section(..., { fixed: true, more })` shows `topFacet()` (every starred one, the first `sidebarPageSize` in the section's order, and the open one) and an `All tags` / `All people` row (`.all-tags`, `.all-people`) when more exist. Their order (`tagSort`, `peopleSort`, default by count) is shared with the `tags` and `people` pages (`views/facets.js`) through `NH.facets.sort`, `sortMenu` and `sortCfg`. Those pages are the place to find any tag or person: search box (focused, Enter opens the first match), sort, star, right-click. The path row puts a tag under **Tags** and a person under **People**. `e2e/facets.js` checks the top lists, the All rows and both pages.
- Gantt: the chart (`.gantt-box > .gantt-container`) is the one scrolling area. The library sets its height to the rows; CSS adds room below for the horizontal scrollbar and caps it at 75% of the window. `e2e/milestones.js` checks that a chart that fits needs no scrolling.
- Calendar: FullCalendar 7 draws only the layout (`vendor/fullcalendar/fullcalendar.css` is its skeleton; no theme is bundled, and `vendor/` is not changed). The look comes from the view's class options (`dayCellClass`, `dayHeaderClass`, `dayRowClass`, `moreLinkClass`, `popoverClass`; each takes one string) styled as `.cal-*` in `app.css` with Note Hub tokens. The library zeroes row borders with `!important`, so lines between weeks are an inset shadow on the cells. Its toolbar is off (`headerToolbar: false`); the view builds its own from `ui.act`, `ui.btn` and chips. Items have dates, never times, so no time-grid view is used: Week is `dayGridWeek` (tall rows; the height goes on `.cal-week` because the library pins cell `min-height` to 0 with `!important`; no `dayMaxEvents`), and Day keeps `dayGridDay` only for its date and navigation while `.cal-gridbox` is hidden and `.cal-daylist` shows the grouped list. Weeks start on Sunday (`firstDay: 0`, as the `/date` picker does). `fixedWeekCount` is off, so Month shows the four to six weeks it spans; `fitMonth()` sets Month's `height` to the window space below the grid (less the legend) on every view change and resize, with `dayMaxEvents: true` so busy days fold into "+N more". Week and Day use `height: 'auto'`. The grid's wrapper must not flex-shrink (`flex: none`), or the card's `overflow: hidden` cuts off the last weeks. `e2e/calendar.js` checks the toolbar row, legend place, grid lines, the week columns and the Day groups.
