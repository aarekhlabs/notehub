// Item rows and lists.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui;

  function row(it, { selected, onSelect, onToggle, showList, draggable }) {
    const lead =
      it.type === 'task'
        ? h('input', {
            type: 'checkbox',
            checked: it.done,
            onclick: (e) => e.stopPropagation(),
            onchange: (e) => onToggle && onToggle(it, e.target.checked),
            style: { marginTop: '3px' }
          })
        : ui.typeBadge(it.type);
    const meta = [
      showList && it.list_id ? ui.pill(NH.store.listName(it.list_id)) : null,
      it.type === 'task' ? ui.dueChip(it) : null,
      it.recur ? h('span', { title: U.ruleText(it.recur) }, '\u21bb') : null,
      it.blocked ? ui.pill(NH.tr('Blocked'), 'overdue') : null,
      it.waiting ? ui.pill(NH.tr('Waiting'), 'info') : null,
      it.checklist && it.checklist.total
        ? h('span', { title: NH.tr('Checklist') }, it.checklist.done + '/' + it.checklist.total)
        : null,
      U.isResource(it) ? h('span', null, NH.resources.kindLabel(it)) : null,
      it.type === 'link' && it.url ? h('span', null, U.hostOf(it.url)) : null,
      it.document ? h('span', null, U.fmtSize(it.document.size)) : null,
      it.document && it.document.status === 'missing' ? ui.pill('missing', 'overdue') : null,
      ...it.tags.map((t) => NH.tagLabel(t)),
      ...it.people.map((p) => h('span', null, p.name.split(' ')[0]))
    ].filter(Boolean);
    const el = h(
      'div',
      { class: 'ri' + (selected ? ' sel' : ''), onclick: () => onSelect(it) },
      lead,
      h(
        'div',
        { class: 'grow' },
        h('div', { class: 'ttl' + (it.done ? ' done' : '') }, it.title),
        meta.length ? h('div', { class: 'meta' }, meta) : null
      )
    );

    if (draggable) {
      el.draggable = true;
      el.addEventListener('dragstart', (e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/nh-doc', String(it.id));
      });
    }

    return el;
  }

  NH.ItemList = function ({ items, selectedId, onSelect, onToggle, showList, emptyText, draggable }) {
    const el = h('div');

    if (!items.length) el.append(ui.empty(emptyText || NH.tr('Nothing here yet.')));

    items.forEach((it) =>
      el.append(row(it, { selected: it.id === selectedId, onSelect, onToggle, showList, draggable }))
    );
    return el;
  };
  NH.itemRow = row;
})();
