// Shared helpers for the assistant's tools.
const U = require('../../../../shared/util');

const clone = (v) => JSON.parse(JSON.stringify(v));
// Long text is cut so one tool result cannot fill the model's context (and the user's bill).
const clip = (text, max) => {
  const s = String(text == null ? '' : text);
  return s.length > max ? s.slice(0, max) + '\n[cut: ' + (s.length - max) + ' more characters]' : s;
};
// Items as the model sees them: short, with only what is set.
const brief = (it) => {
  const out = {
    id: it.id,
    type: it.type,
    title: it.title,
    done: it.type === 'task' ? !!it.done : undefined,
    due: it.due_at || undefined,
    listId: it.list_id || undefined,
    tags: it.tags && it.tags.length ? it.tags : undefined,
    url: it.url || undefined
  };
  return JSON.parse(JSON.stringify(out));
};
const day = (value, name) => {
  if (value === undefined || value === null || value === '') return value;

  if (!/^\d{4}-\d{2}-\d{2}/.test(String(value))) throw new Error('"' + name + '" must be a date like 2026-03-31.');

  return String(value);
};
const needItem = (repos, id) => {
  const it = repos.items.get(Number(id));

  if (!it) throw new Error('No item with id ' + id + '.');

  return it;
};

module.exports = { U, clone, clip, brief, day, needItem };
