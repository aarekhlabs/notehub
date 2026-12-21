---
name: notehub-icons
description: How icons work in Note Hub. All inline SVG lives in js/core/icons.js; icon-only buttons use ui.act. Read before adding or changing any icon, icon button or SVG.
---

# Icons

## One rule

**Every inline SVG icon is defined in `src/renderer/js/core/icons.js`.** No other file contains SVG text for an icon. A screen asks for an icon by name.

(`components/chartSvg.js`, `graph.js` and `depGraph.js` draw charts and graphs with SVG nodes; that is drawing data, not icons.)

## What is in `icons.js`

- `strokeIcon(size, strokeWidth)` returns a function that wraps shapes in the standard `<svg>`: 16 x 16 viewBox, `fill="none"`, `stroke="currentColor"`, round caps and joins, `aria-hidden`.
- `NH.icons` (also `NH.iconKit.NODE_ICON`): sidebar and tree icons by kind (`folder`, `list`, `all`, `link`, `pdf`, `doc`, `sheet`, `slides`, `image`, `note`, `task`, `whiteboard`, `wiki`, `settings`, `person`). 15 px, stroke 1.4. The logo and sort icon are in `NH.iconKit`.
- `NH.iconSets.<group>`:
  - `badges` (14 px): the small colored badge for each item type, list and folder (`ui.typeBadge`, `ui.nodeBadge`).
  - `actions` (16 px): icon-only buttons by action name (used through `ui.act`), including `ai`, `aiSend`, `aiStop`, `aiActivity` and `close` for the assistant.
  - `theme`: light, dark, solarized, system and help buttons.
  - `blockTools` (15 px, stroke 1.6): edit, done, delete, alignment on blocks in the visual editor.
  - `editor`: the Markdown editor toolbar, keyed by the button label.
  - `docViews`, `docActions`: the Documents browser.
  - `edgeToggle`, `sectionArrow`, `copy`, `funnel`: single icons.

## Drawing an icon

- 16 x 16 grid, 1.5 px stroke, rounded joins, outlined (Lucide style). Never filled except a small dot (`fill="currentColor"`). Keep 1.5 to 2 px of padding inside the box.
- Use `currentColor` only. Never a hex color, so the icon follows theme and state.
- One idea per icon. A "plus" variant of another icon uses the `ADD(...)` helper in the actions group (the base icon scaled to 0.8 with a plus in the corner). Reuse that pattern for "add X" actions.
- No emoji, no unicode glyphs as icons.
- Whiteboard tools (`whiteboardImages`, `whiteboardMermaid`, `whiteboardLibraries`) sit beside Excalidraw's toolbar, so the board draws them 1 px thick (Excalidraw's 1.25 on a 20 grid) in a 44 px island like its toolbar. Keep them to two or three simple shapes.

## Adding an icon

1. Add it to the right group in `core/icons.js` (or a new group, assigned to `NH.iconSets.<name>`).
2. Use it where needed: `html: NH.iconSets.<group>.<name>`.
3. For a button that has only an icon, register it as an action (below), not as a loose button.

## Icon-only buttons: `ui.act`

Every icon-only button is an **action**: one entry in the `ACT` table in `components/ui.js`, `name: [NH.iconSets.actions.name, 'English text']`. `ui.act(name, onClick, options)` builds the button with the tooltip and accessible label from that text. The text is looked up as the language key `act.<name>`, so language packs translate it.

To add an action: add the icon to `actions` in `core/icons.js`, add `name: [A.name, 'Text']` to `ACT`, then call `ui.act('name', handler)`. Sentence case, a verb phrase ("Add a note", "Copy link").

## Where each icon is used

| Place | Group |
| --- | --- |
| Type badge next to a title | `badges` |
| Sidebar rows, list and tree rows | `NH.icons` |
| Toolbar of the editor | `editor` |
| Buttons inside table and form editors, headers of sections | `actions` via `ui.act` |
| Fold buttons on panel edges | `edgeToggle` |

## Do not

- Do not paste `<svg ...>` in a view or component.
- Do not add an icon font or a new icon library.
- Do not size an icon with a different stroke without a reason; the sizes above match their surroundings.
