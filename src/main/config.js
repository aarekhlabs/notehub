// Application configuration and base-folder management.
// A tiny pointer file in the OS user-data dir remembers where the base folder lives;
// everything else (config.json, database, docs, vault) lives inside the base folder.
const { tr } = require('../shared/i18n');
const fs = require('fs');
const path = require('path');
const os = require('os');
const AI = require('../shared/ai');

const DEFAULTS = {
  theme: 'system',
  appearance: { fontSize: 14, fontFace: 'default' },
  editorText: { fontSize: null, fontFace: null, lineHeight: 1.5, paraSpacing: 0.5, highlight: '#fff3a3' },
  language: 'en',
  toastPosition: 'bottom-right',
  tableRowsPerPage: 100,
  sectionsLayout: 'side',
  documentFolders: [],
  docView: 'list',
  documentTypes: [],
  startView: 'dashboard',
  defaultStorageMode: 'copy',
  launchAtLogin: false,
  vaultAutoLockMin: 10,
  editorView: 'tabs',
  sidebarPageSize: 5,
  sidebarOverflow: 'more',
  imageTypes: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'],
  allowRemoteImages: false,
  // Hover cards on web links read the page's title, description and picture. Off: nothing is fetched.
  linkPreviews: false,
  maxFileMB: 50,
  boardColumns: null,
  editorModes: 'visual',
  undoSteps: 300,
  largeNoteKB: 1024,
  watchFiles: false,
  autoBackup: false,
  backupDir: null,
  backupKeep: 5,
  lastBackup: null,
  whiteboardsEnabled: true,
  tablesEnabled: false,
  projectsEnabled: false,
  ganttRoot: null,
  ganttView: 'Week',
  ganttDone: false,
  wikiEnabled: false,
  // The AI assistant, Refine, whiteboard AI and the MCP server. Off hides them all and stops MCP; keys are kept.
  aiEnabled: false,
  wikiFav: { wikis: [], pages: [] },
  mentionAddsPerson: true,
  showAllSections: false,
  hintsDismissed: false,
  ai: AI.DEFAULTS,
  tips: { enabled: true, asked: false, seen: {} },
  boardPrefs: null,
  mePersonId: null,
  cardDefaults: { resources: 'collapsed', links: 'collapsed', tags: 'collapsed', fields: 'collapsed' },
  blockedCompletion: 'warn',
  tagCustomColors: [],
  reminders: true,
  calendarTypes: ['task', 'note', 'whiteboard'],
  tagSort: { by: 'count', favFirst: true },
  peopleSort: { by: 'count', favFirst: true },
  windowBounds: null,
  windowIsMaximized: false,
  windowDisplayId: null,
  subfolders: {
    docs: 'docs',
    lists: 'lists',
    vault: 'vault',
    whiteboards: 'whiteboards',
    diagrams: 'diagrams',
    items: 'items',
    data: 'data',
    wikis: 'wikis',
    tables: 'tables'
  }
};

const WS = require('../shared/workspace');
// Settings that apply to every workspace live in <root>/app.json; everything else is saved with the workspace (its config.json).
const GLOBAL = [
  'theme',
  'appearance',
  'editorText',
  'undoSteps',
  'largeNoteKB',
  'language',
  'launchAtLogin',
  'toastPosition',
  'sectionsLayout',
  'tableRowsPerPage',
  'tips',
  'ai',
  'aiEnabled',
  'windowBounds',
  'windowIsMaximized',
  'windowDisplayId'
];
const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch (e) {
    return null;
  }
};
const writeJson = (f, o) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(o, null, 2));
};
const pick = (o, keys) =>
  keys.reduce((r, k) => {
    if (o && o[k] !== undefined) r[k] = o[k];

    return r;
  }, {});

