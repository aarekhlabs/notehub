# Settings reference

Settings are saved to `<base>/config.json` when changed in **Settings**. Missing keys use the defaults below.

| Key | Default | Values | Settings page |
| --- | --- | --- | --- |
| `theme` | `system` | `light`, `dark`, `solarized`, `system` (follows the operating system until you choose) | Appearance |
| `appearance` | `{ fontSize: 14, fontFace: default }` | text size 12 to 20 px and font (from a standard list) for the whole app | Appearance |
| `editorText` | `{ fontSize: null, fontFace: null, lineHeight: 1.5, paraSpacing: 0.5, highlight: '#fff3a3' }` | editor text: size (null follows the app), font (null follows the app), line height 1.2 to 2, paragraph spacing 0 to 1.5 lines, highlight color for `==text==` (from a fixed list) | Editor |
| `toastPosition` | `bottom-right` | `bottom-right`, `bottom-center`, `bottom-left`, `top-right`, `top-center`, `top-left`. Where messages appear | Appearance |
| `sectionsLayout` | `side` | `side` (a collapsible pane on the right, the default) or `bottom` (sections under the description) | Appearance |
| `tableRowsPerPage` | `100` | 25, 50, 100, 250 or 500 | General |
| `language` | `en` | `en` or the code of an installed pack. Packs are files in `<base>/languages/<code>.json`; anything a pack leaves out is shown in English, and dates follow the pack's language | Language |
| `documentFolders` | none | list of folder paths kept even when empty | Documents |
| `docView` | `list` | `list`, `tree`, `folder` or `detail`. The view on All documents, set by the view buttons | none |
| `documentTypes` | none | list of `{ label, ext }`, for example `{ label: Contract, ext: "docx, pdf" }` | Documents |
| `startView` | `dashboard` | `dashboard`, `board`, `calendar`, `all` (`upcoming` still works; a saved `inbox` starts on the dashboard) | General |
| `tagSort` | `{ by: count, favFirst: true }` | `by`: `name`, `count`, `created`, `used`. Set from the sort menu in the sidebar's Tags section or on the All tags page; the sidebar shows the first few in this order | none |
| `peopleSort` | `{ by: count, favFirst: true }` | `by`: `name`, `count`, `created`. Set from the sort menu in the sidebar's People section or on the All people page; the sidebar shows the first few in this order | none |
| `subfolders.whiteboards` | `whiteboards` | relative to base, or absolute | Storage |
| `calendarTypes` | task, note, whiteboard | any of `task`, `milestone` (task milestones, off by default), `note`, `whiteboard`. Set in Settings > Calendar | Calendar |
| `reminders` | `true` | boolean. Show the Reminders card at the top of Today | General |
| `tagCustomColors` | none | list of `#rrggbb` colors you added from the tag color dialog, shown after the 20 defaults | none |
| `blockedCompletion` | `warn` | `warn` (ask before completing a blocked task), `prevent` (refuse) | General |
| `boardPrefs` | none | board view, list, people filter, card fields. Set on the Board view | none |
| `mentionAddsPerson` | `true` | `@person` and `/person` also add the person to the item's People | Editor |
| `editorModes` | `visual` | `visual`, `markdown` or `both` | Editor |
| `undoSteps` | `300` | how many changes Undo can go back in an open note (50, 100, 300 or 1000); history is also capped at 20 MB of text | Editor |
| `largeNoteKB` | `1024` | notes above this size (KB) show a warning and open in the Markdown tab without colors; with only Visual on, the editor asks to turn Markdown on. `0` turns it off | Editor |
| `showAllSections` | `false` | show every sidebar section from the start | General |
| `hintsDismissed` | `false` | hide the Getting started card | none |
| `whiteboardsEnabled` | `true` | show whiteboards | Features |
| `projectsEnabled` | `false` | start dates, the Gantt chart and calendar spans | Features |
| `ganttRoot` | none | the list or folder shown in the Gantt | none |
| `ganttView` | `Week` | `Day`, `Week` or `Month` | none |
| `ganttDone` | `false` | show completed tasks in the Gantt | none |
| `watchFiles` | `false` | load edits made to `items/` and `data/` files while the app is open | Storage |
| `wikiEnabled` | `false` | show the Wiki section | Features |
| `aiEnabled` | `false` | the AI assistant, Refine, whiteboard AI and the MCP server; off hides them and stops MCP, keys are kept (app-wide). Installs that already had a provider in use keep it on | Features |
| `mePersonId` | none | the person who is you, for the Me filter | General |
| `cardDefaults` | all collapsed | `resources`, `links`, `tags`, `fields`: `collapsed` or `expanded` (first time only) | General |
| `boardColumns` | built-in date columns | list of `{ id, label, auto }`. Edited on the Board view | none |
| `launchAtLogin` | `false` | boolean | General |
| `sidebarPageSize` | `5` | 3, 5, 8, 10, 15, 20. People and Tags show this many plus starred ones, then an All people / All tags row | General |
| `sidebarOverflow` | `more` | `more` (Show more button, batches), `scroll` (scrollbar on hover). Every section except People and Tags | General |
| `imageTypes` | png, jpg, jpeg, gif, webp, svg | any of png, jpg, jpeg, gif, webp, svg, bmp, avif | Editor |
| `allowRemoteImages` | `false` | boolean. Changing it reloads the window | Editor |
| `linkPreviews` | `false` | boolean. On: hovering a web link reads the page's title, description and picture (public addresses only). Document links always preview | Editor |
| `maxFileMB` | `50` | largest file Copy and Vault will store | Storage |
| `defaultStorageMode` | `copy` | `link`, `copy`, `vault` | Documents |
| `vaultAutoLockMin` | `10` | minutes, `0` = never | Vault |
| `editorView` | `tabs` | `tabs`, `split` | Editor |
| `subfolders.docs` | `docs` | relative to base, or absolute | Storage |
| `subfolders.lists` | `lists` | relative to base, or absolute | Storage |
| `subfolders.vault` | `vault` | relative to base, or absolute | Storage |
| `tablesEnabled` | `false` | boolean. Shows Tables as an item type | Features |
| `subfolders.tables` | `tables` | relative to base, or absolute | Storage |
| `subfolders.diagrams` | `diagrams` | relative to base, or absolute | Storage |
| `autoBackup` | `false` | boolean. One automatic backup a day while the app is open | Storage |
| `backupDir` | none (`<base>/backups`) | folder for backups | Storage |
| `backupKeep` | `5` | 3, 5, 10 or 20 newest automatic backups are kept | Storage |
| `lastBackup` | none | time of the last backup, set by the app | none |

