const { tr } = require('../../shared/i18n');
const F = require('../../shared/fields');

// Custom field definitions and values. Values are keyed by (field, entity, entity id): entity is item, person or node (list or folder).
module.exports = function createFields(db) {
  const now = () => new Date().toISOString();
  const defs = () => {
    const tg = db.prepare('SELECT field_id, target FROM field_targets').all(),
      used = db.prepare('SELECT field_id, COUNT(*) AS n FROM field_values GROUP BY field_id').all();
    return db
      .prepare('SELECT * FROM field_defs ORDER BY pos, id')
      .all()
      .map((d) => ({
        id: d.id,
        name: d.name,
        kind: d.kind,
        options: d.options ? JSON.parse(d.options) : [],
        targets: tg.filter((t) => t.field_id === d.id).map((t) => t.target),
        used: (used.find((u) => u.field_id === d.id) || {}).n || 0
      }));
  };
  const get = (id) => defs().find((d) => d.id === Number(id));

  function save(o, id) {
    const all = defs(),
      cur = id ? all.find((d) => d.id === Number(id)) : null;

    if (id && !cur) throw new Error(tr('Field not found'));

    const name = String(o.name || '').trim(),
      kind = id && !cur.used ? o.kind || cur.kind : id ? cur.kind : o.kind;

    if (!F.KINDS[kind]) throw new Error(tr('Choose a field type'));

    if (id && o.kind && o.kind !== cur.kind && cur.used)
      throw new Error(
        tr('The type cannot change after the field has values. Delete the values first or make a new field.')
      );

    const targets = [...new Set(o.targets || [])].filter((t) => F.TARGETS[t]);

    if (!targets.length) throw new Error(tr('Choose where the field applies'));

    const err = F.nameError(all, name, targets, id ? Number(id) : null);

    if (err) throw new Error(err);

    const options = F.cleanOptions(kind, o.options);

    if (cur && F.CHOICE[kind]) {
      const gone = cur.options.filter((x) => options.indexOf(x) < 0);

      if (gone.length) {
        const rows = db
          .prepare('SELECT value FROM field_values WHERE field_id = ?')
          .all(cur.id)
          .map((r) => F.parseValue(cur, r.value));
        const inUse = gone.filter((x) => rows.some((v) => (Array.isArray(v) ? v.indexOf(x) >= 0 : v === x)));

        if (inUse.length) throw new Error(tr('The option "{value}" is in use. Clear it on those pages first.', { value: inUse[0] }));
      }
    }

    return db.transaction(() => {
      let fid = id ? Number(id) : null;

      if (fid)
        db.prepare('UPDATE field_defs SET name = ?, kind = ?, options = ? WHERE id = ?').run(
          name,
          kind,
          options.length ? JSON.stringify(options) : null,
          fid
        );
      else {
        const pos = db.prepare('SELECT COALESCE(MAX(pos), -1) + 1 AS p FROM field_defs').get().p;
        fid = Number(
          db
            .prepare('INSERT INTO field_defs(name, kind, options, pos, created_at) VALUES (?,?,?,?,?)')
            .run(name, kind, options.length ? JSON.stringify(options) : null, pos, now()).lastInsertRowid
        );
      }

      db.prepare('DELETE FROM field_targets WHERE field_id = ?').run(fid);
      targets.forEach((t) => db.prepare('INSERT INTO field_targets(field_id, target) VALUES (?,?)').run(fid, t));
      return get(fid);
    })();
  }

  return {
    list: defs,
    create: (o) => save(o, null),
    update: (id, o) => save(o, id),
    remove(id) {
      db.prepare('DELETE FROM field_defs WHERE id = ?').run(Number(id));
    },
    reorder(ids) {
      db.transaction(() =>
        ids.forEach((id, i) => db.prepare('UPDATE field_defs SET pos = ? WHERE id = ?').run(i, Number(id)))
      )();
    },
    // The fields that apply to this page (by target) with their values.
    get(entity, id, target) {
      const vals = db
        .prepare('SELECT field_id, value FROM field_values WHERE entity = ? AND entity_id = ?')
        .all(entity, Number(id));
      return defs()
        .filter((d) => d.targets.includes(target))
        .map((d) => {
          const r = vals.find((v) => v.field_id === d.id);
          return { ...d, value: F.parseValue(d, r ? r.value : null) };
        });
    },
    set(fieldId, entity, id, value) {
      const d = get(fieldId);

      if (!d) throw new Error(tr('Field not found'));

      const v = F.cleanValue(d, value);

      if (v == null)
        db.prepare('DELETE FROM field_values WHERE field_id = ? AND entity = ? AND entity_id = ?').run(
          d.id,
          entity,
          Number(id)
        );
      else
        db.prepare(
          'INSERT INTO field_values(field_id, entity, entity_id, value) VALUES (?,?,?,?) ON CONFLICT(field_id, entity, entity_id) DO UPDATE SET value = excluded.value'
        ).run(d.id, entity, Number(id), v);
    },
    // Values of some fields for many pages at once (for board cards): { [entity id]: { [field id]: value } }.
    values(entity, ids, fieldIds) {
      const out = {},
        all = defs();

      if (!ids.length || !fieldIds.length) return out;

      const ph = ids.map(() => '?').join(','),
        fh = fieldIds.map(() => '?').join(',');
      db.prepare(
        `SELECT field_id, entity_id, value FROM field_values WHERE entity = ? AND entity_id IN (${ph}) AND field_id IN (${fh})`
      )
        .all(entity, ...ids, ...fieldIds)
        .forEach((r) => {
          (out[r.entity_id] = out[r.entity_id] || {})[r.field_id] = F.parseValue(
            all.find((d) => d.id === r.field_id),
            r.value
          );
        });
      return out;
    },
    purge(entity, ids) {
      ids.forEach((id) =>
        db.prepare('DELETE FROM field_values WHERE entity = ? AND entity_id = ?').run(entity, Number(id))
      );
    }
  };
};
