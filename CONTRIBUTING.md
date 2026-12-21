# Contributing to Note Hub Desktop

Thanks for your interest in Note Hub. It's a small project in beta, made by AarekhLabs, and every report, idea and fix helps.

By taking part you agree to follow the [code of conduct](CODE_OF_CONDUCT.md).

## Ways to help

- **Report a bug.** Open a [bug report](https://github.com/aarekhlabs/notehub/issues/new/choose). The form asks for your version, system, install type and steps, which is what we need to reproduce a problem on a desktop app. Issues are public, so leave out private notes and personal details.
- **Suggest a feature.** Open a [feature request](https://github.com/aarekhlabs/notehub/issues/new/choose) and describe what you're trying to do. The goal matters more than a particular solution. If someone already asked, add a 👍 to their issue instead.
- **Translate the app.** Every text in Note Hub can be translated with a language pack: in Settings > Language, download the English template, translate the values and install your file to try it. To share it, attach the file to a feature request titled "Language pack: <language>".
- **Improve the docs.** The user guide and reference are in [`docs/public/`](docs/public/). Corrections and clearer wording are welcome.
- **Report a security problem** privately, as described in [SECURITY.md](SECURITY.md). Never in a public issue.

## Contributing code

Pull requests are open to invited collaborators. Anyone can fork the repository under the MIT licence and experiment.

1. **Open an issue first** and describe the change you'd like to make. We'll talk it through and, if it fits the project, invite you as a collaborator. This avoids work on something that can't be merged.
2. **Set up the project** as described in [docs/developer/development.md](docs/developer/development.md): Node.js 26, a C/C++ toolchain for `better-sqlite3`, then `npm install` and `npm start`.
3. **Read the rules for the area you're changing.** [CLAUDE.md](CLAUDE.md) lists the conventions and maps each area of the app to its guide in `.claude/skills/<name>/SKILL.md` (editor, tables, wiki, settings, design system and so on). Read `notehub-conventions` for any change. The guides are plain Markdown, written for people and AI coding assistants alike.
4. **Make the change on a branch** and keep it focused: one fix or feature per pull request.
5. **Open a pull request** against `main` and fill in the template.

### Rules every change follows

- Never change files in `src/renderer/vendor/` or `contrib/licenses/`. They are third-party code and licences, kept as they are.
- Reuse what exists (helpers in `src/renderer/js/components/ui.js`, icons in `src/renderer/js/core/icons.js`, classes in `src/renderer/styles/utilities.css`) before writing something new.
- Every visible text goes through `NH.tr` (renderer) or `tr` (main process) with the English text as the key; run `npm run i18n` afterwards. See the `notehub-copy-and-i18n` guide for wording.
- A new visible feature needs its guided tip, its docs page update, and a test when it has logic in `src/shared`.
- Raise the `?v=` number of every script and stylesheet you change.
- Leave the version in `package.json` alone. Merging raises the build number, and a release raises the minor version.
- When you change a convention, update the guide that describes it in the same pull request.

### Testing

- `npm test` runs the unit tests. It must pass; CI runs it on Linux and Windows for every pull request, and a pull request can't be merged until it does.
- `npm run test:e2e`, or a single script such as `node e2e/search.js`, drives the real app. Run the scripts for the area you changed. On Windows, run them from a path that starts with an uppercase `C:\`.
- For a visible change, try it in the app in the light, dark and Solarized themes, at a narrow window width, and with any panel you touched folded. [docs/developer/desktop-test-checklist.md](docs/developer/desktop-test-checklist.md) covers a full pass.

## Licence

Note Hub is released under the [MIT licence](LICENSE). By contributing, you agree that your contribution is released under the same licence.
