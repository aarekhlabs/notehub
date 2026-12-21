// Tools that create and change items, lists and people.
// Every tool returns { result, undo }. `undo` puts things back as they were (kept until the app closes).
const { str, num, bool, oneOf, arr, obj } = require('./schema');
const { brief, day, needItem } = require('./common');

const ITEM_TYPES = ['note', 'task', 'link', 'whiteboard'];

module.exports = function itemTools({ repos, config }) {
  const { items, tree, tasks, taxonomy } = repos;

  // The fields update_item can change, in the names the app uses.
  const values = (it) => ({
    title: it.title,
    body: it.body,
    url: it.url || '',
    listId: it.list_id || '',
    due: it.due_at || '',
    start: it.start_at || '',
    milestones: it.milestones || [],
    done: !!it.done,
    tags: it.tags
  });

  return [
    {
      name: 'create_list',
      risk: 'write',
      description: 'Creates a list (holds items) or a folder (holds lists and folders). Lists nest inside folders.',
      schema: obj(
        {
          name: str('Name, sentence case. A list named General is where new items go; a folder cannot be named General.'),
          kind: oneOf(['list', 'folder'], 'Default list.'),
          parentId: num('Folder to put it in (id from get_overview). Leave out for the top level.')
        },
        ['name']
      ),
      summary: (a) => 'Create ' + (a.kind === 'folder' ? 'folder' : 'list') + ' "' + a.name + '"',
      run(a) {
        const made = tree.create({ name: a.name, kind: a.kind, parentId: a.parentId });
        return { result: { id: made.id, name: made.name, kind: made.kind }, undo: () => tree.remove(made.id) };
      }
    },
    {
      name: 'create_item',
      risk: 'write',
      description:
        'Creates a note, task, link or whiteboard. Without a listId a note, task or whiteboard goes to the top-level General list. Write the body in Markdown. Use this to write reports as notes. Tables have their own tool.',
      schema: obj(
        {
          type: oneOf(ITEM_TYPES, 'Default note.'),
          title: str('Title.'),
          body: str('Text in Markdown.'),
          listId: num('List id (a list, not a folder).'),
          due: str('Due date, YYYY-MM-DD (tasks).'),
          url: str('Address (links).'),
          tags: arr(str('A tag, one word, no #.'), 'Tags.')
        },
        ['title']
      ),
      summary: (a) => 'Create ' + (a.type || 'note') + ' "' + a.title + '"',
      run(a) {
        const type = a.type || 'note';

        if (type === 'whiteboard' && config.data.whiteboardsEnabled === false) throw new Error('Whiteboards are switched off.');

        const it = items.create({
          type,
          title: a.title,
          body: a.body,
          listId: a.listId,
          due: day(a.due, 'due'),
          url: a.url,
          tags: a.tags
        });
        return { result: brief(it), undo: () => repos.removeItem(it.id) };
      }
    },
    {
      name: 'update_item',
      risk: 'write',
      description:
        'Changes an item: title, text (replaces all of it), dates, task milestones (replaces all), done, list (moves it), tags (replaces all), url. Send only what changes. To add to a note without replacing it, use append_to_item.',
      schema: obj(
        {
          id: num('Item id.'),
          title: str('New title.'),
          body: str('New text, replacing the old.'),
          due: str('YYYY-MM-DD, or empty to clear.'),
          start: str('Start date, YYYY-MM-DD, or empty to clear.'),
          milestones: arr(
            obj({ date: str('YYYY-MM-DD, between the start and due dates.'), label: str('Optional name.') }, ['date']),
            'Tasks: every milestone the task should have (an empty list removes them).'
          ),
          done: bool('Mark a task finished or open.'),
          listId: num('Move to this list.'),
          tags: arr(str('A tag.'), 'All tags the item should have.'),
          url: str('New address.')
        },
        ['id']
      ),
      summary: (a) => 'Change item ' + a.id + (a.title ? ' ("' + a.title + '")' : ''),
      run(a) {
        const it = needItem(repos, a.id),
          before = values(it),
          patch = {};

        for (const k of ['title', 'body', 'url', 'done', 'tags']) if (a[k] !== undefined) patch[k] = a[k];

        if (a.milestones !== undefined) {
          if (it.type !== 'task') throw new Error('Only tasks have milestones.');

          patch.milestones = a.milestones.map((m) => ({ date: day(m.date, 'milestone date'), label: m.label || '' }));
        }

        for (const k of ['due', 'start']) if (a[k] !== undefined) patch[k] = day(a[k], k);

        if (a.listId !== undefined) patch.listId = a.listId === 0 ? '' : a.listId;

        const keys = Object.keys(patch);

        if (!keys.length) throw new Error('Nothing to change.');

        const after = items.update(it.id, patch);

        if (it.type === 'table' && patch.title) repos.tables.ensure(it.id, patch.title);

        const old = {};
        keys.forEach((k) => {
          old[k] = before[k];
        });
        return { result: brief(after), undo: () => items.update(it.id, old) };
      }
    },
    {
      name: 'append_to_item',
      risk: 'write',
      description: 'Adds Markdown text at the end of a note or task, keeping what is already there.',
      schema: obj({ id: num('Item id.'), text: str('Markdown to add.') }, ['id', 'text']),
      summary: (a) => 'Add text to item ' + a.id,
      run(a) {
        const it = needItem(repos, a.id),
          old = it.body || '';
        items.update(it.id, { body: old ? old.replace(/\s+$/, '') + '\n\n' + a.text : a.text });
        return { result: { id: it.id, added: a.text.length }, undo: () => items.update(it.id, { body: old }) };
      }
    },
    {
      name: 'delete_item',
      risk: 'risky',
      description: 'Deletes an item for good. Only when the user asked for it.',
      schema: obj({ id: num('Item id.') }, ['id']),
      summary: (a) => 'Delete item ' + a.id,
      run(a) {
        const it = needItem(repos, a.id),
          copy = {
            type: it.type,
            title: it.title,
            body: it.body,
            url: it.url,
            listId: it.list_id,
            due: it.due_at,
            tags: it.tags
          };
        repos.removeItem(it.id);
        // Notes, tasks and links come back as a new copy. Files, tables and drawings cannot be restored.
        const plain = ['note', 'task', 'link'].includes(it.type);
        return { result: { deleted: it.id, title: it.title }, undo: plain ? () => items.create(copy) : null };
      }
    },
    {
      name: 'add_checklist',
      risk: 'write',
      description: 'Adds checklist lines to a task.',
      schema: obj({ taskId: num('Task id.'), lines: arr(str('One checklist line.'), 'Lines to add.') }, ['taskId', 'lines']),
      summary: (a) => 'Add ' + a.lines.length + ' checklist lines to item ' + a.taskId,
      run(a) {
        const task = needItem(repos, a.taskId);

        if (task.type !== 'task') throw new Error('Checklists belong to tasks.');

        const made = a.lines.slice(0, 50).map((t) => tasks.checklist.add(task.id, t));
        return {
          result: { added: made.length },
          undo: () => made.forEach((c) => c && c.id && tasks.checklist.remove(c.id))
        };
      }
    },
    {
      name: 'link_items',
      risk: 'write',
      description: 'Links two items. "related" shows on both; "previous" means the first comes before the second.',
      schema: obj(
        { fromId: num('First item id.'), toId: num('Second item id.'), kind: oneOf(['manual', 'related', 'previous'], 'Default related.') },
        ['fromId', 'toId']
      ),
      summary: (a) => 'Link items ' + a.fromId + ' and ' + a.toId,
      run(a) {
        needItem(repos, a.fromId);
        needItem(repos, a.toId);
        items.addLink(a.fromId, a.toId, a.kind || 'related');
        return { result: { linked: true }, undo: () => items.removeLink(a.fromId, a.toId) };
      }
    },
    {
      name: 'create_person',
      risk: 'write',
      description: 'Adds a person, who can then be mentioned in items.',
      schema: obj({ name: str('Full name.') }, ['name']),
      summary: (a) => 'Add person "' + a.name + '"',
      run(a) {
        const p = taxonomy.people.create({ name: a.name });
        return { result: { id: p.id, name: p.name } };
      }
    }
  ];
};
