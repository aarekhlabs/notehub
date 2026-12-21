# Desktop test checklist (0.1.0)

Run on a real machine before tagging. Start with `npm install`, `npm test`, then `npm start`. Use a throwaway base folder for the first pass (pick it on the first-run screen).

Mark each line pass or fail and note the platform.

## 1. Start-up and database
- [ ] First run asks for a base folder and a name for the first workspace, and creates `workspaces/<name>/` with `notehub.db`, `items/`, `data/` and `workspace.json`.
- [ ] Quit and start again: the data is still there.
- [ ] Quit, delete `notehub.db`, start: items, lists, tags and people are back (rebuilt from the files). Check a note, a task with a checklist and a document link.
- [ ] Open a workspace whose `notehub.db` was made by another version (set its `user_version` higher): it opens, the old file is `notehub.db.previous`, and everything is rebuilt from the files.
- [ ] Put a file `items/99.md` with `"type": "meeting"` (or plain text) in a workspace and Rebuild: the report lists it, the file is unchanged after edits elsewhere, and a new item gets a number above 99.

## 2. Files as source
- [ ] Create a note: `items/<id>.md` appears within a few seconds; the text is readable in a plain editor.
- [ ] Delete the note: the file is removed.
- [ ] Settings > Storage > Rebuild index from files completes and shows the item count, or the report when a file was skipped.
- [ ] Every Settings section puts its title on the same line as "Settings"; the menu text lines up with "Settings"; buttons and drop-downs are not stretched to the row width. In a narrow window the menu wraps into a compact row above the section.
- [ ] Turn on Watch files, edit an `.md` in another editor, save: the change appears in the app within a second. Turn it off again.

## 3. Backup and restore
- [ ] Back up now: a `notehub-backup-<date>` folder appears with `items/`, `data/`, `docs/`, `whiteboards/`, `diagrams/`, `wikis/`, `vault/` and `backup.json`.
- [ ] Change a note, add a task, then Restore from backup: the app restarts and shows the old data; `backups/before-restore-<date>` exists.
- [ ] Pick a folder that is not a backup: a clear error, nothing changes.
- [ ] Automatic backup on, change the last-backup date in `config.json` to two days ago, restart: a new backup appears and old ones beyond the keep count are removed.

## 4. Documents and vault
- [ ] Add a file with Copy, Link only and Vault. Open, Reveal and Locate work.
- [ ] Vault: set up, lock, unlock with the wrong password (error), unlock with the right one. Open a vault image in a note.
- [ ] A document larger than the size limit is offered as Link only.

## 5. Whiteboards and diagrams
- [ ] New whiteboard: draw, wait a second, switch pages, come back: the drawing is saved (`whiteboards/wb-<id>.excalidraw`).
- [ ] In a note type `/diagram` and choose New diagram: the block appears; click it, draw, Done: the preview shows the drawing.
- [ ] `/diagram` > a whiteboard: edit in the popup, open the whiteboard page: the change is there. Edit the whiteboard, return to the note: the preview is updated.
- [ ] Size menu on a block changes the size and the note keeps it after a restart.
- [ ] Dark theme: the preview and the popup follow the theme.

## 6. Editor
- [ ] `/` commands, `[[`, `@`, `#`, undo and redo across the Visual and Markdown tabs.
- [ ] Mermaid and PlantUML blocks draw without network access.
- [ ] Paste an image: it is saved and shown after a restart.

## 7. Planning
- [ ] Gantt: bars, dependencies, side panel edits. Export to Excel opens in Excel.
- [ ] Calendar spans, repeating task creates its next date.

## 8. System
- [ ] `Ctrl/Cmd+N` adds a note to the open list, or to General with no list open.
- [ ] Launch at login toggle.
- [ ] Change base folder with Copy and restart: all data is at the new place.
- [ ] Offline: disconnect the network, use every feature above.

## Installer
- [ ] `npm run dist:win` (on Windows) and `npm run dist:mac` (on a Mac) each produce an installer in `notehub/dist/`; on the Mac, check both the Intel and the Apple silicon `.dmg`.
- [ ]  install, launch, uninstall. The icon shows in the taskbar or dock and in the installer.

## 7. Workspaces (added after the first pass)
- [ ] Update from an older build (database and folders directly in the base folder): on the first start your data is in `workspaces/default/`, the app asks for a name, and nothing is missing.
- [ ] The name under the logo opens a list. New workspace makes an empty one and offers to switch; switching restarts the app on it.
- [ ] Rename changes only the shown name. Names with `/ \ : * ? " < > |`, CON, NUL, COM1 and a trailing dot are refused.
- [ ] Delete moves a workspace to the Trash. The current one cannot be deleted.
- [ ] Theme, text size and language are the same in every workspace; the wiki, tables and project switches are per workspace. Each workspace has its own vault password.

