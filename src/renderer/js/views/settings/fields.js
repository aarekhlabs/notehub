// Settings > Fields: custom fields (the editor itself lives in components/fields.js).
(function () {
  const NH = window.NH,
    { h } = NH.dom;
  NH.settingsSections.fields = function () {
    return [h('h2', null, NH.tr('Fields')), NH.fieldsAdmin()];
  };
})();
