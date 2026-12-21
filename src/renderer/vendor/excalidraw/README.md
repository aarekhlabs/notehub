# Excalidraw (vendored)

- `excalidraw.production.min.js`: @excalidraw/excalidraw 0.17.6 (MIT), https://github.com/excalidraw/excalidraw. The last release that ships as one browser script (later releases are ES modules). The `.excalidraw` file format is the same in newer versions, so drawings carry over if this is upgraded.
- `react.production.min.js`, `react-dom.production.min.js`: React 18.3.1 (MIT), needed by Excalidraw.
- `excalidraw-assets/`: fonts. Language files are left out; the app uses English.

Loaded only when a whiteboard is opened. Collaboration is not used and nothing is sent anywhere. To update, change the versions in `package.json`, run `npm install` and `npm run vendor`.
