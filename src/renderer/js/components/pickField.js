// A box that holds the chosen value(s) as links with an x, and a + that opens a searchable list.
// One value (a list) or several (people). Clicking a value opens it; the x removes it; clicking the box or + opens the list.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    { autoUpdate, computePosition, flip, offset, shift } = window.NHFloating;
  NH.PickField = function ({ multi, options, selected, onChange, onOpen, onCreate, placeholder, createLabel }) {
    let sel = (selected || []).slice(),
      pop = null,
      stopPopPositioning = null,
      cursor = 0;
    const labelOf = (v) => {
      const o = options.find((x) => String(x.value) === String(v));
      return o ? o.label : String(v);
    };
    const has = (v) => sel.some((s) => String(s) === String(v));
    const box = h('div', {
      class: 'pick' + (multi ? ' multi' : ''),
      role: 'combobox',
      tabindex: 0,
      'aria-haspopup': 'listbox',
      'aria-expanded': 'false'
    });
    const emit = (next) => {
      sel = next;
      onChange(next.slice());
      draw();
    };
    const outside = (e) => {
      if (pop && !pop.contains(e.target) && !box.contains(e.target)) close();
    };
    function close() {
      if (pop) {
        if (stopPopPositioning) {
          stopPopPositioning();
          stopPopPositioning = null;
        }

        pop.remove();
        pop = null;
        box.setAttribute('aria-expanded', 'false');
        document.removeEventListener('mousedown', outside, true);
      }
    }
    function draw() {
      box.replaceChildren();
      sel.forEach((v) =>
        box.append(
          h(
            'span',
            { class: 'pick-chip' },
            h(
              'a',
              {
                href: '#',
                class: 'pick-link',
                title: NH.tr('Open'),
                onclick: (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onOpen && onOpen(v);
                }
              },
              labelOf(v)
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'pick-x',
                title: NH.tr('Remove'),
                'aria-label': NH.tr('Remove {labelOf}', { labelOf: labelOf(v) }),
                onclick: (e) => {
                  e.stopPropagation();
                  emit(sel.filter((x) => String(x) !== String(v)));
                }
              },
              '\u00d7'
            )
          )
        )
      );

      if (!sel.length) box.append(h('span', { class: 'pick-ph' }, placeholder || NH.tr('Add')));

      box.append(h('span', { class: 'pick-add', 'aria-hidden': 'true' }, '+'));
    }
    function open() {
      if (pop) {
        close();
        return;
      }

      const bounds = box.getBoundingClientRect(),
        q = h('input', { type: 'search', class: 'pick-q', placeholder: NH.tr('Search\u2026'), 'aria-label': NH.tr('Search') }),
        list = h('div', { class: 'pick-list', role: 'listbox' });
      pop = h(
        'div',
        {
          class: 'pick-pop',
          style: { minWidth: Math.max(bounds.width, 220) + 'px' }
        },
        q,
        list
      );
      document.body.append(pop);
      const currentPop = pop;
      stopPopPositioning = autoUpdate(box, currentPop, () => {
        computePosition(box, currentPop, {
          strategy: 'fixed',
          placement: 'bottom-start',
          middleware: [offset(4), flip({ padding: 8 }), shift({ padding: 8 })]
        }).then(({ x, y }) => {
          if (pop !== currentPop || !currentPop.isConnected) return;

          currentPop.style.left = x + 'px';
          currentPop.style.top = y + 'px';
        });
      });
      box.setAttribute('aria-expanded', 'true');
      document.addEventListener('mousedown', outside, true);

      let rows = [];
      const pick = async (o) => {
        if (o.create) {
          const id = await onCreate(q.value.trim());
          close();

          if (id != null) emit(multi ? [...sel, id] : [id]);

          return;
        }

        close();
        emit(multi ? [...sel, o.value] : [o.value]);
      };
      const paint = () => {
        const s = q.value.trim().toLowerCase();
        rows = options.filter((o) => !has(o.value) && (!s || o.label.toLowerCase().includes(s))).slice(0, 100);

        if (onCreate)
          rows.push({
            create: true,
            label: (createLabel || NH.tr('New')) + (q.value.trim() ? ' "' + q.value.trim() + '"' : '\u2026')
          });

        cursor = Math.min(cursor, Math.max(0, rows.length - 1));
        list.replaceChildren(
          ...(rows.length
            ? rows.map((o, i) =>
                h(
                  'div',
                  {
                    class: 'pick-opt' + (i === cursor ? ' on' : '') + (o.create ? ' new' : ''),
                    role: 'option',
                    onmousedown: (e) => {
                      e.preventDefault();
                      pick(o);
                    }
                  },
                  o.create ? '+ ' + o.label : o.label
                )
              )
            : [h('div', { class: 'm sm', style: { padding: '8px 10px' } }, NH.tr('Nothing to choose'))])
        );
      };
      q.addEventListener('input', () => {
        cursor = 0;
        paint();
      });
      q.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          cursor = Math.min(rows.length - 1, cursor + 1);
          paint();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          cursor = Math.max(0, cursor - 1);
          paint();
        } else if (e.key === 'Enter') {
          e.preventDefault();

          if (rows[cursor]) pick(rows[cursor]);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          close();
          box.focus();
        }
      });
      cursor = 0;
      paint();
      q.focus();
    }
    box.addEventListener('click', (e) => {
      if (e.target.closest('.pick-link,.pick-x')) return;

      open();
    });
    box.addEventListener('keydown', (e) => {
      if (e.target === box && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown')) {
        e.preventDefault();
        open();
      }
    });
    draw();
    return box;
  };
})();
