// Settings: the helpers every section shares, and the registry the sections add themselves to.
// A section is a function that receives { S, save, draw } and returns the elements to show:
//   S()      the current settings
//   save(p)  saves a patch and redraws
//   draw()   redraws the section
(function () {
  const NH = window.NH,
    { h } = NH.dom;
  NH.settingsSections = {};
  // One labelled row of a section: small heading, the control, and an optional hint underneath.
  const row = (label, control, hint) =>
    h(
      'div',
      { class: 'set-row' },
      h('div', { class: 'eyebrow' }, label),
      control,
      hint ? h('div', { class: 'm sm' }, hint) : null
    );
  // A row of buttons where one is selected. options is a list of [value, label].
  const segmented = (options, value, onPick) =>
    h(
      'div',
      { class: 'row' },
      options.map(([v, label]) =>
        h('button', { class: 'chip' + (value === v ? ' on' : ''), onclick: () => onPick(v) }, label)
      )
    );
  NH.settingsUi = { row, segmented };
})();
