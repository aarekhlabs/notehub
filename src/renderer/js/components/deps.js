// Dependencies card on a task. One edge is stored; the other task sees the inverse:
// Blocked by <-> Blocks (hard), Waiting for <-> Awaited by (soft; the target can be a task).
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;
  const GROUPS = [
    ['blockedBy', NH.tr('Blocked by')],
    ['blocks', NH.tr('Blocks')],
    ['waitingFor', NH.tr('Waiting for')],
    ['awaitedBy', NH.tr('Awaited by')]
  ];

  NH.Dependencies = function (task, { onOpen, onChange, onGraph }) {
    const box = h('div', { class: 'card' });
    const due = (task.due_at || '').slice(0, 10);

    async function load() {
      draw(await api.deps.get(task.id));
    }
    const pick = (kind, only, title) =>
      NH.dialogs.linkPicker({
        title,
        excludeId: task.id,
        only,
        onPick: async (it) => {
          try {
            await api.deps.add({ taskId: task.id, targetId: it.id, kind });
            await load();
            onChange && onChange();
          } catch (e) {
            ui.fail(e);
          }
        }
      });
    const addMenu = (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      ui.menu(r.left, r.bottom, [
        { label: NH.tr('Blocked by a task\u2026'), onClick: () => pick('blocked_by', 'tasks', NH.tr('Blocked by')) },
        { label: NH.tr('Waiting for a task\u2026'), onClick: () => pick('waiting_for', 'tasks', NH.tr('Waiting for a task')) }
      ]);
    };
    // A blocker that is due after the task it blocks is worth a warning.
    const late = (group, r) =>
      !r.resolved &&
      r.due &&
      ((group === 'blockedBy' && due && due < r.due) || (group === 'blocks' && due && r.due < due));

    function draw(data) {
      clear(box);
      const total = GROUPS.reduce((n, [k]) => n + data[k].length, 0);
      box.append(
        h(
          'div',
          { class: 'row', style: { marginBottom: '8px' } },
          h('h3', { style: { margin: 0 } }, NH.tr('Dependencies{value}', { value: (total ? ' \u00b7 ' + total : '') })),
          h(
            'span',
            { class: 'row right', style: { gap: '6px' } },
            total && onGraph ? ui.iconBtn('graph', NH.tr('Show the dependency graph'), onGraph) : null,
            ui.iconBtn('item', NH.tr('Add a dependency'), addMenu)
          )
        )
      );
      GROUPS.forEach(([k, label]) => {
        if (!data[k].length) return;

        box.append(h('div', { class: 'eyebrow', style: { margin: '8px 0 4px' } }, label));
        data[k].forEach((r) =>
          box.append(
            h(
              'div',
              { class: 'linkrow', onclick: () => onOpen(r.id) },
              ui.typeBadge(r.type),
              h('span', { class: 't' }, r.title),
              r.resolved
                ? ui.pill('done', 'ok')
                : r.due
                  ? ui.dueChip({ due_at: r.due, done: false })
                  : null,
              late(k, r) ? ui.pill(k === 'blocks' ? NH.tr('due before this') : NH.tr('due before it'), 'today') : null,
              h(
                'button',
                {
                  class: 'xbtn',
                  title: NH.tr('Remove dependency'),
                  'aria-label': NH.tr('Remove dependency'),
                  onclick: async (e) => {
                    e.stopPropagation();

                    try {
                      await api.deps.remove(r.depId);
                      await load();
                      onChange && onChange();
                    } catch (err) {
                      ui.fail(err);
                    }
                  }
                },
                '\u00d7'
              )
            )
          )
        );
      });

      if (!total)
        box.append(
          h(
            'div',
            { class: 'm sm' },
            NH.tr('None. Blocked by: this task cannot finish until another one does. Waiting for: it expects another task first. The other task shows the opposite side, and removing it from either side removes it from both.')
          )
        );
    }
    load();
    return box;
  };
})();