- [ ] New workspace > Start from each of the six templates: it is created and, after switching, filled with lists, people, tasks, notes, whiteboards, tables, documents and a board. Dates are around today (no future expenses or tickets). Gantt shows for Product launch, the wiki for Graduate research and Team operations.
- [ ] Untick Copy the sample data: lists, empty tables and settings only.
- [ ] Save this workspace as a template, then Install a template from a file and from a folder: it appears in the Start from list.
- [ ] Sidebar + with nothing selected and no lists makes the list General. A list or folder from it is always at the top level. A list can be created or renamed to General where none exists; a folder named General is refused with a message.
- [ ] Run `npm run test:e2e` (Playwright) and confirm it passes.

## 8. Documents browser and folders
- [ ] The four view buttons (List, Tree, Folders, Details) work and are remembered. Details scrolls sideways when the pane is narrow.
- [ ] New folder, rename and delete work from the buttons and the right-click menu. Drag a document onto a folder, onto a path name and onto All documents; drag a folder into another folder (not into itself).
- [ ] After `npm run vendor` the Tree view is the Wunderbaum tree: arrows open and close folders, drag and drop works, the active row follows the selection, the icons show.
- [ ] A link can point at a local file (`C:\\...`, `/Users/...`): opening it opens the file; after the file is moved, a clear message appears.
- [ ] A document type added in Settings > Documents sorts matching files into its own sidebar row.

## 9. Tables
- [ ] Phone, Color, Month, Week and Slider fields: bad values are refused, good ones are kept after a restart.
- [ ] Columns start at a sensible width, headers wrap, a header edge can be dragged (and reset by double-click), and the grid scrolls sideways with the row numbers and action buttons staying in view.
- [ ] More rows than the rows-per-page setting: Previous, page numbers and Next work.
- [ ] Sheet look: letters, cell outline, arrow keys and Enter move between cells. In the nested view the tabs are at the bottom; right-click a tab to delete its values.
- [ ] Right-click the row number: Duplicate and Delete. The address-style group tab can be cleared.

## 10. Item pages, editor and appearance
- [ ] List and People boxes: add, remove and open a value; New person.
- [ ] Planning card (task): opens to Start, Due and Repeat; the summary shows the chosen dates.
- [ ] Page layout: on a list, item and wiki page the title row (icon, title, buttons) is 38 px tall and level with the list pane's title; on a narrow pane the buttons wrap below the title together. Description has no frame or fold and the editor spans the column. With Visual as the only editor mode there is no tab bar and the AI button is in the toolbar's top-right corner. The sidebar's selected row is as far from the right border as from the left. A wiki tree's fold triangle is as close to the page icon as the icon is to the name.
- [ ] Sections on the right (the default; Settings > Appearance): the panel has a border, the round button folds it, dragging its edge resizes it, dragging far enough folds it. The description fills the height and scrolls on its own. Below about 900 px the sections drop under the description. The sidebar and list pane fold the same way.
- [ ] Paste an image into an item, a wiki page and a list note: it appears where the cursor was. Click it: size and alignment work and survive a restart.
- [ ] A chart, table or form block draws as soon as it is inserted, cannot be typed into, and has the pencil, the X and a right-click menu. Enter twice leaves it.
- [ ] `nh:` finds items, lists, documents, wiki pages and headings; clicking a link goes there.
- [ ] Select text and press Ctrl or Cmd+C: it copies. Right-click gives Cut, Copy and Paste.
- [ ] Light, dark, Solarized and system themes; text size, font and spacing change the app and the editor. The theme and help buttons at the top right work.
- [ ] Message position changes where messages appear.
- [ ] Settings > Language: install a pack file, switch, and check the sidebar, a Settings section, the calendar month and an error message all use it; remove it and English returns. The pack file is in `<base>/languages/`.
- [ ] Every icon-only button shows its name after a short pause. Right-click a graph: Save as PNG, Save as SVG, Copy as image.
- [ ] Start a second copy of the app: the first one comes forward and no second window opens.

## AI assistant
- [ ] A new install shows no AI button; Settings > AI assistant shows only **Switch AI on**. After switching on, the three steps show and step 1 is marked next.
- [ ] Settings > AI assistant: save a key; the key is not shown again; Remove deletes it. A card says Needs a key / Needs a model / Set up. **Assistant in use** lists only set-up providers; the first one set up is chosen for you. With two set up and none chosen, a warning shows and the AI buttons say "set up but not chosen".
- [ ] Load models lists models; pick one; Off hides the chat as set up.
- [ ] The sparkle button after the search box opens and closes the panel; the panel resizes by its edge and remembers its width and state.
- [ ] Ask "What is overdue?" on the Dashboard; open an item and ask about it; the page chip names it. Select text and see the selection chip; click a chip to leave it out.
- [ ] "Create a table with name, date and amount and add 3 rows" (Tables on): the table, fields and rows appear; Undo removes them. With Tables off it asks for the setting and waits for approval.
- [ ] Delete request waits for Approve or Decline; Decline leaves the item. Read-only mode changes nothing.
- [ ] Stop ends a running message. Clear removes the chat; restart keeps it per the history setting.
- [ ] MCP: switch it on, run the Claude Code command from Settings; get_overview works; a delete from there shows the approval in Note Hub; a wrong token is refused.
- [ ] A local model (Ollama) works with no key.
