// The calculated-field dialog of the chart builder: name, formula, number format, a field picker, the list of functions
// and a live check that shows a sample result or the problem. Formulas are read by shared/formula.js.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    ui = NH.ui;
  const KIND = {
    number: NH.trKey('Number'),
    yesno: NH.trKey('Yes or no'),
    date: NH.trKey('Date'),
    text: NH.trKey('Text')
  };

  // o: { def, data, source, calc (to edit, or null), onSave(calc) }. The definition is not changed here.
  function edit(o) {
    const CS = NH.chartSource,
      calc = o.calc ? Object.assign({}, o.calc) : { key: '', label: '', formula: '', format: '' };
    const name = h('input', { type: 'text', value: calc.label, placeholder: NH.tr('Margin'), 'aria-label': NH.tr('Name') });
    const formula = h('textarea', {
      class: 'chc-formula',
      rows: 4,
      spellcheck: false,
      value: calc.formula,
      placeholder: '([Amount] - [Cost]) / [Amount]', // i18n-ignore
      'aria-label': NH.tr('Formula')
    });
    const format = ui.select(
      [
        { value: '', label: NH.tr('Automatic') },
        { value: 'number', label: NH.tr('Number') },
        { value: 'currency', label: NH.tr('Currency') },
        { value: 'percent', label: NH.tr('Percent') }
      ],
      calc.format || '',
      () => check()
    );
    const status = h('div', { class: 'chc-status', role: 'status' });
    const insert = (text) => {
      const s = formula.selectionStart,
        e = formula.selectionEnd;
      formula.setRangeText(text, s, e, 'end');
      formula.focus();
      check();
    };
    const ctx = CS.open(o.def, o.data, o.source);
    const fieldList = (ctx.fields || []).filter((f) => !f.calc || f.calc.key !== calc.key);
    const picker = ui.select(
      [{ value: '', label: NH.tr('Insert a field\u2026') }].concat(fieldList.map((f) => ({ value: f.label, label: f.label }))),
      '',
      (v) => {
        if (v) insert('[' + v + ']');

        picker.value = '';
      }
    );
    const draft = () =>
      Object.assign({}, calc, {
        key: calc.key || CS.calcKey(name.value, o.def.calculated),
        label: name.value.trim(),
        formula: formula.value,
        format: format.value
      });
    // A sample of what the formula gives, from the first rows, or the problem.
    function check() {
      const d = draft();

      if (!d.formula.trim()) {
        status.className = 'chc-status';
        status.textContent = NH.tr('Write a formula. Put field names in brackets, like [Amount].');
        return '';
      }

      const err = CS.checkCalc(o.def, o.data, Object.assign({}, d, { label: d.label || '\u0000' }), o.source);

      if (err) {
        status.className = 'chc-status bad';
        status.textContent = err;
        return err;
      }

      const trial = CS.open(Object.assign({}, o.def, { calculated: (o.def.calculated || []).filter((c) => c.key !== d.key).concat(d) }), o.data, o.source);
      const f = trial.byRef[CS.CALC + d.key];
      status.className = 'chc-status ok';

      if (f.aggregate) {
        status.textContent = NH.tr('Adds up rows, so it is a metric. Its value is worked out for each group in a chart.');
        return '';
      }

      const sample = trial.rows
        .map((r) => trial.get(r, f.ref))
        .filter((v) => v != null && v !== '')
        .slice(0, 3)
        .map((v) => NH.formula.toText(v));
      status.textContent = sample.length
        ? NH.tr('Gives {kind}, for example: {sample}', { kind: NH.tr(KIND[f.field.type] || KIND.number).toLowerCase(), sample: sample.join(', ') })
        : NH.tr('Gives no value for the current rows yet.');
      return '';
    }
    formula.addEventListener('input', check);
    name.addEventListener('input', check);
    const help = h(
      'div',
      { class: 'chc-help', role: 'list', 'aria-label': NH.tr('Functions') },
      NH.formula.HELP.map(([fn, example, text]) =>
        h(
          'button',
          { type: 'button', class: 'chc-fn', role: 'listitem', title: NH.tr('Insert {example}', { example }), onclick: () => insert(example) },
          h('code', null, fn),
          h('span', null, text)
        )
      )
    );
    const body = h(
      'div',
      { class: 'chc' },
      ui.field(NH.tr('Name'), name),
      ui.field(NH.tr('Formula'), formula),
      h('div', { class: 'row wrap chc-tools' }, picker, h('label', { class: 'row' }, NH.tr('Number format'), format)),
      status,
      h('div', { class: 'chc-help-title m sm' }, NH.tr('Functions. Click one to insert it. Use + - * / for numbers, & to join text, and = != < > <= >= AND OR NOT in tests.')),
      help
    );
    check();
    ui.modal({
      title: o.calc ? NH.tr('Edit calculated field') : NH.tr('Add a calculated field'),
      body,
      width: 640,
      actions: [
        { label: NH.tr('Cancel') },
        {
          label: NH.tr('Save'),
          kind: 'primary',
          onClick: () => {
            const d = draft();

            if (!d.label) {
              status.className = 'chc-status bad';
              status.textContent = NH.tr('A calculated field needs a name.');
              return false;
            }

            if (check()) return false;

            if (!d.format) delete d.format;

            o.onSave(d);
          }
        }
      ]
    });
    setTimeout(() => (o.calc ? formula : name).focus(), 0);
  }

  NH.chartCalc = { edit };
})();
