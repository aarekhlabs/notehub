# Documents and vault

Documents are the links and files you keep.

## Folders and views

Documents and links can be put in folders, like a file tree. **Documents > All documents** works like a file explorer, with four views chosen by the buttons at the top (your choice is remembered):

| View | Shows |
| --- | --- |
| **List** | every document as a row, in every folder |
| **Tree** | folders that open and close, with their documents inside. **Expand all** and **Collapse all** are next to the view buttons |
| **Folders** | tiles for the folders and documents of one folder. Double-click a folder to open it |
| **Details** | a table of one folder (Name, Type, Size, Modified, Storage). Click a heading to sort. Folders are listed first |

Folders and Details show a path bar with an **Up** button; click a name in the path to jump there. The pane keeps the width you set by dragging its edge. When the Details table is wider than the pane, it scrolls sideways.

- **New folder** is the button next to the view buttons (it makes the folder inside the folder you are in, in Folders and Details). Right-click a folder to add a sub-folder, rename it or delete it; right-click empty space for **New folder**.
- **Move:** drag a document or a folder onto a folder, or onto a name in the path bar. In Tree, drag onto **All documents** to take it out of its folder. Right-click a document for **Move to** and **Take out of its folder**, or use the **Folder** field on the document.
- A folder is a path such as `Contracts/2026`, stored on the item. Folders are organisation inside the app. They do not create folders on disk and moving a document never moves its file.
- New links and files added while you are inside a folder go into that folder.
- Deleting a folder moves what is inside up one level. Nothing else is deleted.
- Empty folders are kept until you delete them. The sidebar does not list folders.

## Document types

Settings > Documents > **Document types** adds your own type: a name and file extensions, for example Contract with `docx, pdf`. It appears under Documents in the sidebar and is checked before the built-in types, so files you already added are sorted into it. Removing a type puts them back in the built-in ones.

## Links to web pages and local files

**+ Link** takes a web address or a file path (`C:\Docs\plan.pdf`, `/Users/me/plan.pdf`, `file:///...`), or **Choose a file**. A link only points there. Nothing is copied, no title is read for a file link, and it is not included in backups. If the page or file moves, is renamed or is removed, the link stops working: opening it says so and you can edit the address. To keep a copy, add the file instead.

## Storage modes

| Mode | Where the file is | Survives the original moving | Searchable text | Size limit |
| --- | --- | --- | --- | --- |
| Link only | stays at its original path | no | yes | none |
| Copy to docs | `docs/YYYY/MM/` in the base folder | yes | yes | 50 MB default |
| Vault | encrypted in `vault/` | yes | no | 50 MB default |

The mode is chosen when you add the file. The default is set in Settings > Documents.

## Allowed

- Add files by drag and drop, **+ File**, or paste.
- Open in the default application, reveal in the folder, **Locate file** if it is missing.
- Preview in the app: images, PDF, Word `.docx`, spreadsheets (`.xlsx .xls .ods .csv .tsv`), PowerPoint `.pptx` (text only), video, audio and text.
- Replace a copied or vaulted file with a new version. The old file is kept as a version.

## Refused

- A copy or vault file above the size limit ("keep it at its original location, or raise the limit").
- Vault actions while the vault is locked.
- Replacing a **link only** document. Add the new file as a separate document.
- Something that is not a file (a folder).

## Preview limits

Office files over 25 MB and audio or video over 200 MB are not previewed. Old `.doc` and `.ppt` files and unusual video formats are not previewed; use Open. Spreadsheets show the first 500 rows and 50 columns; text files the first 2 MB. Vault files preview only while the vault is unlocked.

Word preview keeps document formatting but sanitizes its converted HTML with DOMPurify. Scripts, forms, unsafe links and external CSS resources are removed. Embedded raster images remain; web images follow Settings > Editor's remote-image opt-in and allowed image types.

## Missing files

If the file cannot be found, the document stays and shows **missing**. Use **Locate file** or Settings > Storage > Check for missing files.

## Deleting

Deleting a copy or vault document deletes the managed copy. A linked original is never touched.

## Vault

- Files in the vault are encrypted with strong encryption (AES-256), locked by your password. Set it up in Settings > Vault. The password needs at least 8 characters.
- **A forgotten password cannot be recovered.**
- Vault content is not searched. Opening a file decrypts a temporary copy that is deleted when the vault locks or the app quits.
- Auto-lock after 10 minutes of inactivity by default, or **Lock now**.
- The vault is included in backups, still encrypted.

## Best practices

- Use Copy for files you want to keep with your notes, Link only for large files on shared drives.
- Put only sensitive files in the vault; search does not see inside it.
- Keep a backup of the vault together with your password stored elsewhere.

## Common mistakes

- Using Link only and then moving or renaming the original.
- Expecting the vault to be searchable.
