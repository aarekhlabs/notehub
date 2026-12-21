# Editor and commands

## Views

Settings > Editor > **Editor**: Visual only (default), Markdown (Markdown and Preview tabs), or Both. Visual edits formatted text; Markdown edits the source. Undo and redo work across both Visual and Markdown, including text inserted from menus. The undo history is cleared when you leave the page. Deleting or moving items has no undo.

**Markdown source.** The Markdown tab highlights the syntax, folds headings and lists, and searches the text (`Ctrl/Cmd+F`). Wrapped list lines, including a second paragraph or text under a task, line up with the item's text, and each fold arrow sits on the first line of its heading or list item. The Tabs/Split button changes the layout; every toolbar tooltip ends with its shortcut (Text style lists the highlight, underline, superscript and subscript keys; Align lists the four alignment keys), and the Align menu and the `/` menu show keys in a column on the right. Heading, list, quote and code-block keys belong to the Visual editor, so they are shown only there. The toolbar, `[[` suggestions, `/` menu, pasting and dropping files, spelling and AI refinement work the same in both tabs.

**Large notes.** A note above the size in Settings > Editor > Large notes (1 MB by default) shows a warning above the editor and opens in the Markdown tab without syntax parsing, which keeps typing fast. If only the Visual editor is on, the editor asks whether to turn the Markdown editor on and open the note there, or to open it in Visual anyway. Undo history keeps at most the steps set in Settings > Editor > Undo history and 20 MB of text.

## Typing menus

| Type | Does |
| --- | --- |
| `/` | command menu: `/link`, `/list`, `/person`, `/tag`, `/task`, `/note`, `/checklist`, `/bullets`, `/numbers`, `/h1` to `/h3`, `/quote`, `/table`, `/code`, `/divider`, `/mermaid`, `/plantuml`, `/diagram`, `/table`, `/form` (Tables on), `/image`, `/date`, `/toc`, `/tosp`, `/wiki` (Wiki on) |
| `@` | people, then items. Choosing a person also adds them to the item (Settings > Editor) and inserts `@Name`, shown as a mention |
| `#` | tags, with Create for a new one |
| `[[` | link to an item (Markdown tab); in any editor with Wiki on it also offers wiki pages |
| `nh:` | deep link to anything: type `nh:` and a name. Add `#` and part of a heading (`nh:Meeting#agenda`) to link to that part of an item. Also `/nh` |

`/task` and `/note` create a real item in the current list and link it.

**Dates.** `/date` opens a calendar. Pick a day to insert it; **Today** inserts today. Choose how it is written with ISO (2026-11-24), Short (Tue, Nov 24) or Long (Tuesday, November 24, 2026); the choice is remembered. From the keyboard, the arrow keys move by a day or a week, Page Up and Page Down by a month, Tab changes the format, Enter inserts and Escape closes. The date is stored as `[2026-11-24|short]`. To change a date later, click it in Visual (or select it and press Enter), or Ctrl/Cmd+click it in the Markdown tab: the calendar opens on that date and format, and your pick replaces it.

**Checkbox lines to tasks.** With the cursor on an unchecked checkbox line in Visual, **Make a task** in the context bar creates a task from the line in the note's list and links the line to it (`- [ ] [Book room](nh://item/5)`). When the task is marked done the line is ticked, and reopening it clears the tick.

**Headings and lists.** A list item cannot hold a heading. Inside a list the heading buttons are off and the heading shortcuts do nothing, and Markdown such as `- ## Title` opens in Visual as bold text.

**Contents and sub-pages.** `/toc` adds `[[_TOC_]]`, a list of the page's headings that follows them as you edit; click one to go to it. `/tosp` adds `[[_TOSP_]](depth=1)`, a list of what is under the page: on a wiki page its sub-pages, in a list's notes its lists and folders, then its items by title. Click an entry to open it. Options go in the brackets as `name=value`, separated by commas; `depth` (1 to 6, default 1) is how many levels deep it goes, so with `depth=2` a sub-list also shows its own items. Each must be on a line of its own.

