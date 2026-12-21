// Tags, People and Linked items for a wiki page: the same cards and controls items use (NH.tagBar, NH.PickField, the
// link picker), stored in the wiki's .meta.json through wiki:pageMeta / wiki:setPageMeta. Each card redraws itself.
// Returns { cards, addPerson, addTag } so the page's editor can add a person on @mention and a tag on #tag, as on items.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    ui = NH.ui,
    api = NH.api;

  NH.wikiPageSections = async function ({ wiki, path }) {
    let meta = await api.wiki.pageMeta(wiki, path);
    const save = async (patch) => {
      try {
        meta = await api.wiki.setPageMeta(wiki, path, patch);
        return true;
      } catch (e) {
        ui.fail(e);
        return false;
      }
    };
    // A card is rebuilt in place; NH.collapsible remembers whether it was folded by its key.
    const slot = (key, build) => {
      let el = NH.collapsible(build(), key, true);
      return {
        get el() {
          return el;
        },
        redraw() {
          const next = NH.collapsible(build(), key, true);
          el.replaceWith(next);
          el = next;
        }
      };
    };

    const tags = slot('tags', () =>
      NH.tagBar(meta.tags, async (t) => {
        if (await save({ tags: t })) {
          await NH.store.refreshMeta();
          tags.redraw();
        }
      })
    );

    const people = slot('people', () =>
      h(
        'div',
        { class: 'card wk-people' },
        h(
          'div',
          { class: 'row', style: { marginBottom: '8px' } },
          h('h3', { style: { margin: 0 } }, NH.tr('People{value}', { value: (meta.people.length ? ' · ' + meta.people.length : '') }))
        ),
        NH.PickField({
          multi: true,
          options: NH.store.state.people.map((p) => ({ value: p.id, label: p.name })),
          selected: meta.people.filter((id) => NH.store.state.people.some((p) => p.id === id)),
          placeholder: NH.tr('Add people'),
          createLabel: NH.tr('New person'),
          onChange: async (ids) => {
            if (await save({ people: ids })) people.redraw();
          },
          onOpen: (id) => NH.router.go('person', id),
          onCreate: async (name) => {
            const n = name || (await ui.prompt(NH.tr('New person'), NH.tr('Full name')));

            if (!n) return null;

            const p = await api.people.create({ name: n });
            await NH.store.refreshMeta();
            return p.id;
          }
        })
      )
    );

    const linkBox = h('div', { class: 'card wk-links' });
    async function drawLinks() {
      const rows = (await Promise.all(meta.links.map((id) => api.items.get(id).catch(() => null)))).filter(Boolean);
      clear(linkBox);
      linkBox.append(
        h(
          'div',
          { class: 'row', style: { marginBottom: '8px' } },
          h('h3', { style: { margin: 0 } }, NH.tr('Linked items{value}', { value: (rows.length ? ' · ' + rows.length : '') })),
          h(
            'span',
            { class: 'right' },
            ui.act('linkItemToPage', () =>
              NH.dialogs.linkPicker({
                title: NH.tr('Link this page to an item'),
                only: 'items',
                onPick: async (it) => {
                  if (await save({ links: [...meta.links, it.id] })) {
                    NH.unfold(linkBox);
                    drawLinks();
                  }
                }
              })
            )
          )
        ),
        ...(rows.length
          ? rows.map((it) =>
              h(
                'div',
                { class: 'linkrow', onclick: () => NH.openItem(it.id) },
                ui.typeBadge(it.type),
                h('span', { class: 't' }, it.title),
                h(
                  'span',
                  { class: 'right', onclick: (e) => e.stopPropagation() },
                  ui.act('unlinkItem', async () => {
                    if (await save({ links: meta.links.filter((x) => x !== it.id) })) drawLinks();
                  })
                )
              )
            )
          : [h('div', { class: 'm sm' }, NH.tr('No linked items. Link notes or tasks this page is about.'))])
      );
    }
    await drawLinks();
    const links = NH.collapsible(linkBox, 'links', true);

    return {
      cards: [tags.el, people.el, links],
      // @mention adds the person (Settings > Editor > "@mention adds the person"), as on items.
      async addPerson(id) {
        if (NH.store.state.settings.mentionAddsPerson === false || meta.people.includes(id)) return;

        if (await save({ people: [...meta.people, id] })) {
          people.redraw();
          ui.toast(NH.tr('Added to People'));
        }
      },
      async addTag(name) {
        if (meta.tags.includes(name)) return;

        if (await save({ tags: [...meta.tags, name] })) {
          await NH.store.refreshMeta();
          tags.redraw();
          ui.toast(NH.tr('Tagged #{name}', { name: name }));
        }
      }
    };
  };
})();
