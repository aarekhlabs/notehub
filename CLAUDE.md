# Note Hub: rules for every change

Note Hub is an Electron app (main process in `src/main`, renderer in `src/renderer`, code used by both in `src/shared`). The renderer is plain JavaScript: classic scripts that register on one global `NH` object. No framework. Local bundles provide the Visual editor libraries, Floating UI positioning, ExcelJS, Dagre dependency layout, and optional diagram engines; see `notehub-conventions`.

## Before you change anything, read the matching skill

The detailed rules live in `.claude/skills/<name>/SKILL.md`. Read the ones that match the task, then follow them without being asked.

| Task | Skill |
| --- | --- |
| Any change (always read this one) | `notehub-conventions` |
| Colors, type, spacing, themes, CSS files, inline styles | `notehub-design-system` |
| Any icon, icon button or SVG | `notehub-icons` |
| New item type (note, task, table ...) | `notehub-item-types` |
| New page or view, router, sidebar entry | `notehub-views-and-pages` |
| Panels, splitters, fold buttons, side panels, sections | `notehub-panels-and-sections` |
| Tree views, Documents browser, folders | `notehub-tree-view` |
| Settings sections and new settings | `notehub-settings` |
| Wiki | `notehub-wiki` |
| Tables, forms, charts | `notehub-tables` |
| Markdown editor, toolbar, `/` `@` `#` `[[` `nh:` menus | `notehub-editor` |
| Blocks inside notes (table, form, chart, diagram, mermaid, plantuml, whiteboard) | `notehub-editor-embeds` |
| New channel, storage, database, workspaces, templates | `notehub-data-and-ipc` |
| Guided tips (balloons) for a new feature | `notehub-tips` |
| AI assistant: providers, keys, tools, chat panel, MCP | `notehub-ai` |
| Any user-visible text, translations | `notehub-copy-and-i18n` |

If a task touches two areas, read both skills.

## Always

- Never modify files in `src/renderer/vendor/` or `contrib/licenses/`; leave their code as is.
- Reuse what exists (a helper in `ui.js`, an icon in `core/icons.js`, a class in `utilities.css`) before writing anything new.
- A new user-facing feature needs: its guided-tip step (`notehub-tips`), its docs page update, and a test when it has logic in `src/shared`.
- When you change a convention, update the skill that describes it in the same change.
- Finish with the checklist in `notehub-conventions` ("Before you finish").
