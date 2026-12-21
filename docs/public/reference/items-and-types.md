# Items and types

## Item types

| Type | What it is | Has |
| --- | --- | --- |
| Note | Markdown text | body, documents, links, tags, people, custom fields |
| Task | Something to do | due date, start date (with Project management), repeat, checklist, dependencies, people, tags |
| Whiteboard | A free drawing board (needs Whiteboards on) | one Excalidraw drawing, description, links, tags |
| Table | Structured data in a grid (needs Tables on) | fields, rows, an optional form, description, links, tags. See [Tables](tables.md) |
| Link | A web address or a local file path (listed under Documents) | URL, title, notes |
| Document | A file (listed under Documents) | file, storage mode, extracted text |

Links and files are listed together under **Documents** in the sidebar. They attach to notes and tasks, and one document can be attached to many of them. Documents can be put in folders and browsed as a list, a tree, tiles or a table; see [Documents and vault](documents-and-vault.md).

## Allowed

- Create items with `Ctrl/Cmd+N`, `+` in the sidebar, **+ New** on a type, tag or person page, or `/task` and `/note` in the editor.
- Move an item to another list by dragging it onto a list in the tree, or with **Move to…** in its right-click menu.
- Link items with `[[Title]]`, `nh:` or **+ Link**. Choose Related to, Previous item, Next item or a plain link. They show on both sides: Previous and Next, Related to, Links to and Linked from.
- Give any item tags, people and custom fields.

## Not allowed or refused

- Items cannot be added to a folder. Adding a note to a folder puts it in the list called General inside that folder (made if there is none).
- Checklists, dependencies, start dates and repeats exist on tasks only.
- Raw HTML in notes is shown as text.
- A note, task, whiteboard or table cannot be left without a list. Taking it out of its list puts it in General.
- Links and files have no list of their own; they live in Documents folders.

## The General list

Every note, task, whiteboard and table is in exactly one list. One made without a list goes to the top-level **General** list. General is an ordinary list: Note Hub makes it the first time it is needed, or you can make one, rename one to General, rename it away or delete it, and the next new item makes a fresh one. The name is matched in any case. Items saved by earlier versions with no list (the old Inbox), or whose list no longer exists after an outside edit, are moved into General when the workspace opens or its files are reloaded. Deleting an item cannot be undone.

## Note templates and unchecked items

Notes and task descriptions have a **Template** dropdown beside List and People. Nothing is selected by default. Choosing Meeting notes, Daily note or Project update inserts its Markdown at the top, keeps existing content, and resets the dropdown. Templates are insert actions, not item types or permanent item properties.

If the content contains non-empty unchecked Markdown list items (`- [ ] text`), **Create tasks from unchecked items** appears below the editor. Select which items to create as tasks; they use the same list and are linked as Related to. Existing linked tasks with the same title are not duplicated. Each source line then becomes a link to its task (`- [ ] [text](nh://item/ID)`). When the task is marked done the line is ticked, and reopening the task clears it; this works in notes and task descriptions, not wiki pages. Linked lines are not offered again. In the Visual editor, **Make a task** in the context bar does the same for the line the cursor is on. Checked boxes, empty placeholders and text inside code blocks do not count.

Meetings are ordinary notes. Use the Meeting notes template, People, and an optional **Meeting date** date field in Settings > Fields. Enable the field for Notes or Tasks to show it on every item of those types; each item has its own optional value. Custom dates do not change Calendar placement.

## Best practices

- Add first, file later: anything with no better home goes to General. Move items out of it when you know where they belong.
- Use lists for projects and areas, tags for themes that cut across them, people for who it is from or waiting on.
- Attach documents to many notes instead of pasting the same URL again.
- Start a title with the verb for tasks ("Send permit form"); keep note titles to the topic.

## Common mistakes

- Expecting a folder to hold notes. Use a list inside it.
- Deleting a list to "empty" it. Deleting a list deletes its items too (see [Lists and folders](lists-and-folders.md)).
