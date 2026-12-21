// Where the sections of a page (checklist, documents, linked items, planning, fields, tags...) go: below the description, or in a
// panel on the right (Settings > Appearance > Sections on a page). The panel behaves like the left one: it has a border, a round
// button on its edge folds it into a narrow strip, and its edge can be dragged to resize. It never gets narrower than the room one
// section header needs (title, count and its buttons); dragging below that folds it. Description and the editor are never moved.
// When the page is narrower than NARROW, the panel stays a folded strip whatever was saved, and its button opens the sections
// over the right of the page (closed again by the button, Escape or a click elsewhere); the saved fold choice is left alone.
(function () {
  const NH = window.NH,
    { h } = NH.dom;
  const KEY = 'nh-sec-collapsed',
    WKEY = 'nh-sec-w',
    MIN = 280,
    MAX = 560,
    DEF = 340,
    NARROW = 900;
  const ARROW = NH.iconSets.sectionArrow;
  const get = (k) => {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  };
  const put = (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch (e) {
      /* ignore */
    }
  };
  NH.mountSections = function (root, cards) {
    root.classList.remove('sec-side', 'sec-collapsed');
    cards = (cards || []).filter(Boolean);

    if (!cards.length) return;

    if ((NH.store.state.settings.sectionsLayout || 'side') !== 'side') {
      root.append(...cards);
      return;
    }

    const main = h('div', { class: 'sec-main' });

    while (root.firstChild) main.append(root.firstChild);

    const clamp = (w) => Math.max(MIN, Math.min(Math.min(MAX, Math.round((root.clientWidth || 1200) * 0.55)), w));
    const setW = (w) => root.style.setProperty('--aside-w', clamp(w) + 'px');
    setW(Number(get(WKEY)) || DEF);
    const body = h('div', { class: 'sec-body' }, cards),
      handle = h('div', {
        class: 'splitter sec-resize',
        role: 'separator',
        'aria-orientation': 'vertical',
        title: NH.tr('Drag to resize. Double-click to reset.')
      });
    const edge = h('button', { type: 'button', class: 'edge-toggle sec-edge', html: ARROW });
    const aside = h('aside', { class: 'sec-aside', 'aria-label': NH.tr('Sections') }, handle, edge, body);
    let narrow = false,
      peek = false;
    const paint = () => {
      const c = narrow ? !peek : get(KEY) === '1';
      // A narrow page keeps the strip's column even while the sections are open over the page.
      root.classList.toggle('sec-collapsed', narrow || c);
      root.classList.toggle('sec-narrow', narrow);
      root.classList.toggle('sec-peek', narrow && peek);
      edge.classList.toggle('collapsed', c);
      edge.title = c ? NH.tr('Show the sections') : NH.tr('Hide the sections');
      edge.setAttribute('aria-label', edge.title);
      edge.setAttribute('aria-expanded', String(!c));
    };
    const collapse = (c) => {
      put(KEY, c ? '1' : '0');
      paint();
      setTimeout(() => window.dispatchEvent(new Event('resize')), 80);
    };
    const outside = (e) => {
      if (!aside.contains(e.target)) setPeek(false);
    };
    const esc = (e) => {
      if (e.key === 'Escape') setPeek(false);
    };
    const setPeek = (v) => {
      peek = v && narrow && root.isConnected;
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', esc);

      if (peek) {
        document.addEventListener('pointerdown', outside, true);
        document.addEventListener('keydown', esc);
      }

      paint();
    };
    edge.addEventListener('click', () => (narrow ? setPeek(!peek) : collapse(get(KEY) !== '1')));
    const ro = new ResizeObserver(() => {
      if (!root.isConnected) {
        ro.disconnect();
        setPeek(false);
        return;
      }

      const n = root.clientWidth > 0 && root.clientWidth <= NARROW;

      if (n === narrow) return;

      narrow = n;
      setPeek(false);
    });
    ro.observe(root);
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      const x0 = e.clientX,
        w0 = aside.getBoundingClientRect().width;
      let last = w0;
      handle.classList.add('drag');
      document.body.classList.add('resizing');
      const up = () => {
        handle.classList.remove('drag');
        document.body.classList.remove('resizing');
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        put(WKEY, String(Math.round(last)));
      };
      const move = (m) => {
        const w = w0 - (m.clientX - x0);

        if (w < MIN - 50) {
          up();
          collapse(true);
          return;
        }

        last = clamp(w);
        setW(last);
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
    });
    handle.addEventListener('dblclick', () => {
      setW(DEF);

      try {
        localStorage.removeItem(WKEY);
      } catch (e) {
        /* ignore */
      }
    });
    root.classList.add('sec-side');
    root.append(main, aside);
    paint();
  };
})();
