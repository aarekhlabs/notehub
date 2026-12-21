# Fields, tags and people

## Custom fields (Settings > Fields)

| Kind | Value |
| --- | --- |
| Text | up to 5,000 characters |
| Long text | up to 5,000 characters |
| Number | any number |
| Date | `YYYY-MM-DD` |
| Checkbox | on or empty |
| Choice | one of the options |
| Multiple choice | several of the options |
| Link (URL) | up to 5,000 characters |

A field applies to the targets you choose: notes, tasks, whiteboards, links, documents, people and lists. It shows in a Custom fields card on those pages, and in Board card fields for tasks. For meeting notes, create a date field named Meeting date and select Notes and, optionally, Tasks. The field appears on every item of those types; values are optional and are not shared between items.

**Rules:**
- A name is required and unique among fields that share a target. It cannot reuse a built-in field name (Title, List, Due, Notes and so on).
- At least one target.
- Choice fields need at least one option. Options are trimmed, unique ignoring case, up to 60 characters each, at most 50.
- The **type cannot change** once the field has values.
- An **option in use cannot be removed**. Clear it on those pages first.
- Deleting a field asks first and removes its values.

## Tags

- One word: letters, numbers, `-` and `_`, up to 40 characters, always lowercase. The `#` is added for you.
- Rename changes the tag everywhere. If the new name exists the two are merged after you confirm.
- Delete removes the tag everywhere and leaves the items in place.
- Colors are `#rrggbb`; 20 defaults plus your own saved colors.
- Sidebar sort: name, count, recently created, recently used. Starred tags can stay first.
- Lists, folders and items can all carry tags. A tag page shows all of them.

## People

- A person has a name and an optional email. Names are unique ignoring case; creating a name that exists returns the existing person.
- Add people to an item, or with `@` in the editor (this also adds them to the item unless turned off).
- A person page lists everything they are on. Tasks with people also appear under Waiting on.
- Use the rename and delete icons on a person page to manage that person. Deleting removes their item assignments and custom field values, but keeps the items.
- Choose **This is me** in Settings > General for the Me filter on the Board view.

## Best practices

- Create a field only when you will filter or look at it; use tags for loose labels.
- Choice fields for statuses and categories, text only for free input.
- Pick tag names early and rename later if needed; merge handles clean-up.

## Common mistakes

- Making a field per project. Fields are global; use lists for projects.
- Using spaces in a tag. Use `-` or `_`.
