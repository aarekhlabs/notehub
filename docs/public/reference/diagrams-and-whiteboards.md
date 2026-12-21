# Diagrams and whiteboards

Whiteboards and freehand diagrams use Excalidraw. A **whiteboard** is a page of its own. A **diagram** is a drawing shown inside a note. Text diagrams also support eight local rendering engines.

## Text diagrams

Type a slash command to insert an example, or write a fenced block with the matching language:

| Command and fence | Source | Useful for |
| --- | --- | --- |
| `/graphviz`, `graphviz` | DOT | Flowcharts, graphs and networks |
| `/wavedrom`, `wavedrom` | JSON | Digital signals and timing |
| `/vegalite`, `vegalite` | Vega-Lite JSON | Data visualizations |
| `/nomnoml`, `nomnoml` | nomnoml text | Lightweight UML |
| `/svgbob`, `svgbob` | ASCII sketch | Quick box-and-arrow drawings |
| `/bytefield`, `bytefield` | Bytefield EDN | Binary and protocol layouts |
| `/plantuml`, `plantuml` (or `puml`) | PlantUML | UML and sequence diagrams |
| `/mermaid`, `mermaid` | Mermaid | Flowcharts and other diagrams |

    ```graphviz
    digraph G {
      Start -> Finish;
    }
    ```

Visual and Preview render the same diagram. **Edit source** opens a popup with a live preview; **Save** applies the source and **Cancel** leaves it unchanged. The Visual editor's pencil opens the same popup. Invalid source shows an error and keeps the text available for correction.

All JavaScript, WebAssembly and rendering engines are packaged with the desktop app at build time. Loading an engine on first use reads an installed app file, not the internet. Generated SVG uses the same sanitization and image/link restrictions as PlantUML.

### Keeping source in a file

For a large diagram, choose **Create diagram file** and enter a name such as `architecture.dot`. The file is created beside the note by default, and the inline source becomes a file reference:

    ```graphviz file="architecture.dot"

    ```

You can also enter a relative path yourself in the opening fence. This works for all eight engines and wiki pages:

- With an existing file, the file is authoritative; fence content never overwrites it.
- With a missing file and non-empty fence content, that content creates the file once and is removed from the note.
- With a missing file and empty content, the block shows a missing-file message. **Edit source** lets you create it.
- Click the file name or **Edit source** to edit the real source file with live preview. An outside change made while the popup is open causes a save conflict instead of an overwrite; reopen the popup to read the latest source.
- Relative paths stay inside the workspace and cannot access the vault. Nested folders are created when needed.
- Diagram sources are limited to 2 MB. Source file extensions are `.dot`, `.gv`, `.json`, `.nomnoml`, `.bob`, `.txt`, `.edn`, `.puml`, `.plantuml`, `.mmd` and `.mermaid`.
- Removing a block or note does not delete its source file. Markdown export keeps the reference; a workspace backup includes the file.

### Vega-Lite data

Use inline `data.values` or a local CSV, TSV or JSON file in `data.url`. A data path is relative to the diagram file's folder, or to the note's folder for an inline block. Local data files are limited to 5 MB.

Remote URLs, paths outside the workspace, vault data and external images are not supported. No remote data is fetched.

## Whiteboards

