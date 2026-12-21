const { tr } = require('../../shared/i18n');
const fs = require('fs');
const path = require('path');
const U = require('../../shared/util');

// Writes a readable markdown snapshot of a list or folder (and everything it really contains) into <base>/lists/.
// SQLite stays the source of truth. Images and files referenced as nh://res/ID are copied to lists/assets/ and the links rewritten.
module.exports = function exportList({ config, tree, items, documents, tasks }, id) {
  const flat = tree.flatten(id);

  if (!flat.length) throw new Error(tr('List not found'));

  const assets = path.join(config.dir('lists'), 'assets');
  const fix = (body) =>
    String(body || '')
      .replace(/\[([^\]]*)\]\(nh:\/\/node\/\d+\)/g, '$1')
      .replace(/(!?)\[([^\]]*)\]\(nh:\/\/res\/(\d+)\)/g, (m, bang, label, rid) => {
        const d = documents.rowOf(Number(rid));

        if (!d) return label;

        if (d.storage_mode === 'vault') return '*' + label + ' (sensitive, not exported)*';

        const src = documents.absPath(d);

        if (!fs.existsSync(src)) return label + ' (file missing)';

        fs.mkdirSync(assets, { recursive: true });
        const name = rid + '-' + d.file_name.replace(/[^\w.\- ]/g, '_');
        fs.copyFileSync(src, path.join(assets, name));
        return bang + '[' + label + '](assets/' + encodeURI(name) + ')';
      });
  const line = (i) => {
    const meta = [
      i.due_at ? 'due ' + U.fmtDate(i.due_at) : '',
      i.tags.map((t) => '#' + t).join(' '),
      i.people.map((p) => p.name).join(', ')
    ]
      .filter(Boolean)
      .join(' \u00b7 ');
    const sub =
      i.type === 'task' && i.checklist && i.checklist.total && tasks
        ? '\n' +
          tasks.checklist
            .list(i.id)
            .map((c) => `  - [${c.done ? 'x' : ' '}] ${c.text}`)
            .join('\n')
        : '';
    return i.type === 'task'
      ? `- [${i.done ? 'x' : ' '}] ${i.title}${meta ? ' (' + meta + ')' : ''}${sub}`
      : i.type === 'link'
        ? `- [${i.title}](${i.url || ''})`
        : `- ${i.title}${i.document ? ' (' + i.document.file_name + ')' : ''}`;
  };
  let md = '';

  for (const n of flat) {
    const h = (d) => '#'.repeat(Math.min(6, n.depth + d));
    md += `${h(1)} ${n.name}\n\n`;

    if (n.notes) md += fix(n.notes) + '\n\n';

    if (n.kind === 'list') {
      const all = items.list({ listId: n.id, order: 'tasks' });

      for (const t of Object.keys(U.TYPES)) {
        const group = all.filter((i) => i.type === t);

        if (!group.length) continue;

        md += `${h(2)} ${U.TYPES[t].plural}\n\n${group.map(line).join('\n')}\n\n`;

        if (t === 'note')
          md +=
            group
              .filter((x) => x.body)
              .map((x) => `${h(3)} ${x.title}\n\n${fix(x.body)}\n`)
              .join('\n') + '\n';
      }
    }

    if (n.aliases.length) md += `Shortcuts: ${n.aliases.join(', ')}\n\n`;
  }

  const file = path.join(config.dir('lists'), flat[0].name.replace(/[^\w.\- ]/g, '_') + '.md');
  fs.writeFileSync(file, md);
  return { path: file };
};
