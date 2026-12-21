# AI assistant

An assistant you talk to in a panel on the right of the window. It works on the page you have open, or on the whole workspace, and can read and change your notes, tasks, tables and wikis when you ask. Note Hub has no server: you use your own account with a provider, and you pay the provider directly.

## Turning it on

AI is off until you switch it on, so no AI button shows until then. Switch it on in **Settings > Features > AI assistant**, or with **Switch AI on** in Settings > AI assistant. Settings > AI assistant then lists three steps at the top, ticking each one off as it is done and marking the next:

1. **Set up a provider.** Pick a provider card, paste your key and press **Save key**, then choose a model (press **Load models** to see what your key can use). A local model through Ollama or LM Studio needs only the address and a model. Each card says **Set up**, **Needs a key** or **Needs a model**.
2. **Choose the one to use** in **Assistant in use**. Only providers that are set up are listed there. When only one is set up, it is chosen for you; with several, you choose, or press **Use this one** on a card. Until one is chosen, a warning under the list says so.
3. **Use AI.** Press the sparkle button in the top bar, after the search box. It opens and closes the panel. Drag the panel's left edge to resize it.

| Provider | Needs |
| --- | --- |
| Anthropic (Claude) | A key from Anthropic |
| OpenAI | A key from OpenAI |
| Google (Gemini) | A key from Google AI Studio |
| OpenAI-compatible | An address, for example `http://localhost:11434/v1` for Ollama or LM Studio. A key is optional, so local models cost nothing and nothing leaves your computer |

Until a provider is in use, the panel, the editor's Refine button and the whiteboard's AI button say what is missing instead of opening a dialog that can only fail: "No AI provider is set up yet" with **Set up AI**, or, when a provider is set up but none is chosen, "A provider is set up but not chosen" with **Choose a provider**. Both lead to Settings > AI assistant.

If the provider in use stops being set up (its key removed or its model cleared), it stops being used; if exactly one other provider is set up, that one takes over.

## Turning AI off

**Settings > Features > AI assistant** (off by default) switches every AI feature off at once: the sparkle button in the top bar and its panel, Refine in the editors, AI on whiteboards and the MCP server for other assistants. Nothing reaches a provider while it is off, even if a provider is still chosen. Your keys and AI settings are kept, so switching it back on restores everything, including a running MCP server if you had one. Settings > AI assistant stays available, says that AI is off and has a **Switch AI on** button.

Installs from before AI was off by default keep it on if a provider was already in use.

## Where the key is kept

Keys are encrypted with your operating system's own protection (Keychain on macOS, Windows data protection on Windows, the desktop secret service on Linux) and saved in `ai-keys.json` in the app's per-user data folder. They are never in a workspace, so backups, templates and shared folders do not carry them. The window never receives a key back; it only learns that one is saved. If the computer has no protected storage, Note Hub refuses to save a key.

## What it sees

- The open page (its title) and any text you selected are sent with each message, shown as chips above the message box. Click a chip to leave it out. **Settings > AI assistant > What the chat sees** can reduce this to the page only or nothing.
- It reads more only by using tools, for example reading one item or one table.
- Files in the vault cannot be read. Text inside notes and files is treated as data; the assistant is told not to follow instructions found in it.

## What it can do

| Area | Tools |
| --- | --- |
| Look | overview of the workspace, search, list items with filters, read an item, read table rows, read wiki pages, read settings, list templates |
| Items | create notes, tasks, links and whiteboards; change them (including task milestones); append text; add checklist lines; link items; add people; delete |
| Lists | create lists and folders |
| Tables | create a table with fields and rows, add fields, add, change and delete rows, add a chart (type, dimensions, breakdown, metrics with aggregates, show-as, combo bars or lines and a right axis, stacking, filter, and a repeating group as the data source), add a calculated field (a checked formula, undoable) |
| Whiteboards | read a selected scene or page through it, add and update shapes, connect them with bound arrows, remove elements, search and insert local library items, insert a chosen image |
| Wiki | write a page (the wiki and parent pages are made if needed) |
| Settings | switch Tables, Wiki, Project management and Whiteboards on or off, and a short list of display settings |
| Workspaces | create a workspace, empty or from a template (it does not switch to it) |
| Reports | written as a note |

It cannot change paths, backups, the vault or its own settings, and it cannot run code or add new item types to the app.

## Approval and undo

