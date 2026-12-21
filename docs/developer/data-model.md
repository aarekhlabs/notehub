# Data model

SQLite file: `<base>/notehub.db`. Journal mode WAL, foreign keys on. The schema version is stored in `PRAGMA user_version`; migrations in `src/main/db/migrations.js` are append-only and run at startup. The first entry is the schema the first public release (the beta) starts from; the steps of earlier development builds were folded into it. An index that does not match this version (a higher `user_version`, made by a newer or a development build; different tables; or a damaged file) is moved to `notehub.db.previous` (with its `-wal` and `-shm`), a new one is made, and it is rebuilt from the files. Nothing in the files is changed by this.

## Tables

### items
One row per note, task, link, document, whiteboard or table.

| Column | Notes |
| --- | --- |
| `id` | Integer primary key |
| `type` | `note`, `task`, `link`, `document`, `whiteboard`, `table`. A whiteboard's drawing is not in the database: it is the file `<base>/whiteboards/wb-<id>.excalidraw` |
| `title` | Required |
| `body` | Markdown |
| `url` | Links only: the URL |
| `list_id` | Nullable, `ON DELETE SET NULL`. Always null for links and files, which belong wherever the items using them belong |
| `done` | Tasks: 0 or 1 |
| `due_at` | Tasks: `YYYY-MM-DD` |
| `source_title` | Links: the title last read from the page, used to detect changes |
| `title_checked_at` | Links: when the title was last read or refreshed |
| `board_col` | Tasks: the custom Board view column the task is placed in, if any |
| `recur` | Tasks: repeat rule as JSON, for example `{ "freq": "weekly", "interval": 1, "days": [5] }`. `freq` is daily, weekly, monthly or yearly; optional `end` is `{ "date" }` or `{ "count" }` |
| `series_id`, `recur_n`, `spawned` | Tasks: the series a repeating task belongs to, its position in it, and 1 once it has created the next occurrence |
| `milestones` | Tasks: milestones as JSON `[{ "date", "label" }]`, or null (see below) |
| `created_at`, `updated_at` | ISO 8601 |

### lists, people, tags
- `lists(id, kind, name, notes, color, favorite, archived, created_at)`: a list or a folder (`kind`). Names are unique per parent, checked in code.
- `list_edges(id, parent_id, child_id, alias, created_at)`: the tree. `parent_id` null is top level. `alias` 0 is the real parent (exactly one per node); `alias` 1 is a shortcut to a list. Shortcuts and containment never form a loop.
- `list_tags(list_id, tag_id)`: tags on lists and folders.
- `people(id, name, email, notes, favorite, created_at)`
- `tags(id, name unique, favorite, color, created_at, last_used_at)`, lowercase, stored without `#`. `last_used_at` is set when the tag is added to an item, list or folder that did not have it.

`favorite` is 0 or 1. Lists, people and tags are returned ordered by `favorite DESC`, then name.

### item_tags, item_people
Many-to-many joins with cascade delete.

### links
`links(src_id, dst_id, kind)`, primary key `(src_id, dst_id)`.
- `kind = 'wiki'`: created from `[[Title]]` in the source item's body. Rebuilt every time the body is saved.
- `kind = 'manual'`: created with **+ Link > Link to**. Never rebuilt automatically.
- `kind = 'related'`: **Related to**. Shown on both items with the same label.
- `kind = 'previous'`: `src_id` comes before `dst_id` in a sequence. The source shows the other item as Next, the other item shows it as Previous.

One row exists per pair of items, so choosing another kind for the same pair replaces the first, and a row in the opposite direction is removed.

`items.folder` is the folder path of a link or document (null for none), for example `Contracts/2026`.

Links and files (`type` `link` or `document`) are resources. They are attached to notes and tasks with `manual` rows in this table, `src_id` being the item and `dst_id` the resource. A resource can have many rows, so it can be attached to many items. Resource kinds (link, PDF, document, sheet, presentation, image, other) and link formats (web, Slack, Google Chat, Teams, email, detected from the URL) are computed from the type and file extension, not stored.

Backlinks are `links` rows where the item is `dst_id`.

The database is an index of the files (see Storage). `items/<id>.md` holds one item's columns (except the body) as a JSON block, with tag and person names listed for readers, then the body. Everything else is in `data/<table>.json`. Ids are kept when it is rebuilt.

Folders keep only a name and the favorite flag in practice; their notes and tags are not shown or edited. Custom fields can apply to lists, not folders.

### field_defs, field_targets, field_values

Custom fields. `field_defs(id, name, kind, options, pos)`, `field_targets(field_id, target)` (note, task, whiteboard, link, document, person, list, folder) and `field_values(field_id, entity, entity_id, value)` where `entity` is `item`, `person` or `node`. Values are stored as text (multiple choice as a JSON list). Adding a field kind needs no schema change.

`items.start_at` is the optional start date of a task (Project management). With `due_at` it gives the span drawn in the Calendar and the Gantt.

`items.milestones` holds a task's milestones as JSON, `[{ "date": "YYYY-MM-DD", "label": "Code freeze" }]`, ordered by date (empty labels are shown as "Milestone N"); it is null when there are none. Like every column it is written to the task's front matter, so the file stays the source of truth; a list written there by hand is read back too. `shared/milestones.js` cleans the list (valid days only, labels up to 80 characters, at most 50) and finds dates outside the start and due dates, which are allowed but flagged.

