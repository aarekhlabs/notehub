// The Visual editor's document model and its Markdown conversion. Notes are stored as Markdown; the Visual editor (TipTap
// on ProseMirror, components/richEditor.js) edits a document built from the same markdown-it tokens Preview renders, and
// writes it back with the syntax described in shared/markdown.js. Shared so the conversion can be tested in Node.
//   NH.richSchema.extensions(T, options)  the TipTap extensions (T: the TipTap and ProseMirror exports)
//   NH.richSchema.converter(T, schema, MD) { parse(markdown) -> ProseMirror node, serialize(node) -> markdown }
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.richSchema = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  var EMBEDS = ['mermaid', 'plantuml', 'puml', 'graphviz', 'wavedrom', 'vegalite', 'nomnoml', 'svgbob', 'bytefield', 'diagram', 'table', 'form', 'chart'];
  var TEXT_TAGS = ['kbd', 'abbr', 'q', 'cite', 'dfn', 'var', 'samp'];
  var schemesAdded = 0;

  function extensions(T, o) {
    o = o || {};
    var views = o.nodeViews || {},
      cleanStyle = o.cleanStyle || String,
      linkAttrs =
        o.linkAttrs ||
        function (href) {
          return { href: href };
        };
    var plain = function (value) {
      return { default: value, rendered: false };
    };

    var Highlight = T.Mark.create({
      name: 'highlight',
      parseHTML: function () {
        return [{ tag: 'mark' }];
      },
      renderHTML: function () {
        return ['mark', 0];
      },
      addKeyboardShortcuts: function () {
        var self = this;
        return {
          'Mod-Shift-h': function () {
            return self.editor.commands.toggleMark(self.name);
          }
        };
      },
      addInputRules: function () {
        return [T.markInputRule({ find: /(?:^|\s)(==(?!\s)([^=]+?)==)$/, type: this.type })];
      }
    });
    var Underline = T.Mark.create({
      name: 'underline',
      parseHTML: function () {
        return [{ tag: 'ins' }, { tag: 'u' }];
      },
      renderHTML: function () {
        return ['ins', 0];
      },
      addKeyboardShortcuts: function () {
        var self = this;
        return {
          'Mod-u': function () {
            return self.editor.commands.toggleMark(self.name);
          }
        };
      },
      addInputRules: function () {
        return [T.markInputRule({ find: /(?:^|\s)(\+\+(?!\s)([^+]+?)\+\+)$/, type: this.type })];
      }
    });
    var Superscript = T.Superscript.extend({
      addInputRules: function () {
        return [T.markInputRule({ find: /(?<!\^)(\^([^\s^]+)\^)$/, type: this.type })];
      }
    });
    var Subscript = T.Subscript.extend({
      addInputRules: function () {
        return [T.markInputRule({ find: /(?<!~)(~([^\s~]+)~)$/, type: this.type })];
      }
    });
    var TextTag = T.Mark.create({
      name: 'textTag',
      addAttributes: function () {
        return { tag: plain('kbd'), title: plain(null) };
      },
      parseHTML: function () {
        return TEXT_TAGS.map(function (tag) {
          return {
            tag: tag,
            getAttrs: function (el) {
              return { tag: tag, title: tag === 'abbr' ? el.getAttribute('title') : null };
            }
          };
        });
      },
      renderHTML: function (p) {
        return [p.mark.attrs.tag, p.mark.attrs.title ? { title: p.mark.attrs.title } : {}, 0];
      }
    });
    var Styled = T.Mark.create({
      name: 'styled',
      addAttributes: function () {
        return { style: plain('') };
      },
      parseHTML: function () {
        return [
          {
            tag: 'span.nh-style',
            getAttrs: function (el) {
              var style = cleanStyle(el.getAttribute('style'));
              return style ? { style: style } : false;
            }
          }
        ];
      },
      renderHTML: function (p) {
        return ['span', { class: 'nh-style', style: p.mark.attrs.style }, 0];
      }
    });
    // Links draw like Preview's (nh:// and file: links get the app's classes); the address is kept in data-href.
    var Link = T.Link.extend({
      parseHTML: function () {
        return [
          {
            tag: 'a[href]:not(.wikilink)',
            getAttrs: function (el) {
              return { href: el.getAttribute('data-href') || el.getAttribute('href'), title: el.getAttribute('title') };
            }
          }
        ];
      },
      renderHTML: function (p) {
        var a = linkAttrs(p.mark.attrs.href),
          out = { 'data-href': p.mark.attrs.href };
        Object.keys(a).forEach(function (k) {
          out[k] = a[k];
        });

        if (p.mark.attrs.title) out.title = p.mark.attrs.title;

        return ['a', out, 0];
      }
    }).configure({
      openOnClick: false,
      autolink: true,
      linkOnPaste: false,
      // linkify keeps schemes for the whole page, and warns when they are registered again.
      protocols: schemesAdded++ ? [] : ['nh', 'file', 'slack', 'msteams', 'ms-outlook', 'outlook'],
      isAllowedUri: o.safeLink
        ? function (url) {
            return o.safeLink(url);
          }
        : undefined
    });
    var Mention = T.Node.create({
      name: 'mention',
      group: 'inline',
      inline: true,
      atom: true,
      selectable: true,
      addAttributes: function () {
        return { name: plain('') };
      },
      parseHTML: function () {
        return [
          {
            tag: 'span.nh-mention',
            getAttrs: function (el) {
              return { name: el.getAttribute('data-mention') || el.textContent.slice(1) };
            }
          }
        ];
      },
      renderHTML: function (p) {
        return ['span', { class: 'nh-mention', 'data-mention': p.node.attrs.name, contenteditable: 'false' }, '@' + p.node.attrs.name];
      }
    });
    // A date from /date ([2026-11-24|short]); o.formatDate (shared/markdown.js) writes it the way Preview does.
    var formatDate =
      o.formatDate ||
      function (date) {
        return date;
      };
    var DateChip = T.Node.create({
      name: 'dateChip',
      group: 'inline',
      inline: true,
      atom: true,
      selectable: true,
      addAttributes: function () {
        return { date: plain(''), format: plain('iso') };
      },
      parseHTML: function () {
        return [
          {
            tag: '.nh-date[data-date]',
            getAttrs: function (el) {
              return { date: el.getAttribute('data-date') || '', format: el.getAttribute('data-format') || 'iso' };
            }
          }
        ];
      },
      renderHTML: function (p) {
        return [
          'time',
          {
            class: 'nh-date',
            datetime: p.node.attrs.date,
            'data-date': p.node.attrs.date,
            'data-format': p.node.attrs.format,
            contenteditable: 'false'
          },
          formatDate(p.node.attrs.date, p.node.attrs.format)
        ];
      }
    });
    var WikiLink = T.Node.create({
      name: 'wikiLink',
      group: 'inline',
      inline: true,
      atom: true,
      selectable: true,
      addAttributes: function () {
        return { title: plain('') };
      },
      parseHTML: function () {
        return [
          {
            tag: 'a.wikilink',
            getAttrs: function (el) {
              return { title: el.getAttribute('data-wiki') || el.textContent };
            }
          }
        ];
      },
      renderHTML: function (p) {
        return ['a', { href: '#', class: 'wikilink', 'data-wiki': p.node.attrs.title }, p.node.attrs.title];
      }
    });
    var Image = T.Node.create({
      name: 'image',
      group: 'inline',
      inline: true,
      atom: true,
      draggable: true,
      addAttributes: function () {
        return { src: plain(''), alt: plain(''), title: plain(null) };
      },
      parseHTML: function () {
        return [
          {
            tag: 'img[data-src-md]',
            getAttrs: function (el) {
              return { src: el.getAttribute('data-src-md'), alt: el.getAttribute('alt') || '' };
            }
          }
        ];
      },
      renderHTML: function (p) {
        return ['img', { 'data-src-md': p.node.attrs.src, alt: p.node.attrs.alt }];
      },
      addNodeView: views.image
    });
    // Charts, tables, forms, diagrams, Mermaid and PlantUML: one block that keeps its fenced source.
    var Embed = T.Node.create({
      name: 'embed',
      group: 'block',
      atom: true,
      draggable: true,
      selectable: true,
      addAttributes: function () {
        return { kind: plain('mermaid'), source: plain(''), options: plain('') };
      },
      parseHTML: function () {
        return [
          {
            tag: 'div[data-embed]',
            getAttrs: function (el) {
              return { kind: el.getAttribute('data-embed'), source: el.getAttribute('data-source') || '', options: el.getAttribute('data-options') || '' };
            }
          }
        ];
      },
      renderHTML: function (p) {
        return ['div', { 'data-embed': p.node.attrs.kind, 'data-source': p.node.attrs.source, 'data-options': p.node.attrs.options }];
      },
      addNodeView: views.embed
    });
    // ::: center ... ::: in Markdown.
    var AlignBlock = T.Node.create({
      name: 'alignBlock',
      group: 'block',
      content: 'block+',
      defining: true,
      addAttributes: function () {
        return { align: plain('center') };
      },
      parseHTML: function () {
        return [
          {
            tag: 'div',
            getAttrs: function (el) {
              var m = /^align-(left|center|right|justify)$/.exec(el.className || '');
              return m ? { align: m[1] } : false;
            }
          }
        ];
      },
      renderHTML: function (p) {
        return ['div', { class: 'align-' + p.node.attrs.align }, 0];
      },
      addCommands: function () {
        var name = this.name;
        return {
          setAlign: function (kind) {
            return function (p) {
              var $from = p.state.selection.$from;

              for (var d = $from.depth; d > 0; d--) {
                var node = $from.node(d);

                if (node.type.name !== name) continue;

                if (p.dispatch) {
                  var pos = $from.before(d);

                  if (kind === 'left') p.tr.replaceWith(pos, pos + node.nodeSize, node.content);
                  else p.tr.setNodeMarkup(pos, undefined, { align: kind });
                }

                return true;
              }

              return kind === 'left' ? true : p.commands.wrapIn(name, { align: kind });
            };
          }
        };
      },
      addKeyboardShortcuts: function () {
        var editor = this.editor,
          keys = { l: 'left', e: 'center', r: 'right', j: 'justify' },
          out = {};
        Object.keys(keys).forEach(function (k) {
          out['Mod-Shift-' + k] = function () {
            return editor.commands.setAlign(keys[k]);
          };
        });
        return out;
      }
    });
    // [[_TOC_]] and [[_TOSP_]](depth=3): lists of the page's headings and of what is under the page, drawn by node
    // views. options is the text in brackets, kept as written (MD.pageListOptions reads it).
    var pageListNode = function (name, view) {
      return T.Node.create({
        name: name,
        group: 'block',
        atom: true,
        draggable: true,
        selectable: true,
        addAttributes: function () {
          return { options: plain(null) };
        },
        parseHTML: function () {
          return [
            {
              tag: 'nav.nh-' + name,
              getAttrs: function (el) {
                return { options: el.getAttribute('data-options') };
              }
            }
          ];
        },
        renderHTML: function (p) {
          return ['nav', { class: 'nh-pagelist nh-' + name, 'data-options': p.node.attrs.options }];
        },
        addNodeView: view
      });
    };
    var Toc = pageListNode('toc', views.toc),
      Tosp = pageListNode('tosp', views.tosp);
    // Table cells keep the column alignment of GitHub tables (:--, :-:, --:).
    var cellAlign = {
      align: {
        default: null,
        parseHTML: function (el) {
          return el.style.textAlign || null;
        },
        renderHTML: function (a) {
          return a.align ? { style: 'text-align:' + a.align } : {};
        }
      }
    };
    var withAlign = function (ext) {
      return ext.extend({
        addAttributes: function () {
          var base = this.parent ? this.parent() : {};
          base.align = cellAlign.align;
          return base;
        }
      });
    };
    // A list item holds text, lists, code, quotes, rules, blocks and tables after its first paragraph, never a heading:
    // a heading belongs to the page, not to an item. Markdown that puts one in a list opens as bold text (adjustTokens).
    var ITEM_CONTENT =
      'paragraph (paragraph | blockquote | codeBlock | horizontalRule | bulletList | orderedList | taskList | embed | alignBlock | toc | tosp | table)*';
    // Tab nests a list item; Enter on an empty item steps out; Shift+Tab keeps its usual focus move.
    var ListItem = T.ListItem.extend({
      content: ITEM_CONTENT,
      addKeyboardShortcuts: function () {
        var self = this;
        return {
          Enter: function () {
            return self.editor.commands.splitListItem(self.name);
          },
          Tab: function () {
            return self.editor.commands.sinkListItem(self.name);
          },
          'Shift-Tab': function () {
            return false;
          }
        };
      }
    });
    var TaskItem = T.TaskItem.extend({
      content: ITEM_CONTENT,
      addKeyboardShortcuts: function () {
        var self = this;
        return {
          Enter: function () {
            return self.editor.commands.splitListItem(self.name);
          },
          Tab: function () {
            return self.editor.commands.sinkListItem(self.name);
          },
          'Shift-Tab': function () {
            return false;
          }
        };
      }
    }).configure({ nested: true });

    return [
      T.StarterKit.configure({
        code: { HTMLAttributes: { spellcheck: 'false' } },
        codeBlock: { HTMLAttributes: { spellcheck: 'false' } },
        link: false,
        underline: false,
        listItem: false,
        bulletList: false,
        orderedList: false,
        listKeymap: false,
        undoRedo: { depth: o.undoDepth || 300 }
      }),
      T.BulletList.extend({ content: '(listItem | taskItem)+' }),
      T.OrderedList.extend({ content: '(listItem | taskItem)+' }),
      ListItem,
      T.TaskList.extend({ content: '(listItem | taskItem)+' }),
      TaskItem,
      // The heading shortcuts would lift a list item out of its list to make a heading; inside a list they do nothing.
      T.Extension.create({
        name: 'noHeadingInList',
        priority: 200,
        addKeyboardShortcuts: function () {
          var editor = this.editor,
            out = {};
          [1, 2, 3, 4, 5, 6].forEach(function (level) {
            out['Mod-Alt-' + level] = function () {
              return inListItem(editor.state.selection.$from);
            };
          });
          return out;
        }
      }),
      T.Extension.create({
        name: 'todoItem',
        addCommands: function () {
          return {
            toggleTodoItem: function () {
              return function (context) {
                var selection = context.state.selection,
                  positions = [];

                if (selection.empty) {
                  for (var depth = selection.$from.depth; depth > 0; depth--) {
                    var node = selection.$from.node(depth);

                    if (node.type.name === 'listItem' || node.type.name === 'taskItem') {
                      positions.push(selection.$from.before(depth));
                      break;
                    }
                  }
                } else {
                  context.state.doc.nodesBetween(selection.from, selection.to, function (node, pos) {
                    if (node.type.name !== 'listItem' && node.type.name !== 'taskItem') return;

                    var selected = false;
                    node.forEach(function (child, offset) {
                      if (
                        child.type.name === 'bulletList' ||
                        child.type.name === 'orderedList' ||
                        child.type.name === 'taskList'
                      )
                        return;

                      var start = pos + 1 + offset;

                      if (start < selection.to && start + child.nodeSize > selection.from) selected = true;
                    });

                    if (selected) positions.push(pos);
                  });
                }

                if (!positions.length) return context.commands.toggleTaskList();

                var remove = positions.every(function (pos) {
                  return context.state.doc.nodeAt(pos).type.name === 'taskItem';
                });

                if (context.dispatch)
                  positions.forEach(function (pos) {
                    var node = context.tr.doc.nodeAt(pos);
                    context.tr.setNodeMarkup(
                      pos,
                      context.state.schema.nodes[remove ? 'listItem' : 'taskItem'],
                      remove ? null : { checked: node.attrs.checked || false }
                    );
                  });

                return true;
              };
            }
          };
        }
      }),
      Highlight,
      Underline,
      Superscript,
      Subscript,
      TextTag,
      Styled,
      Link,
      Mention,
      DateChip,
      WikiLink,
      Image,
      Embed,
      AlignBlock,
      Toc,
      Tosp,
      T.Table.configure({ resizable: false }),
      T.TableRow,
      withAlign(T.TableHeader),
      withAlign(T.TableCell)
    ];
  }

  // True when the position is inside a list or task item, where headings are not allowed.
  function inListItem($pos) {
    for (var depth = $pos.depth; depth > 0; depth--) {
      var name = $pos.node(depth).type.name;

      if (name === 'listItem' || name === 'taskItem') return true;
    }

    return false;
  }
  // markdown-it tokens, adjusted to the document model: task lists, embeds, table cells, the allowed text tags.
  function adjustTokens(tokens) {
    var out = [],
      inItem = 0;

    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];

      if (t.type === 'list_item_open' || t.type === 'task_item_open') inItem++;
      else if (t.type === 'list_item_close' || t.type === 'task_item_close') inItem--;

      // A heading inside a list item is not allowed in the document; keep its words as a bold paragraph.
      if (inItem > 0 && t.type === 'heading_open' && tokens[i + 1] && tokens[i + 1].type === 'inline') {
        var inline = tokens[i + 1];
        inline.children = [{ type: 'strong_open', tag: 'strong', attrs: null, attrGet: nothing }]
          .concat(adjustInline(inline.children || []))
          .concat([{ type: 'strong_close', tag: 'strong', attrs: null, attrGet: nothing }]);
        out.push({ type: 'paragraph_open', attrs: null, attrGet: nothing }, inline, { type: 'paragraph_close' });
        i += 2;
        continue;
      }

      if (t.type === 'fence') {
        var kind = String(t.info || '')
          .trim()
          .split(/\s+/)[0]
          .toLowerCase();

        if (EMBEDS.indexOf(kind) >= 0) t.type = 'embed';
      }

      if ((t.type === 'th_open' || t.type === 'td_open') && tokens[i + 1] && tokens[i + 1].type === 'inline') {
        out.push(t, { type: 'paragraph_open', attrs: null, attrGet: nothing }, tokens[i + 1], {
          type: 'paragraph_close'
        });
        i++;
        continue;
      }

      if (t.type === 'bullet_list_open' || t.type === 'ordered_list_open') markTaskList(tokens, i);

      if (t.type === 'paragraph_open' && tokens[i + 1] && tokens[i + 1].type === 'inline') {
        var kids = tokens[i + 1].children || [];

        if (kids.length === 1 && kids[0].type === 'hardbreak') tokens[i + 1].children = [];
      }

      if (t.type === 'inline' && t.children) t.children = adjustInline(t.children);

      out.push(t);
    }

    return out;
  }
  function nothing() {
    return null;
  }
  // Keep each checkbox as a task item, including mixed and nested lists.
  function markTaskList(tokens, start) {
    var level = tokens[start].level,
      bullet = tokens[start].type === 'bullet_list_open',
      closing = bullet ? 'bullet_list_close' : 'ordered_list_close',
      items = [],
      end = start;

    for (var j = start + 1; j < tokens.length; j++) {
      var t = tokens[j];

      if (t.type === closing && t.level === level) {
        end = j;
        break;
      }

      if (t.type === 'list_item_open' && t.level === level + 1) items.push(j);
    }

    var isTask = function (j) {
      return /\btask\b/.test(tokens[j].attrGet('class') || '');
    };
    var all = items.length && items.every(isTask);
    items.forEach(function (j) {
      if (!isTask(j)) return;

      var done = /\bdone\b/.test(tokens[j].attrGet('class') || ''),
        inline = tokens[j + 2];

      if (
        inline && inline.type === 'inline' && inline.children && inline.children[0] &&
        inline.children[0].type === 'html_inline'
      )
        inline.children.shift();

      tokens[j].type = 'task_item_open';
      tokens[j].meta = { checked: done };

      for (var k = j + 1; k < end; k++)
        if (tokens[k].type === 'list_item_close' && tokens[k].level === tokens[j].level) {
          tokens[k].type = 'task_item_close';
          break;
        }
    });

    if (all && bullet) {
      tokens[start].type = 'task_list_open';
      tokens[end].type = 'task_list_close';
    }
  }
  var OPEN_TAG = /^<(kbd|abbr|q|cite|dfn|var|samp|span)\b([^>]*)>$/i,
    CLOSE_TAG = /^<\/(kbd|abbr|q|cite|dfn|var|samp|span)\s*>$/i;
  function adjustInline(children) {
    return children.map(function (t) {
      if (t.type !== 'html_inline') return t;

      var m = OPEN_TAG.exec(t.content),
        c = CLOSE_TAG.exec(t.content);

      if (m) {
        var tag = m[1].toLowerCase(),
          attr = function (name) {
            var a = new RegExp(name + '="([^"]*)"').exec(m[2]);
            return a ? a[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : null;
          };

        if (tag === 'span') return { type: 'styled_open', meta: { style: attr('style') || '' } };

        return { type: 'texttag_open', meta: { tag: tag, title: tag === 'abbr' ? attr('title') : null } };
      }

      if (c) return { type: c[1].toLowerCase() === 'span' ? 'styled_close' : 'texttag_close' };

      return t;
    });
  }

  function converter(T, schema, MD) {
    var cellAlign = function (tok) {
      var m = /text-align:\s*(left|center|right)/.exec((tok.attrGet && tok.attrGet('style')) || '');
      return { align: m ? m[1] : null };
    };
    var parser = new T.MarkdownParser(
      schema,
      {
        parse: function (text, env) {
          return adjustTokens(MD.parse(text, env));
        }
      },
      {
        blockquote: { block: 'blockquote' },
        paragraph: { block: 'paragraph' },
        list_item: { block: 'listItem' },
        bullet_list: { block: 'bulletList' },
        ordered_list: {
          block: 'orderedList',
          getAttrs: function (tok) {
            return { start: +tok.attrGet('start') || 1 };
          }
        },
        task_list: { block: 'taskList' },
        task_item: {
          block: 'taskItem',
          getAttrs: function (tok) {
            return { checked: !!(tok.meta && tok.meta.checked) };
          }
        },
        heading: {
          block: 'heading',
          getAttrs: function (tok) {
            return { level: +tok.tag.slice(1) };
          }
        },
        code_block: { block: 'codeBlock', noCloseToken: true },
        fence: {
          block: 'codeBlock',
          noCloseToken: true,
          getAttrs: function (tok) {
            return { language: String(tok.info || '').trim().split(/\s+/)[0] || null };
          }
        },
        embed: {
          node: 'embed',
          getAttrs: function (tok) {
            var kind = String(tok.info || '').trim().split(/\s+/)[0].toLowerCase();
            return { kind: kind === 'puml' ? 'plantuml' : kind, source: tok.content.replace(/\n$/, ''),
              options: String(tok.info || '').trim().slice(kind.length) };
          }
        },
        hr: { node: 'horizontalRule' },
        image: {
          node: 'image',
          getAttrs: function (tok) {
            return {
              src: tok.attrGet('src'),
              alt: (tok.children && tok.children[0] && tok.children[0].content) || '',
              title: tok.attrGet('title') || null
            };
          }
        },
        hardbreak: { node: 'hardBreak' },
        wikilink: {
          node: 'wikiLink',
          getAttrs: function (tok) {
            return { title: tok.content };
          }
        },
        align: {
          block: 'alignBlock',
          getAttrs: function (tok) {
            return { align: tok.info };
          }
        },
        table: { block: 'table' },
        thead: { ignore: true },
        tbody: { ignore: true },
        tr: { block: 'tableRow' },
        th: { block: 'tableHeader', getAttrs: cellAlign },
        td: { block: 'tableCell', getAttrs: cellAlign },
        html_inline: { ignore: true, noCloseToken: true },
        mention: {
          node: 'mention',
          getAttrs: function (tok) {
            return { name: tok.attrGet('data-mention') };
          }
        },
        datechip: {
          node: 'dateChip',
          getAttrs: function (tok) {
            return { date: tok.attrGet('data-date'), format: tok.attrGet('data-format') };
          }
        },
        toc: {
          node: 'toc',
          getAttrs: function (tok) {
            return { options: tok.meta ? tok.meta.options : null };
          }
        },
        tosp: {
          node: 'tosp',
          getAttrs: function (tok) {
            return { options: tok.meta ? tok.meta.options : null };
          }
        },
        em: { mark: 'italic' },
        strong: { mark: 'bold' },
        s: { mark: 'strike' },
        link: {
          mark: 'link',
          getAttrs: function (tok) {
            return { href: tok.attrGet('href'), title: tok.attrGet('title') || null };
          }
        },
        code_inline: { mark: 'code', noCloseToken: true },
        mark: { mark: 'highlight' },
        ins: { mark: 'underline' },
        sup: { mark: 'superscript' },
        sub: { mark: 'subscript' },
        texttag: {
          mark: 'textTag',
          getAttrs: function (tok) {
            return tok.meta;
          }
        },
        styled: {
          mark: 'styled',
          getAttrs: function (tok) {
            return tok.meta;
          }
        }
      }
    );

    var defaults = T.defaultMarkdownSerializer;
    var flow = function (n) {
      return !!n && (n.type.name === 'paragraph' || n.type.name === 'heading');
    };
    var fenced = function (state, info, text, node) {
      var fence = /```/.test(text) ? '~~~~' : '```';
      state.write(fence + info + '\n');
      state.text(text, false);
      state.ensureNewLine();
      state.write(fence);
      state.closeBlock(node);
    };
    var cellText = function (cell) {
      return serializer
        .serialize(cell)
        .replace(/\s*\n+\s*/g, ' ')
        .replace(/\|/g, '\\|')
        .trim();
    };
    var plainUrl = function (mark, parent, index) {
      var n = parent.child(index);

      if (!n.isText || n.text !== mark.attrs.href || mark.attrs.title || !/^https?:\/\//i.test(n.text)) return false;

      var next = index + 1 < parent.childCount ? parent.child(index + 1) : null;
      return n.marks.length === 1 && (!next || !mark.isInSet(next.marks));
    };
    var serializer = new T.MarkdownSerializer(
      {
        text: defaults.nodes.text,
        blockquote: defaults.nodes.blockquote,
        heading: defaults.nodes.heading,
        // An empty paragraph between two text blocks is an empty line, written <br>; elsewhere it is left out.
        paragraph: function (state, node, parent, index) {
          var empty = !node.childCount || (node.childCount === 1 && node.firstChild.type.name === 'hardBreak');

          if (empty) {
            var top = parent.type.name === 'doc',
              before = index > 0 ? parent.child(index - 1) : null,
              after = index < parent.childCount - 1 ? parent.child(index + 1) : null;

            if (top && flow(before) && flow(after)) {
              state.write('<br>');
              state.closeBlock(node);
            } else if (
              parent.type.name === 'taskItem' ||
              (parent.type.name === 'listItem' && after && /^(bulletList|orderedList|taskList)$/.test(after.type.name))
            )
              state.closeBlock(node);

            return;
          }

          state.renderInline(node);
          state.closeBlock(node);
        },
        codeBlock: function (state, node) {
          fenced(state, node.attrs.language || '', node.textContent, node);
        },
        embed: function (state, node) {
          fenced(state, node.attrs.kind + (node.attrs.options || ''), node.attrs.source, node);
        },
        horizontalRule: function (state, node) {
          state.write('---');
          state.closeBlock(node);
        },
        bulletList: function (state, node) {
          state.renderList(node, '  ', function () {
            return '- ';
          });
        },
        orderedList: function (state, node) {
          var start = node.attrs.start || 1,
            width = String(start + node.childCount - 1).length,
            space = state.repeat(' ', width + 2);
          state.renderList(node, space, function (i) {
            var n = String(start + i);
            return state.repeat(' ', width - n.length) + n + '. ';
          });
        },
        listItem: function (state, node) {
          state.renderContent(node);
        },
        taskList: function (state, node) {
          state.renderList(node, '  ', function () {
            return '- ';
          });
        },
        taskItem: function (state, node) {
          state.write((node.attrs.checked ? '[x]' : '[ ]') + (node.firstChild.content.size ? ' ' : ''));
          state.renderContent(node);
        },
        image: function (state, node) {
          state.write(
            '![' +
              state.esc(node.attrs.alt || '') +
              '](' +
              node.attrs.src +
              (node.attrs.title ? ' "' + node.attrs.title.replace(/"/g, '\\"') + '"' : '') +
              ')'
          );
        },
        hardBreak: defaults.nodes.hard_break,
        mention: function (state, node) {
          state.write('@' + node.attrs.name);
        },
        dateChip: function (state, node) {
          state.write('[' + node.attrs.date + '|' + node.attrs.format + ']');
        },
        wikiLink: function (state, node) {
          state.write('[[' + node.attrs.title + ']]');
        },
        alignBlock: function (state, node) {
          state.write('::: ' + node.attrs.align);
          state.ensureNewLine();
          state.renderContent(node);
          state.flushClose(1);
          state.write(':::');
          state.closeBlock(node);
        },
        toc: function (state, node) {
          state.write('[[_TOC_]]' + (node.attrs.options != null ? '(' + node.attrs.options + ')' : ''));
          state.closeBlock(node);
        },
        tosp: function (state, node) {
          state.write('[[_TOSP_]]' + (node.attrs.options != null ? '(' + node.attrs.options + ')' : ''));
          state.closeBlock(node);
        },
        table: function (state, node) {
          var rows = [];
          node.forEach(function (row) {
            var cells = [];
            row.forEach(function (cell) {
              cells.push(cell);
            });
            rows.push(cells);
          });

          if (!rows.length) return;

          var line = function (cells) {
            return '| ' + cells.map(cellText).join(' | ') + ' |';
          };
          var rule = function (cell) {
            return { left: ':---', center: ':---:', right: '---:' }[cell.attrs.align] || '---';
          };
          var lines = [line(rows[0]), '| ' + rows[0].map(rule).join(' | ') + ' |'].concat(rows.slice(1).map(line));
          lines.forEach(function (l, i) {
            if (i) state.ensureNewLine();

            state.write(l);
          });
          state.closeBlock(node);
        },
        tableRow: function () {},
        tableHeader: function () {},
        tableCell: function () {}
      },
      {
        italic: { open: '*', close: '*', mixable: true, expelEnclosingWhitespace: true },
        bold: { open: '**', close: '**', mixable: true, expelEnclosingWhitespace: true },
        strike: { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true },
        code: defaults.marks.code,
        highlight: { open: '==', close: '==', mixable: true, expelEnclosingWhitespace: true },
        underline: { open: '++', close: '++', mixable: true, expelEnclosingWhitespace: true },
        superscript: { open: '^', close: '^' },
        subscript: { open: '~', close: '~' },
        textTag: {
          open: function (state, mark) {
            var title = mark.attrs.title ? ' title="' + String(mark.attrs.title).replace(/["<>]/g, '') + '"' : '';
            return '<' + mark.attrs.tag + title + '>';
          },
          close: function (state, mark) {
            return '</' + mark.attrs.tag + '>';
          }
        },
        styled: {
          open: function (state, mark) {
            return mark.attrs.style ? '<span style="' + mark.attrs.style + '">' : '';
          },
          close: function (state, mark) {
            return mark.attrs.style ? '</span>' : '';
          }
        },
        // Bare web addresses stay bare (they become links again when read); others are written [text](address).
        link: {
          open: function (state, mark, parent, index) {
            state.inAutolink = plainUrl(mark, parent, index);
            return state.inAutolink ? '' : '[';
          },
          close: function (state, mark) {
            var auto = state.inAutolink;
            state.inAutolink = undefined;
            return auto
              ? ''
              : '](' +
                  String(mark.attrs.href).replace(/[()"]/g, '\\$&') +
                  (mark.attrs.title ? ' "' + mark.attrs.title.replace(/"/g, '\\"') + '"' : '') +
                  ')';
          },
          mixable: true
        }
      },
      { tightLists: true }
    );

    return {
      parse: function (text, env) {
        return parser.parse(String(text || ''), env);
      },
      serialize: function (doc) {
        return serializer.serialize(doc).replace(/\s+$/, '');
      }
    };
  }

  return { extensions: extensions, converter: converter, inListItem: inListItem, EMBEDS: EMBEDS };
});
