# Lists and folders

Lists and folders form one tree.

| | List | Folder |
| --- | --- | --- |
| Holds items (notes, tasks, whiteboards) | yes | no |
| Holds lists and folders | yes | yes |
| Name | yes | yes |
| Description, tags, custom fields, graph | yes | no (name and star only) |
| Can have shortcuts to it | yes | no |

## Allowed

- Nest to any depth, mixing lists and folders.
- Put the same name under different parents.
- Add a **shortcut** to a list inside any folder or list, so it appears in several places. The shortcut shows the original: renaming or editing either changes both.
- Move a list or folder to another parent (right-click > Move to).
- Export a list as Markdown (right-click > Export). This is a one-way snapshot.

## Refused

- A name that already exists in the same parent. A rename must also stay unique in every place the list appears through shortcuts.
- Moving a list or folder into itself or into something it contains ("That would create a loop").
- A shortcut to a folder (only lists have shortcuts), a shortcut at the top level, or a second shortcut to the same list in the same parent.
- An empty name.

## Deleting

Deleting a list or folder deletes everything it contains: its lists, folders and **all their items**. Shortcuts to deleted lists go too. The warning shows the counts. To keep an item, move it to another list first. Removing a shortcut never touches the original.

## Counts

A count next to a row is the number of distinct open items under it. An item reachable through two shortcuts is counted once.

## Best practices

- Use a **folder as a portfolio**, a **list as a project** and a **nested list as a phase**. The Gantt chart reads this structure.
- Keep the tree two or three levels deep. Use tags for everything else.
- Use shortcuts for lists that belong to two areas instead of copying tasks.
- Star the lists you use every day so they stay at the top of the sidebar.

## Common mistakes

- Deleting a list to tidy up and losing its items.
- Putting tasks straight into a folder and wondering where General came from.
- Renaming through a shortcut and expecting only the shortcut to change. It renames the original.

## Adding with the + buttons

- **Sidebar + (Lists):** a list or folder is always created at the top level, whatever is selected. A note, task, whiteboard or table goes into the selected list, or into the list General inside the selected folder. With nothing selected it asks which list or folder, offering the top-level General list. With no lists at all it makes General and adds there.
- **+ at the top of a list or folder page:** adds inside that page's own list or folder, not the row selected below it.
- **Right-click a row in the tree > New:** adds inside that row.
- **General:** the list where new items go when no list is chosen: at the top level, or inside a folder for items added to that folder. Note Hub makes it when needed, but it is an ordinary list: you can create one, rename a list to General (where no other General exists; names are unique in any case), rename it away or delete it. A folder cannot be called General, and trying shows a message. A shortcut named General inside a folder works too: that folder's new items go to the original list.
