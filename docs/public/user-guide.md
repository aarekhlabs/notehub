# User guide

Screenshots show the app with the sample data of the Product launch template.

## Getting started

The first time the app starts it asks where to keep your data, with a default folder ready to accept, and what to call your first workspace (you can change it later in Settings > Storage). A new workspace is empty and the sidebar shows only the **Dashboard**, **Lists** and **Settings**. A note or task made with no list open goes to the top-level **General** list. The Dashboard shows a **Getting started** card: create a list, add a note or task, give a task a due date. **Board view**, **Calendar**, **Weekly review**, **Everything**, **Types**, **Documents**, **People** and **Tags** appear once there is something in them. Settings > General > **Show all sections** shows them all from the start. The card can be dismissed.

## Concepts

| Concept | Purpose |
| --- | --- |
| **Item** | Anything you keep: note, task, link, document, whiteboard or table. |
| **Document** | A link or a file. Documents are attached to notes and tasks, and one document can be attached to many of them. |
| **List** | Holds notes and tasks, and can also contain other lists and folders. An item belongs to at most one list. |
| **Folder** | Groups lists and other folders. Has a name, tags and notes, and holds no items. |
| **Shortcut** | A reference to a list inside a folder or another list, so one list can appear in several places. |
| **Tag** | A one-word label such as `#permits`, on items, lists and folders. Many per item. |
| **Person** | Someone an item is from, about or waiting on. Gives each person a page of linked items. |
| **Connection** | A link between two notes or tasks. Created with `[[Title]]` or `nh:` in a note, or with **+ Link** under Linked items (Related to, Previous item, Next item, Link to). (Web links and files are documents.) |
| **General** | The list where a note, task, whiteboard or table goes when you have not chosen one: at the top level, or inside a folder for items added to that folder. Note Hub makes it when needed, but it is an ordinary list you can create, rename or delete. A folder cannot be called General. |

## The screen

![Dashboard](images/dashboard.png)

