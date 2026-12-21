---
name: notehub-design-system
description: Visual rules for Note Hub. BrightAccess tokens, theme handling, colors, type, spacing, radii, buttons, stylesheets and their load order, utility classes, and when inline styles are allowed. Read before adding or changing any visual element.
---

# Design system

Note Hub follows the **BrightAccess** design system: quiet, editorial, ink and warm neutrals.

## Tokens

- `styles/brightaccess.css` holds the semantic tokens (`--surface`, `--page`, `--foreground`, `--foreground-muted`, `--border-color`, `--border-strong`, `--action`, `--action-fg`, `--action-hover`, `--surface-hover`, `--surface-active`, `--surface-sunken`, status `--success-*`, `--danger-*`, `--warning-*`, `--info-*`, `--focus-ring`, `--radius-*`, `--space-*`, `--shadow-*`). It is a copy of the design system; do not edit it for app needs.
- `styles/tokens.css` maps the app's short names onto them: `--bg-page`, `--bg-canvas`, `--bg-sunken`, `--bg-hover`, `--fg-muted`, `--border`, `--accent`, `--r-sm|md|lg|xl`, `--s1`..`--s8`, `--font`, `--mono`, `--shadow-lg`. Use either set. For new code prefer the semantic tokens, and never a raw hex value or a fixed color.
- Dark mode is the `dark` class on `<html>`; `data-theme` names the theme (light, dark, solarized, system resolves to light or dark). `styles/themes.css` holds Solarized. Because everything uses tokens, a screen follows the theme for free. If you must write a color, use `color-mix()` on tokens.

## Rules

- **Ink is the brand.** Primary buttons are ink (`.btn.primary`). Gold is only the focus ring and chart accents.
- **Status colors mean state only** (ok, overdue, warning, info). Never use them as decoration.
- **Type:** Geist for the interface, Geist Mono for code and numbers. Use tabular numbers for counts. Headings are semibold with tight tracking. Text sizes come from the Appearance setting: `--ui-fs` for the interface (menus included), `--ed-*` for note text. Do not hard-code font families, or a pixel size for text people read: it would not follow the text size setting.
- **Header height:** `--hdr-h` (38 px) is the height of the top bar's controls and of everything in a page's title row; `--pane-top` (16 px) is the space above every pane's first row. Use them rather than a new size (see `notehub-panels-and-sections`, Page layout).
- **Selection:** the app's frame (sidebar, top bar, path, buttons, tabs, menus, editor toolbars) has `user-select: none` (top of the BrightAccess block in `app.css`); fields and editors stay selectable. Ctrl/Cmd+A is handled in `app/globalEvents.js`: default inside a field, editor, whiteboard or table, the clicked read-only content in `NH.SELECTABLE_CONTENT` otherwise, else nothing. Add a new read-only reading area to that list, and a new piece of app chrome to the no-select rule.
- **Case:** sentence case everywhere. Uppercase only for short eyebrow labels (`.eyebrow`).
- **No emoji, no gradients, no glow, no decorative color.** Hairline borders first; shadows only for lifted things (menus, popups).
- **Radii:** controls `--r-md` (8px), cards and panels `--r-lg`, true pills 999px.
- **Spacing:** use `--s1`..`--s8` or the utility classes. Keep whitespace generous; do not add boxes or borders to fill space.
- **Controls:** use the existing ones (`ui.btn`, `ui.act`, `ui.select`, `ui.field`, `ui.pill`, `ui.modal`, `ui.menu`). A menu row with a key gets `shortcut` (text from `NH.shortcuts`), drawn muted at the row's right end like a desktop menu. Do not restyle a raw `<button>` to look like them.
- **Focus:** never remove the focus ring. Every icon-only control has an accessible label and a tooltip (`ui.act` provides both).
- **Motion:** short, `ease-out`, 150 to 200 ms, none that loops. Respect `prefers-reduced-motion`.
- **Contrast:** text 4.5:1 against its background; tokens already meet this, so do not mute text with opacity.

## Stylesheets and their order

`brightaccess.css`, `tokens.css`, `app.css`, `themes.css`, `tips.css`, `docbox.css`, `utilities.css`. Later files win at equal specificity.

- Small additions go in the file that already owns the area. A new self-contained feature may get its own file (like `tips.css`, `docbox.css`), linked in `index.html` before `utilities.css`, with a comment at the top saying what it owns.
- `utilities.css` is last on purpose and its rules are `!important`, because the inline styles they replace always won. Keep it small.
- Class names: lowercase, hyphenated, prefixed by area (`tbl-`, `dbr-`, `fp-`, `doc-`, `tipb-`). No ids for styling.

## Inline styles

- Allowed only for a value that is computed at run time (an indent from depth, a width from state, a position from measuring).
- Static look (layout, gap, margin, width, cursor) must be a class. Use the utility classes in `styles/utilities.css`: `stack-6|8|10|12` (a column with a gap), `mt-6`, `mt-16`, `mb-8`, `w-110|200|260`, `pointer`, `code-pad`. If the same static style appears three or more times, add a utility class instead of repeating it.
- Show and hide is done by toggling a class (for example `collapsed`, `info-collapsed`) that CSS reacts to, not by setting `display` from code, where practical.

## Layout classes already in use

`.page` (a page), `.card`, `.row` and `.row.wrap` (flex row with gap), `.grow`, `.m` and `.m.sm` (muted text), `.eyebrow`, `.set-row` (settings row), `.tb` (type badge), `.pill`, `.chip`.
