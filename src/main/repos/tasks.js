const { tr } = require('../../shared/i18n');
const D = require('../../shared/deps');
const U = require('../../shared/util');

// Checklists (internal to a task, never separate tasks) and task dependencies.
module.exports = function createTasks(db, search) {
  const now = () => new Date().toISOString();
  const one = (id) => db.prepare('SELECT id, type, title, done, due_at FROM items WHERE id = ?').get(id);
  const CHK = 'SELECT id, task_id, text, done, pos FROM task_checklist';
  const clean = (r) => ({ ...r, done: !!r.done });

  const checklist = {
    list(taskId) {
      return db
        .prepare(CHK + ' WHERE task_id = ? ORDER BY pos, id')
        .all(Number(taskId))
        .map(clean);
    },
    add(taskId, text, o = {}) {
      taskId = Number(taskId);
      const t = String(text || '')
        .trim()
        .slice(0, 300);

      if (!t) throw new Error(tr('Write something for the checklist item'));

      if (!db.prepare("SELECT 1 FROM items WHERE id = ? AND type = 'task'").get(taskId))
        throw new Error(tr('Checklists belong to tasks'));

      const pos =
        o.pos != null
          ? o.pos
          : db.prepare('SELECT COALESCE(MAX(pos), -1) + 1 AS p FROM task_checklist WHERE task_id = ?').get(taskId).p;
      const id = Number(
        db
          .prepare('INSERT INTO task_checklist(task_id, text, done, pos, created_at) VALUES (?,?,?,?,?)')
          .run(taskId, t, o.done ? 1 : 0, pos, now()).lastInsertRowid
      );
      search.reindex(taskId);
      return clean(db.prepare(CHK + ' WHERE id = ?').get(id));
    },
    update(id, patch) {
      const r = db.prepare('SELECT * FROM task_checklist WHERE id = ?').get(Number(id));

      if (!r) throw new Error(tr('Checklist item not found'));

      if (patch.text !== undefined) {
        const t = String(patch.text).trim().slice(0, 300);

        if (!t) throw new Error(tr('Write something for the checklist item'));

        db.prepare('UPDATE task_checklist SET text = ? WHERE id = ?').run(t, r.id);
      }

      if (patch.done !== undefined)
        db.prepare('UPDATE task_checklist SET done = ? WHERE id = ?').run(patch.done ? 1 : 0, r.id);

      search.reindex(r.task_id);
      return clean(db.prepare(CHK + ' WHERE id = ?').get(r.id));
    },
    remove(id) {
      const r = db.prepare('SELECT * FROM task_checklist WHERE id = ?').get(Number(id));

      if (!r) return null;

      db.prepare('DELETE FROM task_checklist WHERE id = ?').run(r.id);
      search.reindex(r.task_id);
      return clean(r);
    },
    reorder(taskId, ids) {
      db.transaction(() =>
        ids.forEach((id, i) =>
          db
            .prepare('UPDATE task_checklist SET pos = ? WHERE id = ? AND task_id = ?')
            .run(i, Number(id), Number(taskId))
        )
      )();
      return checklist.list(taskId);
    }
  };

  const row = (r, depId, kind) => {
    const due = r.due_at;
    return {
      depId,
      kind,
      id: r.id,
      type: r.type,
      title: r.title,
      done: !!r.done,
      due: due ? due.slice(0, 10) : null,
      resolved: !!r.done
    };
  };
  const SEL =
    'SELECT d.id AS depId, d.kind, i.id, i.type, i.title, i.done, i.due_at FROM task_deps d JOIN items i ON i.id = ';

  const deps = {
    // blockedBy / waitingFor: what this task depends on. blocks / awaitedBy: the same edges seen from the other task.
    get(taskId) {
      taskId = Number(taskId);
      const out = { blockedBy: [], blocks: [], waitingFor: [], awaitedBy: [] };
      db.prepare(SEL + 'd.target_id WHERE d.task_id = ? ORDER BY i.title')
        .all(taskId)
        .forEach((r) => out[r.kind === 'blocked_by' ? 'blockedBy' : 'waitingFor'].push(row(r, r.depId, r.kind)));
      db.prepare(SEL + 'd.task_id WHERE d.target_id = ? ORDER BY i.title')
        .all(taskId)
        .forEach((r) => out[r.kind === 'blocked_by' ? 'blocks' : 'awaitedBy'].push(row(r, r.depId, r.kind)));
      return out;
    },
    add({ taskId, targetId, kind }) {
      taskId = Number(taskId);
      targetId = Number(targetId);

      if (!['blocked_by', 'waiting_for'].includes(kind)) throw new Error(tr('Unknown dependency type'));

      const t = one(taskId),
        x = one(targetId);

      if (!t || t.type !== 'task') throw new Error(tr('Only tasks can have dependencies'));

      if (!x) throw new Error(tr('Not found'));

      if (taskId === targetId) throw new Error(tr('A task cannot depend on itself'));

      if (kind === 'blocked_by' && x.type !== 'task') throw new Error(tr('A task can only be blocked by another task'));

      if (x.type !== 'task') throw new Error(tr('Choose a task'));

      const edges = db.prepare('SELECT task_id, target_id FROM task_deps').all();

      if (edges.some((e) => e.task_id === taskId && e.target_id === targetId)) throw new Error(tr('Already added'));

      if (D.wouldLoop(edges, taskId, targetId))
        throw new Error(tr('That would create a loop: "{title}" already depends on this task', { title: x.title }));

      db.prepare('INSERT INTO task_deps(task_id, target_id, kind, created_at) VALUES (?,?,?,?)').run(
        taskId,
        targetId,
        kind,
        now()
      );
    },
    remove(depId) {
      db.prepare('DELETE FROM task_deps WHERE id = ?').run(Number(depId));
    },
    // The "blocked by" links among these tasks (for the Gantt arrows): [{ task, blocker }].
    edges(ids) {
      ids = (ids || []).map(Number).filter(Boolean);

      if (!ids.length) return [];

      const ph = ids.map(() => '?').join(',');
      return db
        .prepare(
          `SELECT task_id AS task, target_id AS blocker FROM task_deps WHERE kind = 'blocked_by' AND task_id IN (${ph}) AND target_id IN (${ph})`
        )
        .all(...ids, ...ids);
    },
    // Open "blocked by" tasks. Used to warn (or refuse) when completing a blocked task.
    openBlockers(taskId) {
      return db
        .prepare(
          "SELECT i.id, i.title FROM task_deps d JOIN items i ON i.id = d.target_id WHERE d.task_id = ? AND d.kind = 'blocked_by' AND i.done = 0"
        )
        .all(Number(taskId));
    },
    // The chain: everything this task depends on, and everything that depends on it, to `depth` levels (all if empty).
    graph(taskId, depth) {
      taskId = Number(taskId);
      const edges = db.prepare('SELECT task_id, target_id, kind FROM task_deps').all(),
        max = depth ? Number(depth) : 40,
        ids = new Set([taskId]);
      const walk = (up) => {
        let frontier = [taskId];

        for (let d = 0; d < max && frontier.length; d++) {
          const next = [];
          edges.forEach((e) =>
            frontier.forEach((f) => {
              const from = up ? e.task_id : e.target_id,
                to = up ? e.target_id : e.task_id;

              if (from === f && !ids.has(to) && ids.size < 60) {
                ids.add(to);
                next.push(to);
              }
            })
          );
          frontier = next;
        }
      };
      walk(true);
      walk(false);
      const today = U.dayKey();
      const nodes = [...ids].map((id) => {
        const r = one(id),
          due = r.due_at;
        return {
          id,
          title: r.title,
          type: r.type,
          done: !!r.done,
          overdue: r.type === 'task' && !r.done && !!due && due.slice(0, 10) < today,
          blocked: r.type === 'task' && deps.openBlockers(id).length > 0,
          center: id === taskId
        };
      });
      return {
        center: taskId,
        nodes,
        edges: edges
          .filter((e) => ids.has(e.task_id) && ids.has(e.target_id))
          .map((e) => ({ from: e.target_id, to: e.task_id, kind: e.kind }))
      };
    }
  };

  return { checklist, deps };
};
