---
name: notehub-copy-and-i18n
description: Voice, wording and translation for all user-visible text in Note Hub. Sentence case, tone, button and hint wording, errors, NH.tr with English as the key, placeholders, the catalog and language pack files. Read before writing any label, hint, message, tip or doc text.
---

# Copy and translation

## Voice

Calm, plain, specific. The app speaks to one person about their own notes, like quiet institutional software.

- **Sentence case** for every label, button, heading, menu item and tip ("Add a note", not "Add A Note"). Uppercase only for small eyebrow labels (`.eyebrow`).
- Address the reader as "you" when needed; the app does not say "we" or "I".
- Say what happened or what it does, then stop. No exclamation marks, no emoji, no "Oops", no "Simply", no "Awesome".
- Buttons are verbs: "Add a link", "Back up now", "Reset and show all tips again". Cancel is "Cancel"; the confirming button repeats the action ("Delete", "Rebuild", "Switch").
- Hints under settings say what it does and the default, in one or two sentences.
- Errors say what went wrong and what to do: "The vault is locked. Unlock it first." Strip technical prefixes (`ui.fail` already removes Electron's).
- Toasts are short and past tense: "Saved", "Link copied. Paste it into any note.", "Moved to the Trash".
- Numbers are exact, with units ("86 KB", "3 workspaces"). Use the same word for the same thing everywhere: workspace, list, folder, item, document, link, wiki, table, section, tag, person.
- Empty states say what is missing and how to start ("No lists yet. Click + to start.").

## Words for things

item (a note, task, whiteboard or table), list and folder (tree nodes), document (a file kept or linked), link (a web address), workspace, template, vault, sections (checklist, documents, linked items, fields, tags on a page), wiki and page, Board view, Weekly review.

## Translation

Every visible text goes through the translation core, with the English text as the key. A unit test (`test/i18n.test.js`) scans the code and fails on any interface text that is not wrapped, so this is not optional.

- **Window code:** `NH.tr('Save key')`. **Main process and `src/shared` modules:** `tr('Save key')`. Main files take it with `const { tr } = require('<relative>/shared/i18n');`. Shared UMD modules (and renderer files that tests also load in Node, such as `depGraph.js`) declare it inside the factory: `var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };`
- **Placeholders are named:** `NH.tr('Installed {name} ({count} texts)', { name, count })`. Never glue translated pieces with `+`; word order differs between languages.
- **One whole sentence per call.** Plurals are separate sentences: `n === 1 ? NH.tr('1 item') : NH.tr('{n} items', { n })`. A sentence with an element inside it (a button, a link, a highlighted word) uses `NH.trParts('Did you mean {suggestion}?', { suggestion: button })`, which returns pieces to pass to `h()`.
- **Keys and saved values stay English.** When an English word is also a lookup key or a value that is saved or compared (toolbar button names, Gantt's `Day`/`Week`/`Month`), keep the English as the value and translate where it is shown: `[NH.trKey('Day'), …].map((m) => ({ value: m, label: NH.tr(m) }))`. `NH.trKey` returns its text unchanged and adds it to the catalog. Never write `ICON[NH.tr('Exit table')]` or `mode === NH.tr('Week')`.
- **Error messages from the main process** are translated, so never test them with English words (`message.includes('not found')`). Compare with the same translated text (`NH.tr('File not found')`); the window and the main process always use the same pack.
- **Not interface text** (an id, a file extension list, a command line, a regular expression) on a line the scanner flags: add `// i18n-ignore` at the end of that line.
- **Dotted keys** (`NH.t('nav.documents')`, `act.*`, `tip.<id>.title`/`.text`): `NH.t` checks the pack for the key, then translates the English from `NH.i18n.EN`. Tips and icon actions use them; all other new text uses `NH.tr`.
- **Dates and numbers** use `NH.i18n.locale()` (window) or `I18N.locale()` (shared modules) as the `Intl`/`toLocale…` language: the pack's code, or the computer's language when English is chosen. Do not hard-code `'en-US'`.
- **After adding or changing text, run `npm run i18n`** (`scripts/i18n-extract.js`). It rewrites `src/shared/i18n-catalog.js`, the list of every text that the template in Settings > Language offers to translators. The unit test fails while the catalog is out of date. The scanner rules live in `scripts/i18n-lib.js`.

### Language packs

- A pack is `{ code, name, version, strings }`. `strings` maps an English text (or a dotted key) to its translation; anything missing or empty shows in English.
- Packs are files in `<root>/languages/<code>.json`, next to `app.json`, so they apply to every workspace. They are managed by `src/main/services/languages.js` through the channels `languages:list`, `languages:get`, `languages:install` and `languages:remove`.
- The main process applies the chosen pack at start and when the `language` setting changes, so its errors and menus follow it.
- The window copies the active pack into local storage (`nh-lang-active`) so text built while scripts load is translated too. At start, `NH.i18n.sync()` refreshes that copy and reloads once if it changed. Choosing a language in Settings saves it and reloads.

## Docs text

Same voice. Short sentences, present tense, concrete examples. Describe what the user sees and does; put internals in `docs/developer/`. Keep `docs/public/` in step with the app.
