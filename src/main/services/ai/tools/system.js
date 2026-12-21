// Tools for wiki pages, settings and workspaces.
const { str, bool, oneOf, obj } = require('./schema');
const { clone } = require('./common');
const fs = require('fs');
const path = require('path');

// The only settings the assistant can change, and the values each accepts. Paths, keys, the vault, backups and the AI
// settings themselves are not on this list on purpose.
const CHANGEABLE = {
  tablesEnabled: { type: 'boolean', note: 'Tables on or off.' },
  wikiEnabled: { type: 'boolean', note: 'Wiki on or off.' },
  projectsEnabled: { type: 'boolean', note: 'Project management (start dates, Gantt) on or off.' },
  whiteboardsEnabled: { type: 'boolean', note: 'Whiteboards on or off.' },
  reminders: { type: 'boolean', note: 'Reminders at the top of the Dashboard.' },
  showAllSections: { type: 'boolean', note: 'Always show every sidebar section.' },
  mentionAddsPerson: { type: 'boolean', note: 'An @mention adds the person to the item.' },
  theme: { values: ['light', 'dark', 'solarized', 'system'], note: 'Colour theme.' },
  startView: { values: ['dashboard', 'board', 'calendar', 'all'], note: 'Page shown at start.' },
  sectionsLayout: { values: ['bottom', 'side'], note: 'Where page sections go.' },
  editorModes: { values: ['visual', 'markdown', 'both'], note: 'Which editor views are offered.' },
  docView: { values: ['list', 'tree', 'folder', 'detail'], note: 'Documents view.' },
  blockedCompletion: { values: ['warn', 'prevent'], note: 'Completing a blocked task.' },
  tableRowsPerPage: { values: [25, 50, 100, 250, 500], note: 'Rows per page in tables.' }
};

module.exports = function systemTools({ repos, config, templates }) {
  const { wiki } = repos;
  const needWiki = () => {
    if (!config.data.wikiEnabled) throw new Error('The wiki is switched off. Switch it on with set_setting (wikiEnabled) if the user agrees.');
  };

  return [
    {
      name: 'write_wiki_page',
      risk: 'write',
      description:
        'Creates or replaces a wiki page. The wiki and any missing parent pages are created. Pages are Markdown. Link other pages with [[Page title]].',
      schema: obj(
        { wiki: str('Wiki name.'), path: str('Page path, for example "Guides/Setup".'), text: str('Page text in Markdown.') },
        ['wiki', 'path', 'text']
      ),
      summary: (a) => 'Write wiki page "' + a.path + '" in ' + a.wiki,
      run(a) {
        needWiki();
        const made = [];

        if (!wiki.wikis().includes(a.wiki)) {
          wiki.createWiki(a.wiki);
          made.push({ wiki: a.wiki, whole: true });
        }

        const before = wiki.read(a.wiki, a.path),
          parts = a.path.split('/').filter(Boolean);
        let parent = '';

        for (const name of parts) {
          try {
            wiki.createPage(a.wiki, parent, name);
            made.push({ wiki: a.wiki, path: (parent ? parent + '/' : '') + name });
          } catch (e) {
            if (!/already exists/.test(e.message)) throw e;
          }

          parent = (parent ? parent + '/' : '') + name;
        }

        wiki.write(a.wiki, parent, a.text);
        return {
          result: { page: parent, created: made.length > 0 },
          undo: () => {
            if (made.length) {
              const first = made[0];

              if (first.whole) wiki.deleteWiki(first.wiki);
              else wiki.deletePage(first.wiki, first.path);
            } else wiki.write(a.wiki, parent, before);
          }
        };
      }
    },
    {
      name: 'set_setting',
      risk: 'risky',
      description:
        'Changes one app setting. Allowed: ' +
        Object.entries(CHANGEABLE)
          .map(([k, v]) => k + (v.values ? ' (' + v.values.join(', ') + ')' : ''))
          .join('; ') +
        '. The user approves each change.',
      schema: obj({ key: oneOf(Object.keys(CHANGEABLE), 'Setting.'), value: { type: 'string', description: 'New value. For on/off settings use true or false.' } }, ['key', 'value']),
      summary: (a) => 'Set ' + a.key + ' to ' + a.value,
      run(a) {
        const rule = CHANGEABLE[a.key];

        if (!rule) throw new Error('That setting cannot be changed by the assistant.');

        let v = a.value;

        if (rule.type === 'boolean') {
          if (!/^(true|false)$/i.test(String(v))) throw new Error('Use true or false.');

          v = String(v).toLowerCase() === 'true';
        } else {
          v = typeof rule.values[0] === 'number' ? Number(v) : String(v);

          if (!rule.values.includes(v)) throw new Error('Use one of: ' + rule.values.join(', ') + '.');
        }

        const old = clone(config.data[a.key]);
        config.save({ [a.key]: v });
        return {
          result: { key: a.key, value: v },
          settings: true,
          undo: () => config.save({ [a.key]: old })
        };
      }
    },
    {
      name: 'create_workspace',
      risk: 'write',
      description:
        'Creates a new workspace, empty or from a template (see list_templates). It does not switch to it: the user does that from the workspace menu.',
      schema: obj({ name: str('Workspace name.'), template: str('Template file from list_templates.'), withData: bool('Include the template\'s sample data (default true).') }, ['name']),
      summary: (a) => 'Create workspace "' + a.name + '"' + (a.template ? ' from a template' : ''),
      run(a) {
        if (a.template) templates.read(config.rootDir, a.template);

        const id = config.createWorkspace(a.name);

        if (a.template)
          fs.writeFileSync(
            path.join(config.workspaceDir(id), 'pending-template.json'),
            JSON.stringify({ file: a.template, withData: a.withData !== false })
          );

        return { result: { id, name: a.name.trim(), note: 'Switch to it from the workspace menu.' } };
      }
    }
  ];
};

module.exports.CHANGEABLE = CHANGEABLE;
