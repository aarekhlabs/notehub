// Tags and people: facets used to organize items. Lists and folders live in repos/tree.js.
// hooks (optional): wiki pages keep tags and people in their wiki's .meta.json, so the tag counts include them and a
// rename or delete reaches them (extraTagCounts, onTagRename, onTagDelete, onPersonDelete).
const { tr } = require('../../shared/i18n');
module.exports = function createTaxonomy(db, hooks = {}) {
  const now = () => new Date().toISOString();

  const tags = {
    list() {
      const extra = (hooks.extraTagCounts && hooks.extraTagCounts()) || {};
      return db
        .prepare(
          `SELECT t.name, t.favorite, t.color, t.created_at, t.last_used_at,
        (SELECT COUNT(*) FROM item_tags it WHERE it.tag_id = t.id) + (SELECT COUNT(*) FROM list_tags lt WHERE lt.tag_id = t.id) AS count
        FROM tags t ORDER BY t.favorite DESC, t.name`
        )
        .all()
        .map((t) => ({ ...t, count: t.count + (extra[t.name] || 0) }))
        .filter((t) => t.count > 0);
    },
    // A tag used outside the database (a wiki page) still needs its row, for its color and favorite.
    ensure(name) {
      db.prepare('INSERT OR IGNORE INTO tags(name, created_at) VALUES (?, ?)').run(name, now());
    },
    // Renames a tag everywhere. If the new name already exists the two are merged.
    rename(from, to) {
      to = String(to || '')
        .trim()
        .replace(/^#+/, '')
        .toLowerCase();

      if (!/^[\p{L}\p{N}_-]+$/u.test(to) || to.length > 40)
        throw new Error(tr('Tags are one word. Use - or _ between words.'));

      const a = db.prepare('SELECT * FROM tags WHERE name = ?').get(from);

      if (!a) throw new Error(tr('Tag not found'));

      if (from === to) return { merged: false };

      const b = db.prepare('SELECT * FROM tags WHERE name = ?').get(to);

      if (hooks.onTagRename) hooks.onTagRename(from, to);

      if (!b) {
        db.prepare('UPDATE tags SET name = ? WHERE id = ?').run(to, a.id);
        return { merged: false };
      }

      db.transaction(() => {
        db.prepare(
          'INSERT OR IGNORE INTO item_tags(item_id, tag_id) SELECT item_id, ? FROM item_tags WHERE tag_id = ?'
        ).run(b.id, a.id);
        db.prepare(
          'INSERT OR IGNORE INTO list_tags(list_id, tag_id) SELECT list_id, ? FROM list_tags WHERE tag_id = ?'
        ).run(b.id, a.id);

        if (a.favorite && !b.favorite) db.prepare('UPDATE tags SET favorite = 1 WHERE id = ?').run(b.id);

        db.prepare('UPDATE tags SET color = COALESCE(color, ?) WHERE id = ?').run(a.color, b.id);
        db.prepare("UPDATE tags SET last_used_at = MAX(COALESCE(last_used_at, ''), COALESCE(?, '')) WHERE id = ?").run(
          a.last_used_at,
          b.id
        );
        db.prepare('DELETE FROM tags WHERE id = ?').run(a.id);
      })();
      return { merged: true };
    },
    delete(name) {
      if (hooks.onTagDelete) hooks.onTagDelete(name);

      db.prepare('DELETE FROM tags WHERE name = ?').run(name);
    },
    update(name, patch) {
      if (patch.favorite !== undefined)
        db.prepare('UPDATE tags SET favorite = ? WHERE name = ?').run(patch.favorite ? 1 : 0, name);

      if (patch.color !== undefined) {
        if (patch.color && !/^#[0-9a-f]{6}$/i.test(patch.color)) throw new Error(tr('Color must look like #3e63dd'));

        db.prepare('UPDATE tags SET color = ? WHERE name = ?').run(
          patch.color ? patch.color.toLowerCase() : null,
          name
        );
      }

      return { name };
    }
  };

  const people = {
    list() {
      return db
        .prepare(
          `SELECT p.*, (SELECT COUNT(*) FROM item_people ip WHERE ip.person_id = p.id) AS count
        FROM people p ORDER BY p.favorite DESC, p.name COLLATE NOCASE`
        )
        .all();
    },
    create({ name, email }) {
      const n = String(name || '').trim();

      if (!n) throw new Error(tr('Name is required'));

      const ex = db.prepare('SELECT * FROM people WHERE lower(name) = lower(?)').get(n);

      if (ex) return ex;

      const id = Number(
        db.prepare('INSERT INTO people(name, email, created_at) VALUES (?,?,?)').run(n, email || null, now())
          .lastInsertRowid
      );
      return db.prepare('SELECT * FROM people WHERE id = ?').get(id);
    },
    update(id, patch) {
      if (patch.name !== undefined) {
        const name = String(patch.name || '').trim();

        if (!name) throw new Error(tr('Name is required'));

        if (db.prepare('SELECT id FROM people WHERE lower(name) = lower(?) AND id != ?').get(name, id))
          throw new Error(tr('A person with this name already exists'));

        db.prepare('UPDATE people SET name = ? WHERE id = ?').run(name, id);
      }

      if (patch.favorite !== undefined)
        db.prepare('UPDATE people SET favorite = ? WHERE id = ?').run(patch.favorite ? 1 : 0, id);

      for (const k of ['email', 'notes'])
        if (patch[k] !== undefined) db.prepare(`UPDATE people SET ${k} = ? WHERE id = ?`).run(patch[k], id);

      return db.prepare('SELECT * FROM people WHERE id = ?').get(id);
    },
    delete(id) {
      if (hooks.onPersonDelete) hooks.onPersonDelete(id);

      db.prepare("DELETE FROM field_values WHERE entity = 'person' AND entity_id = ?").run(id);
      db.prepare('DELETE FROM people WHERE id = ?').run(id);
    }
  };

  return { tags, people };
};
