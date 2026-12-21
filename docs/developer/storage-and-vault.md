# Storage and vault

## Workspaces

The base folder (default `~/.notehub`) holds `app.json` (settings that apply everywhere: theme, text, language, message position, sections layout and rows per page), `templates/`, `languages/` (installed language packs), app-wide Excalidraw libraries and `workspaces/` with one folder for each workspace. Workspace data such as `notehub.db`, `items/`, `data/`, `docs/`, `wikis/`, `whiteboards/`, `tables/`, `vault/` and `backups/` stays inside its workspace, so backup, restore and the vault work per workspace.

```
~/.notehub/
  app.json
  templates/
    workspaces/           <name>/<name>.json, datasets/, documents/, images/, drawings/
    notes/                <name>.json with id, name and Markdown body
  libraries/
    excalidraw/           manifest.json and app-wide *.excalidrawlib catalogs
  workspaces/
    Default/
      workspace.json      the name shown in the app
      config.json         this workspace's settings
      notehub.db  items/  data/  docs/  wikis/  whiteboards/  tables/  vault/  backups/
```

- **Names:** a workspace name is up to 60 characters. It cannot contain `/ \ : * ? " < > |` or control characters, cannot start or end with a dot or space, and cannot be a name Windows reserves (CON, PRN, AUX, NUL, COM1 to COM9, LPT1 to LPT9). The folder name is a simplified copy of the name, at most 40 characters. Renaming changes only the name shown in the app.
- **Switching** restarts the app on the other workspace. Delete moves a workspace to the Trash and is refused for the one in use.
- **Templates:** workspace packages live in `templates/workspaces/`; note templates live in `templates/notes/`. Bundled workspace files refresh only for a higher `revision`; note templates are added only when missing, preserving your edits.
- Each workspace has its own vault password. `nh:` links work inside one workspace only.

## Base folder

All app data lives in one base folder. The default is `~/.notehub`. You can use any folder, for example one inside a synced drive.

```
<base>/
├─ items/          one <id>.md per item: the fields as a JSON block, then the markdown text
├─ data/           lists, folders, people, tags, links, checklists, dependencies, fields as .json
├─ notehub.db      search index only; rebuilt from the files when missing or from another version
├─ notehub.db-wal  SQLite write-ahead log (present while running)
├─ config.json     application settings
├─ ai-chat.json    saved workspace conversation, with attachment references
├─ ai-chat/files/  saved chat images (temporary attachments are excluded from backups)
├─ wikis/          one folder per wiki, pages as .md (sub-pages in a folder named like the page), .order.json, .meta.json (tags, people, links)
├─ whiteboards/    one wb-<id>.excalidraw file per whiteboard
├─ libraries/excalidraw/ app-wide manifest and Excalidraw library catalogs (outside workspace backups)
├─ diagrams/       drawings embedded in notes with /diagram
├─ backups/        dated backups and before-restore copies
├─ docs/           managed document copies, organised YYYY/MM/
│   └─ .versions/  earlier versions of replaced files, by document id
├─ lists/          optional readable .md export, one file per list
└─ vault/          vault.json and encrypted *.enc files
```

Whiteboard files contain embedded image snapshots and are included in workspace backups. Source metadata may contain a selected local path or web address. Inserting a saved image from the vault requires it to be unlocked and asks before copying an unencrypted snapshot into the whiteboard; the whiteboard and its backup are not vault-encrypted.

The location is remembered in a small pointer file `location.json` in the operating system's per-user app data directory. Everything else is inside the base folder.

### Changing the base folder

**Settings > Storage > Change…**, pick a folder, then choose:

- **Copy and restart:** copies the current base folder (database, documents, vault, config) to the new location and restarts the app there.
- **Switch without copying:** restarts with an empty base folder at the new location.

The old folder is not deleted.

### Overriding subfolders

Documents, list exports and the vault can each be pointed at another folder in Settings > Storage. A subfolder outside the base folder is stored as an absolute path, so document paths inside it are stored as absolute too.

