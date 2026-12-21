// Entry for browser libraries (TipTap on ProseMirror, prosemirror-markdown and DOMPurify). scripts/build-editor.js
// bundles this file into src/renderer/build/tiptap.js, which sets window.NHTiptap. The app code that uses it is classic
// scripts: shared/richSchema.js (document model and Markdown conversion) and components/richEditor.js (the Visual editor).
export { Editor, Node, Mark, Extension, mergeAttributes, markInputRule } from '@tiptap/core';
export { StarterKit } from '@tiptap/starter-kit';
export { Link } from '@tiptap/extension-link';
export { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
export { BulletList, OrderedList, ListItem, TaskList, TaskItem } from '@tiptap/extension-list';
export { Subscript } from '@tiptap/extension-subscript';
export { Superscript } from '@tiptap/extension-superscript';
export { Plugin, PluginKey, TextSelection, NodeSelection } from '@tiptap/pm/state';
export { Decoration, DecorationSet } from '@tiptap/pm/view';
export { Fragment, Slice } from '@tiptap/pm/model';
export { closeHistory } from '@tiptap/pm/history';
export { isInTable } from '@tiptap/pm/tables';
export { MarkdownParser, MarkdownSerializer, defaultMarkdownSerializer } from 'prosemirror-markdown';
export { default as createDOMPurify } from 'dompurify';
