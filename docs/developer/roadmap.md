# Roadmap

## Built

- Items: notes, tasks, links, documents, whiteboards and tables
- Lists (with a top-level General list as the default home), tags, people
- `[[wiki links]]`, manual links, backlinks, local graph (1 or 2 hops)
- Folders and nested lists with shortcuts, right-click rename and move, drag items between lists
- Full markdown (tables, strikethrough, bare links), pasted images and files saved as named documents, duplicate and replace handling
- Documents (earlier called resources): links and files attached to many items, grouped by kind and in folders, page titles read automatically with refresh
- Documents: link, copy or vault storage, references in SQLite, missing-file recovery
- Encrypted vault with auto-lock
- Markdown editor with Tabs and Split views
- Full-text search (FTS5)
- Today dashboard, Board view with add, remove and custom columns, Calendar (tasks, notes, whiteboards), weekly review
- Configurable base folder and subfolders, settings screen
- Repeating tasks (daily, weekly, monthly, yearly) and Reminders on Today
- Whiteboards (Excalidraw 0.18.1, local, one file each), collapsible sidebar and item list
- Full-height Board view with list panel, people filter, sticky notes, card colors and ordering; custom fields; collapsible cards
- Task checklists, task dependencies (blocked by, waiting for) and a dependency graph
- Light, dark, Solarized and system themes
- Templates: six starter workspaces with realistic data and settings, save as a file, install from a file or a folder
- Workspaces: separate collections, each its own folder with its own notes, documents, wikis, tables and vault, switched from the top of the sidebar

## Planned

| Item | Notes |
| --- | --- |
| Browser clipper | Extension that sends the page title, URL and selection to the app through a local-only endpoint. |
| Quick capture box | A small always-on-top box from a global hotkey: one line, a running meeting note, clipboard pre-fill, one-line tasks. Built only if people ask for it. |
| Text extraction for PDF and Office files | Makes document content searchable. |
| Version history screen | Versions are already kept on disk when a file is replaced; there is no screen to browse or restore them yet. |
| Desktop notifications | Notify when a task is due within 24 hours. In-app reminders on Today already exist. |
| Whiteboard text search | Index the text inside drawings. |
| Repeat on the Calendar | Show future occurrences of repeating tasks, not only the next open one. |
| Saved searches | Store a query and its filters in the sidebar. |
| Email and Slack capture | Candidates: an Outlook add-in or `.eml` and `.msg` drop import, and a Slack "save message" shortcut. Each needs credentials or admin approval, so they are separate decisions. |
| Calendar import | Import calendar events as notes with date custom fields from an `.ics` file or calendar feed. |

## Deferred

Decided, not scheduled.

| Item | Notes |
| --- | --- |
| Long path handling | Windows limits a whole path to 260 characters unless the user turns long paths on; macOS allows about 1,024 characters and 255 bytes per name. Plan: keep folder names short (the display name can be longer), cap copied document names at 120 characters, and check the full path length before writing, with a clear message to shorten the name or choose a shorter base folder. Not done yet. |
| Templates, next steps | Built: six starter templates, new workspace from a template, save as a file, install from a file or a folder. Next: include wikis, links, dependencies and files when saving, a template gallery from GitHub, add a template to an existing workspace. |

## Not planned

- Multi-user sync or shared workspaces. The app is single-user and local.
- Cloud accounts. Use a synced folder as the base folder if you need the data on another machine, and open the app on one machine at a time.

## After 0.1.0

- Charts: a `/chart` block driven by a table in the note or a CSV file.
- Forms: a new item type with its own folder and a Settings toggle; records in a table view, exportable to CSV and Excel.
- Command line tool.
- Clean up unused diagram files; create a diagram file only when first drawn.
