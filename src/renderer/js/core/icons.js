// Icons: every inline SVG icon in the app is defined here, so a screen asks for one by name
// (NH.icons for the sidebar and tree, NH.iconSets.<group> for the rest) instead of carrying SVG text itself.
// All icons are drawn on a 16 x 16 grid with a rounded stroke that takes the text colour.
(function () {
  const NH = window.NH;
  // Makes a function that wraps the inner shapes of an icon in an <svg> of the given size and line width.
  const strokeIcon = (size, strokeWidth) => (shapes) =>
    '<svg viewBox="0 0 16 16" width="' +
    size +
    '" height="' +
    size +
    '" fill="none" stroke="currentColor" stroke-width="' +
    strokeWidth +
    '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    shapes +
    '</svg>';

  // ---- Sidebar, tree and list icons, the logo and the sort icon
  // The logo: an N drawn as four linked nodes, one of them gold. It follows the light and dark theme.
  const LOGO =
    '<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Note Hub"><rect width="32" height="32" rx="8" fill="var(--action)"/><path d="M10 23V9l12 14V9" fill="none" stroke="var(--action-fg)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10" cy="23" r="2.6" fill="var(--action-fg)"/><circle cx="10" cy="9" r="2.6" fill="var(--action-fg)"/><circle cx="22" cy="23" r="2.6" fill="var(--action-fg)"/><circle cx="22" cy="9" r="3" fill="var(--gold-500)"/></svg>';
  const SVG = (inner) =>
    '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    inner +
    '</svg>';
  const NODE_ICON = {
    folder: SVG(
      '<path d="M1.75 4.25a1 1 0 0 1 1-1h3l1.5 1.75h6a1 1 0 0 1 1 1v6.25a1 1 0 0 1-1 1H2.75a1 1 0 0 1-1-1z"/>'
    ),
    list: SVG(
      '<path d="M6 4.5h7.5M6 8h7.5M6 11.5h7.5"/><circle cx="2.6" cy="4.5" r=".7" fill="currentColor"/><circle cx="2.6" cy="8" r=".7" fill="currentColor"/><circle cx="2.6" cy="11.5" r=".7" fill="currentColor"/>'
    ),
    all: SVG('<path d="M8 2l6 3-6 3-6-3z"/><path d="M2 8l6 3 6-3M2 11l6 3 6-3"/>'),
    link: SVG(
      '<path d="M6.5 9.5l3-3M7 4.5l.9-.9a2.4 2.4 0 0 1 3.4 3.4l-.9.9M9 11.5l-.9.9a2.4 2.4 0 0 1-3.4-3.4l.9-.9"/>'
    ),
    pdf: SVG(
      '<path d="M4 1.75h5l3 3v8.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10.5a1 1 0 0 1 1-1z"/><path d="M9 1.75v3h3"/><path d="M5.5 10h5" stroke-width="2.2"/>'
    ),
    doc: SVG(
      '<path d="M4 1.75h5l3 3v8.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10.5a1 1 0 0 1 1-1z"/><path d="M9 1.75v3h3"/><path d="M5.5 8h5M5.5 10.5h5"/>'
    ),
    other: SVG(
      '<path d="M4 1.75h5l3 3v8.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10.5a1 1 0 0 1 1-1z"/><path d="M9 1.75v3h3"/>'
    ),
    sheet: SVG('<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M2 6.4h12M2 9.7h12M6 3v10"/>'),
    slides: SVG('<rect x="2" y="2.5" width="12" height="8" rx="1"/><path d="M8 10.5v3M5.5 13.5h5"/>'),
    image: SVG(
      '<rect x="2" y="2.75" width="12" height="10.5" rx="1"/><circle cx="5.5" cy="6.25" r="1"/><path d="M2.5 12l3.5-3.5 2.5 2.5 2-2 3 3"/>'
    ),
    note: SVG('<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M5 6h6M5 8.5h6M5 11h3"/>'),
    task: SVG('<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5.5 8.2l1.8 1.8 3.2-3.6"/>'),
    whiteboard: SVG(
      '<rect x="2" y="2.5" width="12" height="9" rx="1"/><path d="M4.5 8.5c1-2.4 2-2.4 3 0s2 2.4 3 0"/><path d="M6 14h4M8 11.5V14"/>'
    ),
    wiki: SVG('<path d="M3.5 2.5h7a2 2 0 0 1 2 2v9h-7a2 2 0 0 1-2-2z"/><path d="M5.5 11.5h7M6 5.5h4"/>'),
    settings: SVG(
      '<path d="M2.5 4.5h6M11.5 4.5h2M2.5 11.5h2M7.5 11.5h6"/><circle cx="10" cy="4.5" r="1.5"/><circle cx="6" cy="11.5" r="1.5"/>'
    ),
    person: SVG('<circle cx="8" cy="5.5" r="2.5"/><path d="M3 13.5c.4-2.6 2.3-4 5-4s4.6 1.4 5 4"/>')
  };
  const SORT_ICON = SVG('<path d="M5 13V3M2.5 5.5L5 3l2.5 2.5M11 3v10M8.5 10.5L11 13l2.5-2.5"/>');
  NH.icons = NODE_ICON;
  NH.iconKit = { LOGO, SVG, NODE_ICON, SORT_ICON };

  // ---- Groups used by the screens
  NH.iconSets = {};
  // Light, dark, solarized and system theme buttons, and the help button.
  NH.iconSets.theme = (() => {
    const SV = strokeIcon(16, 1.5);
    const ICON = {
      light: SV(
        '<circle cx="8" cy="8" r="2.8"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1"/>'
      ),
      dark: SV('<path d="M13.2 9.6A5.4 5.4 0 0 1 6.4 2.8a5.4 5.4 0 1 0 6.8 6.8z"/>'),
      solarized: SV(
        '<circle cx="8" cy="8" r="5.4"/><path d="M8 2.6v10.8" /><path d="M8 2.6a5.4 5.4 0 0 1 0 10.8z" fill="currentColor"/>'
      ),
      system: SV('<rect x="2" y="2.8" width="12" height="8.2" rx="1.2"/><path d="M5.5 13.5h5M8 11v2.5"/>'),
      help: SV('<circle cx="8" cy="8" r="6"/><path d="M6.2 6.3a1.9 1.9 0 1 1 2.7 1.7c-.6.3-.9.7-.9 1.4M8 11.4v.1"/>')
    };
    return ICON;
  })();
  // The small coloured badge for each item type, list and folder.
  NH.iconSets.badges = (() => {
    const IC = strokeIcon(14, 1.5);
    const ICONS = {
      note: IC('<path d="M3.5 1.75h6.2l2.8 2.8v9.7h-9z"/><path d="M5.5 7h5M5.5 9.5h5M5.5 12h3"/>'),
      task: IC('<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5.5 8.2l1.9 1.9 3.2-3.8"/>'),
      whiteboard: IC(
        '<rect x="1.8" y="2.5" width="12.4" height="8.7" rx="1.2"/><path d="M4.5 8.5c1-2.4 2-2.4 3 0s2 2.4 3 0M6 14h4M8 11.2V14"/>'
      ),
      table: IC(
        '<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="1.4"/><path d="M1.8 6.4h12.4M1.8 9.8h12.4M6 2.8v10.4"/>'
      ),
      link: IC(
        '<path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.7.7"/><path d="M9.2 6.8a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.7-.7"/>'
      ),
      document: IC(
        '<path d="M9.2 1.8H4.2a1 1 0 0 0-1 1v10.4a1 1 0 0 0 1 1h7.6a1 1 0 0 0 1-1V5.4z"/><path d="M9.2 1.8v3.6h3.6"/>'
      ),
      list: IC(
        '<path d="M6 4.5h7.5M6 8h7.5M6 11.5h7.5"/><circle cx="2.8" cy="4.5" r=".8" fill="currentColor"/><circle cx="2.8" cy="8" r=".8" fill="currentColor"/><circle cx="2.8" cy="11.5" r=".8" fill="currentColor"/>'
      ),
      folder: IC('<path d="M1.75 4.25a1 1 0 0 1 1-1h3l1.5 1.75h6a1 1 0 0 1 1 1v6.25a1 1 0 0 1-1 1H2.75a1 1 0 0 1-1-1z"/>')
    };
    return ICONS;
  })();
  // Icon-only action buttons (ui.act): each name has its text in ui.js.
  NH.iconSets.actions = (() => {
    const II = strokeIcon(16, 1.5);
    const ADD = (m) => II('<g transform="scale(.8)">' + m + '</g><path d="M12.6 9.6v4.2M10.5 11.7h4.2"/>');
    const G = {
      note: '<path d="M3.5 1.75h6.2l2.8 2.8v9.7h-9z"/><path d="M5.5 7h5M5.5 9.5h5M5.5 12h3"/>',
      task: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5.5 8.2l1.9 1.9 3.2-3.8"/>',
      list: '<path d="M6 4.5h7.5M6 8h7.5M6 11.5h7.5"/><circle cx="2.8" cy="4.5" r=".8" fill="currentColor"/><circle cx="2.8" cy="8" r=".8" fill="currentColor"/><circle cx="2.8" cy="11.5" r=".8" fill="currentColor"/>',
      folder: '<path d="M1.75 4.25a1 1 0 0 1 1-1h3l1.5 1.75h6a1 1 0 0 1 1 1v6.25a1 1 0 0 1-1 1H2.75a1 1 0 0 1-1-1z"/>',
      link: '<path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.7.7"/><path d="M9.2 6.8a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.7-.7"/>',
      file: '<path d="M9.2 1.8H4.2a1 1 0 0 0-1 1v10.4a1 1 0 0 0 1 1h7.6a1 1 0 0 0 1-1V5.4z"/><path d="M9.2 1.8v3.6h3.6"/>',
      tag: '<path d="M2 8.2V2.5h5.7l6 6a1 1 0 0 1 0 1.4l-4.3 4.3a1 1 0 0 1-1.4 0z"/><circle cx="5" cy="5" r="1"/>',
      row: '<rect x="1.8" y="3" width="12.4" height="7" rx="1.2"/><path d="M1.8 6.5h12.4M6 3v7"/>',
      page: '<path d="M3.5 1.75h6.2l2.8 2.8v9.7h-9z"/>',
      field: '<rect x="2" y="4" width="12" height="5" rx="1.2"/>',
      chart: '<path d="M3 13V8M7 13V4M11 13V6"/>'
    };
    return {
      addLink: ADD(G.link),
      addFile: ADD(G.file),
      attach:
        II('<path d="M13 7.5l-4.6 4.6a3 3 0 0 1-4.2-4.2l5-5a2 2 0 0 1 2.8 2.8l-5 5a1 1 0 0 1-1.4-1.4l4.4-4.4"/>'),
      addNote: ADD(G.note),
      addTask: ADD(G.task),
      addList: ADD(G.list),
      addFolder: ADD(G.folder),
      addTag: ADD(G.tag),
      addChecklistItem: II('<path d="M8 3v10M3 8h10"/>'),
      addDependency: II('<path d="M8 3v10M3 8h10"/>'),
      addToItem: II('<path d="M8 3v10M3 8h10"/>'),
      addLinkedItem: II('<path d="M8 3v10M3 8h10"/>'),
      showGraph:
        II('<circle cx="3.5" cy="8" r="1.7"/><circle cx="12.5" cy="3.5" r="1.7"/><circle cx="12.5" cy="12.5" r="1.7"/><path d="M5 7.2l6-3M5 8.8l6 3"/>'),
      settings:
        II('<path d="M2.5 4.5h6M11.5 4.5h2M2.5 11.5h2M7.5 11.5h6"/><circle cx="10" cy="4.5" r="1.5"/><circle cx="6" cy="11.5" r="1.5"/>'),
      addRow: ADD(G.row),
      importCsv: II('<path d="M8 2v8M4.5 6.8L8 10.3l3.5-3.5M2.5 13.5h11"/>'),
      export: II('<path d="M8 10.3V2M4.5 5.5L8 2l3.5 3.5M2.5 13.5h11"/>'),
      addField: ADD(G.field),
      addFromTable:
        II('<rect x="2" y="2.5" width="8" height="8" rx="1.2"/><path d="M5 5.5h5M5 8h5M12 9.5v4M10 11.5h4"/>'),
      addChart: ADD(G.chart),
      deleteForm: II('<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/>'),
      lookGrid: II('<rect x="2" y="3" width="12" height="10" rx="1.2"/><path d="M2 6.5h12M2 9.8h12"/>'),
      lookSheet:
        II('<rect x="2" y="2.5" width="12" height="11" rx="1.2"/><path d="M2 5.7h12M2 8.8h12M5.5 2.5v11M9.5 2.5v11"/>'),
      viewUnnested: II('<path d="M2 3.5h12M2 6.5h12M2 9.5h12M2 12.5h12"/>'),
      viewNested:
        II('<path d="M2 3h5M4.5 3v10M4.5 6.5H9M4.5 12H9"/><rect x="9" y="5" width="5" height="3" rx=".8"/><rect x="9" y="10.5" width="5" height="3" rx=".8"/>'),
      copyLink:
        II('<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5v-.5a1 1 0 0 0-1-1h-6.5a1 1 0 0 0-1 1v6.5a1 1 0 0 0 1 1h.5"/>'),
      delete: II('<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/>'),
      open: II('<path d="M9 2.5h4.5V7M13.5 2.5L7 9M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3"/>'),
      refreshTitle: II('<path d="M13 8a5 5 0 1 1-1.5-3.5M13 2.5v3h-3"/>'),
      rename: II('<path d="M3 13l.6-2.6L11 3l2 2-7.4 7.4z"/>'),
      addSubpage: ADD(G.page),
      addPage: ADD(G.page),
      newItem: II('<path d="M8 3v10M3 8h10"/>'),
      favorite: II('<path d="M8 2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.2 4.4 13.1l.7-4L2.2 6.3l4-.6z"/>'),
      unfavorite:
        II('<path d="M8 2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.2 4.4 13.1l.7-4L2.2 6.3l4-.6z" fill="currentColor"/>'),
      showInFolder: II(G.folder),
      locateFile: II('<circle cx="7" cy="7" r="4"/><path d="M10 10l3.5 3.5"/>'),
      newFolder: ADD(G.folder),
      expandAll: II('<path d="M4 3.5l4 3.5 4-3.5M4 9l4 3.5L12 9"/>'),
      collapseAll: II('<path d="M4 7l4-3.5L12 7M4 12.5L8 9l4 3.5"/>'),
      up: II('<path d="M8 13V3M4 7l4-4 4 4"/>'),
      viewList:
        II('<path d="M5.5 4h8M5.5 8h8M5.5 12h8"/><circle cx="2.6" cy="4" r=".7" fill="currentColor"/><circle cx="2.6" cy="8" r=".7" fill="currentColor"/><circle cx="2.6" cy="12" r=".7" fill="currentColor"/>'),
      viewTree:
        II('<path d="M2.5 3h4M5 3v9M5 6.5h3.5M5 12h3.5"/><rect x="8.5" y="5" width="5" height="3" rx=".8"/><rect x="8.5" y="10.5" width="5" height="3" rx=".8"/>'),
      viewFolders:
        II('<rect x="2" y="2.5" width="5" height="5" rx="1"/><rect x="9" y="2.5" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/>'),
      viewDetails: II('<path d="M2 3.5h12M2 6.5h12M2 9.5h12M2 12.5h12M6 3.5v9"/>'),
      ai: II(
        '<path d="M6.5 2.5l1.2 3.3 3.3 1.2-3.3 1.2-1.2 3.3-1.2-3.3L2 7l3.3-1.2z"/><path d="M12.2 2v2.6M10.9 3.3h2.6M12 10.4v3.2M10.4 12h3.2"/>'
      ),
      // Whiteboard tools sit beside Excalidraw's own: one idea each, few lines (the board draws them 1 px thick).
      whiteboardImages: II(
        '<rect x="2" y="2.5" width="9" height="8" rx="1.5"/><path d="M2.5 9l2.5-2.5 2.5 2.5"/><circle cx="11.5" cy="11.5" r="2.5"/><path d="M13.3 13.3L15 15"/>'
      ),
      whiteboardMermaid: II('<rect x="1.5" y="2" width="6" height="4" rx="1"/><rect x="8.5" y="10" width="6" height="4" rx="1"/><path d="M4.5 6v6h4"/>'),
      whiteboardLibraries: II(
        '<path d="M8 4.5C6.5 3.3 4.5 3 2 3v9.5c2.5 0 4.5.3 6 1.5 1.5-1.2 3.5-1.5 6-1.5V3c-2.5 0-4.5.3-6 1.5zM8 4.5V14"/>'
      ),
      collapseWhiteboardTools: II('<path d="M5 3.5L9.5 8 5 12.5M11 3.5L15 8l-4 4.5"/>'),
      expandWhiteboardTools: II('<path d="M11 3.5L6.5 8l4.5 4.5M5 3.5L1 8l4 4.5"/>'),
      whiteboardImageOpenSource: II('<path d="M9 2.5h4.5V7M13.5 2.5L7 9M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3"/>'),
      whiteboardImageRefresh: II('<path d="M13 8a5 5 0 1 1-1.5-3.5M13 2.5v3h-3"/>'),
      aiSend: II('<path d="M8 13V3M4 7l4-4 4 4"/>'),
      aiStop: II('<rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor"/>'),
      aiActivity: II('<circle cx="8" cy="8" r="5.8"/><path d="M8 4.8V8l2.3 1.4"/>'),
      prevMonth: II('<path d="M10 3.5L5.5 8l4.5 4.5"/>'),
      nextMonth: II('<path d="M6 3.5L10.5 8 6 12.5"/>'),
      close: II('<path d="M4 4l8 8M12 4l-8 8"/>')
    };
  })();
  // Pencil, tick, X and alignment buttons on blocks in the visual editor.
  NH.iconSets.blockTools = (() => {
    const SV = strokeIcon(15, 1.6);
    const IC = {
      edit: SV('<path d="M3 13l.6-2.6L11 3l2 2-7.4 7.4z"/><path d="M9.8 4.2l2 2"/>'),
      done: SV('<path d="M3 8.5l3.2 3.2L13 4.8"/>'),
      del: SV('<path d="M4 4l8 8M12 4l-8 8"/>'),
      left: SV('<path d="M2.5 3.5h11M2.5 6.5h6.5M2.5 9.5h11M2.5 12.5h6.5"/>'),
      center: SV('<path d="M2.5 3.5h11M4.8 6.5h6.4M2.5 9.5h11M4.8 12.5h6.4"/>'),
      right: SV('<path d="M2.5 3.5h11M7 6.5h6.5M2.5 9.5h11M7 12.5h6.5"/>')
    };
    return IC;
  })();
  // The Markdown editor toolbar.
  NH.iconSets.editor = (() => {
    const SV = strokeIcon(16, 1.5);
    const TX = (t, o) =>
      '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><text x="8" y="12" text-anchor="middle" font-size="' +
      ((o && o.size) || 12) +
      '" font-weight="' +
      ((o && o.weight) || 700) +
      '" font-style="' +
      ((o && o.style) || 'normal') +
      '" font-family="inherit" fill="currentColor">' +
      t +
      '</text>' +
      (o && o.strike ? '<path d="M2.5 8.2h11" stroke="currentColor" stroke-width="1.4"/>' : '') +
      '</svg>';
    const ICON = {
      B: TX('B'),
      I: TX('I', { style: 'italic', weight: 600 }),
      S: TX('S', { strike: true }),
      H: TX('H'),
      H1: TX('H1', { size: 9.5 }),
      H2: TX('H2', { size: 9.5 }),
      H3: TX('H3', { size: 9.5 }),
      Text: TX('\u00b6', { weight: 500 }),
      '\u2022 List': SV(
        '<path d="M6 4.5h7.5M6 8h7.5M6 11.5h7.5"/><circle cx="2.8" cy="4.5" r=".8" fill="currentColor"/><circle cx="2.8" cy="8" r=".8" fill="currentColor"/><circle cx="2.8" cy="11.5" r=".8" fill="currentColor"/>'
      ),
      '1. List': SV(
        '<path d="M7 4.5h6.5M7 8h6.5M7 11.5h6.5M2.4 3.4l1-.6v3.1M2.2 9.3c.2-.6 1.7-.5 1.7.3 0 .7-1.7 1.1-1.7 1.9h1.9"/>'
      ),
      '\u2610 Task': SV('<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5.5 8.2l1.9 1.9 3.2-3.8"/>'),
      Quote: SV('<path d="M3 5.5h3.5v3.5c0 1.5-1 2.5-2.5 2.7M9.5 5.5H13v3.5c0 1.5-1 2.5-2.5 2.7"/>'),
      Link: SV(
        '<path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.7.7"/><path d="M9.2 6.8a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.7-.7"/>'
      ),
      Undo: SV('<path d="M5 3.5L2.5 6 5 8.5"/><path d="M2.8 6h6.2a3.5 3.5 0 0 1 0 7H6"/>'),
      Redo: SV('<path d="M11 3.5L13.5 6 11 8.5"/><path d="M13.2 6H7a3.5 3.5 0 0 0 0 7h3"/>'),
      '</>': SV('<path d="M5.5 4L2 8l3.5 4M10.5 4L14 8l-3.5 4"/>'),
      '[[ ]]': SV('<path d="M5.5 2.5H3.5v11h2M10.5 2.5h2v11h-2"/>'),
      Diagram: SV(
        '<rect x="2" y="2.5" width="4.5" height="3.2" rx=".8"/><rect x="9.5" y="10.3" width="4.5" height="3.2" rx=".8"/><path d="M4.2 5.7V8h7.5v2.3"/>'
      ),
      'Image\u2026': SV(
        '<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><circle cx="5.6" cy="6" r="1.1"/><path d="M2.5 12l3.5-3.5 2.5 2.5 2-2 3 3"/>'
      )
    };
    Object.assign(ICON, {
      'Code block': SV(
        '<path d="M6 3.5c-1.3 0-1.8.6-1.8 1.6v1.2c0 .8-.5 1.4-1.7 1.7 1.2.3 1.7.9 1.7 1.7v1.2c0 1 .5 1.6 1.8 1.6M10 3.5c1.3 0 1.8.6 1.8 1.6v1.2c0 .8.5 1.4 1.7 1.7-1.2.3-1.7.9-1.7 1.7v1.2c0 1-.5 1.6-1.8 1.6"/>'
      ),
      Table: SV('<rect x="2" y="3" width="12" height="10" rx="1.2"/><path d="M2 6.7h12M2 10h12M6 3v10M10 3v10"/>'),
      Divider: SV('<path d="M2.5 8h11"/><path d="M5 4.5h6M5 11.5h6" opacity=".45"/>'),
      'Text style': SV('<path d="M4.5 11L8 2.5l3.5 8.5M5.7 8h4.6"/><path d="M3 13.5h10" stroke-width="2"/>'),
      Align: SV('<path d="M2.5 3.5h11M4.5 6.5h7M2.5 9.5h11M4.5 12.5h7"/>'),
      'Row below': TX('+R', { size: 9.5 }),
      'Col right': TX('+C', { size: 9.5 }),
      'Del row': TX('\u2212R', { size: 9.5 }),
      'Del col': TX('\u2212C', { size: 9.5 }),
      'Del table': TX('\u00d7T', { size: 9.5 })
    });
    ICON['Exit table'] = TX('\u00b6\u2193', { size: 10, weight: 500 }); // i18n-ignore
    return ICON;
  })();
  NH.iconSets.docViews = (() => {
    const SV = strokeIcon(16, 1.5);
    return {
      list: SV(
        '<path d="M5.5 4h8M5.5 8h8M5.5 12h8"/><circle cx="2.6" cy="4" r=".7" fill="currentColor"/><circle cx="2.6" cy="8" r=".7" fill="currentColor"/><circle cx="2.6" cy="12" r=".7" fill="currentColor"/>'
      ),
      tree: SV(
        '<path d="M2.5 3h4M5 3v9M5 6.5h3.5M5 12h3.5"/><rect x="8.5" y="5" width="5" height="3" rx=".8"/><rect x="8.5" y="10.5" width="5" height="3" rx=".8"/>'
      ),
      folder: SV(
        '<rect x="2" y="2.5" width="5" height="5" rx="1"/><rect x="9" y="2.5" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/>'
      ),
      detail: SV('<path d="M2 3.5h12M2 6.5h12M2 9.5h12M2 12.5h12M6 3.5v9"/>')
    };
  })();
  NH.iconSets.docActions = (() => {
    const SV = strokeIcon(16, 1.5);
    return {
      newFolder: SV(
        '<path d="M1.75 4.25a1 1 0 0 1 1-1h3l1.5 1.75h6a1 1 0 0 1 1 1v6.25a1 1 0 0 1-1 1H2.75a1 1 0 0 1-1-1z"/><path d="M8 7.5v4M6 9.5h4"/>'
      ),
      expand: SV('<path d="M4 3.5l4 3.5 4-3.5M4 9l4 3.5L12 9"/>'),
      collapse: SV('<path d="M4 7l4-3.5L12 7M4 12.5L8 9l4 3.5"/>'),
      up: SV('<path d="M8 13V3M4 7l4-4 4 4"/>')
    };
  })();
  NH.iconSets.edgeToggle = strokeIcon(12, 1.8)('<path d="M10 3L5 8l5 5"/>');
  NH.iconSets.sectionArrow = strokeIcon(12, 1.8)('<path d="M6 3l5 5-5 5"/>');
  NH.iconSets.copy =
    '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5v-1a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h1"/></svg>';
  NH.iconSets.funnel =
    '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h12l-4.5 5.5V13l-3-1.5V8.5z"/></svg>';
})();
