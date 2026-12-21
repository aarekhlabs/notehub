# Developer documentation

How Note Hub Desktop is built, for contributors. For how to use the app, see the [help pages](../public/README.md).

| Page | What it covers |
| --- | --- |
| [Development](development.md) | Set up, run, test, package (including the Microsoft Store package) and the version scheme. |
| [Architecture](architecture.md) | Processes, modules, the IPC bridge and how code is shared between the main process and the window. |
| [Data model](data-model.md) | The SQLite index, the search index and how documents are referenced. |
| [Storage and vault](storage-and-vault.md) | The data folder layout, workspaces, storage modes, encryption and backup. |
| [Settings reference](settings-reference.md) | Every setting with its key, default and allowed values. |
| [Desktop test checklist](desktop-test-checklist.md) | What to check on a real machine before a release. |
| [Roadmap](roadmap.md) | What is planned and what is deliberately left out. |

## Quick start

```bash
npm install        # also rebuilds the database module for Electron
npm start
```

Data is created in `~/.notehub` on first run. Use a separate data folder for development: Settings > Storage, or the `NOTEHUB_TEST_USER_DATA_DIR` environment variable described in [Development](development.md).

## Trying the interface in a browser

Open `src/renderer/index.html` directly in a browser to try the interface with sample data. Outside Electron the app uses an in-memory copy of the same API, so nothing is written to disk and there is no file access.

## Rules for code changes

The coding and design rules for each area are in `.claude/skills/*/SKILL.md`, indexed in [`CLAUDE.md`](../../CLAUDE.md). Read the matching one before changing an area.

## Third-party libraries

The libraries Note Hub uses, with their versions and licences, are listed in [`contrib/`](../../contrib/README.md). Licence texts are in `contrib/licenses/`.
