# Note Hub Desktop beta

First public beta of Note Hub Desktop: notes, tasks, a wiki, tables, whiteboards and diagrams in one workspace on your computer. Works offline, keeps your data in plain files, free and open source.

<!-- downloads -->

## What is in it

- **Items in lists.** Notes, tasks, whiteboards and tables live in lists, which nest into folders; links and files are documents attached to them. `Ctrl/Cmd+N` adds a note, and **Move to…** moves anything to another list. Tasks have a start date, a due date, a checklist and "blocked by" links to other tasks.
- **Editor.** Visual and Markdown tabs, with `/` commands, `[[` links to items, `@` people, `#` tags, code highlighting, Mermaid and PlantUML diagrams.
- **`/diagram`.** Draw with Excalidraw inside a note, or embed an existing whiteboard. Changes made in the popup are saved to the diagram or whiteboard file.
- **Whiteboards** (Excalidraw), **Tables**, **Wiki** (folders of markdown pages), **Project management** (Gantt chart, calendar spans, milestones) and the **AI assistant** can each be switched on or off in Settings > Features.
- **Planning views.** A Dashboard with reminders, a Board view with date and custom columns, a Calendar with month, week and day views, a Gantt chart and a Weekly review.
- **Search** across items, lists, wiki pages, document text, table cells and whiteboard text, with `"phrases"`, `-word`, `OR`, `#tag`, `@person`, `type:` and `in:`.
- **Calendar and Gantt export** to Excel.
- **Vault** for encrypted sensitive files.
- **Tables, forms and charts.** Tables hold structured data you edit in a grid and fill with a form. Charts are built from a table's fields: column, bar, line, area, combo, pie, donut, table, scorecard, scatter, bubble and histogram. Tables, forms and charts can be shown in notes (view only).
- **Appearance.** Light, dark and Solarized themes (or follow the operating system), plus text size, font, line height and paragraph spacing. The theme button is at the top right, next to Help.
- **Workspaces.** Separate collections, each its own folder with its own notes, documents, wikis, tables, whiteboards and vault. Switch, create, rename and delete from the top of the sidebar.
- **Templates.** Six starter workspaces (product launch, freelance consultant, graduate research, household budget, team operations, family trip) with sample data and the right features switched on. Save your own workspace as a template file and install one from a file.
- **Template updates.** A bundled template replaces your copy only when its revision number is higher, so edits you made to a bundled template are lost on that upgrade. Copy a template to a new folder name first to keep your changes.
- **Languages.** English is built in. Language packs are JSON files installed in Settings > Language and kept in the data folder's `languages` folder. Every text in the app can be translated, including messages and dates; the English template lists them all.
- **Documents.** Links and files, browsed like a file explorer (List, Tree, Folders and Details views, with drag and drop between folders), with document types you define yourself. Links can point at web pages or local files without copying anything.
- **Table grid.** Field types include Phone, Color, Month, Week and Slider. Columns have type-based widths you can drag and wrap their headers, the grid pages through rows (rows per page in Settings), and a Sheet look adds column letters, cell outlines and arrow-key movement, with sheet tabs at the bottom in the nested view.
- **Item pages.** List and People are boxes of links with an x and a searchable +. Start, Due and Repeat are one Planning card. Sections can sit below the description or in a bordered, resizable, foldable panel on the right. Graphs export as PNG or SVG from the right-click menu. Messages can appear in any corner or the top or bottom center.
- **AI assistant.** A chat panel that works on the open page or the whole workspace, with your own key for Claude, OpenAI, Gemini or a local model. It can create lists, notes, tasks, tables, charts and wiki pages and change settings, asks before deleting or changing settings, and every change can be undone. A local MCP server lets Claude Desktop, Claude Code or Cursor use the same tools.
- **Linked items** can be marked Related to, or Previous and Next to show items in a sequence.
- **Editor.** `nh:` deep links to any item, list, document, wiki page or heading, image size and alignment, pasted images inserted where you paste them, an edit toggle and delete button on every embedded block, cut, copy and paste on right-click, and the same image tools in wiki pages and list notes as in items.

## Where your data lives

Plain files in one folder (default `~/.notehub`). Inside it, `app.json` holds the settings that apply everywhere and each workspace has a folder under `workspaces/` with one `.md` per item in `items/`, the rest as `.json` in `data/`, plus `docs/`, `whiteboards/`, `diagrams/`, `wikis/`, `tables/` and `vault/`. The search index is rebuilt from these files when it is missing, so the files are all you need to back up.

## Backup and restore

Settings > Storage > Backup copies your data into a dated folder. Restore replaces the current data with a chosen backup and saves a copy of the current data first. Automatic daily backup is available and off by default.

## Installers

Windows (x64: an `.exe` installer, or a portable `.zip` that runs without installing; both also run on Windows on ARM through its built-in x64 emulation) and macOS (Intel and Apple silicon, `.dmg`). Linux is not built yet. The macOS app is signed with an Apple Developer ID and notarized by Apple. The Windows app is not code-signed yet, so SmartScreen shows "Windows protected your PC" the first time (More info > Run anyway). These downloads don't update themselves: download each new version from the releases page. On Windows you can instead install Note Hub Desktop from the [Microsoft Store](https://apps.microsoft.com/detail/9PG67LGJKTGX), which installs without the SmartScreen warning and keeps it up to date.

## Beta: as is, best-effort support

This is a beta release, provided as is under the MIT licence, without warranty of any kind. Features may change and bugs are expected.

- Support is best effort: we read every report and help when we can, but there are no guaranteed response times, fixes or service levels.
- You are responsible for your data and for how you use the app. Keep regular backups (Settings > Storage > Backup) and try each new version before you rely on it for important work.
- AarekhLabs is not liable for lost data or any other loss or damage that comes from using the app.
- Report problems as GitHub issues, or email notehub.support@aarekhlabs.com.

## Known limits

- No language packs are included yet; English is the only built-in language.
- A link to a local file or web page breaks if the file or page moves, is renamed or is removed.
- Solarized is a light theme. Diagrams drawn with Excalidraw follow light or dark only.
- Documents kept as links (not copied) are not included in backups.
- Search text of documents is not stored in the files, so it is rebuilt only when a document is opened or added again.
- The file watcher is off by default and is experimental.
- No sync between computers. Put the base folder in a synced folder at your own risk: do not open the app on two computers at the same time.

## Not in this release

The command line tool.
