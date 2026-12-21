---
name: notehub-editor-embeds
description: How blocks inside notes work in Note Hub (table, form, chart, diagram, mermaid, plantuml, whiteboard). Fenced block syntax, rendering, edit and delete tools, and the steps to add a new embed type. Read before adding or changing anything that appears as a block in a note.
---

# Blocks inside notes (embeds)

A block is a fenced code block in the note's Markdown. The text stays portable Markdown; the app draws something richer on top.

## The blocks

| Fence | Rendered as | Draws it | Edited with |
| --- | --- | --- | --- |
| ` ```table ` / ` ```form ` / ` ```chart ` | `div.data-block[data-kind][data-data]` | `components/dataEmbed.js` (`NH.dataEmbed`) | Pencil opens the table editor dialog |
| ` ```diagram ` | `div.diagram-block[data-diagram]` | `components/diagram.js` (drawing, or an embedded whiteboard by id) | Pencil opens Excalidraw (`components/whiteboard.js`) |
| ` ```mermaid ` | `div.mermaid-block[data-mermaid]` | `components/mermaid.js` (vendored Mermaid, loaded on first use) | Live-preview source popup |
| ` ```plantuml ` / ` ```puml ` | `div.plantuml-block[data-plantuml]` | `components/plantuml.js` (vendored, runs locally) | Live-preview source popup |
| `graphviz`, `wavedrom`, `vegalite`, `nomnoml`, `svgbob`, `bytefield` | `div.source-diagram-block[data-engine][data-info]` | `components/sourceDiagrams.js`, local `build/diagrams.js` | Live-preview source popup |

All eight text engines (including Mermaid and PlantUML) use `sourceDiagrams.mount(root, {context, onChange})`, with original engine classes and source attributes retained. Their opening fence may include `file="relative/path"`; preserve the complete info suffix in the TipTap embed's `options` attribute through every conversion. The host supplies `{itemId}` or `{wiki,path}` for file IO. Do not infer the folder from UI list membership.

File reads never overwrite. A non-empty missing-file fence seeds a file exclusively, then removes the seed from the note; an empty missing reference shows a message and can be created in the popup. Save is explicit, atomic and version-checked. Never silently discard conflicts. Vega-Lite data loads through `diagramFiles:data`, restricted to local CSV/TSV/JSON; runtime JS, WASM and engines must be installed app assets, never CDN requests.

Each rendered block keeps its source in a `data-*` attribute and also contains a `<pre><code class="language-x">` fallback, so it shows as code when the drawing cannot run (and in exports).

## Whiteboards

Whiteboards share their item file between the page and embedded editor. Autosaves must check workspace and scene versions; on conflict, preserve the current file and ask the reader to reopen rather than silently overwrite another save.

The Excalidraw Library panel is initialized from enabled app-wide catalogs and persists through `onLibraryChange`/`updateLibrary` using the IPC-backed library repo. Keep catalog management and file import/export in Note Hub, not renderer filesystem calls. Library insertion copies elements; it must not create links from canvas elements back to catalog files.

Note Hub's whiteboard tools (`.wb-action-block` and its fold toggle, from `renderTopRightUI`) must stay inside the board at every width: the board is a size container (`wbboard`), and below 960 px they move to a second row under Excalidraw's toolbar; in Excalidraw's narrow layout (`.excalidraw--mobile`) they go on a second row at the left, clear of its own right-hand column. Do not add tools to that block without checking `e2e/whiteboard-images.js` at 1400, 1000 and 800 px.

Excalidraw's native image tool handles local-file browsing. The Notehub image icon opens a searchable gallery of saved Notehub image Documents, listed by default and filtered by title, file name or folder. Raster bytes are embedded in the `.excalidraw` file; source metadata is optional, and source open/refresh actions appear only for a selected image added this way. Refresh is one Excalidraw history action and one version-checked `whiteboards:applyOperation`. Do not fetch a source automatically. A vault Document needs an unlocked vault and a confirmation before its plaintext snapshot is copied to the whiteboard.

**Import Mermaid** uses the separately bundled official converter, loaded only when requested. Keep the source editor, preview and explicit insert as separate actions. Flowchart, sequence, class, ER and state diagrams become Excalidraw elements; other supported diagram types are embedded as labeled images. Add the converted elements and files together so bindings and images remain portable, and commit one Excalidraw history entry.

**Generate Mermaid with AI** uses the existing isolated provider refinement call with a five-minute maximum request timeout; do not send scene or workspace content, add chat history, or introduce another endpoint. Convert locally, retry at most once with the bounded converter error, and require the user to preview and explicitly insert. Creating a new destination board is also gated by that insert action; scene-file writes still go through the version-checked whiteboard operation.

## Pieces

1. **Fence rule**: `shared/markdown.js`, in the `md.renderer.rules.fence` override. Maps the info string to the wrapper div and escapes the content.
2. **Hydration**: after the preview or Visual editor renders, the matching module finds its wrapper (by class) and draws into it. Drawing must be safe to run twice and must not throw into the editor; on failure leave the code fallback and show a short message.
3. **In the Visual editor**: each fence in `EMBEDS` (`shared/richSchema.js`) becomes an `embed` atom node (`kind`, `source`, `options`). Its node view (`embedView` in `components/richEditor.js`) renders it with `MD.render` and the mount functions, and shows a pencil and an X (delete) on hover (`.rich-bt`). Text diagrams use the live-preview popup; other blocks retain their existing editor. A block that changes its own source (a saved drawing, a new table view) updates its `data-*` attribute and fires `input`; `BLOCK_ATTR` maps the kind to that attribute. Text diagram source/file changes use the host's `onChange` callback and a normal ProseMirror transaction. Images are inline atom nodes with the size and alignment popup. Icons: `NH.iconSets.blockTools`. In a list item a text diagram's own tools (Edit source, Create diagram file) float over its top-right corner and show on hover or focus (`source-diagrams.css`), so a diagram alone in an item starts on the bullet's line; keep any new block's in-flow toolbar out of the first line of a list item the same way.
4. **Insert**: an entry in the `/` menu (`commands.js`, or `diagram.js` for drawing and whiteboard entries) returning the fenced Markdown.
5. **Keyboard**: `dataEmbed.js` makes blocks focusable (`aria-label`) with Escape or Arrow Down leaving to the text after, Arrow Up to the text before.

## Adding a new embed type (`x`)

1. Choose a fence name `x`. The block content must be plain text (JSON or a small DSL) that is meaningful as text.
2. `shared/markdown.js`: add a branch for `x` in the fence rule that returns `div.x-block` with `data-x` (escaped) and the code fallback. Add the class to the sanitizer expectations if any, and a test in `test/shared.test.js`.
3. Write `components/x.js` (`NH.x`) that draws into `.x-block`. Lazy-load any heavy library the first time (see `mermaid.js`). Vendored code is never edited.
4. Hook it where blocks are drawn (the editor's render pass and the preview pass) so Visual, Preview and the rendered note all show it.
5. `shared/richSchema.js`: add `x` to `EMBEDS`; `components/richEditor.js`: add `x: 'x'` to `BLOCK_ATTR` if the block changes its own source. Add a round-trip case to `test/rich.test.js`.
6. Add the `/` command with the fenced Markdown.
7. Make print and export (`exportSvg`, Markdown export) keep the code fallback.
8. Add the script to `index.html`, docs in `docs/public/reference/` (diagrams-and-whiteboards or editor), a tip if it is a headline feature.

## Rules

- The Markdown must always be readable without the app; never store binary or huge data in a fence.
- A whiteboard embed refers to the whiteboard item by id (`whiteboardId` in the diagram JSON); if the item is gone show "gone" in the block, not an error.
- Blocks never run scripts. Raw HTML stays off.
- PlantUML SVG goes through `NH.sanitize.svg` (DOMPurify policies in `components/sanitize.js`, exported from the existing editor library bundle). Keep SVG drawing attributes and safe fragment references; block executable content, foreign objects, unsafe links and external CSS/resource loads. Remote images obey the existing opt-in and image-type list. Do not add a separate custom sanitizer.
- PlantUML cache keys include theme, source and image policy; never reuse a drawing sanitized with different remote-image settings.
- A block must look correct in all themes (use tokens and `currentColor`; Mermaid and PlantUML pick up the theme).
