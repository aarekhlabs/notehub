# Note Hub privacy policy

**Effective date:** 20 December 2026

Note Hub is a desktop app for notes, tasks and documents. It keeps your data on your own computer. This policy explains what the app does with your information and when it connects to the internet.

## Summary

- Note Hub has no accounts, no analytics, no telemetry, no advertising and no crash reporting.
- Your notes, whiteboards, diagrams and files are stored only on your device.
- AarekhLabs, the publisher of Note Hub, never receives your data. We run no servers that collect it.
- The app connects to the internet only in the cases listed below. Most of them happen only after you turn them on.

## Data stored on your device

Note Hub stores everything you create as files in a folder on your computer: `~/.notehub` (the `.notehub` folder in your home folder) by default, or another base folder you choose in Settings > Storage. This includes:

- notes, tasks, lists, whiteboards, diagrams, templates and attached files
- app settings
- the AI assistant's chat history, if you use the assistant and keep its history in the workspace
- backups you create

You can view, copy, back up or delete these files at any time with your file manager. Uninstalling Note Hub does not delete them. Remove the folder yourself if you no longer want them.

## When Note Hub connects to the internet

### Fonts

When the app starts, it loads the Geist typefaces from Google Fonts (`fonts.googleapis.com` and `fonts.gstatic.com`). As with any web request, Google receives your IP address and basic browser information. No note content is sent. See [Google's privacy policy](https://policies.google.com/privacy).

### AI assistant (off by default)

The AI assistant stays off until you switch it on in Settings > Features. When it is on and you choose a provider, Note Hub sends the following directly from your computer to that provider:

- your messages
- the notes, images and attachments the assistant needs to answer them

The available providers are:

- Anthropic (Claude): [privacy policy](https://www.anthropic.com/legal/privacy)
- OpenAI: [privacy policy](https://openai.com/policies/privacy-policy)
- Google (Gemini): [privacy policy](https://policies.google.com/privacy)
- an OpenAI-compatible server you choose, such as Ollama or LM Studio. By default this is a server on your own computer.

You use your own API key with your own account at that provider, and that provider's terms and privacy policy apply. Requests never pass through a Note Hub server. API keys are encrypted with your operating system's secure storage (Keychain on macOS, Data Protection on Windows). They are sent only to the provider they belong to.

### MCP server (off by default)

If you turn on the MCP server, Note Hub listens only on your own computer (`127.0.0.1`) so that AI tools you run locally can work with your notes. A token protects it, and other computers can't reach it.

### Web links and images

- **Link previews** are off by default. If you turn them on in Settings > Editor, Note Hub reads the title, description and picture of a web page when you hover over a link to it.
- When you add a web link or refresh its title, Note Hub reads that page's title.
- When you add an image to a whiteboard from a web address, Note Hub downloads that image.

These requests go directly to the website concerned, which receives your IP address as in any normal web visit. Note Hub contacts only public web addresses.

### Opening links

When you click a web, email or chat link, Note Hub opens it in your default browser or app. From then on, that program's own privacy terms apply.

## Updates

Note Hub does not check for updates automatically and does not contact us when it starts. New versions are published on the project's GitHub releases page.

## Children

Note Hub is not directed at children. It collects no personal information from anyone.

## Your rights

Because your data stays on your device, we hold no personal data about you that you could ask us to access, correct or delete. For anything you sent to an AI provider, contact that provider.

## Changes to this policy

If the way Note Hub handles data changes, we will update this policy and its effective date, and mention the change in the release notes.

## Contact

Note Hub is published by AarekhLabs. For questions about this policy, email [notehub.support@aarekhlabs.com](mailto:notehub.support@aarekhlabs.com) or open an issue at [github.com/aarekhlabs/notehub](https://github.com/aarekhlabs/notehub/issues).
