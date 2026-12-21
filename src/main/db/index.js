// Opens a workspace's index database (notehub.db) and brings its schema up to date.
// The database is only an index of the files, so one that does not match this version (made by a newer or a development
// build, or damaged) is set aside as notehub.db.previous and a new one is made; the file store then rebuilds it from the files.
const fs = require('fs');
const Database = require('better-sqlite3');
const { tr } = require('../../shared/i18n');
const migrations = require('./migrations');

const incompatible = (message) => Object.assign(new Error(message), { code: 'NH_DB_INCOMPATIBLE' });

// A migration is a SQL string, or { sql, fkOff: true } for table rebuilds (foreign keys must be off while a table is dropped and renamed).
// A database at a higher version than this build knows was made by a newer build and is never opened half-understood.
function migrate(db) {
  let v = db.pragma('user_version', { simple: true });

  if (v > migrations.length) throw incompatible(tr('The index was made by a newer version of Note Hub.'));

  for (; v < migrations.length; v++) {
    const m = migrations[v],
      sql = typeof m === 'string' ? m : m.sql;

    if (m.fkOff) db.pragma('foreign_keys = OFF');

    try {
      db.transaction(() => {
        db.exec(sql);
        db.pragma('user_version = ' + (v + 1));
      })();
    } finally {
      if (m.fkOff) db.pragma('foreign_keys = ON');
    }
  }
}

// Every table with its columns, in a fixed order: two databases with the same signature have the same schema.
function signature(db) {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .pluck()
    .all()
    .map((t) => t + '(' + db.prepare(`PRAGMA table_info("${t}")`).all().map((c) => c.name + ' ' + c.type).join(',') + ')')
    .join(';');
}
let expected = null;
function expectedSignature() {
  if (!expected) {
    const fresh = new Database(':memory:');
    migrate(fresh);
    expected = signature(fresh);
    fresh.close();
  }

  return expected;
}

function open(file) {
  const db = new Database(file);

  // Checked before anything is written: switching to WAL rewrites the file header.
  try {
    db.pragma('foreign_keys = ON');
    migrate(db);

    if (signature(db) !== expectedSignature()) throw incompatible(tr('The index tables do not match this version of Note Hub.'));

    db.pragma('journal_mode = WAL');
  } catch (error) {
    db.close();
    throw error;
  }

  return db;
}

// Moves notehub.db (with its -wal and -shm files) to notehub.db.previous, replacing an older one.
function setAside(file) {
  for (const suffix of ['', '-wal', '-shm']) {
    const from = file + suffix,
      to = file + '.previous' + suffix;
    fs.rmSync(to, { force: true });

    if (fs.existsSync(from)) fs.renameSync(from, to);
  }
}

const replaceable = (error) => ['NH_DB_INCOMPATIBLE', 'SQLITE_NOTADB', 'SQLITE_CORRUPT'].includes(error.code);

function openDb(file) {
  try {
    return open(file);
  } catch (error) {
    if (file === ':memory:' || !replaceable(error)) throw error;

    console.warn('The index is rebuilt from the files:', error.message);
    setAside(file);
    return open(file);
  }
}

module.exports = { openDb, migrate, signature };
