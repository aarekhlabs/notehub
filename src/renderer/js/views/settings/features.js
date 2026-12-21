// Settings > Features: switch whiteboards, tables, wiki and project management on or off.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    ui = NH.ui;
  const { row } = NH.settingsUi;
  NH.settingsSections.features = function (ctx) {
    const { S, save } = ctx;
    const s = S();
    const sw = (k, label, hint, def) =>
      row(
        label,
        h(
          'label',
          { class: 'row' },
          h('input', {
            type: 'checkbox',
            checked: def ? s[k] !== false : !!s[k],
            onchange: (e) => save({ [k]: e.target.checked })
          }),
          NH.tr('On')
        ),
        hint
      );
    return [
      h('h2', null, NH.tr('Features')),
      h(
        'div',
        { class: 'm' },
        NH.tr('Notes are always on. Switch the rest on or off. Switching something off only hides it; nothing is deleted.')
      ),
      sw(
        'whiteboardsEnabled',
        NH.tr('Whiteboards'),
        NH.tr('A drawing board on whiteboard pages (Excalidraw). On by default.'),
        true
      ),
      sw(
        'tablesEnabled',
        NH.tr('Tables'),
        NH.tr('Tables hold structured data you edit in a grid, fill with a form, and export to Excel or CSV. Fields can be nested. Off by default.'),
        false
      ),
      sw(
        'wikiEnabled',
        NH.tr('Wiki'),
        NH.tr('Wikis are folders of nested markdown pages, linked from any note, task or list with /wiki or [[. Off by default.'),
        false
      ),
      sw(
        'projectsEnabled',
        NH.tr('Project management'),
        NH.tr('Adds a start date to tasks, a Gantt chart beside the Calendar, and tasks drawn from start to due date in the Calendar. Off by default.'),
        false
      ),
      sw(
        'aiEnabled',
        NH.tr('AI assistant'),
        NH.tr('Shows the AI button in the top bar, Refine in the editor and AI on whiteboards, and lets you set up a provider in Settings > AI assistant. Off hides them all and stops the MCP server; your keys and settings are kept. Off by default.'),
        false
      ),
      row(
        NH.tr('Sample project'),
        ui.btn(NH.tr('Add a sample project plan'), () => NH.sampleProject(), { sm: true }),
        NH.tr('Creates a folder called "Project plan" with phases, dated tasks, checklists and dependencies, to try the Gantt chart and the Calendar. It turns Project management on.')
      )
    ];
  };
})();