## Storage modes

| Mode | File location | Searchable text | Survives original moving |
| --- | --- | --- | --- |
| Link only | Original location | Yes, for plain text | No |
| Copy to docs folder | `<base>/docs/YYYY/MM/` | Yes, for plain text | Yes |
| Move to Vault | `<base>/vault/*.enc` | No | Yes |

"Move to Vault" (the **Sensitive file** option) copies the file into encrypted storage. The original file is left where it was; delete it yourself if it should not remain on disk.


## Vault encryption

- Cipher: AES-256-GCM, with a random 12-byte IV per file. File layout is IV, authentication tag, ciphertext.
- Key: derived from the password with scrypt (N=32768, r=8, p=1) and a random 16-byte salt stored in `vault.json`.
- `vault.json` also holds an encrypted check value so a wrong password is detected without touching files.
- The key exists only in memory while unlocked. Locking, quitting or the auto-lock timer discards it.
- Opening a file decrypts a temporary copy in the system temp folder. Temporary copies are deleted when the vault locks or the app quits.
- Files are read fully into memory when encrypting and decrypting, so very large files use proportional memory.

### Limits

- A forgotten password cannot be recovered.
- Vault filenames appear in the app (item titles) and in the database. Only file contents are encrypted. Do not put sensitive information in the title or notes of a vault document unless the database itself is protected, for example by full-disk encryption.
- Vault content is not indexed.

## Exporting lists

**Settings > Backup > Export every list as Markdown** writes human-readable snapshots into `lists/`. These are one-way exports and are not read back by the app.

## Duplicates, names and replacing

There is no folder per file kind. Files are organised by date, and the kind (PDF, sheet, image and so on) is worked out from the extension, so files stay easy to find outside the app.

- **Overwrite:** a file is never overwritten on disk. A name clash in the same month gets a suffix, `report (1).pdf`.
- **Same content:** the SHA-256 hash is compared with existing documents. You can use the existing one or add anyway.
- **Same name, different content:** save as new (the document title gets ` (2)`), or replace. Replace stores the new file for the same document, moves the old file to `docs/.versions/<id>/v<N>-<name>`, and increases `version`. Link-only files cannot be replaced.
- **Size limit:** `maxFileMB` (50 by default) applies to Copy and Vault.
- **Pasted images and files** go through the same steps, with the name you give.

## Missing files

If a file cannot be found when opened, the document is marked `missing`. Use **Locate file…** on the item to choose the new location. **Check for missing files** in Settings scans every document.

## Backup and restore

Settings > Storage > Backup. **Back up now** copies `items/`, `data/`, `docs/`, `whiteboards/`, `diagrams/`, `wikis/` and `vault/` into a dated folder `notehub-backup-<date>` with a `backup.json` manifest. The database is not copied; it is rebuilt from the files. Documents kept as links (not copied) stay where they are.

**Restore from backup** replaces the current data with the chosen backup. A copy of the current data is saved first in `backups/before-restore-<date>`. The app restarts and rebuilds the index.

**Rebuild report.** When the index is rebuilt from the files (when it is missing, made by another version, after **Rebuild index from files** or a restore) and some file or row cannot be loaded, a list shows each one and why. Those files are left exactly as they are: not changed, not deleted, and their item numbers are not reused. Fix or remove them in the workspace folder, then choose **Rebuild index from files**; until then the list is shown at every start. When everything loads, nothing is shown.

**Automatic backup** (off by default) runs once a day while the app is open and keeps the newest 3, 5, 10 or 20. Choose a folder on another drive or in a synced folder to protect against losing the disk.

## AI keys and chat

AI keys are not stored in a workspace or in `app.json`. They are encrypted with the operating system (Keychain, Windows data protection, or the desktop secret service) and saved in `ai-keys.json` in the app's per-user data folder, next to `location.json`. Backups, templates and copies of a workspace never contain them. The chat history is `ai-chat.json` inside the workspace folder (or kept only in memory, depending on Settings > AI assistant > Chat history).
