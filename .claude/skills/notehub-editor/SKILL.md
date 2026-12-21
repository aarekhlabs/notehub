---
name: notehub-editor
description: How the Markdown editor works in Note Hub: Visual, Markdown and Preview modes, toolbar, the / @ # [[ nh: menus, paste and drop, text settings, rendering rules. Read before changing the editor, its toolbar or any insert menu.
---

# The editor

`components/markdownEditor.js` (`NH.MarkdownEditor(options)`) is the only text editor. Notes, task descriptions, wiki pages and table descriptions all use it. Do not build another one.

`components/noteActions.js` owns note/task body templates and checkbox-to-task actions. Templates prepend content and reset their dropdown. Use `shared/markdown.js`'s `extractUncheckedItems` (parsed list tokens, never a heading-based regex) to show the action live. `items:createTasks` validates selected items and atomically creates Related to tasks, leaving checkboxes unchanged and avoiding duplicates by linked task title.

## Modes

- **Visual**: write without Markdown syntax. TipTap (on ProseMirror) in `components/richEditor.js` (`NH.RichEditor`). Its schema and the Markdown conversion live in `shared/richSchema.js` (`extensions(T, o)`, `converter(T, schema, MD)`), shared with Node so `test/rich.test.js` checks the round trip. The libraries are bundled by esbuild from `src/renderer/editor/entry.js` into `src/renderer/build/tiptap.js` (`window.NHTiptap`; `npm run build:editor`, run before start, pack and dist). Add a new TipTap or ProseMirror export to `entry.js`, never a second bundle.
- **Markdown**: CodeMirror 6 source editor (`editor/codemirrorEntry.js`, bundled to `build/codemirror.js` by `scripts/build-codemirror.js`), and a **Preview** tab or split view. It supplies Markdown/fenced-code syntax, folding, search and editing primitives; the host retains Notehub's toolbar, autocomplete, paste/drop, spelling, AI, menu adapter and shared snapshot history.
- Source list items use hanging indentation for wrapped lines (`listWrapping` in `codemirrorEntry.js`): a marker line hangs by its marker columns, and a continuation line inside a list item (a second paragraph, text under a task, a lazy line) wraps to the item's text column or its own indent, whichever is further in. Only parsed list items receive it, so fenced code is unchanged; blank lines are skipped. `e2e/plan-fixes.js` checks that every wrapped row starts under its text.
- Folding uses the same filled 11 px triangle as the tree. The fold column is 20 px wide with `--s2` on both sides inside the cell (so the shaded active line reaches the box edge), and `.cm-content` has no left padding. The arrow sits on the first line of its row even when the line wraps (`align-items: flex-start` plus a `(1lh - 11px) / 2` top margin; the marker keeps its font size, hidden with `color: transparent`, so `1lh` is one editor line).
- Settings: `editorModes` (`visual`, `markdown`, `both`) and `editorView` (`tabs`, `split`). The text is always stored as Markdown; Visual and Markdown are two views of the same string.
- Options passed by the host: `value`, `view`, `onInput(text)`, `onViewChange(view)`, `onWikiClick`, `onNodeClick`, plus the resource hooks `NH.resources.hooks(...)`.

## Rendering

`shared/markdown.js` renders Markdown with markdown-it, **raw HTML off** (the exceptions are `<br>`, `<br/>`, `<br />`, turned into a hard break, and the text tags listed under Text formatting, rebuilt from an allow-list). It adds `[[wiki links]]`, clickable task checkboxes, images and files that point at documents (`nh://res/ID`), `nh://item/ID#heading`, `nh://node/ID`, `nh://wiki/<wiki>/<path>`, heading ids, and the fenced blocks described in `notehub-editor-embeds`. Links are limited to a safe list of schemes. No footnotes. `innerHTML` is allowed here only because the renderer escapes first.

## Toolbar

The AI icon beside the mode tabs opens refinement through the existing AI service. Selected Markdown/ProseMirror content is the scope; otherwise use the whole body. Preserve formatting, require preview and explicit Replace, reject stale editor/navigation snapshots, and group the replacement as a native Undo step. Never apply directly from the provider callback or create a separate chat.
The AI button stays at the right of the editor bar, before the single Tabs/Split toggle when available.

