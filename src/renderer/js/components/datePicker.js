// The /date calendar in both editors. It inserts [YYYY-MM-DD|format], which shared/markdown.js draws as a date.
// Opened on a date already in the text (a click in Visual, Ctrl/Cmd+click in Markdown), it starts on that date and
// format and gives the pick to onPick instead of inserting.
// Focus stays in the editor while it is open, so its keys work: arrows move by a day or a week, Page Up and Page Down
// by a month, Enter inserts, Tab changes the format, Escape closes. Its document listeners exist only while it is open.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    U = NH.util,
    MD = NH.markdown,
    ui = NH.ui;
  const FORMATS = [
    ['iso', 'ISO'],
    ['short', NH.tr('Short')],
    ['long', NH.tr('Long')]
  ];
  const FORMAT_KEY = 'nh-date-format';
  const readFormat = () => {
    try {
      const f = localStorage.getItem(FORMAT_KEY);
      return MD.DATE_FORMATS.includes(f) ? f : 'iso';
    } catch {
      return 'iso';
    }
  };
  const saveFormat = (f) => {
    try {
      localStorage.setItem(FORMAT_KEY, f);
    } catch {}
  };
  const parts = (key) => key.split('-').map(Number);
  const daysIn = (year, month) => new Date(year, month + 1, 0).getDate();
  // Moves a day by whole months, keeping the day of the month where it exists (Jan 31 + 1 month is Feb 28).
  const addMonths = (key, n) => {
    const [y, m, d] = parts(key),
      first = new Date(y, m - 1 + n, 1);
    return U.dayKey(new Date(first.getFullYear(), first.getMonth(), Math.min(d, daysIn(first.getFullYear(), first.getMonth()))));
  };
  // Six weeks starting on the Sunday on or before the 1st, so every month has the same height.
  const monthDays = (key) => {
    const [y, m] = parts(key),
      first = new Date(y, m - 1, 1),
      start = new Date(y, m - 1, 1 - first.getDay());
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      return { key: U.dayKey(d), day: d.getDate(), other: d.getMonth() !== m - 1 };
    });
  };
  const keep = (e) => e.preventDefault();
  let current = null;

  // ad: the editor adapter from components/commands.js (el, rect, save, insertMd).
  // edit: { date, format, onPick(date, format) } to change a date that is already there.
  NH.datePicker = function (ad, edit) {
    if (current) current.close();

    const restore = ad.save(),
      today = U.dayKey();
    let focusDay = edit && /^\d{4}-\d{2}-\d{2}$/.test(edit.date || '') ? edit.date : today,
      format = edit && MD.DATE_FORMATS.includes(edit.format) ? edit.format : readFormat();
    const box = h('div', { class: 'dp', role: 'dialog', 'aria-label': edit ? NH.tr('Change the date') : NH.tr('Pick a date') });
    box.addEventListener('mousedown', keep);

    const insert = (key) => {
      close();

      if (edit) return edit.onPick(key, format);

      restore();
      ad.insertMd('[' + key + '|' + format + ']');
    };
    const move = (key) => {
      focusDay = key;
      draw();
    };
    const setFormat = (f) => {
      format = f;
      saveFormat(f);
      draw();
    };
    const button = (attrs, ...children) => h('button', { type: 'button', ...attrs }, ...children);

    function draw() {
      const [y, m] = parts(focusDay),
        weekdays = monthDays(focusDay).slice(0, 7);
      box.replaceChildren(
        h(
          'div',
          { class: 'dp-head' },
          ui.act('prevMonth', () => move(addMonths(focusDay, -1))),
          h('span', { class: 'dp-month', 'aria-live': 'polite' },
            new Date(y, m - 1, 1).toLocaleDateString(NH.i18n.locale(), { month: 'long', year: 'numeric' })),
          ui.act('nextMonth', () => move(addMonths(focusDay, 1))),
          ui.act('close', () => close(true))
        ),
        h(
          'div',
          { class: 'dp-formats', role: 'radiogroup', 'aria-label': NH.tr('Date format') },
          FORMATS.map(([value, label]) =>
            button(
              {
                class: 'chip' + (format === value ? ' on' : ''),
                role: 'radio',
                'aria-checked': String(format === value),
                title: MD.formatDate(focusDay, value),
                onclick: () => setFormat(value)
              },
              label
            )
          )
        ),
        h(
          'div',
          { class: 'dp-grid', role: 'grid' },
          weekdays.map((d) =>
            h('span', { class: 'dp-weekday' }, new Date(d.key + 'T00:00:00').toLocaleDateString(NH.i18n.locale(), { weekday: 'narrow' }))
          ),
          monthDays(focusDay).map((d) =>
            button(
              {
                class:
                  'dp-day' + (d.other ? ' other' : '') + (d.key === today ? ' today' : '') + (d.key === focusDay ? ' on' : ''),
                'aria-label': MD.formatDate(d.key, 'long'),
                'aria-selected': String(d.key === focusDay),
                onclick: () => insert(d.key)
              },
              String(d.day)
            )
          )
        ),
        h(
          'div',
          { class: 'dp-foot' },
          ui.btn(NH.tr('Today'), () => insert(today), { sm: true, text: true }),
          h('span', { class: 'm sm' }, MD.formatDate(focusDay, format))
        )
      );
      place();
    }
    function place() {
      if (!box.isConnected) document.body.append(box);

      const r = ad.rect(),
        w = box.offsetWidth,
        hgt = box.offsetHeight,
        below = r.bottom + 6;
      box.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
      box.style.top = (below + hgt > window.innerHeight - 8 ? Math.max(8, r.bottom - hgt - 30) : below) + 'px';
    }
    const STEP = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    // Runs before the editor sees the key (document, capture phase); keys it does not use close it and reach the editor.
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      let handled = true;

      if (STEP[e.key]) move(U.addDays(focusDay, STEP[e.key]));
      else if (e.key === 'PageUp' || e.key === 'PageDown') move(addMonths(focusDay, e.key === 'PageUp' ? -1 : 1));
      else if (e.key === 'Enter') insert(focusDay);
      else if (e.key === 'Tab') {
        const i = FORMATS.findIndex(([value]) => value === format);
        setFormat(FORMATS[(i + (e.shiftKey ? FORMATS.length - 1 : 1)) % FORMATS.length][0]);
      } else if (e.key === 'Escape') close(true);
      else if (e.key === 'Shift') return;
      else {
        handled = false;
        close();
      }

      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const onOutside = (e) => {
      if (!box.contains(e.target)) close();
    };
    // Leaving the editor (another page, another field) closes the calendar.
    const onFocusOut = () =>
      setTimeout(() => {
        if (current === api && !ad.el.contains(document.activeElement) && !box.contains(document.activeElement)) close();
      }, 0);

    function close(refocus) {
      if (current !== api) return;

      current = null;
      box.remove();
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onOutside, true);
      ad.el.removeEventListener('focusout', onFocusOut);
      window.removeEventListener('resize', place);

      if (refocus) restore();
    }
    const api = { close: () => close() };
    current = api;
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onOutside, true);
    ad.el.addEventListener('focusout', onFocusOut);
    window.addEventListener('resize', place);
    draw();
    return api;
  };
})();
