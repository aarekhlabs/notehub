# Reference

One page per area. Each page lists what the feature does, what is allowed, what is refused, limits, best practices and common mistakes. The [user guide](../user-guide.md) explains how to use the app step by step; these pages state the rules.

| Page | Covers |
| --- | --- |
| [Items and types](items-and-types.md) | Notes, tasks, links, documents, whiteboards, the General list |
| [Lists and folders](lists-and-folders.md) | Nesting, shortcuts, names, moving, deleting |
| [Tasks and dependencies](tasks-and-dependencies.md) | Dates, checklists, repeating tasks, blocked by and waiting for |
| [Gantt and Calendar](gantt-and-calendar.md) | Planning with nested lists, spans, export |
| [Editor and commands](editor-and-commands.md) | Visual and Markdown tabs, `/`, `@`, `#`, `[[`, `nh:` links, images, blocks, code, Mermaid, PlantUML |
| [Diagrams and whiteboards](diagrams-and-whiteboards.md) | `/diagram`, embedding a whiteboard, sizes |
| [Wiki](wiki.md) | Wikis, pages, links, names |
| [AI assistant](ai.md) | Providers and keys, the chat panel, what it can do, approval and undo, the MCP server |
| [Tables](tables.md) | Fields, grid (widths, paging, sheet look), nested view, form, charts, embedding, import and export |
| [Documents and vault](documents-and-vault.md) | Folders and the four views, document types, file links, storage modes, size limit, previews, encryption |
| [Fields, tags and people](fields-tags-people.md) | Custom fields, tag rules, people |
| [Search](search.md) | What is searched and what is not |
| [Storage and backup](storage-and-backup.md) | Files, the index, backup, restore, moving the folder |

## Limits at a glance

| Thing | Limit |
| --- | --- |
| Largest file to copy or put in the vault | 50 MB by default (10 to 250 MB in Settings > Storage). Link only has no limit. |
| Whiteboard or diagram file | 200 MB |
| Checklist item text | 300 characters |
| Repeat interval | every 1 to 99 days, weeks, months or years |
| Tag | one word, up to 40 characters, letters, numbers, `-` and `_` |
| Table | 200 fields, 3 levels of nesting, 10,000 rows, 100 MB |
| Custom field text value | 5,000 characters |
| Custom field choices | 1 to 50 options, up to 60 characters each |
| Vault password | at least 8 characters, cannot be recovered |
| Preview size | Office files up to 25 MB, audio and video up to 200 MB, text files first 2 MB |
| Spreadsheet preview | first 500 rows and 50 columns |
| Workspace name | up to 60 characters; no `/ \ : * ? " < > |`, control characters, leading or trailing dot or space, or reserved Windows names (CON, PRN, AUX, NUL, COM1 to COM9, LPT1 to LPT9) |
| Wiki and page names | no `/ \ : * ? " < > |`, no leading or trailing dot or space, not `assets` |

## Rules that apply everywhere

- Items live in **lists**, never in folders. An item is in at most one list.
- Names of lists and folders are unique inside the same parent.
- Everything you create is stored as files in the current workspace's folder (inside the base folder). The database is an index.
- Turning a feature off (Whiteboards, Wiki, Tables, Project management) only hides it. Nothing is deleted.
- The app is for one person on one computer at a time.
