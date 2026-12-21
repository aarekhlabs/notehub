// Custom fields: the card on a page (only when a field applies) and the editor for the global field list (Settings > Fields).
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api,
    F = NH.fields;

  function editor(d, entity, id, onSaved) {
    const save = async (v) => {
      try {
        await api.fields.set(d.id, entity, id, v);
        d.value = v;
        onSaved && onSaved();
      } catch (e) {
        ui.fail(e);
      }
    };
    const w = { style: { width: '100%' } };

    switch (d.kind) {
      case 'longtext':
        return h('textarea', { ...w, rows: 3, value: d.value, onchange: (e) => save(e.target.value) });
      case 'number':
        return h('input', { ...w, type: 'number', value: d.value, onchange: (e) => save(e.target.value) });
      case 'date':
        return h('input', { type: 'date', value: d.value, onchange: (e) => save(e.target.value) });
      case 'checkbox':
        return h('input', { type: 'checkbox', checked: !!d.value, onchange: (e) => save(e.target.checked) });
      case 'choice':
        return ui.select(
          [{ value: '', label: '\u2014' }, ...d.options.map((o) => ({ value: o, label: o }))],
          d.value || '',
          (v) => save(v)
        );
      case 'multichoice': {
        const box = h('div', { class: 'row wrap', style: { gap: '4px' } }),
          cur = new Set(d.value || []);
        const draw = () => {
          clear(box);
          d.options.forEach((o) =>
            box.append(
              h(
                'button',
                {
                  type: 'button',
                  class: 'chip' + (cur.has(o) ? ' on' : ''),
                  onclick: () => {
                    if (cur.has(o)) cur.delete(o);
                    else cur.add(o);

                    save([...cur]);
                    draw();
                  }
                },
                o
              )
            )
          );
        };
        draw();
        return box;
      }
      case 'url':
        return h(
          'div',
          { class: 'row' },
          h('input', {
            ...w,
            type: 'text',
            placeholder: 'https://',
            value: d.value,
            class: 'grow',
            onchange: (e) => save(e.target.value)
          }),
          d.value ? h('a', { class: 'btn sm', href: d.value, target: '_blank', rel: 'noreferrer' }, NH.tr('Open')) : null
        );
      default:
        return h('input', { ...w, type: 'text', value: d.value, onchange: (e) => save(e.target.value) });
    }
  }

  // Hidden until at least one field applies to this page. Sits at the bottom, before Tags.
  NH.FieldsCard = ({ entity, id, target, compact }) => {
    const box = h('div', { class: 'card', style: { display: 'none' } });
    (async () => {
      let defs;

      try {
        defs = await api.fields.get(entity, id, target);
      } catch (e) {
        return;
      }

      if (!defs.length) return;

      const filled = defs.filter((d) => (Array.isArray(d.value) ? d.value.length : d.value)).length;
      box.style.display = '';
      box.append(
        h(
          'div',
          { class: 'row', style: { marginBottom: '8px' } },
          h('h3', { style: { margin: 0 } }, NH.tr('Custom fields{value}', { value: (filled ? ' \u00b7 ' + filled : '') }))
        ),
        h(
          'div',
          {
            style: {
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
              gap: '10px 14px',
              alignItems: 'start'
            }
          },
          defs.map((d) => {
            const f = ui.field(d.name, editor(d, entity, id));

            if (d.kind === 'longtext' || d.kind === 'multichoice' || d.kind === 'url') f.style.gridColumn = '1 / -1';

            return f;
          })
        )
      );

      if (!compact) NH.collapsible(box, 'fields');
    })();
    return box;
  };

  // Settings > Fields
  NH.fieldsAdmin = () => {
    const root = h('div', { class: 'set-block' });
    async function load() {
      const defs = await api.fields.list();
      clear(root);
      // Laid out like every Settings section: the intro, then the action, then the list.
      root.append(
        h(
          'div',
          { class: 'm' },
          NH.tr('Fields you define appear at the bottom of the pages they apply to, above Tags, and can be shown on board cards.')
        ),
        h('div', { class: 'row wrap' }, ui.btn(NH.tr('+ Add field'), () => form(null), { sm: true, kind: 'primary', text: true }))
      );

      if (!defs.length) root.append(h('div', { class: 'm sm' }, NH.tr('No custom fields yet.')));

      defs.forEach((d, i) =>
        root.append(
          h(
            'div',
            { class: 'card', style: { padding: '10px 14px' } },
            h(
              'div',
              { class: 'row wrap' },
              h('b', null, d.name),
              ui.pill(F.KINDS[d.kind]),
              h(
                'span',
                { class: 'm sm grow' },
                d.targets.map((t) => F.TARGETS[t]).join(', ') +
                  (d.options.length ? ' \u00b7 ' + d.options.join(', ') : '') +
                  (d.used ? ' \u00b7 used ' + d.used + 'x' : '')
              ),
              ui.btn('\u2191', () => move(defs, i, -1), { sm: true, disabled: i === 0 }),
              ui.btn('\u2193', () => move(defs, i, 1), { sm: true, disabled: i === defs.length - 1 }),
              ui.btn(NH.tr('Edit'), () => form(d), { sm: true }),
              ui.btn(NH.tr('Delete'), () => del(d), { sm: true, kind: 'danger' })
            )
          )
        )
      );
    }
    async function move(defs, i, d) {
      const a = defs.map((x) => x.id),
        [x] = a.splice(i, 1);
      a.splice(i + d, 0, x);
      await api.fields.reorder(a);
      load();
    }
    async function del(d) {
      if (
        await ui.confirm(
          !d.used
            ? NH.tr('Delete the field "{name}"?', { name: d.name })
            : d.used === 1
              ? NH.tr('Delete the field "{name}"? Its values on 1 page are deleted too.', { name: d.name })
              : NH.tr('Delete the field "{name}"? Its values on {n} pages are deleted too.', { name: d.name, n: d.used }),
          NH.tr('Delete')
        )
      ) {
        try {
          await api.fields.delete(d.id);
          NH.router.refresh();
          load();
        } catch (e) {
          ui.fail(e);
        }
      }
    }
    function form(d) {
      const name = h('input', { type: 'text', value: d ? d.name : '', maxlength: 40, style: { width: '100%' } });
      const kind = ui.select(
        Object.keys(F.KINDS).map((k) => ({ value: k, label: F.KINDS[k] })),
        d ? d.kind : 'text',
        () => sync()
      );
      const opts = h('textarea', {
        rows: 4,
        style: { width: '100%' },
        placeholder: NH.tr('One option per line'),
        value: d ? d.options.join('\n') : ''
      });
      const optRow = ui.field(NH.tr('Options'), opts),
        tg = new Set(d ? d.targets : []);
      const sync = () => {
        optRow.style.display = F.CHOICE[kind.value] ? '' : 'none';

        if (d && d.used) kind.disabled = true;
      };
      const boxes = Object.keys(F.TARGETS).map((t) =>
        h(
          'label',
          { class: 'row', style: { gap: '6px' } },
          h('input', {
            type: 'checkbox',
            checked: tg.has(t),
            onchange: (e) => {
              if (e.target.checked) tg.add(t);
              else tg.delete(t);
            }
          }),
          F.TARGETS[t]
        )
      );
      sync();
      ui.modal({
        title: d ? NH.tr('Edit field') : NH.tr('New field'),
        width: 520,
        body: h(
          'div',
          { style: { display: 'grid', gap: '12px' } },
          ui.field(NH.tr('Name'), name),
          ui.field(NH.tr('Type'), kind),
          optRow,
          ui.field(
            NH.tr('Applies to'),
            h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' } }, boxes)
          ),
          d && d.used ? h('div', { class: 'm sm' }, NH.tr('The type is locked because the field has values.')) : null
        ),
        actions: [
          { label: NH.tr('Cancel') },
          {
            label: NH.tr('Save'),
            kind: 'primary',
            onClick: async () => {
              try {
                const o = { name: name.value, kind: kind.value, options: opts.value.split('\n'), targets: [...tg] };

                if (d) await api.fields.update(d.id, o);
                else await api.fields.create(o);

                NH.router.refresh();
                load();
              } catch (e) {
                ui.fail(e);
                return false;
              }
            }
          }
        ]
      });
    }
    load();
    return root;
  };
})();
