// A panel beside a chart or calendar: shows a task (or a list or folder) with the normal page, so it can be edited without leaving the view.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;
  NH.SidePanel = function ({ onChanged, onSelect }) {
    const el = h('aside', { class: 'side-panel', 'aria-label': NH.tr('Details') });
    el.style.display = 'none';
    let cur = null,
      view = null;
    const sp = ui.splitter({ target: () => el, cssVar: '--sp-w', min: 300, max: 900, def: 400, cls: 'sp-split' });
    const tell = U.debounce(() => onChanged && onChanged(), 350);
    const flush = async () => {
      if (view && view.flush) {
        try {
          await view.flush();
        } catch (e) {
          ui.fail(e);
        }
      }
    };
    const reset = () => {
      cur = null;
      view = null;
      clear(el);
      el.style.display = 'none';
      onSelect && onSelect(null);
    };
    const P = {
      el,
      get sel() {
        return cur;
      },
      async close() {
        await flush();
        reset();
        onChanged && onChanged();
      },
      async show(kind, id) {
        await flush();
        cur = { kind, id };
        clear(el);
        el.style.display = 'flex';
        const body = h('div', { class: 'sp-body' });
        el.append(
          sp,
          h(
            'div',
            { class: 'sp-head' },
            kind === 'item'
              ? ui.btn(
                  NH.tr('Open full page'),
                  async () => {
                    await flush();
                    NH.openItem(id);
                  },
                  { sm: true }
                )
              : null,
            ui.btn(NH.tr('Close'), () => P.close(), { sm: true, title: NH.tr('Esc also closes') })
          ),
          body
        );

        if (kind === 'item') {
          const it = await api.items.get(id);

          if (!it) {
            reset();
            return;
          }

          view = NH.ItemDetail(it, {
            onChange: tell,
            onDeps: tell,
            onDelete: () => {
              reset();
              onChanged && onChanged();
            },
            onOpen: (x) => P.show('item', x)
          });
        } else view = NH.NodePage({ id, onChanged: tell, onSelectNode: (x) => P.show('node', x) });

        body.append(view);
        onSelect && onSelect(cur);
      }
    };
    document.addEventListener('keydown', function esc(e) {
      if (!el.isConnected) {
        document.removeEventListener('keydown', esc);
        return;
      }

      if (
        e.key === 'Escape' &&
        cur &&
        !e.defaultPrevented &&
        !document.querySelector('.modal-back, .ctxmenu, .cmd-menu')
      )
        P.close();
    });
    return P;
  };
})();
