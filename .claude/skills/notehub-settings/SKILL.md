---
name: notehub-settings
description: How to add or change Settings in Note Hub. One file per section, the section context, row helpers, where defaults live, app-wide vs workspace settings, docs. Read before adding a setting or a Settings section.
---

# Settings

## Structure

- `views/settings.js` is the page shell: a menu (`SECTIONS`, a list of `[key, label]`) and the chosen section.
- Each section is one file, `views/settings/<key>.js`, that registers `NH.settingsSections.<key> = function (ctx) { ... return [elements]; }`.
- `views/settings/common.js` defines the registry `NH.settingsSections` and the shared helpers `NH.settingsUi.row` and `NH.settingsUi.segmented`. It loads before the sections.
- `ctx` gives `{ S, save, draw }`: `S()` current settings, `save(patch)` saves and redraws, `draw()` redraws.

Sections: storage, general, appearance, language, features, tips, ai, documents, calendar, fields, vault, editor, backup, about.

## Adding a section

1. New file `views/settings/<key>.js`, header comment `// Settings > <Name>: what it covers.`
2. Add `['<key>', 'Label']` to `SECTIONS` in `views/settings.js` in the place it belongs in the menu.
3. Add `<script src="js/views/settings/<key>.js?v=NN">` to `index.html` before `views/settings.js`.
4. Return an array starting with `h('h2', null, 'Label')`, then rows.
5. Document it in `docs/developer/settings-reference.md` (Sections list).

## Adding a setting

1. Add a default in `DEFAULTS` in `src/main/config.js`. A setting that applies to every workspace (theme, language, text size, tips) must also be listed in `GLOBAL` there, so it is kept in `app.json`; otherwise it is saved with the workspace.
2. Add a control in the right section with `row(label, control, hint)`.
3. Save with `save({ key: value })`. Never write `NH.store.state.settings` directly.
4. The browser mock keeps settings in `core/mock.js`; give it the same default if the page reads it before the user sets it (read with a fallback: `S().key ?? default`).
5. List it in the table in `docs/developer/settings-reference.md` (key, default, meaning).

## A row

```js
row(
  'Label',                       // short, sentence case; shown as a small eyebrow
  control,                       // checkbox in a <label class="row">, ui.select, segmented, input, or buttons
  'One or two sentences: what it does and what the default is.'
)
```

- Checkbox: `h('label', { class: 'row' }, h('input', { type: 'checkbox', checked, onchange }), 'On or a short phrase')`.
- Choice of 2 to 4: `segmented([[value, 'Label'], ...], current, (v) => save({ key: v }))`.
- Choice of many: `ui.select(options, current, (v) => save(...))`.
- Number input: `ui.select` with a fixed list rather than a free field when the range is small.
- Actions: `ui.btn('Label', handler, { sm: true })` inside `h('div', { class: 'row wrap' }, ...)`.

## Rules

- Settings apply immediately. No "Save" button.
- The hint says what it does and the default, in plain sentences. No exclamation marks.
- A feature that can be hidden goes in **Features** with an on/off switch; turning it off only hides it.
- Anything that needs a restart or reload says so in the hint and does it for the user, with a toast.
- Destructive actions ask with `ui.confirm` and say what is lost.
- Do not duplicate controls that already exist (theme button, in-place editing).
- Paths and sizes are shown in `code.tree` boxes with the `code-pad` class.

## Layout and spacing

Every section looks the same because the spacing lives in CSS (`.set`, `.set-sec`, `.set-block` in `app.css`), not in the section. `e2e/page-layout.js` checks every section against these rules.

- A section is `h2` (the section name), then `row(...)` blocks, nothing else at the top level. The grid gap (`--s4`) separates them; do not add `mt-*`/`mb-*` classes between rows.
- Intro text under the title is `h('div', { class: 'm' }, ...)`, with no margin class.
- A section that builds its own block (Fields) wraps it in `h('div', { class: 'set-block' })`, which has the same gap.
- Buttons and drop-downs keep their own width (`justify-self: start`); text fields fill the row. Never stretch a button to the row.
- Long paths sit in `code.tree`, which scrolls sideways instead of widening the section.
- The page is one grid (`.set` in `views/settings.js`): eyebrow, `h1.set-title` and `.set-menu` in the left column; the section in the right column, starting on the title's line, so "Settings" and the section title read as one header row. Below 980px it is one column: eyebrow, title, the menu as a wrapped row, then the section.
- The menu's text lines up with the page title; only its highlight reaches into the margin. Its entries have no count slot on the right.
