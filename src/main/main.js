const { tr } = require('../shared/i18n');
const { app, BrowserWindow, ipcMain, dialog, shell, session, protocol, Menu, safeStorage } = require('electron');
const U = require('../shared/util');
const templates = require('./services/templates');
const path = require('path');
const os = require('os');
const contextMenu = require('./contextMenu');
const { saveStateFromWindow, getRestoreBounds } = require('./windowState');

// A development run (npm start) keeps its own pointer, keys and data (~/.notehub-dev), apart from the installed app.
const DEV = !app.isPackaged && !process.env.NOTEHUB_TEST_USER_DATA_DIR;

if (process.env.NOTEHUB_TEST_USER_DATA_DIR)
  app.setPath('userData', path.resolve(process.env.NOTEHUB_TEST_USER_DATA_DIR));
else if (DEV) app.setPath('userData', path.join(app.getPath('appData'), 'Note Hub Dev'));

const { Config } = require('./config');
const { openDb } = require('./db');
const { Vault } = require('./services/vault');
const createWhiteboardImages = require('./services/whiteboardImages');
const createRepos = require('./repos');
const registerIpc = require('./ipc');

let win, config, db, vault, files, repos0, ai, languages;

if (!app.requestSingleInstanceLock()) app.quit();

app.on('second-instance', () => {
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();

    win.focus();
  }
});

function createWindow() {
  const windowOptions = {
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: tr('Note Hub'),
    backgroundColor: '#F4F4F7',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true
    }
  };

  // The last size and place, checked against the screens connected now.
  const restored = getRestoreBounds(config.data.windowBounds, config.data.windowDisplayId);

  if (restored) Object.assign(windowOptions, restored);

  win = new BrowserWindow(windowOptions);

  if (config.data.windowIsMaximized) win.maximize();

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  // External links open in the OS browser; the app window never navigates away.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto|slack|msteams|ms-outlook|outlook):/i.test(url)) shell.openExternal(url);

    return { action: 'deny' };
  });
  // A reload of the app's own page (location.reload after a language or workspace change) is allowed; nothing else is.
  win.webContents.on('will-navigate', (e, url) => {
    const page = (u) => String(u || '').split('#')[0];

    if (page(url) !== page(win.webContents.getURL())) e.preventDefault();
  });
  // Cmd/Ctrl+Shift+R aligns text right in the editor, but the View menu (Force Reload) would take it first.
  // The window gets it instead and decides: align in an editor, reload anywhere else.
  win.webContents.on('before-input-event', (e, input) => {
    if (
      input.type === 'keyDown' &&
      (input.meta || input.control) &&
      input.shift &&
      !input.alt &&
      input.key.toLowerCase() === 'r'
    ) {
      e.preventDefault();
      win.webContents.send('editor:shortcut', 'r');
    }
  });
  win.webContents.on('context-menu', (e, p) => {
    const template = contextMenu(win.webContents, p, (message) => {
      console.error('Spelling dictionary:', message);
      dialog.showErrorBox('Spelling dictionary', message);
    });
    if (template.length) Menu.buildFromTemplate(template).popup({ window: win });
  });

  let windowStateTimeout;
  const saveWindowState = () => {
    clearTimeout(windowStateTimeout);
    windowStateTimeout = setTimeout(() => {
      if (!win.isDestroyed()) {
        const state = saveStateFromWindow(win);
        config.save({
          windowBounds: state.bounds,
          windowIsMaximized: state.isMaximized,
          windowDisplayId: state.displayId
        });
      }
    }, 500);
  };

  win.on('resize', saveWindowState);
  win.on('move', saveWindowState);
  win.on('maximize', saveWindowState);
  win.on('unmaximize', saveWindowState);

  win.on('close', () => {
    clearTimeout(windowStateTimeout);
    if (!win.isDestroyed()) {
      const state = saveStateFromWindow(win);
      config.save({
        windowBounds: state.bounds,
        windowIsMaximized: state.isMaximized,
        windowDisplayId: state.displayId
      });
    }
  });
}

// Optional: load changes made to the item and data files from outside the app.
function applyWatch() {
  if (!files) return;

  const tell = () => {
    if (win) win.webContents.send('data:changed');
  };

  if (config.data.watchFiles) {
    files.watch(tell);
    repos0.wiki.watch(tell);
  } else {
    files.unwatch();
    repos0.wiki.unwatch();
  }
}

function applySettings(patch) {
  if (patch.watchFiles !== undefined) applyWatch();

  if (patch.documentTypes) U.setCustomKinds(patch.documentTypes);

  if (patch.launchAtLogin !== undefined) app.setLoginItemSettings({ openAtLogin: !!patch.launchAtLogin });

  if (patch.language !== undefined && languages) languages.apply(patch.language);

  // Switching AI off stops the MCP server; switching it back on restarts it if it was set to run.
  if (patch.aiEnabled !== undefined && ai)
    ai.start().catch((e) => console.warn('The MCP server did not start:', e.message));
}