Settings are kept in two places. These apply to every workspace and are saved in `<base>/app.json`: `theme`, `appearance`, `language`, `editorText`, `undoSteps`, `largeNoteKB`, `launchAtLogin`, `toastPosition`, `sectionsLayout`, `tableRowsPerPage`. Everything else is saved in the workspace's own `config.json` (`<base>/workspaces/<name>/config.json`).

The base folder itself is not in `config.json`. It is held in `location.json` in the operating system's per-user app data folder, because the app has to know where the base folder is before it can read `config.json`.

## Sections

- **Storage:** base folder, folder tree, subfolder overrides, backup and restore, automatic backup, largest file to copy, missing-file check.
- **General:** start view, reminders, sidebar, launch at login.
- **Appearance:** theme, message position, sections layout, text size and font of the app.
- **Language:** language, install a language pack, English template (every text in the app), installed packs with how many texts each covers, remove.
- **Documents:** default storage mode for new documents (link, copy or vault), and your own document types. Folders are managed on the All documents page.
- **Vault:** set up, unlock and lock, auto-lock time.
- **Editor:** text size, font, line height and paragraph spacing of the editor (the Markdown tab uses the same size and line height, in a monospaced font), highlight color, image types that can be pasted, remote images on or off, default markdown view (tabs or split).
- **Calendar:** which of tasks, notes and whiteboards appear on the calendar.
- **Backup:** open the base folder, export lists as Markdown.
- **About:** version, platform, base folder and database path, Note Hub's licence, and every third-party library in name order with its version, licence, use, website and source code links (they open in your browser).
- **AI assistant:** the provider in use (one at a time), a key and model for each provider, how changes are approved, what the chat sees, chat history, and the local MCP server. The setting `ai` is app-wide and lives in `app.json`; keys are not in it but in `ai-keys.json` in the per-user data folder, encrypted by the operating system. See [AI assistant](reference/ai.md).
- **Guided tips:** turn the tip balloons on or off, and reset them so every tip shows again. The setting `tips` (`enabled`, `asked`, `seen`) is saved in `app.json`, so it applies to every workspace. `seen` lists the ids of tips already shown; a tip added in a later version has a new id and shows once.

## Notes

- Changing the base folder restarts the app.
- The editor view can also be changed from the toggle on any note. That writes the same setting.
