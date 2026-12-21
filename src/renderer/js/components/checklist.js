// Checklist card on a task: items with a checkbox, edit, delete, and reorder (drag the handle, or the up and down buttons).
// A checklist belongs to the task. Its items are never tasks of their own.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    ui = NH.ui,
    api = NH.api;

  NH.Checklist = function (task, { onSummary }) {
    const box = h('div', { class: 'card' });
    let rows = [],
      drafting = false,
      dragId = null;
    const summary = () => onSummary && onSummary();
    const saveOrder = async () => {
      rows = await api.checklist.reorder(
        task.id,
        rows.map((r) => r.id)
      );
    };
    async function load() {
      rows = await api.checklist.list(task.id);
      draw();
    }
    async function move(i, d) {
      const j = i + d;

      if (j < 0 || j >= rows.length) return;

      const a = rows.slice();
      [a[i], a[j]] = [a[j], a[i]];
      rows = a;
      draw();
      await saveOrder();
    }
    async function remove(r, i) {
      try {
        await api.checklist.delete(r.id);
      } catch (e) {
        return ui.fail(e);
      }

      rows = rows.filter((x) => x.id !== r.id);
      draw();
      summary();
      ui.toast(NH.tr('Removed "{text}"', { text: r.text }), false, {
        label: NH.tr('Undo'),
        onClick: async () => {
          try {
            const made = await api.checklist.add(task.id, r.text, { done: r.done });
            const a = (await api.checklist.list(task.id)).filter((x) => x.id !== made.id);
            a.splice(Math.min(i, a.length), 0, made);
            rows = a;
            await saveOrder();
            draw();
            summary();
          } catch (e) {
            ui.fail(e);
          }
        }
      });
    }
    async function add(text) {
      const t = text.trim();

      if (!t) return false;

      try {
        rows = [...rows, await api.checklist.add(task.id, t)];
      } catch (e) {
        ui.fail(e);
        return false;
      }

      summary();
      return true;
    }

    function rowEl(r, i) {
      const el = h('div', { class: 'chk-row' + (r.done ? ' done' : ''), 'data-id': String(r.id) });
      const grip = h('span', { class: 'chk-grip', title: NH.tr('Drag to reorder'), 'aria-hidden': 'true' }, '\u22ee\u22ee');
      grip.addEventListener('mousedown', () => {
        el.draggable = true;
      });
      grip.addEventListener('mouseup', () => {
        el.draggable = false;
      });
      el.addEventListener('dragstart', (e) => {
        dragId = r.id;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/nh-chk', String(r.id));
      });
      el.addEventListener('dragend', () => {
        el.draggable = false;
        dragId = null;
        box.querySelectorAll('.drop-above,.drop-below').forEach((x) => x.classList.remove('drop-above', 'drop-below'));
      });
      el.addEventListener('dragover', (e) => {
        if (dragId == null || dragId === r.id) return;

        e.preventDefault();
        const rect = el.getBoundingClientRect(),
          below = e.clientY > rect.top + rect.height / 2;
        el.classList.toggle('drop-below', below);
        el.classList.toggle('drop-above', !below);
      });
      el.addEventListener('dragleave', () => el.classList.remove('drop-above', 'drop-below'));
      el.addEventListener('drop', async (e) => {
        e.preventDefault();

        if (dragId == null || dragId === r.id) return;

        const below = el.classList.contains('drop-below'),
          a = rows.filter((x) => x.id !== dragId),
          from = rows.find((x) => x.id === dragId);
        a.splice(a.findIndex((x) => x.id === r.id) + (below ? 1 : 0), 0, from);
        rows = a;
        draw();
        await saveOrder();
      });
      const text = h('input', {
        type: 'text',
        class: 'chk-text',
        value: r.text,
        maxlength: 300,
        'aria-label': NH.tr('Checklist item'),
        onchange: async (e) => {
          const v = e.target.value.trim();

          if (!v) {
            e.target.value = r.text;
            return;
          }

          try {
            await api.checklist.update(r.id, { text: v });
            r.text = v;
          } catch (err) {
            ui.fail(err);
          }
        },
        onkeydown: (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.target.blur();
            drafting = true;
            draw();
          } else if (e.altKey && e.key === 'ArrowUp') {
            e.preventDefault();
            move(i, -1);
          } else if (e.altKey && e.key === 'ArrowDown') {
            e.preventDefault();
            move(i, 1);
          }
        }
      });
      el.append(
        grip,
        h('input', {
          type: 'checkbox',
          checked: r.done,
          'aria-label': NH.tr('Done'),
          onchange: async (e) => {
            try {
              await api.checklist.update(r.id, { done: e.target.checked });
              r.done = e.target.checked;
              draw();
              summary();
            } catch (err) {
              ui.fail(err);
            }
          }
        }),
        text,
        h(
          'button',
          {
            class: 'chk-mv',
            type: 'button',
            title: NH.tr('Move up'),
            'aria-label': NH.tr('Move up'),
            disabled: i === 0,
            onclick: () => move(i, -1)
          },
          '\u2191'
        ),
        h(
          'button',
          {
            class: 'chk-mv',
            type: 'button',
            title: NH.tr('Move down'),
            'aria-label': NH.tr('Move down'),
            disabled: i === rows.length - 1,
            onclick: () => move(i, 1)
          },
          '\u2193'
        ),
        h(
          'button',
          {
            class: 'xbtn',
            type: 'button',
            title: NH.tr('Delete item'),
            'aria-label': NH.tr('Delete item'),
            onclick: () => remove(r, i)
          },
          '\u00d7'
        )
      );
      return el;
    }

    function draw() {
      clear(box);
      const done = rows.filter((r) => r.done).length;
      box.append(
        h(
          'div',
          { class: 'row', style: { marginBottom: '8px' } },
          h('h3', { style: { margin: 0 } }, NH.tr('Checklist{value}', { value: (rows.length ? ' \u00b7 ' + done + '/' + rows.length : '') })),
          h(
            'span',
            { class: 'right' },
            ui.iconBtn('item', NH.tr('Add a checklist item'), () => {
              drafting = true;
              draw();
            })
          )
        )
      );

      if (rows.length)
        box.append(
          h('div', { class: 'chk-bar' }, h('span', { style: { width: Math.round((done / rows.length) * 100) + '%' } }))
        );

      rows.forEach((r, i) => box.append(rowEl(r, i)));

      if (drafting) {
        const input = h('input', {
          type: 'text',
          class: 'chk-text',
          placeholder: NH.tr('Add an item and press Enter'),
          maxlength: 300,
          'aria-label': NH.tr('New checklist item')
        });
        input.addEventListener('keydown', async (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();

            if (await add(input.value)) {
              draw();
            }
          } else if (e.key === 'Escape') {
            drafting = false;
            draw();
          }
        });
        input.addEventListener('blur', () => {
          if (!input.value.trim()) {
            drafting = false;
            setTimeout(draw, 0);
          }
        });
        box.append(
          h(
            'div',
            { class: 'chk-row' },
            h('span', { class: 'chk-grip', style: { visibility: 'hidden' } }, '\u22ee\u22ee'),
            h('span', { style: { width: '16px' } }),
            input
          )
        );
        setTimeout(() => input.focus(), 0);
      } else if (!rows.length)
        box.append(
          h('div', { class: 'm sm' }, NH.tr('No items yet. A checklist belongs to this task and does not create new tasks.'))
        );
    }
    load();
    return box;
  };
})();
