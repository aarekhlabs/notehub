// Tools that only read. They never change anything and never need approval.
const { str, num, bool, oneOf, obj } = require('./schema');
const { U, clip, brief, needItem } = require('./common');

// The settings the assistant may read: no paths, no keys, nothing about the vault.
const READABLE_SETTINGS = [
  'theme',
  'language',
  'startView',
  'reminders',
  'showAllSections',
  'sectionsLayout',
  'editorModes',
  'docView',
  'tableRowsPerPage',
  'whiteboardsEnabled',
  'tablesEnabled',
  'wikiEnabled',
  'projectsEnabled',
  'mentionAddsPerson',
  'blockedCompletion',
  'calendarTypes'
];

// A table definition as the model sees it: key, label, type, options, and nested fields.
const fieldList = (fields) =>
  fields.map((f) => ({
    key: f.key,
    label: f.label,
    type: f.type,
    options: f.options && f.options.length ? f.options : undefined,
    fields: f.fields ? fieldList(f.fields) : undefined
  }));

module.exports = function readTools({ repos, config, templates }) {
  const lists = () => repos.tree.list().map((l) => ({ id: l.id, kind: l.kind, path: l.path || l.name, count: l.count }));

  return [
    {
      name: 'get_overview',
      risk: 'read',
      description:
        'Describes the open workspace: today\'s date, the lists and folders (with ids), tags, people, tables, wikis, counts of items by type, and which optional features are switched on. Call this first when you need to know the structure.',
      schema: obj({}),
      summary: () => 'Looked at the workspace',
      run() {
        const dash = repos.dashboard();
        return {
          result: {
            workspace: config.workspace.name,
            today: U.dayKey(),
            counts: dash.counts,
            lists: lists(),
            tags: repos.taxonomy.tags.list().map((t) => ({ name: t.name, count: t.count })),
            people: repos.taxonomy.people.list().map((p) => ({ id: p.id, name: p.name })),
            tables: repos.tables.list().map((t) => ({ id: t.item, name: t.name })),
            wikis: config.data.wikiEnabled ? repos.wiki.wikis() : [],
            features: {
              tables: !!config.data.tablesEnabled,
              wiki: !!config.data.wikiEnabled,
              projects: !!config.data.projectsEnabled,
              whiteboards: config.data.whiteboardsEnabled !== false
            }
          }
        };
      }
    },
    {
      name: 'search',
      risk: 'read',
      description: 'Searches notes, tasks, links, documents and lists by words. Returns up to 20 matches.',
      schema: obj({ query: str('Words to look for.'), type: oneOf(['note', 'task', 'link', 'document', 'whiteboard', 'table'], 'Only this type.') }, ['query']),
      summary: (a) => 'Searched for "' + a.query + '"',
      run(a) {
        const rows = repos.search.query(a.query, a.type ? { type: a.type } : {});
        const nodes = a.type ? [] : repos.tree.searchNodes(a.query);
        const found = [
          ...nodes.map((n) => ({ kind: n.type || 'list', id: n.id, name: n.title || n.name })),
          ...rows.map(brief)
        ];
        return { result: found.slice(0, 20) };
      }
    },
    {
      name: 'list_items',
      risk: 'read',
      description:
        'Lists items with filters, newest change first. Use it for questions such as what is overdue, what is in a list, or what has a tag.',
      schema: obj({
        listId: num('Only items in this list (id from get_overview). Links and documents are in no list.'),
        type: oneOf(['note', 'task', 'link', 'document', 'whiteboard', 'table'], 'Only this type.'),
        tag: str('Only items with this tag (no #).'),
        done: bool('For tasks: true for finished, false for open.'),
        due: oneOf(['overdue', 'today', 'week'], 'Tasks due in this window.'),
        limit: num('At most this many (default 30, up to 100).')
      }),
      summary: () => 'Listed items',
      run(a) {
        const f = { limit: Math.min(100, Math.max(1, a.limit || 30)) };

        if (a.listId === 0) f.listId = 'none';
        else if (a.listId) f.listId = a.listId;

        if (a.type) f.type = a.type;

        if (a.tag) f.tag = String(a.tag).replace(/^#/, '');

        if (a.done !== undefined) f.done = a.done;

        if (a.due) f.due = a.due;

        if (a.due) f.order = 'due';

        return { result: repos.items.list(f).map(brief) };
      }
    },
    {
      name: 'read_item',
      risk: 'read',
      description:
        'Reads one item: its text (Markdown), dates, tags, people and checklist. For a table it also lists the fields and the row count. Files kept in the vault cannot be read.',
      schema: obj({ id: num('Item id.'), maxChars: num('Longest text to return (default 6000).') }, ['id']),
      summary: (a) => 'Read item ' + a.id,
      run(a) {
        const it = needItem(repos, a.id);

        if (it.document && it.document.storage_mode === 'vault') throw new Error('This file is in the vault. The assistant cannot read it.');

        const out = {
          ...brief(it),
          body: clip(it.body, Math.min(20000, a.maxChars || 6000)),
          people: (it.people || []).map((p) => p.name),
          checklist: it.type === 'task' ? repos.tasks.checklist.list(it.id).map((c) => ({ id: c.id, text: c.text, done: !!c.done })) : undefined
        };

        if (it.type === 'table') {
          const t = repos.tables.open(it.id, it.title);
          out.fields = fieldList(t.def.fields);
          out.rowCount = t.data.rows.length;
        }

        if (it.document) out.file = { name: it.document.file_name, size: it.document.size };

        return { result: JSON.parse(JSON.stringify(out)) };
      }
    },
    {
      name: 'read_table',
      risk: 'read',
      description: 'Reads rows of a table, with the field definitions. Rows are returned 50 at a time.',
      schema: obj({ id: num('Table item id.'), offset: num('First row to return (default 0).'), limit: num('Rows to return (default 50, up to 100).') }, ['id']),
      summary: (a) => 'Read table ' + a.id,
      run(a) {
        const it = needItem(repos, a.id);

        if (it.type !== 'table') throw new Error('Item ' + a.id + ' is not a table.');

        const t = repos.tables.open(it.id, it.title),
          offset = Math.max(0, a.offset || 0),
          limit = Math.min(100, Math.max(1, a.limit || 50));
        return {
          result: {
            name: t.name,
            fields: fieldList(t.def.fields),
            total: t.data.rows.length,
            offset,
            rows: t.data.rows.slice(offset, offset + limit),
            charts: t.charts.map((c) => c.chart && c.chart.name)
          }
        };
      }
    },
    {
      name: 'read_wiki',
      risk: 'read',
      description: 'Without arguments lists the wikis. With a wiki, shows its page tree. With a wiki and a page path (for example "Guides/Setup"), returns the page text.',
      schema: obj({ wiki: str('Wiki name.'), path: str('Page path inside the wiki.') }),
      summary: (a) => (a.path ? 'Read wiki page ' + a.path : 'Looked at the wikis'),
      run(a) {
        if (!config.data.wikiEnabled) throw new Error('The wiki is switched off.');

        if (!a.wiki) return { result: repos.wiki.wikis() };

        if (!a.path) return { result: repos.wiki.tree(a.wiki) };

        return { result: clip(repos.wiki.read(a.wiki, a.path), 8000) };
      }
    },
    {
      name: 'get_settings',
      risk: 'read',
      description: 'Returns the settings the assistant is allowed to see and change.',
      schema: obj({}),
      summary: () => 'Read settings',
      run() {
        const out = {};
        READABLE_SETTINGS.forEach((k) => {
          out[k] = config.data[k];
        });
        return { result: out };
      }
    },
    {
      name: 'list_templates',
      risk: 'read',
      description: 'Lists the workspace templates that can be used to start a new workspace.',
      schema: obj({}),
      summary: () => 'Listed templates',
      run: () => ({ result: templates.list(config.rootDir).map((t) => ({ file: t.file, name: t.name, description: t.description })) })
    }
  ];
};

module.exports.READABLE_SETTINGS = READABLE_SETTINGS;
