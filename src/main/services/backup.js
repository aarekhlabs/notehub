const { tr } = require('../../shared/i18n');
const fs = require('fs');
const path = require('path');

// Backups are plain folders: notehub-backup-<date>/ with a copy of the item files, data files, documents, whiteboards,
// diagrams, wikis and vault, plus backup.json. The database is not copied (it is an index and is rebuilt from the files).
// Restore puts a safety copy of the current data in backups/before-restore-<date>/ first, then replaces the data and rebuilds the index.
const PARTS = ['items', 'data', 'docs', 'whiteboards', 'diagrams', 'wikis', 'tables', 'vault'];
const PREFIX = 'notehub-backup';

module.exports = function createBackup({ config, files, version }) {
  const stamp = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');
  const defaultDir = () => path.join(config.baseDir, 'backups');
  const inside = (child, parent) => {
    const r = path.relative(parent, child);
    return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
  };
  const count = (d) => {
    let n = 0;

    try {
      for (const e of fs.readdirSync(d, { withFileTypes: true }))
        n += e.isDirectory() ? count(path.join(d, e.name)) : 1;
    } catch (e) {
      /* missing */
    }

    return n;
  };
  const keep = (src) => !/\.tmp$/.test(src);
  const chatSafe = (file) => {
    if (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink())
      throw new Error(tr('Chat backup paths cannot be symbolic links.'));
    return keep(file);
  };
  const chatPaths = () => {
    const folder = path.join(config.baseDir, 'ai-chat');
    const chat = path.join(config.baseDir, 'ai-chat.json'), images = path.join(folder, 'files');
    [folder, chat, images].forEach(chatSafe);
    return { chat, images };
  };

  function create(dest, prefix = PREFIX) {
    if (files && files.sync) files.sync();

    const parent = dest || config.data.backupDir || defaultDir();
    const out = path.join(parent, prefix + '-' + stamp());
    fs.mkdirSync(out, { recursive: true });
    const counts = {};

    for (const p of PARTS) {
      const src = config.dir(p);

      if (inside(out, src)) continue; // never copy a backup into itself

      fs.cpSync(src, path.join(out, p), { recursive: true, filter: keep });
      counts[p] = count(path.join(out, p));
    }
    const { chat, images } = chatPaths();
    if (fs.existsSync(chat)) {
      fs.copyFileSync(chat, path.join(out, 'ai-chat.json'));
      if (fs.existsSync(images))
        fs.cpSync(images, path.join(out, 'ai-chat', 'files'), { recursive: true, filter: chatSafe });
    }

    fs.writeFileSync(
      path.join(out, 'backup.json'),
      JSON.stringify({ app: 'notehub', version, created: new Date().toISOString(), counts, chat: true }, null, 2)
    );
    return { path: out, counts };
  }

  function info(dir) {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, 'backup.json'), 'utf8'));

      if (m.app !== 'notehub') throw new Error('x');

      return m;
    } catch (e) {
      throw new Error(tr('This folder is not a Note Hub backup (backup.json not found).'));
    }
  }

  function restore(dir) {
    const m = info(dir);
    const safety = create(path.join(defaultDir()), 'before-restore');

    try {
      for (const p of PARTS) {
        const target = config.dir(p),
          from = path.join(dir, p);

        if (inside(from, target) || inside(target, from))
          throw new Error(tr('The backup folder overlaps the data folder: {p}', { p: p }));

        fs.rmSync(target, { recursive: true, force: true });
        fs.mkdirSync(target, { recursive: true });

        if (fs.existsSync(from)) fs.cpSync(from, target, { recursive: true, filter: keep });
      }
      if (m.chat) {
        const { chat, images } = chatPaths();
        if (fs.existsSync(chat)) fs.unlinkSync(chat);
        fs.rmSync(images, { recursive: true, force: true });
        const fromChat = path.join(dir, 'ai-chat.json'), fromImages = path.join(dir, 'ai-chat', 'files');
        [path.join(dir, 'ai-chat'), fromChat, fromImages].forEach(chatSafe);
        if (fs.existsSync(fromChat)) fs.copyFileSync(fromChat, chat);
        if (fs.existsSync(fromImages)) fs.cpSync(fromImages, images, { recursive: true, filter: chatSafe });
      }
    } catch (e) {
      throw new Error(tr('Restore stopped: {message}. Your previous data is saved in {path}', { message: e.message, path: safety.path }));
    }

    const r = files && files.rebuild ? files.rebuild() : { items: 0, skipped: [] };
    return { restored: m.created, items: r.items, skipped: r.skipped, safety: safety.path };
  }

  function list(parent) {
    const d = parent || config.data.backupDir || defaultDir();

    try {
      return fs
        .readdirSync(d)
        .filter((n) => n.startsWith(PREFIX + '-'))
        .sort()
        .reverse();
    } catch (e) {
      return [];
    }
  }
  function prune(parent, n) {
    const d = parent || config.data.backupDir || defaultDir();
    list(d)
      .slice(Math.max(1, n || 5))
      .forEach((name) => {
        try {
          fs.rmSync(path.join(d, name), { recursive: true, force: true });
        } catch (e) {
          /* in use */
        }
      });
  }

  // Runs at start-up and every few hours: one automatic backup per day when switched on.
  function auto() {
    const s = config.data;

    if (!s.autoBackup) return null;

    if (s.lastBackup && Date.now() - Date.parse(s.lastBackup) < 24 * 3600 * 1000) return null;

    const r = create(s.backupDir || defaultDir());
    config.save({ lastBackup: new Date().toISOString() });
    prune(s.backupDir || defaultDir(), s.backupKeep);
    return r;
  }

  return { create, info, restore, list, prune, auto, PARTS };
};
