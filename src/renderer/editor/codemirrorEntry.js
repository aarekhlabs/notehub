import { EditorState } from '@codemirror/state';
import {
  defaultHighlightStyle,
  foldAll,
  foldGutter,
  foldKeymap,
  foldedRanges,
  indentOnInput,
  syntaxTree,
  syntaxHighlighting
} from '@codemirror/language';
import { markdown } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { search, searchKeymap } from '@codemirror/search';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  placeholder
} from '@codemirror/view';

// Hanging indents for lists in the Markdown source: every line of a list item, wrapped or not, lines up with where the
// item's text starts. A marker line hangs on its marker; a continuation line (a second paragraph, text under a task, a
// code fence) hangs on its own indent and is never left of the item's text, so a lazy line with no indent lines up too.
const LIST_MARKER = /^([ \t]*(?:[-+*]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)/;
const columnsOf = (text) => [...text].reduce((n, ch) => (ch === '\t' ? n + 4 - (n % 4) : n + 1), 0);
const hang = (padding, indent) =>
  Decoration.line({ attributes: { style: `padding-left:${padding}ch;text-indent:-${indent}ch` } });
const listWrapping = ViewPlugin.fromClass(class {
  constructor(view) {
    this.decorations = this.build(view);
  }
  update(update) {
    if (update.docChanged || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state))
      this.decorations = this.build(update.view);
  }
  build(view) {
    const lines = [],
      doc = view.state.doc,
      tree = syntaxTree(view.state);
    for (const range of view.visibleRanges) {
      for (let pos = range.from; pos <= range.to;) {
        const line = doc.lineAt(pos);
        const match = LIST_MARKER.exec(line.text);
        const lead = /^[ \t]*/.exec(line.text)[0];
        if (line.text.trim()) {
          let item = tree.resolveInner(line.from + (match ? match[1].length - 1 : lead.length), match ? -1 : 1);
          while (item && item.name !== 'ListItem') item = item.parent;
          if (item && match) {
            const columns = columnsOf(match[1]);
            lines.push(hang(columns, columns).range(line.from));
          } else if (item) {
            const marker = LIST_MARKER.exec(doc.lineAt(item.from).text),
              textColumn = marker ? columnsOf(marker[1]) : 0,
              own = columnsOf(lead);
            if (textColumn || own) lines.push(hang(Math.max(textColumn, own), own).range(line.from));
          }
        }
        if (line.to >= range.to) break;
        pos = line.to + 1;
      }
    }
    return Decoration.set(lines, true);
  }
}, { decorations: (value) => value.decorations });

const views = new Map();
const createView = (config, host) => {
  const view = new EditorView(config);
  views.set(view, host);
  return view;
};
const releaseDetached = () => {
  for (const [view, host] of views)
    if (!host.isConnected) {
      view.destroy();
      views.delete(view);
    }
};

window.NHCodeMirror = {
  EditorState,
  EditorView,
  defaultHighlightStyle,
  defaultKeymap,
  foldGutter,
  foldKeymap,
  foldAll,
  foldedRanges,
  highlightActiveLine,
  highlightActiveLineGutter,
  history,
  historyKeymap,
  indentOnInput,
  indentWithTab,
  keymap,
  languages,
  lineWrapping: EditorView.lineWrapping,
  listWrapping,
  markdown,
  placeholder,
  search,
  searchKeymap,
  syntaxHighlighting,
  createView,
  releaseDetached
};