**Mentions.** `@Name` is shown as a mention when the `@` starts a word, so an address such as `user@example.com` stays an address. Names with spaces are recognised for people you have added. Ctrl/Cmd+Shift+V pastes plain text. Ctrl/Cmd+K inside a note adds a link (elsewhere it opens search).

## Paragraphs and pasting

- Empty lines: in Markdown, blank lines alone always make one paragraph break. An extra empty line is written as `<br>` on a line of its own. Pressing Enter on an empty line in Visual adds one, and Visual, Markdown and Preview all show the same spacing. Empty lines at the start or end of a note, or right next to a table, list, quote, code or block, are not kept. `<br>` inside a line breaks the line.
- Pasting formatted text (from a web page, Word or Google Docs) into Visual keeps headings, lists, links, bold and tables. Ctrl/Cmd+Shift+V pastes plain text. Inside a code block text is pasted as is; text pasted into a table cell is saved on one line.

## Deep links

`nh:` links look like `[Title](nh://item/12#agenda)` in markdown. They cover items (`nh://item/ID`, optionally `#heading`), lists and folders (`nh://node/ID`), documents (`nh://res/ID`), wiki pages and local files (`file:///...`). Click one in Visual or Preview to go there; a heading link scrolls to the heading. **Copy link** on an item or document copies its link. A link goes by the item's number, so renaming never breaks it, but deleting does.

**Link previews.** Point at a document link (`nh://res/ID`) in Visual or Preview for a moment and a card shows the document's name, type and size, a small picture for images, and **Open** and **Show item**. Web links show a card only when Settings > Editor > **Link previews** is on (off by default): the app then reads the page's title, description and picture from the site, which reveals your IP address to it. Only public web addresses are read; local and private network addresses are refused, and each address is read at most once every 30 minutes. The card closes when you move away, press a key or scroll.

## Blocks, images and the clipboard

- **Blocks** (tables, forms, charts, drawings, whiteboards, Mermaid and PlantUML) draw as soon as they are inserted and cannot be typed into. Point at one for the pencil and X at its top right: the pencil switches between the drawn block and its settings, the X deletes it. Right-click gives Edit and Delete. Enter on a selected block moves to the line after it.
- **Images:** click an image for its size (25, 50, 75, 100%, Auto or a width in pixels), alignment (left, center, right) and Delete. They are stored in the address, for example `![](nh://res/5#w=50p&a=center)` (`p` means percent). Pasting an image saves it and inserts it where the cursor was.
- **Right-click** in the desktop editor gives spelling actions plus Undo, Redo, Cut, Copy, Paste and Select all. Copy keeps formatting when pasted inside the app and pastes plain text elsewhere.
- Wiki pages, list notes and items all have the same image button, `/image` and paste handling.

## Spelling

Right-click an underlined misspelling in Visual, Markdown or a text field (including chat) for up to five spelling suggestions and **Add to dictionary**. A correction changes the clicked word, preserves formatting and can be undone. If the spellchecker has no suggestions, the menu says so. Visual inline code, code blocks and diagram-source fields do not use spellchecking; Markdown is checked as plain source text.

On macOS, **Look up word** opens the system dictionary for the clicked misspelling or selected text. Spelling languages follow macOS preferences. Added words persist outside the workspace in the app/OS spelling dictionary; they are not part of workspace backups. On macOS and Windows the word is also added to the OS custom dictionary.

No online search or AI request is made by these menu actions. AI grammar and wording refinement remains a separate editor action. Browser preview keeps its basic editing menu; native spelling actions are desktop-only.

## Text appearance

Settings > Editor sets the text size, font, line height and space between paragraphs of the editor (or follow the app), with a sample. Visual and Preview use all four; the Markdown tab uses the size and line height in a monospaced font (paragraph spacing does not apply to source text). Headings scale with the text size. Settings > Appearance sets the text size and font of the rest of the app.

## Lists

In Visual, Tab nests a list item under the one above it. To move back out a level, press Enter twice: Enter on an empty nested item moves it one level out, and on an empty top-level item it ends the list. Shift+Tab moves focus back to the toolbar, as elsewhere. In the Markdown tab, indent the item: two spaces under `-`, three under `1.`.

