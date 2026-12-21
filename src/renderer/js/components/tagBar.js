// Tags: a card at the bottom of a page, like Resources and Linked items. Tags are links with a hover X, and + Tag adds one. A tag is one word (letters, numbers, - or _); the # is added for you.
// Renaming or deleting a tag everywhere is done from the sidebar (right-click), not here.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui;
  const HINT = NH.tr('Tags are one word. Use - or _ between words.');

  // Label colors: a tag with a color is shown with that background and a text color chosen for contrast.
  NH.tagStyle = (name) => {
    const t = NH.store.state.tags.find((x) => x.name === name);
    return t && t.color ? { background: t.color, color: U.inkOn(t.color) } : {};
  };
  NH.tagLabel = (name) => {
    const st = NH.tagStyle(name);
    return h('span', { class: 'tag-lbl' + (st.background ? ' colored' : ''), style: st }, '#' + name);
  };

  // Pick a color for a tag: the 20 defaults, colors you saved, or any color. A new color is saved with your own colors.
  NH.tagColorDialog = (t) => {
    const custom = NH.store.state.settings.tagCustomColors || [];
    let m;
    const set = async (color) => {
      try {
        await NH.api.tags.update(t.name, { color });
        await NH.store.refreshMeta();
        NH.router.refresh();
      } catch (e) {
        ui.fail(e);
      }
    };
    const sw = (c) =>
      h('button', {
        class: 'swatch' + (t.color && t.color.toLowerCase() === c.toLowerCase() ? ' on' : ''),
        type: 'button',
        title: c,
        'aria-label': NH.tr('Color {c}', { c: c }),
        style: { background: c },
        onclick: () => {
          m.close();
          set(c);
        }
      });
    const picker = h('input', { type: 'color', value: t.color || '#3e63dd', style: { display: 'none' } });
    picker.addEventListener('change', async () => {
      const c = picker.value.toLowerCase();

      if (![...U.TAG_COLORS, ...custom].map((x) => x.toLowerCase()).includes(c))
        await NH.store.saveSettings({ tagCustomColors: [...custom, c].slice(-20) });

      m.close();
      set(c);
    });
    m = ui.modal({
      title: NH.tr('Color for #{name}', { name: t.name }),
      width: 420,
      body: h(
        'div',
        { style: { display: 'grid', gap: '10px' } },
        h('div', { class: 'eyebrow' }, NH.tr('Colors')),
        h('div', { class: 'swatches' }, U.TAG_COLORS.map(sw)),
        custom.length
          ? [h('div', { class: 'eyebrow' }, NH.tr('Your colors')), h('div', { class: 'swatches' }, custom.map(sw))]
          : null,
        h(
          'div',
          { class: 'row wrap' },
          ui.btn(NH.tr('Choose any color\u2026'), () => picker.click(), { sm: true }),
          t.color
            ? ui.btn(
                NH.tr('Remove color'),
                () => {
                  m.close();
                  set(null);
                },
                { sm: true }
              )
            : null
        ),
        picker
      ),
      actions: [{ label: NH.tr('Close') }]
    });
  };

  NH.tagBar = function (tags, onChange) {
    const root = h('div', { class: 'card' });
    let adding = false;
    function commit(raw) {
      const n = U.normalizeTag(raw);

      if (!n) {
        adding = false;
        draw();
        return;
      }

      if (!U.validTag(n)) {
        ui.toast(HINT, true);
        return;
      }

      if (tags.includes(n)) {
        adding = false;
        draw();
        return;
      }

      onChange([...tags, n]);
    }
    function draw() {
      clear(root);
      root.append(
        h(
          'div',
          { class: 'row', style: { marginBottom: '8px' } },
          h('h3', { style: { margin: 0 } }, NH.tr('Tags{value}', { value: (tags.length ? ' \u00b7 ' + tags.length : '') })),
          h(
            'span',
            { class: 'right' },
            ui.iconBtn('tag', NH.tr('Add a tag'), () => {
              NH.unfold(root);
              adding = true;
              draw();
            })
          )
        )
      );
      const chips = h('div', { class: 'row wrap' });
      tags.forEach((t) =>
        chips.append(
          h(
            'span',
            { class: 'tag', style: NH.tagStyle(t) },
            h(
              'a',
              {
                href: '#',
                onclick: (e) => {
                  e.preventDefault();
                  NH.router.go('tag', t);
                }
              },
              '#' + t
            ),
            h(
              'button',
              {
                class: 'tag-x',
                type: 'button',
                title: NH.tr('Remove tag'),
                'aria-label': NH.tr('Remove tag {t}', { t: t }),
                onclick: () => onChange(tags.filter((x) => x !== t))
              },
              '\u00d7'
            )
          )
        )
      );

      if (adding) {
        const input = h('input', {
          class: 'tag-in',
          type: 'text',
          placeholder: 'tag',
          maxlength: 40,
          'aria-label': NH.tr('New tag')
        });
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ' || e.key === ',') {
            e.preventDefault();
            commit(input.value);
          } else if (e.key === 'Escape') {
            adding = false;
            draw();
          }
        });
        input.addEventListener('blur', () => {
          if (adding) commit(input.value);
        });
        chips.append(input);
        setTimeout(() => input.focus(), 0);
      } else if (!tags.length)
        chips.append(h('span', { class: 'm sm' }, NH.tr('No tags yet. A tag is one word; use - or _ between words.')));

      root.append(chips);
    }
    draw();
    return root;
  };

  // Right-click menu for a tag in the sidebar: rename or delete it everywhere.
  NH.tagMenu = (e, t) =>
    ui.menu(e.clientX, e.clientY, [
      { label: NH.tr('Set color\u2026'), onClick: () => NH.tagColorDialog(t) },
      {
        label: NH.tr('Rename everywhere\u2026'),
        onClick: async () => {
          const n = await ui.prompt(NH.tr('Rename #{name} everywhere', { name: t.name }), NH.tr('One word, - or _ between words'), t.name);

          if (!n) return;

          const to = U.normalizeTag(n);

          if (!U.validTag(to)) return ui.toast(HINT, true);

          if (to === t.name) return;

          if (
            NH.store.state.tags.some((x) => x.name === to) &&
            !(await ui.confirm(NH.tr('A tag named #{to} already exists. Merge #{name} into it?', { to: to, name: t.name }), NH.tr('Merge')))
          )
            return;

          try {
            await NH.api.tags.rename(t.name, to);
            await NH.store.refreshMeta();
            const r = NH.router.parse();

            if (r.name === 'tag' && r.arg === t.name) NH.router.go('tag', to);
            else NH.router.refresh();
          } catch (err) {
            ui.fail(err);
          }
        }
      },
      { sep: true },
      {
        label: NH.tr('Delete everywhere\u2026'),
        danger: true,
        onClick: async () => {
          if (
            !(await ui.confirm(
              t.count === 1
                ? NH.tr('Delete #{name}? It is removed from 1 item or list. The items and lists stay.', { name: t.name })
                : NH.tr('Delete #{name}? It is removed from {count} items and lists. The items and lists stay.', { name: t.name, count: t.count }),
              NH.tr('Delete')
            ))
          )
            return;

          try {
            await NH.api.tags.delete(t.name);
            await NH.store.refreshMeta();
            const r = NH.router.parse();

            if (r.name === 'tag' && r.arg === t.name) NH.router.go('dashboard');
            else NH.router.refresh();
          } catch (err) {
            ui.fail(err);
          }
        }
      }
    ]);
})();
