# Wiki

A wiki is a set of nested pages for knowledge that lasts: how your team works, a project handbook, research notes. Pages link to notes, tasks, lists and to each other.

## Turning it on

The wiki is off by default. Turn it on in **Settings > Features > Wiki**. A **Wiki** section then appears in the sidebar. Turning it off hides the section, the `/wiki` command and wiki results in search; your pages are kept.

## Wikis and pages

- **+** in the sidebar's Wiki section creates a wiki. You can have several. Click a wiki to open it; the **⋯** button on the wiki page renames or deletes it.
- **+ Page** adds a top-level page. **+** on a page row, or right-click > **New sub-page**, adds a page inside it. Pages nest to any depth.
- Right-click a page to rename it, move it up or down, or delete it.
- Star a wiki or a page to keep it at the top.

## Names

Wiki and page names become folder and file names, so they:

- cannot be empty;
- cannot contain `/ \ : * ? " < > |` or control characters;
- cannot start or end with a dot or a space;
- cannot be `assets`;
- must be unique next to each other. Wiki names are unique ignoring case.

## Links

- In any editor (items, lists or other pages), type `/wiki` and search for a page, or type `[[` and pick a page marked **Wiki**.
- Renaming a page updates every link to it. A link to a deleted page keeps its text but stops working.
- `/tosp` on a page inserts a list of its sub-pages, each linked. Change its `depth` (1 to 6) to show deeper levels. `/toc` inserts a list of the page's headings.
- **Linked from**, at the bottom of a page, lists the items and pages that link to it. **Copy link** copies the page's own link.

## On a page

- Pages use the same editor as notes: Visual, Markdown and Preview, with the same `/`, `@`, `#` and `[[` menus.
- **On this page** shows the headings; click one to jump to it.
- **Tags**, **People** and **Linked items** work as on notes and tasks. `@Name` adds the person and `#tag` adds the tag (Settings > Editor decides whether a mention adds the person). A tag's page and a person's page list the wiki page, and wiki tags count in the sidebar's Tags.
- Renaming a page keeps its tags, people and links; deleting it removes them. Renaming or deleting a tag, deleting a person or deleting a linked item updates the pages too.
- A wiki page has no graph and no custom fields.
- An image pasted into a page is saved as a document, like anywhere else in Note Hub.
- Wiki pages appear in search, labelled **Wiki**.

## Where pages are kept

Each wiki is a folder in `wikis/` inside the workspace folder, and each page is a plain Markdown `.md` file. Sub-pages sit in a folder named after their parent. Backups and workspace templates include your wikis.

You can edit the files in another editor. Turn on **Watch files** (Settings > Storage) to see changes in Note Hub as you save them, or close Note Hub first and use **Rebuild index from files** afterwards.

## Best practices

- Use the wiki for reference material that changes slowly, such as how-tos and standards; use notes for work in progress and meetings.
- Keep one wiki per subject or team, and nest pages three levels deep at most.
- Start each page with its name as the `# Title`, so links and search results read well.
- Link pages to the lists and tasks they explain, so you can move between the "how" and the "what".

## Common mistakes

- Naming a page with a colon or a slash.
- Editing wiki files in another tool with Watch files off, then not seeing the change.
- Renaming page files outside Note Hub. Links follow a rename made in the app, not one made in another tool.
- Expecting a graph or custom fields on a wiki page. Use a note when you need those.