// <root> (default ~/.notehub) holds app.json, and workspaces/<name>/ folders. Each workspace is self-contained: database, items, data,
// documents, wikis, whiteboards, tables, vault and backups. `baseDir` is the current workspace's folder; `rootDir` is the root.
class Config {
  constructor({ userDataDir, defaultRoot }) {
    this.pointer = path.join(userDataDir, 'location.json');
    this.rootDir = this._readPointer() || defaultRoot || path.join(os.homedir(), '.notehub');
    // First run: no remembered location and nothing in the default folder yet. The app asks where to keep its data.
    this.firstRun = !this._readPointer() && !fs.existsSync(path.join(this.rootDir, 'app.json'));
    fs.mkdirSync(this.rootDir, { recursive: true });
    this.appFile = path.join(this.rootDir, 'app.json');
    this.app = readJson(this.appFile) || {};
    this._choose();
  }
  _readPointer() {
    try {
      return JSON.parse(fs.readFileSync(this.pointer, 'utf8')).baseDir;
    } catch (e) {
      return null;
    }
  }
  _saveApp(patch) {
    this.app = { ...this.app, ...patch };
    writeJson(this.appFile, this.app);
  }
  workspacesDir() {
    return path.join(this.rootDir, 'workspaces');
  }
  workspaceDir(id) {
    return path.join(this.workspacesDir(), id);
  }
  listWorkspaces() {
    let names = [];

    try {
      names = fs
        .readdirSync(this.workspacesDir(), { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
        .map((d) => d.name);
    } catch (e) {
      /* none yet */
    }

    return names
      .map((id) => {
        const m = readJson(path.join(this.workspaceDir(id), 'workspace.json'));
        return { id, name: (m && m.name) || id };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  _choose() {
    const list = this.listWorkspaces();
    let id = this.app.lastWorkspace;

    if (!list.some((w) => w.id === id)) id = list[0] ? list[0].id : null;

    if (!id) {
      id = this.createWorkspace('Default');
      this.app = { ...this.app, workspaceNamed: false };
    }

    this.workspaceId = id;
    this.baseDir = this.workspaceDir(id);
    this.file = path.join(this.baseDir, 'config.json');
    this.data = this._load();
    this._saveApp({ lastWorkspace: id });
  }
  get workspace() {
    const w = this.listWorkspaces().find((x) => x.id === this.workspaceId);
    return { id: this.workspaceId, name: w ? w.name : this.workspaceId };
  }
  createWorkspace(name) {
    const bad = WS.invalidName(name);

    if (bad) throw new Error(bad);

    const list = this.listWorkspaces();

    if (list.some((w) => w.name.toLowerCase() === String(name).trim().toLowerCase()))
      throw new Error(tr('A workspace named "{String}" already exists', { String: String(name).trim() }));

    const id = WS.slug(
        name,
        list.map((w) => w.id)
      ),
      dir = this.workspaceDir(id);
    fs.mkdirSync(dir, { recursive: true });
    writeJson(path.join(dir, 'workspace.json'), { name: String(name).trim(), created: new Date().toISOString() });
    return id;
  }
  renameWorkspace(id, name) {
    const bad = WS.invalidName(name);

    if (bad) throw new Error(bad);

    const list = this.listWorkspaces();

    if (!list.some((w) => w.id === id)) throw new Error(tr('Workspace not found'));

    if (list.some((w) => w.id !== id && w.name.toLowerCase() === String(name).trim().toLowerCase()))
      throw new Error(tr('A workspace named "{String}" already exists', { String: String(name).trim() }));

    const f = path.join(this.workspaceDir(id), 'workspace.json');
    writeJson(f, { ...(readJson(f) || {}), name: String(name).trim() });

    if (id === this.workspaceId) this._saveApp({ workspaceNamed: true });
  }
  switchWorkspace(id) {
    if (!this.listWorkspaces().some((w) => w.id === id)) throw new Error(tr('Workspace not found'));

    this._saveApp({ lastWorkspace: id });
  }
  _load() {
    const d = readJson(this.file) || {};
    return {
      ...DEFAULTS,
      ...d,
      ...pick(this.app, GLOBAL),
      subfolders: { ...DEFAULTS.subfolders, ...(d.subfolders || {}) }
    };
  }
  save(patch) {
    this.data = { ...this.data, ...patch, subfolders: { ...this.data.subfolders, ...(patch.subfolders || {}) } };
    const g = pick(patch, GLOBAL);

    if (Object.keys(g).length) this._saveApp(g);

    const own = { ...this.data };
    GLOBAL.forEach((k) => {
      delete own[k];
    });
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(own, null, 2));
    return this.data;
  }
  confirmBase() {
    fs.mkdirSync(path.dirname(this.pointer), { recursive: true });
    fs.writeFileSync(this.pointer, JSON.stringify({ baseDir: this.rootDir }));
    this.firstRun = false;
  }
  dbFile() {
    return path.join(this.baseDir, 'notehub.db');
  }
  // Absolute path of a managed subfolder. A subfolder setting may be relative to the workspace folder or absolute.
  dir(name) {
    const s = this.data.subfolders[name] || name;
    const d = path.isAbsolute(s) ? s : path.join(this.baseDir, s);
    fs.mkdirSync(d, { recursive: true });
    return d;
  }
  // Paths stored in SQLite are relative to the workspace folder when possible, so the folder can be moved.
  toStored(abs) {
    const rel = path.relative(this.baseDir, abs);
    return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel.split(path.sep).join('/') : abs;
  }
  resolve(stored) {
    return path.isAbsolute(stored) ? stored : path.join(this.baseDir, stored);
  }
  // The root folder (every workspace) moves. Takes effect after restart (the database is reopened from the new location).
  setBaseDir(dir, move) {
    if (path.resolve(dir) === path.resolve(this.rootDir)) return;

    fs.mkdirSync(dir, { recursive: true });

    if (move) fs.cpSync(this.rootDir, dir, { recursive: true });

    fs.mkdirSync(path.dirname(this.pointer), { recursive: true });
    fs.writeFileSync(this.pointer, JSON.stringify({ baseDir: dir }));
  }
}

module.exports = { Config, DEFAULTS };