Checkboxes (`- [ ]` and `- [x]`) can be mixed with ordinary bullets at any nesting level. Their state survives switching views and reopening a page. In Visual, the Task list toolbar button toggles the current item, or the items whose text you select, without changing unselected siblings or children.
Numbered lists, in Visual and Preview, leave the same space between the number and the text as bullets do and start their text at the same place, and checkbox items within them still count in the numbering.

## Supported syntax

CommonMark, GitHub tables, strikethrough, task lists (clickable in Preview), bare URLs, `[[links]]`, and the formatting below. **Not supported:** footnotes, other raw HTML (shown as text).

## Text formatting

| Markdown | Result | Visual shortcut (Cmd on Mac, Ctrl elsewhere) |
| --- | --- | --- |
| `==text==` | highlight, in the color from Settings > Editor | Cmd+Shift+H |
| `++text++` | underline | Cmd+U |
| `x^2^` | superscript (no spaces inside) | Cmd+. |
| `H~2~O` | subscript (no spaces inside; `~~text~~` stays strikethrough) | Cmd+, |
| `::: center` ... `:::` | the lines between are centered; also `left`, `right`, `justify`; blocks can be nested | Cmd+Shift+L, E, R, J |
| `<br>` | a line break, or an empty line on a line of its own | |

- In Visual, typing the closing marker (`==hot==`, `++u++`, `x^2^`, `H~2~`) turns it into formatting at once. Shortcuts toggle: on formatted text they remove it.
- **Text style** (toolbar, "A"): a popup to pick the font, size (Small, Normal, Large, Huge), text color and background of the selected text. It is saved as `<span style="...">`. Clear style removes it. In the Markdown tab the same popup wraps the selection.
- **Align** (toolbar): Left, Center, Right or Justify for the selected paragraphs. In the Markdown tab it adds, changes or removes the `:::` lines.
- These HTML text tags are allowed and shown in every tab: `<kbd>`, `<abbr title="...">`, `<q>`, `<cite>`, `<dfn>`, `<var>`, `<samp>`, and `<span style>` with only `color`, `background-color`, `font-size` and `font-family`. Any other tag, attribute or style is shown as text or dropped, so pasted notes cannot run scripts. The `/` menu inserts them: `/kbd`, `/abbr`, `/q`, `/cite`, `/dfn`, `/var`, `/samp`.

## Code, diagrams

- Code blocks are colored for JavaScript, TypeScript, JSON, HTML and XML, CSS, Python, Bash, SQL, YAML, Java, C#, C, C++, Go, Rust, diff and markdown.
- **Mermaid** (` ```mermaid `): flowchart, sequence, Gantt, class, state, ER, pie and more. Errors show the message and your source.
- **PlantUML** (` ```plantuml `): runs inside the app, no Java or server. `!theme`, `!include <...>` libraries and sprite sets are not available.
- **`/diagram`**: see [Diagrams and whiteboards](diagrams-and-whiteboards.md).
- Both engines load the first time a note needs them and work offline.

## Images and pasted files

- Pasting an image or file asks for a name, saves it as a document, attaches it to the note (items only) and inserts it. Tick **Sensitive** to store it in the vault.
- Image types accepted for pasting: Settings > Editor (default png, jpg, jpeg, gif, webp, svg).
- Web images (`![](https://...)`) are **off by default** because they reveal your IP address. They show as a link until switched on.
- A file with the same content offers Use existing or Add anyway. The same name with different content offers Save as new or Replace.
- Copy and vault are refused above the size limit (50 MB by default).

## Best practices

- Use `/` links to items and lists rather than typing titles, so renames follow.
- Use the Markdown tab for long pasted text; use Visual for everyday writing.
- Keep diagrams in `/diagram` blocks or Mermaid and keep notes small.

## Common mistakes

- Typing `[[` in the Visual tab for a wiki link when Wiki is off.
- Expecting web images to load without switching them on.