- **Sidebar (left):** the workspace name under the logo (click it to switch workspaces), then Dashboard, Board view, Calendar, Gantt (with Project management on), Weekly review and Everything, then your **Lists**, **Wiki** (with the Wiki on), **Documents**, **Types**, **People** and **Tags**. Click a heading to collapse a section, and star a list, person or tag to keep it first.
- **Top bar:** **Back** and **Next**, the search box (`Ctrl/Cmd+K`), then the AI assistant, Help (a short list of shortcuts and menus) and the theme button (light, dark, Solarized or match the system). Under it, the path to the page you are on. See [Back, Next and the path](#back-next-and-the-path).
- **Content:** the page you picked. List, type, tag, person and document pages show the item list on the left and the selected item on the right. Drag the dividers to resize the panes.
- On a person page, use the rename or delete icon beside the name. Deleting a person removes their item assignments but keeps the items.

## Daily workflow

1. **Add.** Press `Ctrl+N` (`Cmd+N` on macOS) for a new note in the list you have open, or use the **+** next to Lists for a note, task, whiteboard or table. With no list open, a new item goes to the top-level **General** list, made the first time it is needed. Move it later with drag and drop or **Move to…**.
2. **Work from the Dashboard.** It starts with **Reminders**: open tasks due within 24 hours (today and tomorrow) and overdue ones. It also shows tasks waiting on others, the next occurrence of your repeating tasks, recently edited items and your lists.
3. **Review weekly.** **Weekly review** walks through undated tasks, lists, waiting-on and next week.

## Ways to add things

- `Ctrl/Cmd+N`: a new note in the open list (the open item's list, or General inside an open folder), else in General.
- **+** next to Lists, **+ New** on a type, tag or person page, and `/task` or `/note` in the editor.
- Drop files on the window, or paste files outside the editor, to add them as documents.
- **+ Link** and **+ File** on any Documents view add a link or a file.
- Paste an image, file or link into a note to save it as a document and insert it. See *Images and pasted files*.

Not included yet: browser clipper, email forwarding and Slack save. For now, create a note with the key text and attach the message's link under **Documents > + Link**. Slack, Google Chat, Teams and email links are recognized automatically. Set the person on the note.

## Working with items

![A note with its documents and linked items](images/note-with-documents.png)

- **Notes:** markdown body, with a **Documents** section for links and files.
- **Tasks:** checkbox, due date, repeat, markdown details. Tasks without people appear on the Board view by date. Tasks with people also appear under **Waiting on**.
- **Links:** URL plus notes. **Open link** opens the system browser, and **Refresh title** reads the page title again.
- **Meeting notes:** ordinary notes using the Meeting notes template. Add people and an optional Meeting date custom field; meeting notes have no separate item type.
- **Documents:** see below.

![A meeting note](images/meeting-note.png)

### Note templates and action items

Notes and task descriptions have a **Template** dropdown beside List and People, with no selection by default. Selecting Meeting notes, Daily note or Project update inserts its content at the top without replacing existing text, then resets the dropdown. The template is not a permanent item property.

**Create tasks from unchecked items** appears below the editor only when non-empty unchecked Markdown list items exist. Select the items to create as tasks in the same list, linked as Related to. Already-linked tasks with the same title are not duplicated. Each line then becomes a link to its task, and its checkbox is ticked when the task is done (and cleared when the task is reopened). Linked lines are not offered again; checked boxes and code blocks do not count.

**Make a task** appears in the Visual editor's context bar when the cursor is on an unchecked checkbox line. It creates a task from that line in the same list and turns the line into a link to the new task. Ticking happens only in notes and task descriptions; wiki pages are not updated.

### AI text and image help

The assistant's existing chat accepts pasted or attached PNG, JPEG and WebP images, including several in one prompt. Images and saved chat stay in the selected workspace. The AI icon beside editor tabs offers grammar, clarity, length, tone, translation and custom refinements for selected text or the whole body; review the preview and choose **Replace**. Normal editor **Undo** restores the original. See [AI assistant](reference/ai.md).

### Spelling

In the desktop app, right-click an underlined word for spelling suggestions or **Add to dictionary**. Corrections preserve formatting and can be undone from the menu or keyboard. On macOS, **Look up word** opens the system dictionary. See [Editor and commands](reference/editor-and-commands.md#spelling).

### Text diagrams

Use `/graphviz`, `/wavedrom`, `/vegalite`, `/nomnoml`, `/svgbob`, `/bytefield`, `/mermaid` or `/plantuml` to insert a diagram. **Edit source** opens a live-preview popup. **Create diagram file** moves source into a named file beside the note and leaves a `file="relative/path"` fence reference. All engines are bundled and work offline; Vega-Lite accepts inline or local workspace data only. See [Diagrams and whiteboards](reference/diagrams-and-whiteboards.md).

### Custom fields

Define your own fields in **Settings > Fields**: a name, a type (text, long text, number, date, checkbox, choice, multiple choice or link), the options for choice types, and where it applies (any of the item types, people, lists, folders). A field shows in a **Custom fields** card at the bottom of the pages it applies to, above Tags, and the card stays hidden when nothing applies. Names must be unique, and cannot reuse a built-in field name such as Title, List, Due or Notes. The type cannot change once a field has values, and an option that is in use cannot be removed. Deleting a field asks first and removes its values.

### Lists, people and planning

- **List and People** are boxes that hold the chosen values as links with an x. Click a value to open it, the x to remove it, and the box or its + to pick from a searchable list. People can be added without leaving the box (**New person**).
- **Planning** (tasks) is one card with Start (when Project management is on), Due and Repeat. Click **Planning** to open its fields; the dates you chose are shown underneath as a summary.
- **Milestones** (tasks) are dates inside a task's span, such as "Code freeze" before a release. They stay out of sight until you add one: open **Planning** and press **+** beside **Milestones**. The first goes halfway between start and due, the next on the day after the last; change the date, and type a name or leave it blank to show "Milestone 1", "Milestone 2" by date. The × removes one. A milestone outside the start and due dates is kept but shown in red, in its row and in the summary, so you see it when a plan moves. Milestones appear as diamonds on the task's Gantt bar (point at one for its name and date) and, if you turn on **Task milestones** in Settings > Calendar, as chips on the calendar that open the task.
- **Sections:** Settings > Appearance > **Sections on a page** puts the checklist, documents, linked items, planning, fields and tags either in a panel on the right (the default) or under the description. The panel works like the left one: it has a border, the round button on its edge folds it into a narrow strip, and you drag its edge to resize it. It cannot get narrower than a section header needs (280 px); dragging past that folds it instead. The sidebar (170 px) and the list pane (240 px) work the same way. The description and editor stay where they are. When the page is narrow (under 900 px, for example with the sidebar and the list both open on a small screen), the panel stays folded into its strip, whatever you chose for wide windows; its round button opens the sections over the right of the page, and the button again, Escape or a click elsewhere closes them.
- **Page layout:** every page starts the same way. The title row (the icon, the title and its buttons) is as tall as the search box, and it sits level with the title at the top of the list pane beside it. On a narrow pane the buttons move below the title together. **Description** and **Graph** sit above the editor with no frame around them, and the editor runs the full width of the page. When Visual is the only editor (Settings > Editor), the AI button is at the right end of the editor's toolbar.
- **Graphs:** right-click a graph for Save as PNG, Save as SVG or Copy as image.
- **Drop-down boxes** show their arrow in a box on the right.
- **Icon buttons:** the add buttons in section headers (a link, file, note, task, list, folder, tag, dependency) are icons so they fit in a narrow panel. Point at any icon to see its name. The names come from the language pack, so they are translated with the rest of the interface.

### Workspaces

A workspace is a separate collection with its own notes, documents, wikis, tables, whiteboards and vault. The workspace name is under the logo; click it to switch, make a new workspace, rename this one or delete another. Switching restarts the app on the other workspace. Settings such as the theme, text size and language are shared by all of them; what to switch on (wiki, tables, project management) is set for each workspace.

### Templates

Workspace menu > **New workspace** can start from a template: a believable starting point with its own settings and features switched on or off, sample lists, people, notes, tasks, tables and wiki pages. Dates are set relative to the day you create it, so the plan starts today. Untick **Copy the sample data** to get the structure only (lists, empty tables, settings).

Included: **Product launch** (Gantt chart, blocked tasks), **Freelance consultant** (clients and invoices tables with charts), **Graduate research** (thesis wiki, reading list), **Household budget** (expenses form, charts), **Team operations** (meeting notes, support handbook wiki) and **Family trip** (checklists, packing table, calendar).

A template is a folder: `<name>/<name>.json` plus `datasets/` (table rows), `documents/` (files that are added as documents), `images/` and `drawings/` (Excalidraw files for boards and `/diagram` blocks). The app copies the bundled folders into `<base>/templates/workspaces/` at start-up, adds missing files, and replaces a bundled template only when its `revision` number is higher, so your edits are kept otherwise. A missing or unreadable file in a template is skipped and the rest still loads.

**Save this workspace as a template** (workspace menu) writes the lists, notes, tasks, tables with their rows, forms and charts to a `.nhtemplate.json` file you choose; **Install a template from a folder** copies a whole template folder (with its datasets, documents, images and drawings) into `<base>/templates/workspaces/`; **Install a template from a file** adds a single JSON file, which is enough for a template without separate files. Links, dependencies, wikis and files are not included in a saved template. A template is plain JSON, so it can also be kept in a folder or a repository.

Note templates are separate JSON files in `<base>/templates/notes/`, containing `id`, `name` and a Markdown `body`. You can add your own file; it appears the next time you open a note.

### Folding cards

Documents, Linked items, Tags and Custom fields can be folded by clicking their title (the arrow turns). Settings > General > **Cards on a page** sets whether each starts collapsed or expanded the first time. After that each card remembers what you chose. **Forget what I opened or closed** resets them to the settings.

### Checklist and dependencies

Both are on a task's page, after its content.

**Checklist.** A list of small steps inside the task. **+ Add item** adds a row (press Enter to add the next). Each row has a checkbox, editable text, and a delete icon. To reorder, drag the handle at the left, or use the up and down buttons (or Alt+Up and Alt+Down while typing in a row). Deleting shows an **Undo**. Checklist items are never tasks of their own, and ticking the last one does not complete the task. Lists, the board and the task page show progress like 2/5. A repeating task's next occurrence gets the same checklist with every box unticked, and checklist text is searchable.

**Dependencies.** Use **+ Add** on the Dependencies card.
- **Blocked by** a task: this task cannot finish until that one is done. The other task shows **Blocks**.
- **Waiting for** a task: this task expects it first, but is not stopped. The other task shows **Awaited by**.
- Each link is stored once and shown from both sides, so removing it from either task removes it for both. A loop is refused (for example A blocked by B while B depends on A).
- A task with an open blocker shows **Blocked** in lists, on the board and in the calendar, and one with an open waiting-for shows **Waiting**. Both go away when the other task is completed.
- **Completing a blocked task** asks first ("blocked by X, still open. Complete anyway?"). In Settings > General you can change this to **Not allowed**.
- A blocker that is due after the task it blocks gets a **due before it** warning.
- Dependencies apply to tasks only, and are not copied to the next occurrence of a repeating task. Deleting a task removes its dependencies.
- **Dependency graph:** click **Graph** on the Dependencies card (it appears once the task has a dependency), or open the task's **Graph** tab and choose **Dependencies**. It draws chains, branches and disconnected tasks left to right, with what must happen first on the left and arrows to what depends on it. Dashed arrows are waiting-for. Red is blocked, amber is overdue, struck through is done. Click a node to open it.

### Repeating tasks

Open a task and set **Repeat**: daily, weekly (pick the weekdays), monthly or yearly, every 1 to 99 of them, ending never, on a date, or after a number of times. A task with a repeat rule needs a due date; one is set to today if it has none.

- **Completing a task** on or before its due date creates the next one, dated from the due date (not from the day you completed it).
- **Not completing it:** when the due date arrives and the task is still open, the next one is created automatically on the next recurrence date. The earlier one stays open and overdue until you complete or delete it. If the app was closed for several occurrences, only the next future date is created, not one for every missed day.
- **Completing a late task** does not create another, because the next one already exists.
- **Monthly** repeats keep the day of the month and use the last day when a month is shorter (the 31st becomes the 28th in February, then goes back to the 31st). **Yearly** repeats keep the month and day.
- **Stop repeating** by setting Repeat to *Does not repeat* on the open occurrence. New occurrences copy the title, details, list, tags, people and attached documents.
- A ↻ mark in lists shows a repeating task. **Dashboard > Repeating tasks** lists the next occurrence of each series under Daily, Weekly, Monthly and Yearly.

### Whiteboards

A **Whiteboard** is a page with a free drawing board (Excalidraw: shapes, arrows, text, freehand, images) plus the usual page fields: title, list, people, Description (markdown), Graph tab, Documents, Linked items and Tags. Create one from **Types > Whiteboards** (**+ New**), the **New** menu on a list, or the **+** next to Lists.

- **Drawing:** it saves by itself about a second after you stop, and when you leave the page. Each whiteboard is saved as its own file in the `whiteboards` folder of your data folder, including any images you pasted in, so it is easy to back up or copy. The file uses the open Excalidraw format, so other Excalidraw-compatible tools can open it too.
- **Images:** Excalidraw’s image tool browses local files. The Notehub image icon searches saved images from Documents; results are shown by default and can be filtered by image name, file or folder. Choose an image to embed it in the whiteboard for offline use. Select an inserted Notehub image to open its source or explicitly refresh it; refresh can be undone. PNG, JPEG and WebP files can be up to 10 MB, no larger than 12,000 pixels per side or 40 megapixels. Opening the board does not load remote content.
- **Mermaid:** choose the Mermaid icon, paste source, create a preview, then insert it. Flowchart, sequence, class, entity-relationship and state diagrams become editable shapes; other supported diagram types are embedded as labeled images. The import is one undoable change.
- **Generate with AI:** describe a diagram, choose the current or a new whiteboard, and review the locally converted Mermaid preview. The active AI provider receives the request and generation instruction; nothing is inserted until you choose **Insert diagram**. A failed conversion is retried once. Diagram requests wait up to five minutes for a slow provider.
- **AI canvas tools:** ask the assistant to inspect the open scene, add or move shapes, connect them, remove selected elements, or search and insert a reusable library item. The assistant works against the current scene version; changes follow your approval setting and can be undone. Removals and image insertion always ask first. See [AI assistant](reference/ai.md).
- A vault image can only be inserted while the vault is unlocked. Note Hub asks before placing an unencrypted snapshot in the whiteboard; the whiteboard file and its exports are not encrypted by the vault.
- **Reusable shapes:** open Excalidraw’s Library panel to add or insert items. The four Notehub icons beside it search images, import Mermaid, generate a diagram with AI and manage libraries. Use the adjacent collapse control to hide or restore the Notehub tools. Manage libraries to import, enable, disable, rename, export or remove app-wide `.excalidrawlib` catalogs. Items placed on a drawing stay there when a library is disabled or removed.
- **Expand:** the **Expand** button gives the drawing the whole content area and hides everything except the title. **Exit full panel** brings the page back (Esc also works when the cursor is outside the drawing).
- **Export and import:** use Excalidraw's own menu (top left) to export PNG, SVG or an `.excalidraw` file, or to open one. Collaboration is turned off and nothing is sent anywhere.
- **Calendar:** whiteboards appear on the day they were last changed. Turn that on or off in Settings > Calendar.
- Text inside a drawing is found by search.

### Previewing files

A file's page has a **Preview** card, and pressing **Space** on a file selected in a list opens a quick preview window (close it with Esc). Supported: **images** (png, jpg, gif, webp, bmp, svg), **PDF** (zoom, pages load ten at a time), **Word** `.docx` (as simple text with headings, lists and tables, not the page layout), **spreadsheets** `.xlsx`, `.xls`, `.ods`, `.csv`, `.tsv` (sheet tabs, first 500 rows and 50 columns), **PowerPoint** `.pptx` (text and speaker notes of each slide, no drawing of the slide), **video** (mp4, webm, mov that the app can play), **audio** (mp3, wav, ogg, m4a, aac, flac), and **text** (txt, log, json, code; markdown is rendered; first 2 MB). Office files over 25 MB and audio or video over 200 MB are too large to preview. Old `.doc`, `.ppt` and unusual video formats are not previewed; use **Open in default app**. Vault files preview only while the vault is unlocked.

### Project management (Gantt and spans)

Turn on **Settings > Features > Project management** (off by default). Tasks and the Board work the same with it off; turning it on adds planning on top, and turning it off only hides it.

- **Start date:** a task page gets a **Start** field beside **Due**. A start after the due date shows a warning.
- **Calendar:** a task with both dates is drawn as a bar from its start to its due date, across the days and weeks. Tasks with only a due date stay single-day chips. When a day has more than three bars, the rest are counted in "+N more".
- **Gantt:** a **Gantt** row appears beside **Calendar**. Pick a root list or folder; its lists become phases (a group row with a summary bar), and its tasks become bars under them in tree order. Drag a bar to move it or its edges to resize it, which changes the start and due dates. Click a phase to fold it, click a task to open it. A task with only one date is a one-day bar. Tasks with no dates are listed under the chart. Dependencies you set on a task (Blocked by) are drawn as arrows. Zoom with Day, Week or Month, and use **Show completed** to include finished tasks.
- **Edit beside the chart:** clicking a bar (or an unscheduled task) opens the task in a panel on the right, with every field, the checklist and the Blocked by and Blocks lists. Changes redraw the chart. Clicking a phase opens its list. Esc or Close hides the panel; the Calendar uses the same panel for its tasks. **Open full page** opens the item on its own list's page, so the path and Back show where it lives. Links, search results, the dashboard and the assistant open items the same way; only links and documents, which are not in lists, open in Everything. On a narrow window the panel appears above the chart. **Collapse phases** folds every phase.
- **Export to Excel:** the **Export to Excel** button on the Gantt page saves an `.xlsx` of the chosen root with three sheets: **Plan** (one row per phase and task with start, due, days, status, progress, people, blocked by and tags), **Gantt** (the same rows with a column per week, coloured while a task is active) and **Unscheduled**. It follows Show completed, and repeating tasks are left out.
- **Try it:** **Settings > Features > Add a sample project plan** (or the button on an empty Gantt) creates a folder called **Project plan** with five phases, sixteen dated tasks, checklists and dependencies, plus two unscheduled tasks and one repeating task, and turns Project management on. Its dates are relative to today.
- **Structure:** a folder is a portfolio, a list is a project, and a nested list is a phase.
- **Not shown:** repeating tasks, which are routines rather than planned work (the chart says how many were left out). There are no sub-tasks, working days, baselines or critical path.

### Wiki

Turn on **Settings > Features > Wiki** (off by default) and a **Wiki** section appears in the sidebar, like Lists: click its title to fold it, click **+** to add a wiki, and click a wiki to open it. Each wiki is a folder of pages in the `wikis` folder of your data folder, and each page is a plain Markdown `.md` file. Pages have **Tags**, **People** and **Linked items** like notes and tasks; a wiki has no graph or fields.

- **Pages:** **+ Page** adds a top-level page, and **+** on a row (or right-click > **New sub-page**) nests one inside it. Right-click also renames, moves up or down, and deletes. A page name is unique inside its parent and cannot contain `/ \ : * ? " < > |`, start or end with a dot or space, or be `assets`.
- **Wikis:** the panel title is the wiki's name. Switch wiki from the sidebar. The **\u22ef** button renames and deletes it, or creates another.
- **Linking:** in any editor (items, lists, other wiki pages) type `/wiki` and search for a page, or type `[[` and pick a wiki page (marked Wiki). Click a link to open the page. Renaming a page updates the links to it, and a link to a deleted page stops working. Type `/tosp` to list a page's sub-pages (in a list's notes it lists the sub-lists and items), and `/toc` in any note for a list of its headings.
- **On a page:** a collapsible outline (**On this page**): click a heading in it to go there in Visual or Preview, or to put the cursor on it in the Markdown tab. Below it are **Tags**, **People** and **Linked items**, the same cards as on notes and tasks: `@Name` in the page adds the person and `#tag` the tag, and the tag's and person's pages list the wiki page. Then the items and pages that link to it (**Linked from**). **Copy link** copies the page's link.
- **Search:** wiki pages appear in the global search labelled Wiki.
- **Edit from outside:** with **Watch files** on, changes to wiki files made in other tools refresh the window.
- Pasting an image into a wiki page saves it like anywhere else (as a document), not inside the wiki folder.

### Calendar

**Calendar** shows a month at a time, with weeks from Sunday to Saturday. The month has as many rows as it spans (four to six) and fits the window, so every week is on screen; a day with more items than fit shows **+N more**. Tasks sit on their due date, and notes on the day they were last updated. Task milestones can be shown too (Settings > Calendar > **Task milestones**, off at first), as chips with a diamond, their name and their task. Click an item to open it, or **+N more** to see everything on a busy day. The bar above the calendar has the arrows and **Today** to move, the month shown, and **Month**, **Week** and **Day** to change the view. Today's date is in a filled circle; weekends and days from the next or previous month are shaded. The key to the colours is under the calendar, with **Choose what to show**. Overdue tasks are red and completed tasks are struck through. To complete a task, tick the checkbox on its chip, or right-click it and choose **Mark as completed** (and **Mark as not completed** to reopen it).

Items have dates but no times, so **Week** shows seven tall day columns with every item of the week (no "+N more"), and **Day** shows a list instead of a grid, grouped as **Overdue** (open tasks due before today, shown only on today), **Due**, **In progress** (tasks whose start-to-due span covers the day), **Milestones** and **Changed** (notes and whiteboards changed that day). Each row has the item's list on the right; click it to open the item, tick a task to complete it.

Choose what appears in **Settings > Calendar**: any mix of tasks, notes and whiteboards.

![Calendar](images/calendar.png)

### Board view and weekly review

**Board view** is a board of open tasks in columns. It starts with date columns: Overdue, Today, This week, Later, No date and Waiting on.

- **Layout:** the board fills the whole content area. Each column scrolls on its own, and the board scrolls sideways when there are many columns.
- **List panel:** on the left, your lists and folders as a tree with **All tasks** on top. Pick a list to see only its tasks, or a folder to see everything inside it (including lists it holds shortcuts to), each task once. The panel collapses to a bar like the others.
- **People:** the **People** button filters to the people you tick (any of them), and **Unassigned** shows tasks with nobody. **Me** is a one-click filter once you choose who you are in Settings > General (**This is me**).
- **Cards or sticky notes:** switch in the toolbar. Right-click a card and choose **Set color** to give it any color (the same palette as tag colors). Sticky notes are yellow unless a card has a color, and the text color is chosen for contrast.
- **Card fields:** **Card fields** lets you pick what a card shows: list, due date, people, tags, checklist progress, blocked or waiting, and your custom task fields. With nothing picked, cards look as before.
- **Ordering:** drag a card between two others to place it; the order is remembered. It is only for arranging the board and does not link tasks together. Reordering inside a date column does not change the due date.
- **Complete:** tick a card's checkbox, or right-click it and choose **Mark as completed**.
- **Reschedule:** drag a card onto Today (today), This week (in 3 days), Later (in 14 days) or No date (clears the date). Overdue and Waiting on only collect cards.
- **Add a column:** **+ Add column** at the end of the board creates a custom column, for example *In progress*. Dragging a card into it keeps the due date, and the card then shows only in that column. Dragging it back to a date column releases it.
- **Remove, rename, move:** the **⋯** menu on a column header. Removing a custom column sends its tasks back to the date columns. Removing a built-in column hides it, and **+ Add column** can restore it. Tasks that no remaining column holds are counted under the board.

![Board view](images/board-view.png)

**Weekly review** steps through tasks with no due date, lists, tasks waiting on others, and next week.

![Weekly review](images/weekly-review.png)

## Lists and folders

Lists and folders form a tree. A folder holds lists and folders. A list holds notes and tasks, and can also hold lists and folders.

- **Sidebar:** the **Lists** section shows your top-level lists and folders, plus any nested one you star. Click one to open its tree in the second panel.
- **Tree:** expand a row to see what is inside. Lists show their items under their lists and folders. Click a row to see its page on the right; click an item to open it.
- **The + next to Lists:** a note, task, whiteboard or table goes into the list selected in the tree. With a folder selected, it goes into the **General** list inside that folder, because folders hold no items. With nothing selected, you pick a list or folder; until a top-level **General** exists, it is offered first. If you have no lists at all, **General** is made and the item goes there. **List** and **Folder** in the same menu are always made at the top level. An empty folder or list page has **Add note**, **Add list** and **Add folder** buttons too.
- **Folders only arrange.** A folder has a name (and can be starred or deleted), nothing else: no description, tags, fields or graph. Its page shows what it contains with **+ List** and **+ Folder** buttons. In the tree panel, the folder or list name appears once at the top (click it to see its page), and the rows below are only what is inside it. Lists keep a name, description, tags, custom fields and a graph.
- **Right-click** a list or folder (in the sidebar or the tree) for **New** (a submenu: note and task for lists, then list, folder and shortcut to a list), rename, move to, favorite, export as Markdown, and delete. **+ New** at the top of the tree opens the same submenu.
- **Names** must be unique inside the same parent. Different parents can use the same name.
- **Sort:** the **Sort** button above the items (lists, Tasks, Notes, tags, people, Everything) orders them by Recently changed, Title, Due date or Newest first. Each page remembers its choice. On a list page the sort applies to items inside each list; lists and folders keep their drag order.
- **Moving items:** drag a note or task onto a list in the tree. Right-click an item and choose **Move to…** to pick another list. An item is always in exactly one list.
- **The General list:** every note, task, whiteboard and table belongs to exactly one list. When you have not chosen one, it goes to the list called **General**: the top-level one, or the one inside the folder you added to. Note Hub makes General the first time it is needed, but it is an ordinary list:
  - **Make your own.** Create a list called General, or rename one to General, and new items go there. Letter case does not matter: "general" counts.
  - **Rename it away** and it keeps its items as an ordinary list. The next item with no list makes a new General.
  - **Delete it** and its items go with it, after the usual warning. A new General is made when next needed.
  - **Only one per level.** A second list called General in the same place is refused, like any duplicate name. A folder cannot be called General, because that name is kept for the list inside it.
  - **Items whose list is gone,** for example after editing `lists.json` by hand, are moved into the top-level General when the workspace loads.
- **Folder and list pages:** name, tags, notes, what it contains, and a Graph tab. Lists also show where shortcuts to them are.
- **Shortcuts:** only lists can have shortcuts. Add one from the right-click menu on the folder or list that should show it. A shortcut shows the original's name and contents, so renaming or editing the original changes it everywhere. Rename on a shortcut renames the original. A shortcut is shown in italics with a ↗, and expanding it shows the original's own folders, lists and items but not the shortcuts inside it. A shortcut is refused if it would create a loop, for example a list that ends up containing itself through shortcuts.
- **Counts** show distinct open items under a row, so an item reachable through two shortcuts is counted once.
- **Deleting** a list or folder deletes everything inside it, including its items. The warning lists how many lists, folders and items go, and which shortcuts are removed. To keep an item, move it to another list first. Removing a shortcut never touches the original.
- **Link to a list or folder from a note:** type `/` after a space or at the start of a line, then pick one. This inserts `[Name](nh://node/ID)`, which shows as a chip with the current name and jumps there when clicked. These links are not documents.
- **Search** finds lists and folders by name, notes and tags. A tag page also shows the lists and folders that carry the tag.

![A folder with its tree: lists, nested lists and items](images/folder-tree.png)

![Right-click menu on a list](images/list-menu.png)

![A list holding a shortcut (italic, with an arrow) to another list](images/shortcut.png)

## Documents

Links and files are **documents**. They are kept apart from the things you write (notes and tasks) and attached to them.

![All documents](images/documents.png)

- **Folders:** on **All documents**, choose List, Tree, Folders (tiles) or Details (a table) with the buttons at the top, like a file explorer. Make, rename and delete folders there and drag documents onto them. See [Documents and vault](reference/documents-and-vault.md).
- **Sidebar:** the **Documents** section lists All documents, Links, PDFs, Documents (word-processing files), Sheets, Presentations, Images, Other files and any types you added in Settings > Documents. File kinds are detected from the file extension, and kinds with no files are hidden. Inside **Links**, filter chips separate Web, Slack, Google Chat, Teams and Email links, detected from the URL.
- **Attach to an item:** on a note or task, the **Documents** section has icon buttons to add a link (a web address or a local file path), add a file and attach a document you already saved. Point at an icon to see its name.
- **One document, many items:** attach the same link or file to as many items as you like. On the document itself, **Used in** lists every item that uses it, with an icon button to add it to an item and × to change that. Removing a document from an item does not delete it.
- **Link titles:** when you add a link, Note Hub reads the page title and uses it as the name, in the background. If the page cannot be read, the host name is used and you can edit it. **Refresh title** reads the page again: if it is unchanged you are told so, and if it changed you can **Update title** or **Keep mine**. Pages that need you to sign in (for example internal wikis) usually return the sign-in page title, so check those names. Only public web addresses are read: links to your own computer or a private network (an intranet, a router) keep the host name. Slack, Google Chat, Teams and email links are not read at all; they get a plain name such as "Slack message" that you can edit.
- **Document page:** a lighter view with title, a full-width **URL** field (links), **Open**, notes (collapsed), **Used in** and tags. **Used in** has a **List** view and a **Graph** view that draws the item and list of everything using it. For files, **File details** has copy buttons for the file name, full path and original path. Documents have no list of their own: they belong wherever the items using them belong, so they are never in a list.

![A link document and where it is used](images/link-document.png)

## Adding files

Add a file. By default a copy is stored in the docs folder. Tick **Sensitive file** to encrypt it in the vault, or open **Advanced** to keep it at its original location. The three modes are:

| Mode | What happens | Use when |
| --- | --- | --- |
| **Link only** | Only the original path is recorded. | The file stays where it is, for example on a shared drive. |
| **Copy to docs folder** | A copy goes to `<base>/docs/YYYY/MM/`. | You want the file to survive the original moving. Default. |
| **Move to Vault** | An encrypted copy goes to `<base>/vault/`. | The file is sensitive. |

![Adding files](images/add-files.png)

Note Hub remembers where each file is, its size and its text, so the file can be found by search. If a file goes missing, the item stays and shows **missing**. Use **Locate file…** to repoint it. **Settings > Storage > Check for missing files** scans everything.

Deleting a document item deletes its managed copy (copy and vault modes). A linked original is never touched.

A file's page previews it (see [Previewing files](#previewing-files)). Formats that cannot be previewed open in their default application with **Open**.

## Links and graph

- Type `[[` in a note to search items and insert a link by title.
- The **Linked items** panel lists outgoing links (→) and backlinks (←) to other notes and tasks. Previous and Next show items in a sequence, with buttons to step through them. Remove a link with ×. Links and files appear under **Documents** instead.
- The **Graph** tab shows the item, its linked items, its list and its people. Choose 1 or 2 hops. Click a node to open it.

![Graph tab](images/graph.png)

## Markdown editor

- **Tabs view:** a **Visual** tab, a **Markdown** tab and a **Preview** tab, depending on Settings > Editor > **Editor**: **Visual** (the default, only the Visual editor), **Markdown** (the Markdown and Preview tabs) or **Both**. **Visual** shows the note as formatted text that you edit directly, with a toolbar for bold, italic, strikethrough, headings, bullet, numbered and task lists, quotes, links, undo and redo. No markdown syntax is needed, and your edits are turned back into markdown, so you can switch tabs freely. Notes are not rewritten until you edit in Visual. Pasting formatted text there keeps its headings, lists and links (Ctrl/Cmd+Shift+V pastes plain text), and an image or file you paste is saved as a document as usual. Empty lines you add with Enter are saved as `<br>` lines, so all three tabs show the same spacing. `[[wiki links]]` are typed in the Markdown tab (links to items and diagrams already in the note are kept).
- **Split view:** markdown on the left, rendered output on the right.
- Switch with the **Tabs / Split** toggle on any note. The choice is remembered, and the default can be set in Settings > Editor.
- Supported syntax: CommonMark plus GitHub-style tables, strikethrough and task lists, bare URLs that become links, and `[[wiki links]]`. Checkboxes in the preview can be clicked. Footnotes are not supported. Highlight (`==text==`), underline (`++text++`), superscript (`x^2^`), subscript (`H~2~O`), alignment (`::: center` blocks), a Text style popup for font, size and colors, and a few HTML text tags are covered in [Editor and commands](reference/editor-and-commands.md).
- **Toolbars:** Visual and Markdown have the same buttons in the same order: bold, italic, strikethrough, inline code, headings 1 to 3, normal text, bulleted, numbered and task lists, quote, code block, link, link to an item, image, table, divider, diagram, undo and redo. Each button's tooltip ends with its keyboard shortcut, and the Align menu and the `/` menu list keys on the right. In Markdown the buttons write the syntax, and Ctrl/Cmd+B, I and K work in the box. In Visual, **Tab** moves between table cells (and adds a row after the last one), and a bar appears while the cursor is in a table (add or delete rows and columns, delete the table) or in a code block (choose its language). Enter on an empty last line leaves a code block.
- **PlantUML:** a block starting with ```` ```plantuml ```` (or `puml`) is drawn as a diagram in Preview and Visual: sequence, class, activity, use case, state, component, deployment, Gantt, mind map and more, in PlantUML's syntax. `/plantuml` inserts a starter sequence diagram. The engine runs inside the app (no Java, no server) and loads the first time a note has such a block. `!theme`, `!include <...>` libraries and sprite sets are not available, and a syntax error shows the message and your source.
- **Code coloring:** a code block with a language, for example ```` ```python ````, is colored in Preview, Visual, wiki pages and text-file previews. Supported: JavaScript, TypeScript, JSON, HTML and XML, CSS, Python, Bash, SQL, YAML, Java, C#, C, C++, Go, Rust, diff and markdown. `/code` asks for the language. The colors follow the light or dark theme. In the Markdown tab the syntax itself is colored too: headings, bold, italics, links, `[[links]]`, tags, lists, quotes and the code inside fences. In Visual, a block is colored when the page opens, and not while you type inside it.
- **Diagrams:** a fenced block starting with ```` ```mermaid ```` is drawn as a diagram in Preview (flowcharts, sequence, Gantt, class, state, ER and pie diagrams and more, in Mermaid's syntax). The **Diagram** button in the editor toolbar inserts a starter flowchart. The diagram redraws a moment after you stop typing, follows the light or dark theme, and shows the error and your source if the syntax is wrong.
- **Menus while typing (Visual and Markdown):**
  - **`/`** opens a command menu that filters as you type. Link commands then let you search and pick: `/link` (items, documents, lists, folders), `/list`, `/person`, `/tag`. `/task` and `/note` create a real item in the current list from the title you type and link it here. Others insert content: `/checklist`, `/bullets`, `/numbers`, `/h1` to `/h3`, `/quote`, `/table`, `/code`, `/divider`, `/mermaid`, `/image`, and dates (`/today`, `/tomorrow`, `/date`).
  - **`@`** lists people, then items matching what you type. Choosing a person also adds them to the item's People (turn off in Settings > Editor).
  - **`#`** lists tags and offers **Create** for a new one. Choosing one adds the tag to the item.
  - Arrow keys move, Enter or Tab accepts, Esc closes. `[[` still links to an item in the Markdown tab.
- **Undo and redo:** Ctrl/Cmd+Z undoes and Ctrl/Cmd+Shift+Z (or Ctrl+Y) redoes, in the Visual and Markdown editors, including toolbar buttons and menu inserts. The history is kept when you switch between Visual, Markdown and Preview, and is cleared when you leave the page. Deleting or moving items has no undo.
- **Images and pasted files:** see below.
- Raw HTML in notes is shown as text.

![Split view](images/markdown-split.png)

## Images and pasted files

- **Paste an image** into a note: you are asked for a name, and the image is saved as a document with that name, attached to the note, and inserted as `![name](nh://res/ID)`. Tick **Sensitive** to keep it encrypted in the vault.
- **Reuse an image:** **Image…** in the editor toolbar lists saved images to insert into any note, or uploads a new one. Notes point to the document, so renaming it updates every note.
- **Paste a file** (PDF, Word, Excel and so on): same flow. It becomes a document and a link `[name](nh://res/ID)` that opens the file.
- **Link previews:** point at a document link for a moment to see its name, type, size and, for images, a small picture, with **Open** and **Show item**. Web links show the page's title, description and picture only if you turn on **Link previews** in Settings > Editor. It is off by default because reading the page reveals your IP address to the site.
- **Paste a web link:** it becomes a link document and the page title is read. The link text starts as the host name and switches to the title when it arrives. Slack, Google Chat, Teams and email links get a plain name.
- **Plain paste:** `Ctrl/Cmd+Shift+V` pastes as plain text with no document handling.
- **Image types:** set in Settings > Editor (default png, jpg, jpeg, gif, webp, svg). Other image types are saved as files and open in their own app.
- **Web images** (`![](https://…)`) are off by default because they reveal your IP address. When off they show as a link that opens in your browser. Turn them on in Settings > Editor; only the listed image types are shown, and other web images stay links.
- **Same file twice:** if the content matches an existing document you can **Use existing** or **Add anyway**.
- **Same name, different content:** **Save as new** (the name gets a number) or **Replace**. Replace keeps the same document, so every note shows the new file, and the old file is kept as a version.
- **Size limit:** copying or vaulting a file larger than the limit (50 MB by default, Settings > Storage) is refused. Link-only files are not limited.

![Naming a pasted image](images/name-pasted-image.png)

## Search

Press `Ctrl+K` (`Cmd+K` on macOS) or use the top bar. Results come from titles, text, URLs, document text, checklist lines, table cells, the text on whiteboards and, with the Wiki on, wiki pages, all in one list. A match in a title counts more than one in the text, so a note called "Budget" comes before a long note that mentions the budget. Every word must appear, and a word also finds longer words that start with it, so `perm` finds `permit`; common endings are ignored too (`running` finds `run`).

You can narrow a search by typing:

| Type | Finds |
| --- | --- |
| `"exact phrase"` | the words next to each other, in that order |
| `-word` or `-"a phrase"` | leaves out anything with it |
| `palak OR spinach` | either word |
| `#tag` | only things with that tag (items and wiki pages) |
| `@Ana` or `@"Ana Lee"` | only things with that person; the start of a name is enough |
| `type:task` | only that type: `note`, `task`, `link`, `document`, `whiteboard`, `table` or `wiki` (plurals work) |
| `in:home` or `in:"Home stuff"` | only things in that list (or that wiki); the start of a name is enough |

A tag, person, type or list on its own lists everything that matches, newest first. On the Search page you can also pick a type (including **Wiki pages**), a list, when it was changed (**Past day**, **week**, **month**, **year**) and the order (**Best match** or **Recently changed**, which is remembered). When a word finds little or nothing, the page offers **Did you mean …** with the closest word from your notes, wiki pages, lists, tags and people; click it to search again. Wiki pages edited outside Note Hub are found by their new text within a couple of seconds. The link pickers (`[[`, Link to) and `Ctrl+K` use the same index.

![Search](images/search.png)

## Tags

Tags are a card at the bottom of an item, list or folder page, below Documents and Linked items.

- **Add:** click **+ Tag**, type one word and press Enter, Space or comma. Use `-` or `_` between words (`big-news`). The `#` is added for you and letters are made lowercase.
- **Remove:** hover a tag and click the **×**. To rename a tag on one item, remove it and add the new one.
- **Open:** click a tag to see everything that has it.
- **Sort the Tags list:** the sort icon in the sidebar's Tags heading opens a menu. **Favorites first** keeps starred tags on top whichever order you choose. The orders are **By name**, **By count** (most used first, the default), **Recently created** and **Recently used** (tags added to something most recently, even if the tag itself is old). The choice is remembered.
- **All tags:** the sidebar keeps only a few tags (see Sidebar sections). **All tags** at the bottom of the section opens a page with every tag. Type in its search box to filter and press Enter to open the first match; each row shows how many items use the tag and a star. The **Sort** button there is the same choice as the sidebar's, and right-click gives the same menu. The path row shows **Tags › #tag** on a tag's page, and clicking **Tags** returns to All tags.
- **Colors:** right-click a tag in the sidebar and choose **Set color**. Pick one of 20 colors, one of your own saved colors, or **Choose any color** for a color of your own, which is saved with your colors for next time. The tag then shows as a colored label in the sidebar, on pages and in lists. **Remove color** puts it back to plain.
- **Rename or delete everywhere:** right-click the tag in the sidebar. Rename changes it on every item, list and folder; if the new name already exists the two are merged after you confirm. Delete removes it everywhere and leaves the items and lists in place.

## Sidebar sections

**People and Tags** show only a few rows, so a long list never pushes the rest of the sidebar away: every starred one, then the first ones in the section's sort order (most used, unless you choose another order from the sort icon in the heading) up to the number set in Settings > General > **Sidebar items per section** (5 by default), and the one you have open. People on no item are left out. When there are more, the last row is **All people** or **All tags** with the total; it opens a page listing all of them with a search box, a sort button and stars, and picking one opens it as the sidebar does. People also has **New person** on that page.

Each row has an icon: lists and folders, the document kinds (links, PDFs, documents, sheets, presentations, images), notes and tasks and people. In Documents and Types, rows with a count of zero are hidden; **Show all** at the bottom of the section reveals them and **Hide empty** hides them again. The row you are on always stays visible. Click a section heading (Lists, Documents, Types, People, Tags) to collapse or expand it. The other sections show 5 items by default. **Show more** reveals the next batch until all are visible, and **Show less** returns to the first batch. In Settings > General you can change the batch size, or switch to **Scroll on hover**, which keeps that many items visible and shows a scrollbar when the pointer is over the section.

## Favorites

Hover a list, person or tag in the sidebar and click the star to mark it as a favorite. Click the filled star to remove it. Favorites are sorted first, then everything else by name, so they also stay within the first batch of a collapsed section.

## About and licences

Settings > **About** shows the version and where your data is, then Note Hub's licence (MIT) with its full text, and the third-party libraries it uses. The libraries are in name order. Each is a row you can open to see what it is used for, links to its website and its source code (opened in your browser), and its licence text.

## Features

Settings > **Features** switches optional parts on and off: **Whiteboards** (on by default), **Tables**, **Wiki**, **Project management** and **AI assistant** (off by default). Notes are always on. Switching something off hides it everywhere (sidebar, New menus, search filters); your data stays and comes back when it is switched on again. The first-run welcome asks which of these you want.

## Collapsing panels

A small round button on the border of the sidebar, and another on the border of the item list, collapses that panel. A narrow bar stays in its place holding just the button (and, for the sidebar, the logo), so you can bring the panel back with one click. Your choice is remembered. The item-list button is hidden when the window is narrow and the panels are stacked.

## Resizing panes

Drag the divider between the sidebar and the content, or between the item list and the detail pane. Double-click a divider to reset it. Widths are remembered between sessions.

## Vault

1. **Settings > Vault > Set up vault** and choose a password (8 or more characters).
2. Tick **Sensitive file** when adding a file, or in the name dialog when pasting an image or file. The vault asks for its password if it is locked.
3. The vault locks after the configured idle time, or immediately with **Lock now**.

The password cannot be recovered. Vault file contents are not searchable. Opening a vault file decrypts a temporary copy that is deleted when the vault locks or the app quits.

![Setting up the vault](images/vault.png)

## Settings

Open **Settings** at the bottom of the sidebar. Sections: General, Guided tips, Language, Appearance, Storage, Editor, AI assistant, Features, Documents, Calendar, Fields, Vault, Backup and About. The [reference pages](reference/README.md) explain the rules behind each area.

![Storage settings](images/settings-storage.png)

![Editor settings](images/settings-editor.png)

## Language

English is built in. To use Note Hub in another language, install a language pack in **Settings > Language** and choose it in the **Language** list; the app reloads in that language.

- **Everything follows the pack:** menus, buttons, hints, messages, the path row, and messages from the app itself (such as errors when saving). Dates and month names use the pack's language too.
- **Missing text stays in English.** A pack that doesn't translate everything still works; anything it leaves out is shown in English. Each installed pack shows how many of the app's texts it covers.
- **Packs are files** in the `languages` folder of your data folder (next to `app.json`), so they apply to every workspace and are included when you copy the data folder.
- **Make a pack:** click **Download the English template**. It lists every text in the app; keep the English keys, translate the values, and set `code` (such as `fr` or `pt-BR`) and `name`. Words in braces, such as `{name}` or `{n}`, are filled in by the app: keep them, in whatever place the sentence needs them. Install the file with **Install a pack from a file…**; installing it again updates it.
- **Remove** a pack from its row. If it was in use, the app goes back to English.

## Back, Next and the path

Note Hub remembers the pages and items you open, like a file explorer.

- **Back** and **Next** sit at the left of the top bar. They step through the pages you opened: lists, items in a list, wiki pages, documents, Settings sections and the other pages. Opening an item in a list, or a wiki page, counts as a step.
- **Keys:** `Alt+Left` and `Alt+Right` on Windows and Linux, `Cmd+[` and `Cmd+]` on macOS (not while you type in a text field or a note, where they change indentation). The side buttons on a mouse work too.
- **History list:** right-click **Back** or **Next** to see the pages behind or ahead by name, and click one to go straight there.
- **Path:** the row under the top bar shows the path to the page you are on, for example `Work › Website › Launch › Plan`, `Documents › Contracts › 2026` or `Wiki › Engineering › Setup › Install`. Click any part to go there; the last part is the page you are on. Clicking the wiki's name opens the wiki with no page selected. When the path is longer than the row, the parts in the middle fold into **…**; click it to list them and open one. The first part and the page you are on always stay in view.
- The history lasts until you close the app or switch workspaces.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd+N` | New note in the open list, or in General |
| `Ctrl/Cmd+K` | Focus search (inside a note: add a link) |
| `Alt+Left` / `Alt+Right` (macOS: `Cmd+[` / `Cmd+]`) | Back and Next through the pages you opened |
| `Ctrl/Cmd+Shift+V` | Paste as plain text in a note (no document handling) |
| `Ctrl/Cmd+A` | Select all in the field or editor you are in, or in a Preview or document preview you clicked. Elsewhere it does nothing; the sidebar, top bar, buttons and menus cannot be selected |
| `Esc` | Close dialog |

## Diagrams in notes

Type `/diagram` in a note. Choose **New diagram**, an existing diagram file, or a whiteboard. The note stores a short block:

    ```diagram
    type: excalidraw
    name: Sprint retro
    diagramFile: diagrams/diagram-k3f9.excalidraw
    ```

A whiteboard is referenced with `whiteboardId: 12` instead of `diagramFile`. The block shows a picture of the drawing. Click it to edit in a popup; Done saves to the file (or to the whiteboard, which stays in sync with its page). The size menu on the block sets Fit to width (default), 100%, 50% or Original size and is saved as `size:` in the block. `/diagram` works even when Whiteboards is switched off.

## Use an AI assistant

AI is off until you switch it on in Settings > Features > **AI assistant** (or with **Switch AI on** in Settings > AI assistant); until then no AI button shows. Then follow the three steps at the top of Settings > AI assistant: set up a provider (your own key and a model, or a local model), choose it in **Assistant in use** (only set-up providers are listed, and the only one is chosen for you), and press the sparkle button after the search box to open the assistant on the right. Until a provider is chosen, the AI buttons say what is missing and link there. Switching AI off again hides every AI button and stops the MCP server; your keys are kept. Ask about the page you have open, or tell it what to set up, for example "Create a table to track invoices with client, date and amount". Deleting and settings changes wait for your approval, and every change can be undone from the clock button. See [AI assistant](reference/ai.md).