- A whiteboard is an item (needs Settings > Features > Whiteboards, on by default). Its drawing is one file: `whiteboards/wb-<id>.excalidraw`, including pasted images. Any Excalidraw can open it.
- It saves about a second after you stop drawing, and when you leave the page.
- Saves are checked against the workspace and drawing version. If another save wins first, the drawing is not overwritten; reopen the whiteboard before editing again.
- Expand gives the drawing the whole content area. Esc exits when the cursor is outside the drawing.
- Export PNG, SVG or `.excalidraw` from Excalidraw's own menu. Collaboration is off and nothing is sent anywhere.
- Excalidraw’s image tool browses local files. The Notehub image icon opens a searchable gallery of saved Notehub images, showing available images by default and filtering by image name, file or folder. Selecting one embeds its bytes in the whiteboard. PNG, JPEG and WebP files can be up to 10 MB, no larger than 12,000 pixels per side or 40 megapixels.
- The image bytes are embedded in the whiteboard, so it remains available offline and in an exported `.excalidraw` file. No image is fetched when the whiteboard opens. The existing remote-image setting still controls remote images rendered in notes.
- Select a Notehub image to **Open image source** or **Refresh image**. Refresh is an explicit, undoable replacement. A saved Document uses its current contents. Whiteboards store the source address or local path as metadata.
- Inserting an image from a vault Document requires the vault to be unlocked and asks before copying an unencrypted snapshot into the whiteboard. Whiteboard files and exports are not encrypted by the vault.
- The four Notehub icons beside Excalidraw’s Library panel search saved images, import Mermaid, generate diagrams with AI and manage local libraries. The group can be collapsed or expanded with its adjacent icon.
- **Import Mermaid** opens a source editor on the whiteboard. Create a preview, then explicitly insert the result. Flowchart, sequence, class, entity-relationship and state diagrams become editable shapes with their text and bindings; other supported diagram types are embedded as labeled images. The converter runs locally and imports can be undone in one step.
- **Generate with AI** sends your diagram request and generation instruction to the active AI provider. Note Hub allows up to five minutes for the provider, converts the returned Mermaid source locally and opens the same preview; nothing is inserted until you choose **Insert diagram**. Choose the current whiteboard or create a new one. If the local converter rejects the first result, Note Hub retries once with its conversion error, then shows any remaining error. This uses the existing AI provider settings and does not send the current scene or add a chat message.
- The AI assistant can also read a selected scene or page through it, add or update shapes, connect them with bound arrows, remove elements, search and insert local library items, and insert a chosen image. Changes use the assistant's approval mode and Undo; removals and image insertion always ask first. The assistant reads no embedded image bytes, and its image action follows the same vault and public-network restrictions as **Insert image**. See [AI assistant](ai.md).
- The Library panel inserts reusable shapes. **Manage libraries** imports, enables, disables, renames, exports and removes local `.excalidrawlib` catalogs. Catalogs are shared by all workspaces under `<rootDir>/libraries/excalidraw/`; each file is limited to 20 MB, 500 items and 10,000 elements, and the collection is limited to 100 catalogs and 100 MB. Items already placed on a drawing are copies and stay there if a catalog is disabled or removed.
- Local libraries are app-wide and are not part of a workspace backup. Export a library separately to keep a copy.
- Whiteboards appear in the Calendar on the day they were last changed.
- Maximum file size 200 MB. Text inside a drawing is not searched.

## Diagrams in notes

`/diagram` offers three choices: **New diagram**, an existing diagram file, or a whiteboard. The note holds a short block:

    ```diagram
    type: excalidraw
    name: Sprint retro
    diagramFile: diagrams/diagram-k3f9.excalidraw
    size: 50%
    ```

For a whiteboard, `whiteboardId: 12` replaces `diagramFile`.

| Key | Meaning |
| --- | --- |
| `type` | always `excalidraw` |
| `name` | label above the drawing. For a whiteboard, its current title is shown |
| `diagramFile` | path under the base folder, `diagrams/<letters, numbers, . _ ->.excalidraw` |
| `whiteboardId` | the id of a whiteboard item |
| `size` | `fit` (default, never larger than its own size), `100%`, `50%`, `original` |

- The block shows a picture. Click it to edit in a popup; **Done** saves. Nothing is edited inside the Visual or Markdown tab.
- The same file or whiteboard can be embedded in many notes; editing it updates all of them.
- Editing a whiteboard from a note saves to the whiteboard itself, so its page matches. The preview refreshes whenever the note is shown.
- `/diagram` works when Whiteboards is switched off, but whiteboard items are then not offered.

## Not allowed

- Diagrams inside a whiteboard, or a whiteboard embedded in a whiteboard. Blocks exist only in notes and other markdown text.
- Paths outside `diagrams/`, or any other file extension.
- A block with neither `diagramFile` nor `whiteboardId` (shows "diagramFile is missing"). A deleted whiteboard shows "Whiteboard not found".

## Best practices

- Embed a whiteboard when the drawing is a working page you will keep editing. Use a plain diagram for a figure that belongs to one note.
- Use `size: fit` for wide drawings and `50%` for small illustrations.
- Name every block; the name is the only label.

## Common mistakes

- Deleting a note and expecting its diagram file to go. The file stays in `diagrams/`.
- Creating a new diagram, deleting the block and leaving an empty file behind.
