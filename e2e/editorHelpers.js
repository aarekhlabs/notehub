// Playwright helpers for the CodeMirror-backed Markdown source editor.
const sourceEditor = (page) => page.locator('.md-src .cm-content');

const sourceText = (page) =>
  page.evaluate(() => {
    const content = document.querySelector('.md-src .cm-content');
    const view = content && window.NHCodeMirror.EditorView.findFromDOM(content);
    return view ? view.state.doc.toString() : null;
  });

const fillSource = (page, text) => sourceEditor(page).fill(text);

const setSourceSelection = (page, from, to = from) =>
  page.evaluate(({ from, to }) => {
    const content = document.querySelector('.md-src .cm-content');
    const view = window.NHCodeMirror.EditorView.findFromDOM(content);
    view.focus();
    view.dispatch({ selection: { anchor: from, head: to } });
  }, { from, to });

module.exports = { fillSource, setSourceSelection, sourceEditor, sourceText };