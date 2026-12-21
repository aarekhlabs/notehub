# Storage and backup

## Where things live

All data is in one **base folder** (default `~/.notehub`). The folder's location is remembered in a small file in the operating system's user-data folder.

| Path | Contents | Source of truth |
| --- | --- | --- |
| `items/<id>.md` | one file per item: fields, then the text | yes |
| `data/*.json` | lists, links, tags, people, checklists, dependencies, fields | yes |
| `docs/` | copied documents | yes |
| `whiteboards/` | `wb-<id>.excalidraw` | yes |
| `diagrams/` | `diagram-*.excalidraw` | yes |
| `wikis/` | one folder per wiki | yes |
| `tables/` | one folder per table: `<name>.json`, `-def.json`, `-data.json`, `-form.json` | yes |
| `vault/` | encrypted files and key data | yes |
| `lists/` | optional Markdown export per list | no, one-way |
| `backups/` | dated backups | no |
| `notehub.db` | search and query index | **no**, rebuilt from the files |
| `config.json` | settings | yes |
| `ai-chat.json` | saved conversation, with image references | yes |
| `ai-chat/files/` | saved chat image attachments | yes |

Chat paths belong to the selected workspace, not a shared global folder. Temporary image attachments follow the session/no-history setting and are excluded from backups.

## Rules

- You can delete `notehub.db` at any time; it is rebuilt at the next start.
- Files are written about a second after a change, and when the app quits.
- Edit files outside the app only with **Watch files** on and keep each file's `id`. New items are created in the app. If both change the same item at once, the app wins.
- Subfolders (docs, lists, whiteboards, diagrams, vault) can be moved to another location in Settings > Storage.
- Changing the base folder restarts the app. **Copy and restart** brings everything; switching without copying starts empty.
- Use the app on one computer at a time. A synced base folder is possible but there is no merge: do not open the app on two computers together.

## Backup

Settings > Storage > Backup.

- **Back up now** copies `items/`, `data/`, `docs/`, `whiteboards/`, `diagrams/`, `wikis/`, `tables/` and `vault/` into `notehub-backup-<date>/` with a `backup.json` manifest. The database is not copied.
- Saved `ai-chat.json` and `ai-chat/files/` are included. Temporary attachments and provider keys are not. New backups restore the saved chat alongside workspace data; older backups without chat metadata leave the current chat unchanged.
- **Automatic backup** (off by default) runs at most once a day while the app is open and keeps the newest 3, 5, 10 or 20.
- The backup folder defaults to `<base>/backups`. Choose another drive or a synced folder to protect against disk loss.
- Documents kept as links are not copied; they stay at their original path.

## Restore

**Restore from backup** replaces the current data with the backup after you confirm. First it saves the current data in `backups/before-restore-<date>`. Then the app restarts and rebuilds the index. A folder without `backup.json` is refused. If copying stops part way, the message names the safety copy.

## Best practices

- Turn on automatic backup and point it at another drive.
- Back up before changing the base folder, restoring, or updating the app.
- Test a restore once into a throwaway base folder.
- Keep the vault password separate from your backups.

## Common mistakes

- Backing up only `notehub.db`. It is just an index.
- Putting the backup folder inside the data folders it copies.
- Moving a linked document's original and expecting a backup to contain it.