`items.board_pos` orders cards on the Board view and `items.card_color` holds a card's color.

### task_checklist, task_deps

- `task_checklist(id, task_id, text, done, pos, created_at)`: the steps inside a task. Not items. Deleted with the task.
- `task_deps(id, task_id, target_id, kind, created_at)`: `task_id` depends on `target_id`. `kind` is `blocked_by` (target is a task) or `waiting_for` (target is a task). One row per pair, shown from both sides (Blocks and Awaited by are read from the same row). Loops are refused in code.

### documents
A reference to a file. The file itself is never stored in SQLite.

| Column | Notes |
| --- | --- |
| `item_id` | Primary key, references `items` |
| `storage_mode` | `link`, `copy`, `vault` |
| `path` | Relative to the base folder when inside it, otherwise absolute. Link mode stores the absolute original path |
| `original_path` | Where the file came from |
| `file_name`, `mime`, `size` | |
| `sha256` | Hash of the original content |
| `extracted_text` | Plain-text formats only, first 200 KB. Empty for vault files |
| `version` | Starts at 1 and increases each time the file is replaced. Earlier files are kept in `docs/.versions/<id>/` |
| `status` | `ok` or `missing` |
| `added_at` | |

Because paths are relative to the base folder, the whole folder can be moved or synced without breaking references.

### search_fts
FTS5 virtual table `search_fts(title, body, extra)` with the `porter unicode61` tokenizer. `rowid` equals `items.id`. `extra` holds extracted document text, checklist lines, table cells and whiteboard text (read from their files, at most 200 000 characters; whiteboards and tables are re-indexed 1.5 s after saves pause). It is updated by the repository code on every create and update, not by triggers. Queries come from `shared/searchQuery.js` (prefix words, phrases, `NOT`, `OR`; `#tag`, `@person`, `type:` and `in:` become filters) and are ranked with `bm25(search_fts, 5, 1, 1)`, so titles count five times the text; snippets mark matches with control characters that the UI converts to `<mark>`.

### index_state
`index_state(key, value)` is about the index itself and is never written to the files. `report` holds what the last rebuild could not load, as JSON `{ items, skipped: [{ file, reason }], folder }`; while it is there, every start rebuilds again and the window shows the list.

### Rebuilding from the files
A rebuild never stops on a bad file. An item file that cannot be read, has no id, has an id that does not match its name, or has a type Note Hub does not know (such as `meeting` from early builds) is skipped. So is a row in `data/<table>.json` that breaks a rule, and a whole data file that is not a JSON list. Each is listed in the report, shown only when something was skipped. Files are never harmed:

- A skipped item file is never deleted or overwritten, and new items are numbered above its id.
- A data file that is not valid JSON is never rewritten. Skipped rows are written back with the rest of their file.
- Fields the app does not know, in an item file or a data row, are kept when the file is written.
- Right after a rebuild nothing is rewritten; a file is written again only when what it holds changes.
- Only item files the index has had during this session are deleted (when their item is deleted). Other files in `items/` are left alone.

### wiki_fts, wiki_index
Wiki pages are files, so they have their own index: `wiki_fts(title, body)` (same tokenizer) and `wiki_index(wiki, path, mtime, row)`, which records each page's modified time and its `wiki_fts` row. Before a search, `repos/wiki.js` walks the pages and re-reads only those whose time changed (edits made outside the app included), and drops pages that are gone. Ranked with `bm25(wiki_fts, 5, 1)` and merged with items by score on the Search page. Both tables can be deleted with the database; they are rebuilt from the files.

## Relationships

```
lists 1──* items *──* tags
              │ *──* people
              │ *──* items   (links)
              └ 0..1 documents
```

## Tables

A table is an item of type `table`. Its definition, rows, form and charts are files in `tables/<name>/` (see the reference page on tables); the item holds the title, list, tags, people and links. The item type check in the database allows `table` (migration 20). The definition file may hold `calculated`: a list of `{ key, label, formula, format }` calculated fields, which charts name as `$key`. A chart file (version 1) is `{ name, type, source, dimensions: [{ field, by }], breakdown, metrics: [{ field, aggregate, label, show, format, as, axis }], filter, sort, limit, others, bins, style }`; fields are key paths (`vendor.city`, `lines.qty`), and `source` is '' for the table rows or the key path of a repeating group.

## Behaviours worth knowing

- Deleting a list or folder deletes everything it really contains, including the items in those lists. Shortcuts to them are removed. Deleting a shortcut never touches the original.
- Deleting an item removes its tag, person and link rows and its search entry. For documents in copy or vault mode the stored file is deleted too.
- A task with at least one person appears in **Waiting on**.
- `due_at` comparisons use the first 10 characters, so a full ISO timestamp also works.

## Diagrams

A ```` ```diagram ```` block in an item's text holds `type`, `name`, `size` and either `diagramFile` (a path like `diagrams/<name>.excalidraw`, stored in the base folder) or `whiteboardId` (an item of type whiteboard, stored in `whiteboards/wb-<id>.excalidraw`). The drawing is never copied into the note.
