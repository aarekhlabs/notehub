// Body templates and task extraction on notes and task descriptions.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    ui = NH.ui;
  Object.assign(NH.i18n.EN, {
    'notes.createTasks': 'Create tasks from unchecked items',
    'notes.createSelected': 'Create selected tasks',
    'notes.noTemplate': 'No template selected',
    'notes.template': 'Template'
  });

  NH.NoteActions = function ({ getItem, flush, change, onChange }) {
    let templates = null;
    const action = h('div', { class: 'row note-task-action' });
    const refresh = (body) => {
      clear(action);

      if (!NH.markdown.extractUncheckedItems(body).length) return;

      action.append(
        ui.btn(NH.t('notes.createTasks', 'Create tasks from unchecked items'), chooseTasks, { sm: true })
      );
    };
    async function chooseTasks() {
      try {
        await flush();
        // Every edit is saved by now, so the stored note is the truth; the page's copy can trail a moment behind a line
        // that Make a task has just linked.
        const item = getItem(),
          stored = await NH.api.items.get(item.id).catch(() => null),
          found = NH.markdown.extractUncheckedItems(stored && typeof stored.body === 'string' ? stored.body : item.body),
          related = await NH.api.items.related(item.id),
          have = new Set(
            [...related.out, ...related.in].filter((linked) => linked.type === 'task').map((linked) => linked.title)
          ),
          choices = found.map((title) => ({
            title,
            input: h('input', { type: 'checkbox', checked: !have.has(title), disabled: have.has(title) })
          }));
        ui.modal({
          title: NH.t('notes.createTasks', 'Create tasks from unchecked items'),
          body: h(
            'div',
            { class: 'stack-8' },
            h('p', { class: 'm sm' }, NH.tr('Choose items to turn into tasks. Each line becomes a link to its task, and its checkbox is ticked when the task is done.')),
            choices.map(({ title, input }) =>
              h('label', { class: 'row' }, input, title, have.has(title) ? ui.pill(NH.tr('Already linked')) : null)
            )
          ),
          actions: [
            { label: NH.tr('Cancel') },
            {
              label: NH.t('notes.createSelected', 'Create selected tasks'),
              kind: 'primary',
              onClick: async (event) => {
                const button = event.currentTarget;
                const selected = choices.filter(({ input }) => input.checked && !input.disabled).map((c) => c.title);

                if (!selected.length) {
                  ui.toast(NH.tr('Select at least one unchecked item'), true);
                  return false;
                }

                button.disabled = true;

                try {
                  const result = await NH.api.items.createTasks(item.id, selected);
                  ui.toast((result.length === 1 ? NH.tr('Created 1 task') : NH.tr('Created {n} tasks', { n: result.length })));
                  // Each line becomes a link to its new task (one saved change).
                  const body = NH.markdown.linkTaskLines(getItem().body, result);

                  if (body !== getItem().body) await change({ body });
                  else {
                    await NH.store.refreshMeta();
                    onChange(getItem(), true);
                  }
                } catch (error) {
                  ui.fail(error);
                  return false;
                } finally {
                  button.disabled = false;
                }
              }
            }
          ]
        });
      } catch (error) {
        ui.fail(error);
      }
    }
    function templateControl() {
      const control = ui.select([{ value: '', label: NH.t('notes.noTemplate', 'No template selected') }], '', async (id) => {
        if (!id) return;

        control.disabled = true;

        try {
          await flush();
          const selected = templates.find((template) => template.id === id);
          await change({ body: NH.util.prependTemplate(getItem().body, selected.body) });
        } catch (error) {
          ui.fail(error);
        } finally {
          control.value = '';
          control.disabled = false;
        }
      });
      control.classList.add('note-template');
      control.setAttribute('aria-label', NH.t('notes.template', 'Template'));
      control.disabled = true;
      const load = templates ? Promise.resolve(templates) : NH.api.templates.listNotes();
      load
        .then((list) => {
          templates = list;
          list.forEach((template) => control.append(h('option', { value: template.id }, template.name)));
          control.disabled = false;
        })
        .catch(ui.fail);
      return control;
    }
    return { action, refresh, templateControl };
  };
})();
