// Table page: Data (an editable grid), Fields (the definition) and Form (design and fill). Edits are kept in memory and saved
// to the table's files about half a second after the last change.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    ui = NH.ui,
    api = NH.api,
    T = NH.table,
    Tabulator = window.NHTabulator.TabulatorFull;
  const typeOpts = (complex) =>
    T.TYPES.filter((t) => complex || !T.isComplex(t)).map((t) => ({ value: t.key, label: t.label }));
  const PAGE_SIZE = () => Math.max(10, Number(NH.store.state.settings.tableRowsPerPage) || 100);
  // Smallest comfortable width of a column by field type. People can drag a header edge to change it (kept per table).
  const MINW = {
    text: 150,
    longtext: 220,
    number: 90,
    currency: 100,
    percent: 90,
    date: 140,
    datetime: 200,
    time: 110,
    yesno: 70,
    choice: 140,
    multichoice: 180,
    rating: 90,
    url: 180,
    email: 180,
    phone: 150,
    color: 120,
    month: 150,
    week: 150,
    slider: 170
  };
  const download = (name, blob) => {
    const a = h('a', { href: URL.createObjectURL(blob), download: name, style: { display: 'none' } });
    document.body.append(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(a.href);
    }, 1000);
  };
  const safe = (s) =>
    String(s)
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .trim() || 'table';
  const setPath = (o, path, v) => {
    for (let i = 0; i < path.length - 1; i++) {
      if (!o[path[i]] || typeof o[path[i]] !== 'object') o[path[i]] = {};

      o = o[path[i]];
    }

    o[path[path.length - 1]] = v;
  };
  const localInput = (v) => {
    const d = new Date(v);

    if (isNaN(d)) return '';

    const p = (n) => String(n).padStart(2, '0');
    return (
      d.getFullYear() +
      '-' +
      p(d.getMonth() + 1) +
      '-' +
      p(d.getDate()) +
      'T' +
      p(d.getHours()) +
      ':' +
      p(d.getMinutes())
    );
  };
  const clone = (x) => JSON.parse(JSON.stringify(x));

  // One input for one value. get() reads it, set(v) stores it. Typed text is checked before it is stored.
  function editor(f, get, set, o = {}) {
    const cls = 'tbl-in' + (o.big ? ' big' : ''),
      v = get();
    const commit = (el) => {
      const r = T.coerce(f, el.value);

      if (r.err) {
        ui.toast(f.label + ': ' + r.err, true);
        el.value = T.raw(f, get());
        return;
      }

      set(r.v);
      el.value = T.raw(f, r.v);
    };

    switch (f.type) {
      case 'yesno':
        return h('input', {
          type: 'checkbox',
          class: 'tbl-chk',
          checked: v === true,
          'aria-label': f.label,
          onchange: (e) => set(e.target.checked)
        });
      case 'choice':
        return h(
          'select',
          { class: cls, 'aria-label': f.label, onchange: (e) => set(e.target.value || null) },
          h('option', { value: '' }, ''),
          (f.options || []).map((x) => h('option', { value: x, selected: x === v }, x))
        );
      case 'rating':
        return h(
          'select',
          { class: cls, 'aria-label': f.label, onchange: (e) => set(e.target.value ? Number(e.target.value) : null) },
          h('option', { value: '' }, ''),
          Array.from({ length: f.max || 5 }, (_, i) =>
            h('option', { value: i + 1, selected: v === i + 1 }, String(i + 1))
          )
        );
      case 'date':
        return h('input', {
          type: 'date',
          class: cls,
          value: v || '',
          'aria-label': f.label,
          onchange: (e) => set(e.target.value || null)
        });
      case 'time':
        return h('input', {
          type: 'time',
          class: cls,
          value: v || '',
          'aria-label': f.label,
          onchange: (e) => set(e.target.value || null)
        });
      case 'datetime':
        return h('input', {
          type: 'datetime-local',
          class: cls,
          value: v ? localInput(v) : '',
          'aria-label': f.label,
          onchange: (e) => set(e.target.value ? new Date(e.target.value).toISOString() : null)
        });
      case 'phone':
        return h('input', {
          type: 'tel',
          class: cls,
          value: v || '',
          inputmode: 'tel',
          placeholder: '+1 555 123 4567',
          'aria-label': f.label,
          onchange: (e) => commit(e.target)
        });
      case 'color':
        return h(
          'span',
          { class: 'tbl-colorw' + (v ? '' : ' unset') },
          h('input', {
            type: 'color',
            class: 'tbl-color',
            value: v || '#ffffff',
            'aria-label': f.label,
            onchange: (e) => {
              set(e.target.value);
              e.target.parentNode.classList.remove('unset');
            }
          }),
          h('span', { class: 'm sm' }, v || 'none'),
          v
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'xbtn',
                  title: NH.tr('Clear'),
                  'aria-label': NH.tr('Clear color'),
                  onclick: (e) => {
                    set(null);
                    e.currentTarget.parentNode.classList.add('unset');
                    e.currentTarget.remove();
                  }
                },
                '\u00d7'
              )
            : null
        );
      case 'month':
        return h('input', {
          type: 'month',
          class: cls,
          value: v || '',
          'aria-label': f.label,
          onchange: (e) => set(e.target.value || null)
        });
      case 'week':
        return h('input', {
          type: 'week',
          class: cls,
          value: v || '',
          'aria-label': f.label,
          onchange: (e) => set(e.target.value || null)
        });
      case 'slider': {
        const lo = f.min != null && f.min !== '' ? Number(f.min) : 0,
          hi = f.max != null && f.max !== '' ? Number(f.max) : 100,
          out = h('output', { class: 'tbl-sout' }, v == null ? '\u2014' : String(v));
        return h(
          'span',
          { class: 'tbl-slider' },
          h('input', {
            type: 'range',
            min: lo,
            max: hi,
            step: f.step || 1,
            value: v == null ? lo : v,
            'aria-label': f.label,
            oninput: (e) => {
              out.textContent = e.target.value;
            },
            onchange: (e) => set(Number(e.target.value))
          }),
          out
        );
      }
      case 'longtext':
        if (o.big)
          return h(
            'textarea',
            { class: cls, rows: 3, 'aria-label': f.label, onchange: (e) => commit(e.target) },
            T.raw(f, v)
          );
    }

    const num = ['number', 'currency', 'percent'].includes(f.type);
    return h('input', {
      type: 'text',
      class: cls + (num ? ' num' : ''),
      value: T.raw(f, v),
      inputmode: num ? 'decimal' : null,
      placeholder: f.type === 'multichoice' ? 'a; b' : '',
      'aria-label': f.label,
      onchange: (e) => commit(e.target)
    });
  }

  /** Builds the table's editable data, fields, and form views for the given table item. */
  NH.TableEditor = function (item, ext = {}) {
    const root = h('div', { class: 'tbl' });
    const key = (k) => 'nh-tbl-' + k + '-' + item.id;
    let st = null,
      tab = localStorage.getItem(key('tab')) || 'data',
      view = localStorage.getItem(key('view')) || 'unnested',
      sub = localStorage.getItem(key('sub')) || '',
      fmode = 'fill';
    let page = 0,
      sort = null,
      filter = '',
      draft = {},
      dirtyData = false,
      dirtyDef = false,
      dirtyForm = false,
      timers = {};
    const open = new Set();
    let grids = [],
      rowToFocus = null; // a row just added with + Row: the next grid that shows it scrolls to it and focuses its first cell
    const destroyGrids = () => {
      grids.forEach((grid) => grid.destroy());
      grids = [];
    };

    const later = (k, fn) => {
      clearTimeout(timers[k]);
      timers[k] = setTimeout(fn, k === 'data' ? 600 : 300);
    };
    const flush = async () => {
      try {
        if (dirtyDef) {
          dirtyDef = false;
          await api.tables.saveDef(item.id, st.def);
        }

        if (dirtyData) {
          dirtyData = false;
          await api.tables.saveData(item.id, st.data);
        }

        if (dirtyForm) {
          dirtyForm = false;
          await api.tables.saveForm(item.id, st.form);
        }

        if (dirtyChart) await flushChart();
      } catch (e) {
        ui.fail(e);
      }
    };
    const markData = () => {
      dirtyData = true;
      later('data', flush);
    };
    const markDef = () => {
      dirtyDef = true;
      later('def', flush);
    };
    const markForm = () => {
      dirtyForm = true;
      later('form', flush);
    };
    const poll = setInterval(() => {
      if (!root.isConnected) {
        clearInterval(poll);
        destroyGrids();
        flush();
      }
    }, 3000);
    window.addEventListener('beforeunload', () => {
      flush();
    });

    const setTab = (t) => {
      tab = t;
      localStorage.setItem(key('tab'), t);
      draw();
    };
    const hasComplex = () => st.def.fields.some(T.isComplex);

    // ---------- Data ----------
    function colsFor(fields) {
      return T.flatColumns(fields).map((c) => Object.assign({ f: c.field }, c));
    }
    function rowLabel(ref) {
      const first = T.leaves(st.def.fields)[0];
      return (
        String(st.data.rows.indexOf(ref.root) + 1) +
        (first ? ' \u00b7 ' + (T.display(first, ref.root[first.key]) || '') : '')
      );
    }

    function grid({ cols, refs, num, deletable, dup, nested, offset }) {
      const wk = (c) => (nested ? 'n:' : '') + (c.parent ? 'row' : (c.path || []).join('.')),
        widths = (() => {
          try {
            return JSON.parse(localStorage.getItem(key('w'))) || {};
          } catch (e) {
            return {};
          }
        })(),
        sheet = localStorage.getItem(key('sheet')) === '1',
        host = h('div', { class: 'tbl-grid' + (sheet ? ' sheet' : '') }),
        wrap = h('div', { class: 'tbl-wrap tbl-tabulator-wrap' }, host),
        rowData = refs.map((ref, i) => ({ _nhRef: ref, _nhIndex: (offset || 0) + i }));
      const letters = (n) => {
        let label = '';
        n++;

        while (n > 0) {
          const r = (n - 1) % 26;
          label = String.fromCharCode(65 + r) + label;
          n = Math.floor((n - 1) / 26);
        }

        return label;
      };
      const wrapLabel = (label) => String(label).replace(/\//g, '/\u200b');
      const canDup = (ref) => !!(dup || ref.duplicate);
      const rowMenu = (e, ref) => {
        e.preventDefault();
        ui.menu(e.clientX, e.clientY, [
          ...(canDup(ref)
            ? [{ label: ref.duplicate ? NH.tr('Duplicate this entry') : NH.tr('Duplicate row'), onClick: () => dupRow(ref) }]
            : []),
          ...(deletable
            ? [
                {
                  label: ref.remove ? NH.tr('Delete this entry') : ref.clear ? NH.tr('Delete these values') : NH.tr('Delete row'),
                  danger: true,
                  onClick: () => delRow(ref)
                }
              ]
            : [])
        ]);
      };
      const dupRow = (ref) => {
        if (ref.duplicate) {
          ref.duplicate();
          T.touch(ref.root);
          markData();
          drawData();
          return;
        }

        if (st.data.rows.length >= T.LIM.rows) return ui.toast(NH.tr('A table can hold up to {rows} rows', { rows: T.LIM.rows }), true);

        const row = clone(ref.obj);
        delete row._id;
        T.addRow(st.data, row);
        markData();
        drawData();
      };
      const delRow = async (ref) => {
        const position = st.data.rows.indexOf(ref.root) + 1;

        if (ref.remove) ref.remove();
        else if (ref.clear) {
          if (!(await ui.confirm(NH.tr('Delete the values in this tab for row {position}?', { position: position }), NH.tr('Delete')))) return;

          ref.clear();
        } else {
          if (!(await ui.confirm(NH.tr('Delete row {position}?', { position: position }), NH.tr('Delete')))) return;

          st.data.rows = st.data.rows.filter((row) => row !== ref.obj);
        }

        T.touch(ref.root);
        markData();
        drawData();
      };
      const refOf = (component) => component.getRow().getData()._nhRef;
      const fieldColumns = cols.map((c, i) => {
        const field = 'field-' + i,
          defaultWidth = c.parent ? 150 : c.repeat ? 130 : MINW[c.f && c.f.type] || 150,
          title = c.sortable
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'tbl-sort',
                  onclick: (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    sort = sort && sort.i === i ? (sort.dir === 1 ? { i, dir: -1 } : null) : { i, dir: 1 };
                    page = 0;
                    drawData();
                  }
                },
                wrapLabel(c.label),
                sort && sort.i === i ? (sort.dir === 1 ? ' \u25b2' : ' \u25bc') : ''
              )
            : wrapLabel(c.label);
        const column = {
          title,
          field,
          headerSort: false,
          headerWordWrap: true,
          headerHozAlign: c.f && ['number', 'currency', 'percent'].includes(c.f.type) ? 'right' : 'left',
          hozAlign: c.f && ['number', 'currency', 'percent'].includes(c.f.type) ? 'right' : 'left',
          minWidth: widths[wk(c)] ? 56 : defaultWidth,
          ...(widths[wk(c)] ? { width: widths[wk(c)] } : {}),
          resizable: true,
          titleFormatter: () => title,
          formatter: (cell) => {
            const ref = refOf(cell);

            if (c.parent) return h('span', { class: 'ro' }, rowLabel(ref));

            if (c.repeat) {
              const groupKey = ref.root._id + ':' + (ref.index != null ? ref.index : '') + ':' + c.path.join('.'),
                count = (T.valueAt(ref.obj, c.path) || []).length;
              return h(
                'button',
                {
                  type: 'button',
                  class: 'tbl-exp' + (open.has(groupKey) ? ' open' : ''),
                  onclick: (e) => {
                    e.stopPropagation();

                    if (open.has(groupKey)) open.delete(groupKey);
                    else open.add(groupKey);

                    drawData();
                  }
                },
                (open.has(groupKey) ? '\u25be ' : '\u25b8 ') + (count ? count + (count === 1 ? ' entry' : ' entries') : 'add')
              );
            }

            return editor(
              c.f,
              () => T.valueAt(ref.obj, c.path),
              (value) => {
                setPath(ref.ensure(), c.path, value);
                T.touch(ref.root);
                markData();
              }
            );
          },
          cellContext: (e, cell) => rowMenu(e, refOf(cell))
        };
        column.headerDblClick = () => {
          const tableColumn = host._nhTable && host._nhTable.getColumn(field);

          if (!tableColumn) return;

          delete widths[wk(c)];
          tableColumn.setWidth(defaultWidth);

          try {
            localStorage.setItem(key('w'), JSON.stringify(widths));
          } catch (e) {
            /* ignore */
          }
        };
        return column;
      });
      const numberColumn = {
        title: '#',
        field: '_nhIndex',
        width: 44,
        minWidth: 44,
        maxWidth: 44,
        resizable: false,
        headerSort: false,
        hozAlign: 'right',
        frozen: true,
        formatter: (cell) => {
          const ref = refOf(cell);
          return h(
            'span',
            { title: num ? NH.tr('Internal row ID {_id} (used in exports and embeds)', { _id: ref.root._id }) : null },
            String(cell.getValue() + 1)
          );
        },
        cellContext: (e, cell) => rowMenu(e, refOf(cell))
      };
      const actionColumn = {
        title: '',
        field: '_nhActions',
        width: 64,
        minWidth: 64,
        maxWidth: 64,
        resizable: false,
        headerSort: false,
        hozAlign: 'right',
        formatter: (cell) => {
          const ref = refOf(cell);
          return h(
            'span',
            { class: 'tbl-row-actions' },
            canDup(ref)
              ? h(
                  'button',
                  {
                    type: 'button',
                    class: 'xbtn',
                    title: ref.duplicate ? NH.tr('Duplicate this entry') : NH.tr('Duplicate row'),
                    'aria-label': ref.duplicate ? NH.tr('Duplicate this entry') : NH.tr('Duplicate row'),
                    onclick: (e) => {
                      e.stopPropagation();
                      dupRow(ref);
                    }
                  },
                  '\u29c9'
                )
              : null,
            deletable
              ? h(
                  'button',
                  {
                    type: 'button',
                    class: 'xbtn',
                    title: ref.clear ? NH.tr('Delete these values') : 'Delete',
                    'aria-label': ref.clear ? NH.tr('Delete these values') : 'Delete',
                    onclick: (e) => {
                      e.stopPropagation();
                      delRow(ref);
                    }
                  },
                  '\u2715'
                )
              : null
          );
        }
      };
      const tableColumns = [
        numberColumn,
        ...(sheet
          ? fieldColumns.map((column, i) => ({
              title: letters(i),
              headerHozAlign: 'center',
              headerSort: false,
              columns: [column]
            }))
          : fieldColumns),
        actionColumn
      ];
      const sheetKeys = (e) => {
        const target = e.target,
          input = target && target.matches && target.matches('input,select,textarea') ? target : null;

        if (!sheet || !input) return;

        const textual = input.tagName === 'INPUT' && ['text', 'tel', 'email', 'url'].includes(input.type),
          checkbox = input.type === 'checkbox';

        if (!textual && !checkbox) return;

        const currentCell = input.closest('.tabulator-cell'),
          currentRow = input.closest('.tabulator-row');

        if (!currentCell || !currentRow) return;

        const rows = Array.from(host.querySelectorAll('.tabulator-row')).filter((row) => row.closest('.tabulator') === host),
          rowIndex = rows.indexOf(currentRow),
          cells = Array.from(currentRow.querySelectorAll(':scope > .tabulator-cell')),
          columnIndex = cells.indexOf(currentCell);
        let destination = null;

        if (e.key === 'ArrowDown' || e.key === 'Enter') destination = rows[rowIndex + 1]?.querySelectorAll(':scope > .tabulator-cell')[columnIndex];
        else if (e.key === 'ArrowUp') destination = rows[rowIndex - 1]?.querySelectorAll(':scope > .tabulator-cell')[columnIndex];
        else if (e.key === 'ArrowRight' && (checkbox || input.selectionStart === input.value.length)) destination = cells[columnIndex + 1];
        else if (e.key === 'ArrowLeft' && (checkbox || input.selectionStart === 0)) destination = cells[columnIndex - 1];

        const next = destination && destination.querySelector('input,select,textarea');

        if (next) {
          e.preventDefault();
          next.focus();

          if (next.select && next.type !== 'checkbox') next.select();
        }
      };
      const addDetails = (row) => {
        const element = row.getElement(),
          ref = row.getData()._nhRef;
        element.querySelectorAll(':scope > .tbl-row-detail').forEach((detail) => detail.remove());
        const groups = cols.filter((c) => c.repeat && !nested).filter((c) => {
          const groupKey = ref.root._id + ':' + (ref.index != null ? ref.index : '') + ':' + c.path.join('.');
          return open.has(groupKey);
        });

        if (!groups.length) {
          element.classList.remove('tbl-row-open');
          return;
        }

        element.classList.add('tbl-row-open');
        groups.forEach((c) => {
          const entries = T.refsAt(st.def, st.data, c.path).filter((entry) => entry.root === ref.root),
            detail = h(
              'div',
              { class: 'tbl-row-detail' },
              h(
                'div',
                { class: 'row tbl-sub-head' },
                h('b', null, c.f.label),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'btn sm',
                    onclick: () => {
                      T.addEntry(parentRef(ref, c.path), c.f);
                      T.touch(ref.root);
                      markData();
                      drawData();
                    }
                  },
                  NH.tr('+ Entry')
                )
              ),
              entries.length ? grid({ cols: colsFor(c.f.fields), refs: entries, deletable: true, nested: true }) : h('div', { class: 'm sm' }, NH.tr('No entries.'))
            );
          element.append(detail);
        });
      };

      requestAnimationFrame(() => {
        if (!host.isConnected) return;

        const instance = new Tabulator(host, {
          data: rowData,
          columns: tableColumns,
          index: '_nhIndex',
          layout: 'fitDataFill',
          maxHeight: '70vh',
          renderVertical: 'virtual',
          resizableColumn: true,
          movableColumns: false,
          rowFormatter: addDetails
        });
        host._nhTable = instance;
        grids.push(instance);
        host.addEventListener('keydown', sheetKeys);
        instance.on('tableBuilt', () => {
          const added = rowToFocus && rowData.find((entry) => entry._nhRef.obj === rowToFocus);

          if (!added) return;

          rowToFocus = null;
          // Only the rows near the scroll position exist in the page, so scroll first.
          instance
            .scrollToRow(added._nhIndex, 'bottom', true)
            .then(() => {
              const row = instance.getRow(added._nhIndex),
                input = row && row.getElement().querySelector('input,select,textarea');

              if (input) input.focus();
            })
            .catch(() => {}); // the grid was redrawn before it finished scrolling
        });
        instance.on('columnResized', (column) => {
          const match = /^field-(\d+)$/.exec(column.getField() || '');

          if (!match) return;

          widths[wk(cols[+match[1]])] = column.getWidth();

          try {
            localStorage.setItem(key('w'), JSON.stringify(widths));
          } catch (e) {
            /* ignore */
          }
        });
      });

      return wrap;
    }

    // The ref that owns a repeating group found at path (path ends with the repeat's key).
    function parentRef(ref, path) {
      const o = ref.obj;
      let r = {
        obj: o,
        root: ref.root,
        ensure: () => {
          let x = o;

          for (let i = 0; i < path.length - 1; i++) {
            if (!x[path[i]]) x[path[i]] = {};

            x = x[path[i]];
          }

          return x;
        }
      };
      return r;
    }

    function rootRefs() {
      let refs = T.refsAt(st.def, st.data, []);
      const cols =
        view === 'nested'
          ? T.tabs(st.def)[0].fields.map((f) => ({ path: [f.key], f }))
          : colsFor(st.def.fields).filter((c) => !c.repeat);

      if (filter.trim()) {
        const q = filter.trim().toLowerCase();
        refs = refs.filter((r) => cols.some((c) => T.raw(c.f, T.valueAt(r.obj, c.path)).toLowerCase().includes(q)));
      }

      return refs;
    }
    let dataBox = null;
    const dataTabLabel = () => NH.tr('Data \u00b7 {n}', { n: st.data.rows.length });
    function drawData() {
      if (tab !== 'data' || !dataBox || !dataBox.isConnected) return;

      destroyGrids();
      const n = buildData();
      dataBox.replaceWith(n);
      dataBox = n;
      const dataTab = root.querySelector('.tbl-tab[data-tab="data"]');

      if (dataTab) dataTab.textContent = dataTabLabel();
    }
    // Right-click on a sheet tab: delete every value in it (the whole group or repeating group in all rows), or all rows for the first tab.
    function tabMenu(e, t) {
      const isRootTab = !t.path.length;
      ui.menu(e.clientX, e.clientY, [
        {
          label: isRootTab ? NH.tr('Delete all rows\u2026') : NH.tr('Delete all values in "{label}"\u2026', { label: t.label }),
          danger: true,
          onClick: async () => {
            if (!st.data.rows.length) return ui.toast(NH.tr('Nothing to delete.'));

            const msg = isRootTab
              ? NH.tr('Delete all {n} rows? This cannot be undone.', { n: st.data.rows.length })
              : NH.tr('Delete everything entered in "{label}" for all rows? The rows themselves stay. This cannot be undone.', { label: t.label });

            if (!(await ui.confirm(msg, NH.tr('Delete')))) return;

            if (isRootTab) {
              st.data.rows = [];
              page = 0;
            } else {
              const touched = new Set();
              T.refsAt(st.def, st.data, t.path)
                .slice()
                .reverse()
                .forEach((r) => {
                  if (r.remove) r.remove();
                  else if (r.clear) r.clear();

                  touched.add(r.root);
                });
              touched.forEach((r) => T.touch(r));
            }

            markData();
            drawData();
            ui.toast(NH.tr('Deleted'));
          }
        }
      ]);
    }
    function buildData() {
      const box = h('div'),
        complex = hasComplex(),
        nested = view === 'nested' && complex,
        tabs = T.tabs(st.def);
      const bar = h(
        'div',
        { class: 'row wrap tbl-bar' },
        ui.btn(
          NH.tr('+ Row'),
          () => {
            if (st.data.rows.length >= T.LIM.rows)
              return ui.toast(NH.tr('A table can hold up to {rows} rows', { rows: T.LIM.rows }), true);

            rowToFocus = T.addRow(st.data);
            markData();
            page = Math.floor((st.data.rows.length - 1) / PAGE_SIZE());
            // In the Nested view the new row is in the first tab; a repeating group's tab would not show it.
            sub = '';
            localStorage.setItem(key('sub'), sub);
            filter = '';
            sort = null;
            drawData();
          },
          { kind: 'primary', sm: true }
        ),
        ui.btn(NH.tr('Import CSV'), importCsv, { sm: true }),
        ui.btn(
          NH.tr('Export \u25be'),
          (e) => {
            const r = e.currentTarget.getBoundingClientRect();
            ui.menu(r.left, r.bottom, [
              { label: NH.tr('Excel (one sheet per level)'), onClick: exportXlsx },
              { label: NH.tr('CSV (a file per level)'), onClick: exportCsv },
              { label: NH.tr('JSON (definition and data)'), onClick: exportJson }
            ]);
          },
          { sm: true }
        ),
        h(
          'span',
          { class: 'tbl-seg', role: 'group', 'aria-label': NH.tr('Look') },
          ['grid', 'sheet'].map((v) => {
            const on = (localStorage.getItem(key('sheet')) === '1') === (v === 'sheet'),
              nm = v === 'sheet' ? 'lookSheet' : 'lookGrid';
            return h('button', {
              type: 'button',
              class: on ? 'on' : '',
              'aria-pressed': String(on),
              title: ui.actText(nm),
              'aria-label': ui.actText(nm),
              html: ui.actIcon(nm),
              onclick: () => {
                localStorage.setItem(key('sheet'), v === 'sheet' ? '1' : '0');
                drawData();
              }
            });
          })
        ),
        complex
          ? h(
              'span',
              { class: 'tbl-seg', role: 'group', 'aria-label': NH.tr('View') },
              ['unnested', 'nested'].map((v) => {
                const nm = v === 'nested' ? 'viewNested' : 'viewUnnested';
                return h('button', {
                  type: 'button',
                  class: view === v ? 'on' : '',
                  'aria-pressed': String(view === v),
                  title: ui.actText(nm),
                  'aria-label': ui.actText(nm),
                  html: ui.actIcon(nm),
                  onclick: () => {
                    view = v;
                    localStorage.setItem(key('view'), v);
                    page = 0;
                    sort = null;
                    drawData();
                  }
                });
              })
            )
          : null,
        h('input', {
          type: 'search',
          class: 'tbl-filter',
          placeholder: NH.tr('Filter rows'),
          value: filter,
          'aria-label': NH.tr('Filter rows'),
          oninput: (e) => {
            filter = e.target.value;
            page = 0;
            clearTimeout(timers.f);
            timers.f = setTimeout(() => {
              drawData();
              const i = root.querySelector('.tbl-filter');

              if (i) {
                i.focus();
                i.setSelectionRange(filter.length, filter.length);
              }
            }, 250);
          }
        })
      );
      box.append(bar);
      let cur = tabs[0];

      if (nested) {
        const active = tabs.find((t) => t.path.join('.') === sub) || tabs[0];
        cur = active;
        box.append(
          h(
            'div',
            { class: 'tbl-tabs sub' },
            tabs.map((t) =>
              h(
                'button',
                {
                  type: 'button',
                  class: 'tbl-tab' + (t === active ? ' on' : ''),
                  oncontextmenu: (e) => {
                    e.preventDefault();
                    tabMenu(e, t);
                  },
                  onclick: () => {
                    sub = t.path.join('.');
                    localStorage.setItem(key('sub'), sub);
                    page = 0;
                    sort = null;
                    drawData();
                  }
                },
                t.label +
                  (t.path.length
                    ? ' \u00b7 ' + T.refsAt(st.def, st.data, t.path).length
                    : ' \u00b7 ' + st.data.rows.length)
              )
            )
          )
        );
      }

      let refs,
        cols,
        isRoot = !nested || !cur.path.length;

      if (isRoot) {
        refs = rootRefs();
        cols = (
          nested
            ? cur.fields.map((f) => ({ path: [f.key], f, label: f.label }))
            : colsFor(st.def.fields).map((c) => (c.repeat ? c : c))
        ).map((c) => Object.assign({ sortable: !c.repeat }, c));

        if (sort && cols[sort.i] && !cols[sort.i].repeat) {
          const c = cols[sort.i];
          refs = refs.slice().sort((a, b) => {
            const x = T.valueAt(a.obj, c.path),
              y = T.valueAt(b.obj, c.path);

            if (x == null && y == null) return 0;

            if (x == null) return 1;

            if (y == null) return -1;

            return (
              (typeof x === 'number' && typeof y === 'number'
                ? x - y
                : T.raw(c.f, x).localeCompare(T.raw(c.f, y), undefined, { numeric: true })) * sort.dir
            );
          });
        }
      } else {
        refs = T.refsAt(st.def, st.data, cur.path);
        cols = [{ parent: true, label: NH.tr('Row') }].concat(cur.fields.map((f) => ({ path: [f.key], f, label: f.label })));
      }

      const PS = PAGE_SIZE(),
        total = refs.length,
        pages = Math.max(1, Math.ceil(total / PS));

      if (page >= pages) page = pages - 1;

      const shown = refs.slice(page * PS, page * PS + PS);

      if (!st.data.rows.length) box.append(h('div', { class: 'empty' }, NH.tr('No rows yet. Use + Row, or import a CSV.')));
      else if (!shown.length)
        box.append(
          h(
            'div',
            { class: 'empty' },
            isRoot
              ? NH.tr('No rows match.')
              : cur.kind === 'repeat'
                ? NH.tr('No entries yet. Add them from a row in the {name} tab (Unnested view) or in the Form.', { name: st.def.name })
                : NH.tr('Nothing here yet.')
          )
        );
      else
        box.append(grid({ cols, refs: shown, offset: page * PS, num: isRoot, deletable: true, dup: isRoot, nested }));

      if (!isRoot && cur.kind === 'repeat')
        box.append(
          h(
            'div',
            { class: 'row', style: { marginTop: '8px' } },
            ui.select(
              [{ value: '', label: NH.tr('Add an entry to\u2026') }].concat(
                st.data.rows.map((r) => ({ value: r._id, label: rowLabel({ root: r }) }))
              ),
              '',
              (v) => {
                if (!v) return;

                const r = st.data.rows.find((x) => String(x._id) === v);
                T.addEntry(parentRef({ obj: r, root: r }, cur.path), cur.field);
                T.touch(r);
                markData();
                drawData();
              }
            )
          )
        );

      if (total > PS) {
        const nums = [
            ...new Set([0, page - 2, page - 1, page, page + 1, page + 2, pages - 1].filter((n) => n >= 0 && n < pages))
          ].sort((x, y) => x - y),
          out = [];
        nums.forEach((n, i) => {
          if (i && n - nums[i - 1] > 1) out.push(h('span', { class: 'm' }, '\u2026'));

          out.push(
            h(
              'button',
              {
                type: 'button',
                class: 'chip' + (n === page ? ' on' : ''),
                'aria-current': n === page ? 'page' : null,
                onclick: () => {
                  page = n;
                  drawData();
                }
              },
              String(n + 1)
            )
          );
        });
        box.append(
          h(
            'div',
            { class: 'row wrap tbl-pager' },
            ui.btn(
              NH.tr('\u2039 Previous'),
              () => {
                page--;
                drawData();
              },
              { sm: true, disabled: page === 0 }
            ),
            ...out,
            ui.btn(
              NH.tr('Next \u203a'),
              () => {
                page++;
                drawData();
              },
              { sm: true, disabled: page >= pages - 1 }
            ),
            h(
              'span',
              { class: 'm sm' },
              NH.tr('Page {page} of {pages} \u00b7 rows {from} to {to} of {total}', { page: page + 1, pages, from: page * PS + 1, to: Math.min(total, page * PS + PS), total })
            )
          )
        );
      }

      // The sheet tabs (one per group) sit at the bottom, like Excel and Google Sheets.
      const tb = box.querySelector(':scope > .tbl-tabs.sub');

      if (tb) {
        tb.className = 'tbl-sheettabs';
        tb.setAttribute('role', 'tablist');
        box.append(tb);
      }

      return box;
    }
    const fileName = () => safe(st.name || item.title);
    let exporting = false;
    const exportXlsx = async () => {
      if (exporting) return;

      exporting = true;
      ui.toast(NH.tr('Preparing Excel export'));
      try {
        const name = fileName();
        const bytes = await NH.xlsx.build(T.xlsxSheets(st.def, st.data));
        download(name + '.xlsx', new Blob([bytes], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        }));
        ui.toast(NH.tr('Exported to Excel'));
      } catch (error) {
        ui.fail(error);
      } finally {
        exporting = false;
      }
    };
    const exportCsv = async () => {
      if (exporting) return;

      exporting = true;
      ui.toast(NH.tr('Preparing CSV export'));
      try {
        const name = fileName(),
          sheets = T.sheets(st.def, st.data),
          enc = new TextEncoder(),
          csv = (s) => enc.encode('\uFEFF' + T.toCSV([s.header].concat(s.rows)));

        if (sheets.length === 1) download(name + '.csv', new Blob([csv(sheets[0])], { type: 'text/csv' }));
        else {
          const bytes = await NH.xlsx.zip(sheets.map((s, i) => ({
            name: (i ? name + '-' + safe(s.name) : name) + '.csv',
            data: csv(s)
          })));
          download(name + '.zip', new Blob([bytes], { type: 'application/zip' }));
        }
        ui.toast((sheets.length === 1 ? NH.tr('Exported 1 file') : NH.tr('Exported {n} files', { n: sheets.length })));
      } catch (error) {
        ui.fail(error);
      } finally {
        exporting = false;
      }
    };
    const exportJson = () => {
      download(
        fileName() + '.json',
        new Blob([JSON.stringify({ definition: st.def, data: st.data }, null, 2)], { type: 'application/json' })
      );
      ui.toast(NH.tr('Exported'));
    };

    function importCsv() {
      const inp = h('input', { type: 'file', accept: '.csv,.tsv,.txt,text/csv', style: { display: 'none' } });
      inp.onchange = async () => {
        const file = inp.files[0];

        if (!file) return;

        try {
          const rows = T.parseCSV(await file.text());

          if (rows.length < 2) return ui.toast(NH.tr('The file has no rows to import'), true);

          const heads = rows[0].map((x) => String(x).trim()),
            body = rows.slice(1),
            det = T.detect(heads, body),
            leaf = T.leaves(st.def.fields);
          const plan = det.map((d, i) => {
            const m = leaf.find((f) => f.label.toLowerCase() === d.label.toLowerCase());
            return { i, d, field: m || null, type: d.type };
          });
          const fresh = plan.filter((p) => !p.field);
          const sel = fresh.map((p) =>
            ui.select(typeOpts(false), p.type, (v) => {
              p.type = v;
            })
          );
          const msg = h(
            'div',
            null,
            h(
              'div',
              { class: 'm', style: { marginBottom: '8px' } },
              (fresh.length ? NH.tr('{n} rows. Check the type found for each new column.', { n: body.length }) : NH.tr('{n} rows. Every column matches an existing field.', { n: body.length }))
            ),
            fresh.length
              ? h(
                  'div',
                  { class: 'tbl-wrap', style: { maxHeight: '300px' } },
                  h(
                    'table',
                    { class: 'tbl-grid' },
                    h(
                      'thead',
                      null,
                      h('tr', null, h('th', null, NH.tr('Column')), h('th', null, NH.tr('Sample')), h('th', null, NH.tr('Type')))
                    ),
                    h(
                      'tbody',
                      null,
                      fresh.map((p, k) =>
                        h(
                          'tr',
                          null,
                          h('td', { class: 'ro' }, p.d.label),
                          h(
                            'td',
                            { class: 'ro' },
                            body
                              .slice(0, 3)
                              .map((r) => r[p.i])
                              .filter(Boolean)
                              .join(', ')
                              .slice(0, 60)
                          ),
                          h('td', null, sel[k])
                        )
                      )
                    )
                  )
                )
              : null
          );
          ui.modal({
            title: NH.tr('Import {name}', { name: file.name }),
            body: msg,
            width: 560,
            actions: [
              { label: NH.tr('Cancel') },
              {
                label: NH.tr('Import'),
                kind: 'primary',
                onClick: () => {
                  try {
                    if (
                      !st.data.rows.length &&
                      st.def.fields.length === 1 &&
                      st.def.fields[0].key === 'name' &&
                      !plan.some((p) => p.field)
                    )
                      st.def.fields = [];

                    fresh.forEach((p) => {
                      const base = { label: p.d.label, type: p.type };

                      if (p.type === 'choice' || p.type === 'multichoice')
                        base.options =
                          p.d.options ||
                          [...new Set(body.map((r) => String(r[p.i] || '').trim()).filter(Boolean))].slice(0, 50);

                      if (p.type === 'currency') base.currency = 'USD';

                      p.field = T.addField(st.def, [], base);
                    });
                    let bad = 0,
                      n = 0;
                    body.forEach((r) => {
                      if (st.data.rows.length >= T.LIM.rows) return;

                      const vals = {};
                      plan.forEach((p) => {
                        const c = T.coerce(p.field, r[p.i]);

                        if (c.err) bad++;
                        else if (c.v != null) vals[p.field.key] = c.v;
                      });
                      T.addRow(st.data, vals);
                      n++;
                    });
                    markDef();
                    markData();
                    draw();
                    ui.toast(
                      (bad ? NH.tr('Imported {n} rows. {bad} values did not fit their type and were left empty.', { n, bad }) : NH.tr('Imported {n} rows', { n }))
                    );
                  } catch (e) {
                    ui.fail(e);
                    return false;
                  }
                }
              }
            ]
          });
        } catch (e) {
          ui.fail(e);
        }
      };
      document.body.append(inp);
      inp.click();
      setTimeout(() => inp.remove(), 60000);
    }

    // ---------- Fields ----------
    function addFieldDialog(parentPath) {
      const label = h('input', { type: 'text', placeholder: NH.tr('Field name'), style: { width: '100%' } }),
        opts = h('input', {
          type: 'text',
          placeholder: NH.tr('Options, separated by commas'),
          style: { width: '100%', display: 'none' }
        });
      let type = 'text';
      const sel = ui.select(typeOpts(parentPath.length < T.LIM.depth), 'text', (v) => {
        type = v;
        opts.style.display = v === 'choice' || v === 'multichoice' ? '' : 'none';
      });
      ui.modal({
        title: NH.tr('Add a field'),
        body: h('div', { style: { display: 'grid', gap: '10px' } }, label, sel, opts),
        width: 420,
        actions: [
          { label: NH.tr('Cancel') },
          {
            label: NH.tr('Add'),
            kind: 'primary',
            onClick: () => {
              try {
                const f = { label: label.value.trim(), type };

                if (!f.label) throw new Error(NH.tr('Give the field a name'));

                if (type === 'choice' || type === 'multichoice')
                  f.options = [
                    ...new Set(
                      opts.value
                        .split(',')
                        .map((x) => x.trim())
                        .filter(Boolean)
                    )
                  ];

                T.addField(st.def, parentPath, f);
                markDef();
                draw();
              } catch (e) {
                ui.fail(e);
                return false;
              }
            }
          }
        ]
      });
      setTimeout(() => label.focus(), 0);
    }
    async function fromOtherDialog() {
      const all = (await api.tables.list()).filter((t) => t.item !== item.id);

      if (!all.length) return ui.toast(NH.tr('There are no other tables yet'));

      const body = h('div', { style: { display: 'grid', gap: '10px' } }),
        list = h('div', { class: 'tbl-pick' });
      let other = null;
      const show = async (id) => {
        clear(list);
        other = (await api.tables.open(Number(id), (all.find((t) => String(t.item) === String(id)) || {}).name)).def;
        const have = new Set(st.def.fields.map((f) => f.key));
        const avail = other.fields.filter((f) => !have.has(f.key));

        if (!avail.length) list.append(h('div', { class: 'm' }, NH.tr('Every field in that table is already here.')));

        avail.forEach((f) =>
          list.append(
            h(
              'label',
              { class: 'row' },
              h('input', { type: 'checkbox', 'data-key': f.key }),
              f.label,
              h('span', { class: 'm sm' }, T.LABEL[f.type])
            )
          )
        );
      };
      body.append(
        ui.select(
          all.map((t) => ({ value: t.item, label: t.name })),
          all[0].item,
          show
        ),
        h('div', { class: 'm sm' }, NH.tr('Fields are copied. Changing one table never changes the other.')),
        list
      );
      show(all[0].item);
      ui.modal({
        title: NH.tr('Add fields from another table'),
        body,
        width: 460,
        actions: [
          { label: NH.tr('Cancel') },
          {
            label: NH.tr('Add'),
            kind: 'primary',
            onClick: () => {
              try {
                list.querySelectorAll('input:checked').forEach((c) => {
                  const f = clone(other.fields.find((x) => x.key === c.dataset.key));
                  T.addField(st.def, [], f);
                });
                markDef();
                draw();
              } catch (e) {
                ui.fail(e);
                return false;
              }
            }
          }
        ]
      });
    }
    async function deleteField(path) {
      const f = T.findField(st.def.fields, path),
        n = T.countValues(st.def, st.data, path);

      if (
        !(await ui.confirm(
          (!n ? NH.tr('Remove "{label}"? This cannot be undone.', { label: f.label }) : n === 1 ? NH.tr('Remove "{label}" and its 1 value? This cannot be undone.', { label: f.label }) : NH.tr('Remove "{label}" and its {n} values? This cannot be undone.', { label: f.label, n })),
          NH.tr('Remove')
        ))
      )
        return;

      T.removeField(st.def, st.data, path);
      markDef();
      markData();
      draw();
    }
    function fieldRow(f, path, depth, count, i) {
      const guard = async (patch, undo) => {
        try {
          const r = T.changeType(st.def, st.data, path, patch, false);

          if (
            r.failed &&
            !(await ui.confirm(
              NH.tr('{failed} of {total} values do not fit and will be cleared. Continue?', { failed: r.failed, total: r.total }),
              NH.tr('Change')
            ))
          ) {
            draw();
            return;
          }

          T.changeType(st.def, st.data, path, patch, true);
          markDef();
          markData();
          draw();
        } catch (e) {
          ui.fail(e);
          draw();
        }
      };
      const cx = T.isComplex(f),
        extra = [];

      if (f.type === 'choice' || f.type === 'multichoice')
        extra.push(
          h('input', {
            type: 'text',
            class: 'tbl-in',
            value: (f.options || []).join(', '),
            placeholder: NH.tr('Options, separated by commas'),
            'aria-label': NH.tr('Options'),
            onchange: (e) => {
              const o = [
                ...new Set(
                  e.target.value
                    .split(',')
                    .map((x) => x.trim())
                    .filter(Boolean)
                )
              ];

              if (!o.length) {
                ui.toast(NH.tr('A choice field needs at least one option'), true);
                e.target.value = (f.options || []).join(', ');
                return;
              }

              guard({ options: o });
            }
          })
        );

      if (f.type === 'currency')
        extra.push(
          h('input', {
            type: 'text',
            class: 'tbl-in',
            style: { width: '70px' },
            value: f.currency || 'USD',
            maxlength: 3,
            'aria-label': NH.tr('Currency code'),
            onchange: (e) => {
              f.currency = e.target.value.toUpperCase().slice(0, 3) || 'USD';
              markDef();
              draw();
            }
          })
        );

      if (f.type === 'number')
        extra.push(
          h('input', {
            type: 'text',
            class: 'tbl-in',
            style: { width: '90px' },
            value: f.decimals == null ? '' : f.decimals,
            placeholder: NH.tr('Decimals'),
            'aria-label': NH.tr('Decimals'),
            onchange: (e) => {
              const n = e.target.value === '' ? null : Math.max(0, Math.min(6, parseInt(e.target.value, 10) || 0));

              if (n == null) delete f.decimals;
              else f.decimals = n;

              markDef();
              draw();
            }
          })
        );

      if (f.type === 'slider')
        ['min', 'max', 'step'].forEach((k) =>
          extra.push(
            h('input', {
              type: 'text',
              class: 'tbl-in',
              style: { width: '64px' },
              value: f[k] == null ? '' : f[k],
              placeholder: k,
              'aria-label': NH.tr('Slider {k}', { k: k }),
              onchange: (e) => {
                const n = e.target.value.trim() === '' ? null : Number(e.target.value);

                if (n !== null && isNaN(n)) {
                  ui.toast(NH.tr('Use a number'), true);
                  return;
                }

                guard({ [k]: n });
              }
            })
          )
        );

      if (f.type === 'rating')
        extra.push(
          ui.select(
            [3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ value: n, label: NH.tr('Max {n}', { n: n }) })),
            f.max || 5,
            (v) => guard({ max: Number(v) })
          )
        );

      const row = h(
        'div',
        { class: 'tbl-frow', style: { paddingLeft: depth * 22 + 'px' } },
        h(
          'span',
          { class: 'tbl-mv' },
          h(
            'button',
            {
              type: 'button',
              class: 'xbtn',
              'aria-label': NH.tr('Move up'),
              disabled: i === 0,
              onclick: () => {
                T.moveField(st.def, path, -1);
                markDef();
                draw();
              }
            },
            '\u25b2'
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'xbtn',
              'aria-label': NH.tr('Move down'),
              disabled: i === count - 1,
              onclick: () => {
                T.moveField(st.def, path, 1);
                markDef();
                draw();
              }
            },
            '\u25bc'
          )
        ),
        h('input', {
          type: 'text',
          class: 'tbl-in grow',
          value: f.label,
          'aria-label': NH.tr('Field name'),
          onchange: (e) => {
            const v = e.target.value.trim();

            if (!v) {
              e.target.value = f.label;
              return;
            }

            f.label = v;
            markDef();
          }
        }),
        cx
          ? h('span', { class: 'pill' }, T.LABEL[f.type])
          : ui.select(typeOpts(false), f.type, (v) => guard({ type: v })),
        extra,
        cx
          ? null
          : h(
              'label',
              { class: 'row', title: NH.tr('A row cannot be saved from the form without it') },
              h('input', {
                type: 'checkbox',
                checked: !!f.required,
                onchange: (e) => {
                  f.required = e.target.checked || undefined;
                  markDef();
                }
              }),
              NH.tr('Required')
            ),
        h('input', {
          type: 'text',
          class: 'tbl-in key',
          value: f.key,
          'aria-label': NH.tr('Key'),
          title: NH.tr('Key used in the data file. Changing it moves the values.'),
          onchange: (e) => {
            try {
              T.renameKey(st.def, st.data, path, e.target.value);
              markDef();
              markData();
              draw();
            } catch (er) {
              ui.fail(er);
              e.target.value = f.key;
            }
          }
        }),
        cx && path.length < T.LIM.depth
          ? h('button', { type: 'button', class: 'btn sm', onclick: () => addFieldDialog(path) }, NH.tr('+ Field'))
          : null,
        h(
          'button',
          {
            type: 'button',
            class: 'xbtn',
            title: NH.tr('Remove field'),
            'aria-label': NH.tr('Remove field'),
            onclick: () => deleteField(path)
          },
          '\u2715'
        )
      );
      return row;
    }
    function drawFields() {
      const box = h('div', { class: 'tbl-fields' });
      const walk = (fields, ppath, depth) =>
        fields.forEach((f, i) => {
          const p = ppath.concat(f.key);
          box.append(fieldRow(f, p, depth, fields.length, i));

          if (T.isComplex(f)) walk(f.fields || [], p, depth + 1);
        });
      walk(st.def.fields, [], 0);

      if (!st.def.fields.length) box.append(h('div', { class: 'empty' }, NH.tr('No fields yet.')));

      box.append(
        h(
          'div',
          { class: 'row', style: { marginTop: '10px' } },
          ui.btn(NH.tr('+ Add field'), () => addFieldDialog([]), { kind: 'primary', sm: true }),
          ui.btn(NH.tr('Add from another table\u2026'), fromOtherDialog, { sm: true }),
          h('span', { class: 'm sm' }, NH.tr('Deleting a field deletes its values. Keys are the names used in the data file.'))
        )
      );
      return box;
    }

    // ---------- Form ----------
    function formBody(fields, obj) {
      const out = [];
      fields.forEach((f) => {
        if (f.type === 'group') {
          if (!obj[f.key] || typeof obj[f.key] !== 'object') obj[f.key] = {};

          out.push(
            h('fieldset', { class: 'tbl-fs' }, h('legend', null, f.label), formBody(f.fields || [], obj[f.key]))
          );
          return;
        }

        if (f.type === 'repeat') {
          const list = obj[f.key] || [];
          out.push(
            h(
              'fieldset',
              { class: 'tbl-fs' },
              h('legend', null, f.label),
              list.map((e, i) =>
                h(
                  'div',
                  { class: 'tbl-entry' },
                  h('div', { class: 'tbl-entry-body' }, formBody(f.fields || [], e)),
                  h(
                    'button',
                    {
                      type: 'button',
                      class: 'xbtn',
                      title: NH.tr('Remove'),
                      'aria-label': NH.tr('Remove entry {value}', { value: (i + 1) }),
                      onclick: () => {
                        list.splice(i, 1);
                        drawForm();
                      }
                    },
                    '\u2715'
                  )
                )
              ),
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn sm',
                  onclick: () => {
                    if (!Array.isArray(obj[f.key])) obj[f.key] = [];

                    obj[f.key].push({});
                    drawForm();
                  }
                },
                NH.tr('+ Add {value}', { value: f.label.toLowerCase() })
              )
            )
          );
          return;
        }

        out.push(
          h(
            'div',
            { class: 'field' },
            h('label', null, f.label + (f.required ? ' *' : '')),
            editor(
              f,
              () => obj[f.key],
              (v) => {
                if (v == null) delete obj[f.key];
                else obj[f.key] = v;
              },
              { big: true }
            )
          )
        );
      });
      return out;
    }
    const fillArea = h('div');
    function drawFill() {
      clear(fillArea);
      const byKey = {};
      st.def.fields.forEach((f) => {
        byKey[f.key] = f;
      });
      const ordered = T.formOrder(st.def, st.form).map((k) => byKey[k]);
      const save = (again) => {
        const errs = T.checkRow(st.def, draft);

        if (errs.length) return ui.toast(errs[0], true);

        if (st.data.rows.length >= T.LIM.rows) return ui.toast(NH.tr('A table can hold up to {rows} rows', { rows: T.LIM.rows }), true);

        T.addRow(st.data, draft);
        markData();
        draft = {};

        if (again) {
          drawFill();
          ui.toast(NH.tr('Saved. Ready for the next one.'));
        } else {
          ui.toast(NH.tr('Saved'));
          setTab('data');
        }
      };
      NH.dom.add(fillArea, [
        st.form.description
          ? h('div', { class: 'md-prev tbl-desc', html: NH.markdown.render(st.form.description, {}) })
          : null,
        h('div', { class: 'tbl-fill' }, formBody(ordered, draft)),
        h(
          'div',
          { class: 'row' },
          ui.btn(NH.tr('Save'), () => save(false), { kind: 'primary' }),
          ui.btn(NH.tr('Save and add another'), () => save(true)),
          ui.btn(
            NH.tr('Clear'),
            () => {
              draft = {};
              drawFill();
            },
            { sm: true }
          )
        )
      ]);
    }
    const drawForm = () => {
      if (tab === 'form') {
        clear(formBox);
        formBox.append(buildForm());
      }
    };
    const formBox = h('div');
    function buildForm() {
      const box = h('div');

      if (!st.form) {
        box.append(
          h(
            'div',
            { class: 'empty' },
            NH.tr('This table has no form yet. A form shows the fields one record at a time.'),
            h(
              'div',
              { style: { marginTop: '10px' } },
              ui.btn(
                NH.tr('Create form'),
                () => {
                  st.form = T.newForm();
                  st.form.order = st.def.fields.map((f) => f.key);
                  markForm();
                  drawForm();
                },
                { kind: 'primary', sm: true }
              )
            )
          )
        );
        return box;
      }

      box.append(
        h(
          'div',
          { class: 'row', style: { marginBottom: '10px' } },
          h(
            'span',
            { class: 'tbl-seg' },
            ['fill', 'design'].map((m) =>
              h(
                'button',
                {
                  type: 'button',
                  class: fmode === m ? 'on' : '',
                  'aria-pressed': String(fmode === m),
                  onclick: () => {
                    fmode = m;
                    drawForm();
                  }
                },
                m === 'fill' ? NH.tr('Fill') : NH.tr('Design')
              )
            )
          ),
          h(
            'span',
            { class: 'm sm' },
            fmode === 'fill'
              ? NH.tr('Each save adds one row to the table.')
              : NH.tr('Fields are the table\u2019s fields. Change their types on the Fields tab.')
          )
        )
      );

      if (fmode === 'fill') {
        drawFill();
        box.append(fillArea);
        return box;
      }

      const desc = h(
        'textarea',
        {
          class: 'tbl-in big',
          rows: 4,
          placeholder: NH.tr('Description shown above the form. Markdown, no / commands.'),
          'aria-label': NH.tr('Form description'),
          oninput: (e) => {
            st.form.description = e.target.value;
            markForm();
          }
        },
        st.form.description || ''
      );
      const order = T.formOrder(st.def, st.form),
        byKey = {};
      st.def.fields.forEach((f) => {
        byKey[f.key] = f;
      });
      box.append(
        h('div', { class: 'field' }, h('label', null, NH.tr('Description')), desc),
        h(
          'div',
          { class: 'tbl-fields' },
          order.map((k, i) => {
            const f = byKey[k];
            return h(
              'div',
              { class: 'tbl-frow' },
              h(
                'span',
                { class: 'tbl-mv' },
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'xbtn',
                    'aria-label': NH.tr('Move up'),
                    disabled: i === 0,
                    onclick: () => {
                      const o = order.slice();
                      [o[i - 1], o[i]] = [o[i], o[i - 1]];
                      st.form.order = o;
                      markForm();
                      drawForm();
                    }
                  },
                  '\u25b2'
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'xbtn',
                    'aria-label': NH.tr('Move down'),
                    disabled: i === order.length - 1,
                    onclick: () => {
                      const o = order.slice();
                      [o[i + 1], o[i]] = [o[i], o[i + 1]];
                      st.form.order = o;
                      markForm();
                      drawForm();
                    }
                  },
                  '\u25bc'
                )
              ),
              h('span', { class: 'grow' }, f.label),
              h('span', { class: 'pill' }, T.LABEL[f.type]),
              f.required ? h('span', { class: 'm sm' }, 'required') : null,
              h(
                'button',
                {
                  type: 'button',
                  class: 'xbtn',
                  title: NH.tr('Delete this field from the table'),
                  'aria-label': NH.tr('Delete field {label}', { label: f.label }),
                  onclick: async () => {
                    await deleteField([k]);
                    st.form.order = st.form.order.filter((x) => x !== k);
                    markForm();
                    drawForm();
                  }
                },
                '\u2715'
              )
            );
          })
        ),
        h(
          'div',
          { class: 'row', style: { marginTop: '10px' } },
          ui.btn(NH.tr('+ Add field'), () => addFieldDialog([]), { sm: true }),
          ui.btn(NH.tr('Add from another table\u2026'), fromOtherDialog, { sm: true }),
          h('span', { class: 'grow' }),
          ui.btn(
            NH.tr('Delete form'),
            async () => {
              if (await ui.confirm(NH.tr('Delete the form? The table and its rows stay.'), NH.tr('Delete form'))) {
                await api.tables.deleteForm(item.id);
                st.form = null;
                drawForm();
              }
            },
            { sm: true }
          )
        )
      );
      return box;
    }

    // ---------- Charts ----------
    let chartBox = null,
      selFile = localStorage.getItem(key('chart')) || '',
      dirtyChart = null;
    const CH = () => NH.chart;
    const curChart = () => st.charts.find((c) => c.file === selFile) || st.charts[0] || null;
    const redrawCharts = () => {
      if (tab !== 'charts' || !chartBox || !chartBox.isConnected) return;

      const n = buildCharts();
      chartBox.replaceWith(n);
      chartBox = n;
    };
    const saveChart = (c) => {
      dirtyChart = c;
      later('chart', flushChart);
    };
    async function flushChart() {
      const c = dirtyChart;

      if (!c) return;

      dirtyChart = null;

      try {
        const f = await api.tables.saveChart(item.id, c.chart, c.file);

        if (f) {
          if (selFile === c.file) {
            selFile = f;
            localStorage.setItem(key('chart'), f);
          }

          c.file = f;
        }
      } catch (e) {
        ui.fail(e);
      }
    }
    const pickChart = (c) => {
      selFile = c.file;
      localStorage.setItem(key('chart'), c.file);
      redrawCharts();
    };
    async function newChart(copyOf) {
      const name = copyOf
        ? NH.tr('{name} copy', { name: copyOf.chart.name })
        : await ui.prompt(NH.tr('Chart name'), NH.tr('Spend by month'), NH.tr('Chart {value}', { value: (st.charts.length + 1) }));

      if (!name || !name.trim()) return;

      if (!st.def.fields.length) return ui.toast(NH.tr('Add a field to the table first'), true);

      const ch = copyOf
        ? Object.assign(clone(copyOf.chart), { name: name.trim() })
        : CH().newChart(st.def, name.trim());

      try {
        const f = await api.tables.saveChart(item.id, ch);
        const c = { file: f, chart: ch };
        st.charts.push(c);
        selFile = f;
        localStorage.setItem(key('chart'), f);
        draw();
      } catch (e) {
        ui.fail(e);
      }
    }
    function buildCharts() {
      // The tab is a size container (charts.css), so the list and builder follow the width they get.
      const outer = h('div', { class: 'tbl-charts' }),
        wrap = h('div', { class: 'tbl-charts-grid' }),
        c = curChart();
      outer.append(wrap);
      const list = h(
        'div',
        { class: 'tbl-chlist' },
        ui.btn(NH.tr('+ New chart'), () => newChart(), { kind: 'primary', sm: true }),
        st.charts.map((x) =>
          h(
            'button',
            {
              type: 'button',
              class: 'tbl-chitem' + (x === c ? ' on' : ''),
              'aria-pressed': String(x === c),
              onclick: () => pickChart(x)
            },
            h('b', null, x.chart.name),
            h('span', { class: 'm sm' }, CH().typeOf(x.chart.type).label)
          )
        )
      );
      wrap.append(list);

      if (!c) {
        wrap.append(
          h(
            'div',
            { class: 'empty' },
            NH.tr('No charts yet. A chart draws this table\u2019s rows. Use New chart to make one.')
          )
        );
        return outer;
      }

      wrap.append(
        NH.ChartBuilder({
          entry: c,
          table: st,
          onChange: () => saveChart(c),
          onRename: redrawCharts,
          onDefChange: () => {
            markDef();
            redrawCharts();
          },
          duplicate: () => newChart(c),
          remove: async () => {
            if (!(await ui.confirm(NH.tr('Delete the chart "{name}"? The table is not changed.', { name: c.chart.name }), NH.tr('Delete chart'))))
              return;

            try {
              await api.tables.deleteChart(item.id, c.file);
              st.charts = st.charts.filter((x) => x !== c);
              selFile = '';
              draw();
            } catch (e) {
              ui.fail(e);
            }
          }
        })
      );
      return outer;
    }

    // ---------- shell ----------
    function draw() {
      if (!st) return;

      destroyGrids();

      const tabs = (ext.description ? [['desc', NH.tr('Description')]] : []).concat(
        [
          ['data', dataTabLabel()],
          ['fields', NH.tr('Fields \u00b7 {value}{value2}', { value: T.flatColumns(st.def.fields).length, value2: (hasComplex() ? '+' : '') })],
          ['form', NH.tr('Form')],
          ['charts', NH.tr('Charts \u00b7 {n}', { n: st.charts.length })]
        ],
        ext.graph ? [['graph', NH.tr('Graph')]] : []
      );
      const wrap = h(
        'div',
        { class: 'tbl-card card' },
        st.problems && st.problems.length
          ? h(
              'div',
              { class: 'tbl-problems', role: 'alert' },
              st.problems.map((p) => h('div', null, p))
            )
          : null,
        h(
          'div',
          { class: 'tbl-tabs' },
          tabs.map(([k, l]) =>
            h(
              'button',
              {
                type: 'button',
                class: 'tbl-tab' + (tab === k ? ' on' : ''),
                'data-tab': k,
                'aria-pressed': String(tab === k),
                onclick: () => setTab(k)
              },
              l
            )
          )
        )
      );
      clear(root);
      root.append(wrap);

      if (tab === 'data') {
        dataBox = buildData();
        wrap.append(dataBox);
      } else if (tab === 'fields') wrap.append(drawFields());
      else if (tab === 'desc' && ext.description) wrap.append(ext.description());
      else if (tab === 'graph' && ext.graph) wrap.append(ext.graph());
      else if (tab === 'charts') {
        chartBox = buildCharts();
        wrap.append(chartBox);
      } else {
        clear(formBox);
        formBox.append(buildForm());
        wrap.append(formBox);
      }
    }
    root.append(h('div', { class: 'empty' }, NH.tr('Opening table\u2026')));
    api.tables
      .open(item.id, item.title)
      .then((r) => {
        st = r;
        st.problems = r.problems;
        st.charts = (r.charts || []).filter((x) => x.chart);

        if (!['data', 'fields', 'form', 'charts', 'desc', 'graph'].includes(tab)) tab = 'data';

        draw();
      })
      .catch((e) => {
        clear(root);
        root.append(
          h('div', { class: 'mmd-err' }, NH.tr('The table could not be opened: {value}', { value: (e && e.message ? e.message : e) }))
        );
      });
    return root;
  };
})();
