# PlantUML engine (vendored, loaded only when a note has a plantuml block)

- `plantuml.js`, `viz-global.js`: @plantuml/core 1.2026.9, PlantUML compiled to JavaScript with TeaVM, with the Graphviz layout engine (Viz.js). **MIT licensed** (versions 1.2026.6 and later are MIT; earlier versions are GPL-3.0). https://plantuml.com
- `LICENSE`: the licence text shipped with the package. It notes that PlantUML can occasionally show sponsored messages on welcome or error images, never on functional diagrams, and that the diagrams you draw are yours.
- Not bundled: `themes.js` (so `!theme` is ignored), the sprite and standard libraries (`!include <...>`), emoji and icon sets.
- To update: change the version in `package.json`, run `npm install` and `npm run vendor`. Check the licence of the new version.