- Buttons show icons, with the name and available shortcut as tooltip. Icons come from `NH.iconSets.editor` (`core/icons.js`), keyed by the button label; `TIP` in `markdownEditor.js` holds the tooltip text. A new button needs an icon there, a `TIP` entry and a handler.
- **Make a task:** `rich.context()` reports `task` (the checkbox line at the cursor: pos, text, checked, linked). An unchecked, unlinked line shows **Make a task** in the context bar; `makeTask` creates the task, adds a Related link and calls `rich.linkTask(pos, id)`, which turns the line's text into an `nh://item/ID` link. Hide the button before the await so a double click cannot make two tasks.
- Shortcut text comes from one table, `shared/shortcuts.js` (`NH.shortcuts`): `BOTH` for keys that work in Visual and Markdown, `VISUAL` for TipTap's keys. Tooltips end with the key (`withKey`, "Bold (Ctrl+B)"; Cmd and Option on macOS); `ACTION` in `markdownEditor.js` maps a toolbar label to its action. Menus pass `shortcut: NH.shortcuts.keyFor(action, { mac })` to `ui.menu`, which draws it at the row's right end; `/` commands set `key: '<action>'`, shown only when the adapter has `visual: true` for Visual-only keys. When you add or change a key handler, change its entry here in the same change (`test/shortcuts.test.js`). Text buttons (`B`, `I`, `H1` ...) are drawn with the `TX` helper inside `icons.js`.
- Table commands (Row below, Col right, Del row, Del col, Del table, Exit table) appear only inside a table.
- Task list uses `toggleTodoItem` for both the toolbar and command adapter: toggle only the current item or selected item text, preserving unselected siblings and children. Bullet, ordered and task containers accept both `listItem` and `taskItem`; never turn mixed-list checkbox markers into literal text. Cover mixed nesting and repeated conversion in `test/rich.test.js`, and interaction, page reopening and first-line alignment in `e2e/checkboxes.js` (`node e2e/checkboxes.js`).

## Insert menus (`components/commands.js`, `NH.CommandMenu`)

| Key | Inserts |
| --- | --- |
| `/` | A block or command: heading, list, task, quote, code, table, divider, date (calendar), contents (`/toc`), sub-pages (`/tosp`), diagram, mermaid, plantuml, image, table/form/chart, whiteboard, person, link, wiki page |
| `@` | A person (`@name`); optionally adds them to the item's People (`mentionAddsPerson`) |
| `#` | A tag (`#tag`), with "Create" for a new one |
| `[[` | A link to a note or task by title |
| `nh:` | A link to any item, list, document, wiki page, or a heading: `nh:Meeting#Agenda` |

Text diagram commands also include `/graphviz`, `/wavedrom`, `/vegalite`, `/nomnoml`, `/svgbob` and `/bytefield`. Their fences, live-preview popup and file references use the shared source-diagram component; preserve embed `options` (including `file="relative/path"`) in Visual/Markdown round trips. Host editors pass item or wiki context for file access.

An editor gives the menu an **adapter** (where the caret is, how to delete, how to insert). Everything inserted is Markdown, so Visual parses it into nodes (`rich.insertMarkdown`) and Markdown shows it as text. Commands with `v` (`['formatBlock', 'h2']` and the like) go to `adapter.exec`, which maps them to TipTap commands. A new command is an entry in the `/` list with `label`, `sub`, `badge`, `md` (the Markdown to insert) and optional `after()`. It must also work in the Markdown view. The menu listens on keydown in the capture phase; the `AppKeys` plugin in `richEditor.js` makes ProseMirror skip keys the menu already handled (`defaultPrevented`).

## Dates, mentions and page lists

