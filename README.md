# Note Hub Desktop

Notes, tasks, links, files, whiteboards, tables and wikis in one place, kept as plain files on your own computer. Note Hub works offline, needs no account and sends nothing anywhere unless you switch on a feature that does, such as the optional AI assistant with your own key.

![The Note Hub dashboard](docs/public/images/dashboard.png)

Published by [AarekhLabs](https://aarekhlabs.com). Website: [notehub.aarekhlabs.com](https://notehub.aarekhlabs.com).

> **Beta.** Note Hub Desktop is provided as is under the MIT licence, with best-effort support and no guaranteed response times. Keep backups of your data. See the [release notes](docs/public/release-notes.md) for the full beta terms.

## What it does

- **Write and link:** notes in a Visual or Markdown editor, `[[links]]` between anything, people and tags, a graph of how things connect.
- **Plan:** tasks with due dates, repeats, checklists, dependencies and milestones, on a dashboard, a board, a calendar, a Gantt chart and a weekly review.
- **Keep reference material:** links and files (with previews of PDFs, Office files, images, audio and video), wikis of nested pages, and an encrypted vault for sensitive files.
- **Work with data:** tables with forms and charts, whiteboards, and text diagrams (Mermaid, PlantUML, Graphviz and more) inside notes.
- **Find anything:** one search across notes, tasks, documents, table cells, whiteboard text and wiki pages.

## Download

On Windows, install Note Hub Desktop from the [Microsoft Store](https://apps.microsoft.com/detail/9PG67LGJKTGX), which keeps it up to date. Installers for Windows (x64) and macOS (Apple silicon and Intel) are on the [releases page](https://github.com/aarekhlabs/notehub/releases); those don't update themselves, so download each new version from there.

## Documentation

- [User guide](docs/public/user-guide.md) and [reference pages](docs/public/reference/README.md) for using the app.
- [Privacy policy](docs/public/privacy.md).
- [Developer docs](docs/developer/README.md): architecture, data model, settings and development notes.

## Build from source

Requirements: Node.js 26 and a C/C++ toolchain for `better-sqlite3` (Visual Studio Build Tools on Windows, Xcode command line tools on macOS).

```sh
npm install        # also rebuilds better-sqlite3 for Electron
npm start          # builds the local bundles, then starts the app
npm test           # unit tests
npm run test:e2e   # end-to-end tests against the real app, with throwaway data
```

Packages are written to `dist/`:

```sh
npm run pack       # unpacked app, for a quick check
npm run dist:win   # Windows installer (on Windows)
npm run dist:store # Microsoft Store package (on Windows)
npm run dist:mac   # macOS disk images (on a Mac)
```

Every merge to `main` raises the build number, each release raises the minor version, and published installers are built by GitHub Actions when a release is started; see [Releases](docs/developer/development.md#releases).

[Development](docs/developer/development.md) covers the details, including the browser preview with sample data and how to recapture the user guide's screenshots. Rules for changing each area of the code are in [`.claude/skills/`](.claude/skills), indexed in [CLAUDE.md](CLAUDE.md); they apply to people and AI assistants alike.

## Feedback and support

Report a problem or ask for a feature as a [GitHub issue](https://github.com/aarekhlabs/notehub/issues/new/choose): choose **Bug report** or **Feature request**, and the form asks for what we need, such as your version (shown in the sidebar), system and the steps that cause it. Issues are public, so leave out private notes and personal details. For anything private, or a security problem, email notehub.support@aarekhlabs.com. Support is best effort.

Anyone can fork the repository under the MIT licence. Pull requests are open to invited collaborators only; to propose a change, open an issue first. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to help, including translations, and the [code of conduct](CODE_OF_CONDUCT.md). Report security problems privately as described in [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE), © 2026 AarekhLabs. Third-party libraries and their licences are listed in [`contrib/`](contrib/README.md) and in the app under Settings > About.