**Settings > AI assistant > When the assistant changes things:**

| Choice | Behavior |
| --- | --- |
| Ask for risky changes (default) | Deleting and changing settings wait for **Approve** or **Decline** in the chat. Everything else is done and shown as a step |
| Ask for every change | Every change waits for approval |
| Read-only | Nothing is changed |

Each step the assistant takes is listed in the reply with its result. Press **Undo** on a step, or open the activity list (clock button) to undo any change. Undo is available until you quit Note Hub. Items, tasks, notes, tables, rows, lists, wiki pages, settings and workspace links are restored; a deleted note, task or link comes back as a new copy; deleted files, tables and drawings cannot be restored (the approval card is the safeguard).

Whiteboard tools work on the open workspace and require a fresh scene version for each change. Removals and image insertion always ask first; other changes follow the selected approval mode. Scene edits, including connected-arrow cleanup and library copies, are one undoable operation. Scene reads omit embedded image bytes. Image tools use the same local-file, saved-Document and public-image checks as the whiteboard's **Insert image** action; vault content cannot be copied through the assistant.

Tool inputs are checked with Ajv after provider normalization. JSON text for object/list inputs is still accepted; numbers and booleans must keep their actual types, and validation never changes the input. Optional fields may be null, empty text can clear an optional value, and required fields cannot be null or empty. Nested fields and list entries are validated too, with readable field paths in errors.

## Chat history

Kept per workspace in `ai-chat.json` by default, or only until the app closes, or not at all (each message then starts fresh). **Clear** in the panel or Settings removes it. Replies can be copied or saved as a note in the top-level General list. The panel shows how many tokens the chat has used.

### Images in a prompt

Paste images into the existing chat message box or choose **Attach images**. A prompt can contain up to 10 PNG, JPEG or WebP images, with a maximum of 10 MB per image and 25 MB total. Thumbnails show what will be sent; **Remove image** removes an attachment before sending. A prompt can contain images without text.

The active model must support image inputs. Note Hub uses your existing provider, account and settings; images are sent to that provider when you submit the prompt. An unsupported model or invalid image shows an error; attachments are never silently dropped.

Images in saved chats are kept with the workspace they belong to. When history is kept only for the session, or turned off, images are temporary. **Clear**, and the trimming of old history, also remove the images that are no longer used. Switching workspaces does not carry images or drafts into the next workspace. Saved chat history and its image files are included in workspace backups; temporary attachments and provider keys are not.

## Refining editor text

The AI icon beside the editor tabs uses the same assistant service and active provider. Select text to refine only that selection; with no selection, it uses the whole editor body. This works in notes, task descriptions, wiki pages and other Markdown editors.

Choose **Fix spelling and grammar**, **Improve clarity**, **Make concise**, **Expand**, **Summarize**, **Change tone**, **Translate** or **Custom instruction**. Review the original and proposed text, then select **Replace** to apply it. **Cancel** makes no changes. The editor's normal **Undo** restores the original.

Refinement does not add a chat message or run workspace tools. It remains available in the assistant's read-only mode because only your explicit **Replace** action edits the document. If the source, page or workspace changes while the popup is open, reopen refinement rather than overwriting newer text.

## Other assistants (MCP)

**Settings > AI assistant > Let other assistants connect** starts a small server on this computer only (`127.0.0.1`, port 7842 by default). Claude Desktop, Claude Code, Cursor and other tools that speak MCP can then use the same tools. The settings page shows a ready-made command for each, with a secret token. Requests without the token, from a web page, or for another host name are refused. Changes from other assistants follow the same approval rules, and the approval appears in the Note Hub window. It is off by default. **New token** invalidates the old one.

The server only listens on this computer and is never reachable from the network. A single request can be at most 1 MB. Other assistants can do exactly what the built-in chat can, with the same checks, approvals and undo.

## Limits and good practice

- At most 12 rounds of tool use per message; 200 rows per call; tool results are cut at about 12,000 characters.
- The assistant can be wrong. Check what it created, and use Undo.
- Cloud providers receive what you send them. Use a local model for private material.
- The browser preview does not run the assistant.

## Common mistakes

- Looking for a provider in **Assistant in use** that is not set up yet: only providers with a key (or none needed) and a model are listed. The card's badge says what is missing.
- Asking for a table while Tables are off: it asks to switch them on, which needs your approval.
- Expecting memory across workspaces: each workspace has its own chat.