// Strict CSP applied by Electron only (not in the HTML, so the browser preview stays unrestricted).
// nh: serves saved images; https: images are allowed only when the setting is on.
const csp = () =>
  "default-src 'self'; img-src 'self' data: blob: nh:" +
  (config && config.data.allowRemoteImages ? ' https:' : '') +
  "; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; media-src 'self' blob:";
protocol.registerSchemesAsPrivileged([
  { scheme: 'nh', privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);

app.whenReady().then(async () => {
  session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
    cb({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp()] } });
  });
  config = new Config({
    userDataDir: app.getPath('userData'),
    defaultRoot: DEV ? path.join(os.homedir(), '.notehub-dev') : null
  });
  U.setCustomKinds(config.data.documentTypes);
  // Messages from this process follow the chosen language pack (Settings > Language).
  languages = require('./services/languages')({ rootDir: () => config.rootDir });
  languages.apply(config.data.language);
  try {
    db = openDb(config.dbFile());
  } catch (e) {
    // Nothing else can start without the index; say why rather than failing silently.
    dialog.showErrorBox(tr('Note Hub cannot open this workspace'), e.message);
    app.quit();
    return;
  }
  vault = new Vault(
    () => config.dir('vault'),
    () => config.data.vaultAutoLockMin
  );
  const repos = createRepos({ db, config, vault });
  const whiteboardImages = createWhiteboardImages({
    dialog,
    shell,
    documents: repos.documents,
    config,
    vault
  });
  files = repos.files;
  repos0 = repos;

  try {
    files.start();
  } catch (e) {
    console.error('Could not read or write the item files:', e.message);
  }

  applyWatch();

  // Automatic backup (Settings > Storage): at start, then every few hours; it only runs once a day.
  try {
    const backup = require('./services/backup')({ config, files, version: app.getVersion() });
    const run = () => {
      try {
        backup.auto();
      } catch (e) {
        console.warn('Automatic backup failed:', e.message);
      }
    };
    run();
    setInterval(run, 6 * 3600000);
  } catch (e) {
    console.warn('Automatic backup not started:', e.message);
  }

  // The AI assistant. It talks to the window through the 'ai:event' and 'data:changed' messages.
  ai = require('./services/ai')({
    app,
    safeStorage,
    config,
    repos,
    templates,
    whiteboardImages,
    send: (channel, ...args) => {
      if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
    }
  });
  registerIpc({ ipcMain, dialog, shell, app, config, repos, vault, ai, whiteboardImages, languages, onSettings: applySettings });
  ai.start().catch((e) => console.warn('The MCP server did not start:', e.message));
  // nh://res/<id> serves a saved image (vault images only while unlocked). Nothing else is served.
  protocol.handle('nh', (req) => {
    const m = /^nh:\/\/res\/(\d+)/.exec(req.url);
    const r = m ? repos.documents.readBytes(Number(m[1])) : { error: 404 };

    if (r.error) return new Response('', { status: r.error });

    return new Response(r.buffer, {
      headers: {
        'Content-Type': r.mime,
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        'Cache-Control': 'no-store'
      }
    });
  });

  // A workspace made from a template is filled in the first time the app starts on it.
  try {
    templates.seed(config.rootDir, path.join(__dirname, '..', '..', 'templates'));
    const pend = path.join(config.baseDir, 'pending-template.json');

    if (require('fs').existsSync(pend)) {
      const p = JSON.parse(require('fs').readFileSync(pend, 'utf8'));
      const tpl = p.file ? templates.read(config.rootDir, p.file) : p.tpl;
      const templateDir = p.file ? templates.directory(config.rootDir, p.file) : null;
      await templates.apply({ repos, config }, tpl, { withData: p.withData, templateDir });
      require('fs').unlinkSync(pend);
      files.sync();
    }
  } catch (e) {
    console.error('Template could not be applied:', e.message);
  }

  createWindow();
  // Repeating tasks: create the next occurrence when a due date arrives (at start, hourly, and when the window is focused).
  const sweep = () => {
    try {
      if (repos.items.sweepRecurring() && win) win.webContents.send('data:changed');
    } catch (e) {
      console.warn('Repeat check failed:', e.message);
    }
  };
  sweep();
  setInterval(sweep, 3600000);
  app.on('browser-window-focus', sweep);
  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) createWindow();
  });
});

app.on('will-quit', () => {
  if (vault) vault.lock();

  if (files) {
    try {
      files.unwatch();
      repos0.wiki.unwatch();
      files.sync();
    } catch (e) {
      /* keep quitting */
    }
  }

  if (db) db.close();
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