- `/date` opens `components/datePicker.js` (`NH.datePicker(adapter)`), not a search panel. Focus stays in the editor (every control prevents `mousedown`), and its keys are taken on `document` in the capture phase while it is open: arrows, Page Up/Down, Tab (format), Enter, Escape. It inserts `[YYYY-MM-DD|iso|short|long]`; `MD.validDate` rejects days that do not exist and `MD.formatDate` writes the label for Preview and the Visual `dateChip` node. Its listeners are removed on every close path. `NH.datePicker(adapter, { date, format, onPick })` changes a date that is already there: Visual opens it from `handleClickOn` on a `dateChip` (and Enter on a selected one) and replaces the node's attributes; the Markdown tab opens it on Ctrl/Cmd+click inside a token (`MD.dateTokenAt`) and replaces that text.
- After a pick from the `@`, `#` or `nh:` menu, `commands.js` remembers the text before the caret (`quiet`) and keeps the menu closed until it changes, because `@Ana` still matches the trigger.
- List items (`listItem`, `taskItem`) take `ITEM_CONTENT` in `richSchema.js`: a first paragraph, then paragraphs, lists, code, quotes, rules, blocks and tables, never a heading. `adjustTokens` turns a Markdown heading inside an item into a bold paragraph, `rich.run('toggleHeading')`, `formatBlock` and the Mod-Alt-1..6 keys do nothing in an item (`RS.inListItem`), and the H1 to H3 buttons are disabled there (`context().inList`).
- `editor.goTo(slug)` (the editor root) goes to a heading: Visual and Preview scroll to it (`applyPart`), the Markdown tab alone puts the caret on its line (`MD.outline` gives `line`). A Visual heading is marked with a `.flash-mark` box laid over it, because ProseMirror removes classes put on its nodes.
- The Markdown box has no focus outline; the active line (`highlightActiveLine`) and the caret show focus, and the source fills its box (wrap, mount, editor and scroller are a flex column).
- `@Name` becomes a `mention` only when the `@` starts a word. Names with spaces match the people passed as `env.people` (the editor's render options); keep the Markdown text `@Name` exactly.
- `[[_TOC_]]` and `[[_TOSP_]](depth=3)` are block rules. Options are `key=value` pairs separated by commas, read with `MD.pageListOptions`; the bracket text is stored as written (the node's `options` attribute), so a new option needs no schema change and unknown ones round-trip. A bare number is read as the depth. They are valid only on a line of their own (inline they stay plain `[[links]]`). Preview and the Visual node views both draw them with `MD.tocHtml` / `MD.subPagesHtml`. A host that has sub-pages passes `subPages: () => ({ pages: [{ name, kind, href, children }], empty })` to `NH.MarkdownEditor`; each `href` is an `nh://` link, so clicks go through the usual link handlers. The wiki view passes its page tree; a list page (`nodePage.js`) passes its sub-lists and folders, then its items (lists only: folders have no notes). Contents links are `.toclink` and go through `applyPart`, like `nh://item/ID#heading`.

## The bar above the editor and the AI button

- The tab bar (`.md-bar`: Visual, Markdown, Preview, the AI button and Tabs/Split) shows only when Markdown is on (Settings > Editor > Editor is Markdown or Both). With Visual as the only mode it would hold just the AI button, so it is not drawn and `refineButton()` goes into `vtoolsEnd` (`.md-tools-end`), pinned to the Visual toolbar's top-right corner; the toolbar keeps room for it so it never wraps onto its own row. Anything else that would sit alone in that bar follows the same rule.

## Link hover cards (`components/linkPreview.js`, `NH.linkPreview`)

- One card for the whole app, installed once at load (the only `document` listeners allowed to live for the app's lifetime; they hold no editor state). It matches `.md-prev a.reslink[data-res]` and `.md-prev a[target="_blank"][href^="http"]`, so it works in Visual (`.md-prev.md-visual`) and Preview, in notes, items and wiki pages, with no per-editor wiring. A new link kind gets a card by adding it to `SEL` and a body function.
- Shown after 450 ms of hover; closes 250 ms after the pointer leaves both the link and the card, and at once on a key, mouse down outside, scroll, route change or window blur. Every async fill checks a `token`, so a late answer never lands in a newer card. Positioned with `NHFloating` (`bottom-start`, flip, shift).
- Documents: name, extension, `U.fmtSize`, "In the vault", an `NH.FilePreview` picture for images (never for vault files), then **Open** (`NH.resources.open`) and **Show item** (`NH.openItem`). A link item with a web address uses the web card.
- Web links: no card at all while `settings.linkPreviews` is off. When on, `api.resources.linkPreview(url)` in the main process (see `notehub-data-and-ipc`); errors show in the card. Never fetch a page from the renderer.

## Paste and drop

- Pasting an image saves it as a document and inserts it (`NH.resources`, `handlePaste` in `richEditor.js`); pasted text outside an editor or text box is ignored (pasted files there are added as documents). Click an image to set size and alignment (the `.it-pop` popup in `richEditor.js`).
- Pasting formatted text into Visual goes through the schema's `parseHTML` rules, so only known nodes and marks survive (raw HTML never reaches the page). `Ctrl/Cmd+Shift+V` pastes plain text.
- Empty lines: an empty top-level paragraph between two plain paragraphs (or headings) is written as `<br>` on its own line (the `paragraph` serializer in `richSchema.js`); `shared/markdown.js` renders `<br>` (only that tag) as a hard break, so Visual, Markdown and Preview agree. Empty paragraphs at the edges or next to tables, lists, quotes, code and blocks are dropped. Do not add spacing rules that only one mode understands.
- `Ctrl/Cmd+K` in either editor adds a link and calls `preventDefault()`; the global search shortcut skips events already handled.
- Remote images are shown only when `allowRemoteImages` is on.
- Enter twice leaves a list, quote or code block (ProseMirror's own commands). Blocks (diagrams, charts, tables, forms) are atom nodes (`embed`) drawn by the same code as Preview, with edit and delete buttons on hover (`.rich-bt`); a block that changes its own source fires `input`, and the node view reads the new source from its `data-*` attribute.
- Tab nests a list item (`sinkListItem`); Shift+Tab keeps its normal focus move, and Enter on an empty nested item un-nests it. In tables Tab moves between cells. Lists are written tight (no blank lines between items).

## Look

Note text uses the CSS variables `--ed-fs`, `--ed-font`, `--ed-lh`, `--ed-para`, set from Settings > Editor (`NH.editorText()`, `NH.applyAppearance`). Never hard-code a font size or line height in editor CSS. CodeMirror's `.cm-scroller` and `.cm-content` use `var(--mono)`, `--ed-fs` (falling back to `--ui-fs`) and `--ed-lh`. Keep CodeMirror readable in light, dark and Solarized themes. Headings use `em` so they scale with `--ed-fs`. These settings belong to the editor, not to notes: label them that way. The sample in Settings must show any new text style.

Style Visual task items with `li[data-checked]` (TipTap's live node view), not every descendant `li` of a task list. The checkbox aligns to the first text line using its inherited line height; task content's first paragraph has no top margin. Ordinary nested bullets retain their markers and block layout.
Numbered list markers in Visual and Preview use the `nh-editor-decimal` counter style: the dot, then an en space and a six-per-em space, which measures the same gap before the text as a bullet's (within 1 px, scaling with the text size). Bullet and numbered lists share one indent, `max(22px, 4ch + 0.67em - var(--s5))`, sized so a three-digit number still fits inside the editor; change the suffix and the indent together. `e2e/plan-fixes.js` measures the gaps on screen pixels, and `e2e/checkboxes.js` checks the indent at four themes and fonts; preserve native marker accessibility and list numbering. Checkbox items inside ordered lists retain `display: list-item` so they count in the numbering, with a floated label and indented content instead of the usual flex layout.

Image size and alignment use `.bt`, `.bt-b`, `.bt-src` and `.it-pop` in `richEditor.js`, and the `.mi` rules of the shared Markdown renderer. Markdown is produced by the schema's serializer, not by Turndown: `vendor/turndown*.js` are excluded from builds (`package.json`) and must not be loaded.

## Layout and scrolling

- `.md` uses `overflow: clip`, never `hidden`: a hidden box can be scrolled by the caret with no scroll bar, and it stops the toolbar from sticking. The toolbar (`.md > div > .md-tools`) is sticky.
- With sections on the right (`.sec-main`), every tab (Visual, Markdown, Preview, Split) scrolls inside the card, so the tabs and toolbar stay in view. A new tab or pane must do the same.
- CodeMirror grows with source content outside section cards; within a section card, its scroller stays inside the card so the toolbar and tabs remain visible.
- The Visual editor and CodeMirror source edits both feed the shared Markdown snapshot history (bounded by the step setting and 20 MB text cap). CodeMirror's native history keys must continue to dispatch through that shared history.

## Text formatting (`components/textFormat.js`, `NH.textFormat`)

- Syntax, rendered by `shared/markdown.js`: `==mark==`, `++ins++`, `^sup^`, `~sub~` (single word, no spaces), `::: left|center|right|justify` ... `:::` blocks (`div.align-*`), and an allow-list of HTML text tags (`kbd`, `abbr title`, `q`, `cite`, `dfn`, `var`, `samp`, `span style` with only `color`, `background-color`, `font-size`, `font-family`; see `MD.cleanStyle`). Spans from the allow-list render with class `nh-style`; only those are written back, so styles the browser adds on its own are dropped. Add a tag only through that allow-list, with a test.
- In Visual they are marks and nodes in `shared/richSchema.js` (`highlight`, `underline`, `superscript`, `subscript`, `textTag`, `styled`, `alignBlock`); its serializer writes each one back. A round trip of every syntax must be exact: add a case to `test/rich.test.js`.
- Shortcuts follow Google Docs (`TF.keyAction`; their shown text is in `shared/shortcuts.js`): Cmd/Ctrl+Shift+H highlight, +U underline, +. superscript, +, subscript, Shift+L/E/R/J align. Cmd+Shift+R is the View menu's Force Reload, so `main.js` takes it in `before-input-event` and sends `editor:shortcut`; `globalEvents.js` passes it to the focused editor or reloads. Any new shortcut must be checked against the app menu (`Menu.getApplicationMenu()`).
- Visual: typing a closing marker converts at once (TipTap input rules); the Text style popup (`TF.stylePopup`, applied as the `styled` mark) and Align menu (`setAlign`) work on the selection and keep it. Markdown: the same buttons and keys insert syntax (`MD.alignLines`). On macOS, `globalEvents.js` re-sends Cmd+Shift+R with `metaKey`, which is TipTap's `Mod`.
- Highlight color is `editorText.highlight` (Settings > Editor), applied as `--ed-mark` with a readable `--ed-mark-ink`.

## Rules

- Desktop text context menus belong to `main/contextMenu.js`: use Electron's `misspelledWord`, `dictionarySuggestions`, `replaceMisspelling` and session dictionary API, preserving Chromium's clicked-word target. Do not gate a native misspelling on the unreliable `spellcheckEnabled` event flag. Menu Undo/Redo send the existing `editor:shortcut` event with `undo`/`redo`; `globalEvents.js` dispatches editor keyboard commands, or native history commands for ordinary text fields. Native menu roles bypass the Visual editor's history. Never prevent the Visual text `contextmenu` event in Electron; the custom basic menu is browser-preview-only. Keep inline code, code blocks and diagram source `spellcheck=false`. Dictionary words persist in the app/OS, not workspace files; macOS lookup is native and spelling actions never invoke AI or online search.

- Memory: a closed note must be freed. Never leave a listener on `document` or `window` that outlives the editor: add it while needed and remove it (the image popup listens only while open), and tie resource listeners to their element with `NH.resources.on(fn, el)`. TipTap editors whose page is gone are destroyed by `NH.RichEditor.release()`; detached CodeMirror views are destroyed by `NHCodeMirror.releaseDetached()` after route changes. `app.js` also calls `NH.ui.releaseDetached()` and `NH.resources.prune()` after each page change. Undo history is capped by `undoSteps` (Settings > Editor) and 20 MB of text.
- Large notes (`largeNoteKB`, default 1024): the editor shows `.md-warn`, opens the Markdown tab without Markdown/fenced-code parsing (`.md-plain`), and with only Visual on asks first (`.md-ask`) whether to turn Markdown on. Anything that processes the whole note on each change must stay off for large notes.

- Keep Visual and Markdown in sync; any syntax you add must round-trip (Markdown to HTML to Markdown) without loss. Add a test in `test/shared.test.js` for the Markdown part.
- Never put user text through `innerHTML`.
- A feature that exists only in one mode is a bug, unless it needs the source (Preview).
- Keyboard: every toolbar and menu action has a keyboard path; menus close with Escape.
- The editor must stay fast on a 100 KB note; do not re-render the whole document on every key.
