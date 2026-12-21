// Markdown rendering: markdown-it (CommonMark + GFM tables and strikethrough, bare-URL links) with raw HTML turned off,
// plus [[wiki links]], clickable task checkboxes, and images/files that point at resources (nh://res/ID).
(function (g, f) {
  var lib = typeof module === 'object' && module.exports ? require('markdown-it') : g.markdownit;
  var m = f(lib);

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.markdown = m;
  }
})(typeof self !== 'undefined' ? self : this, function (markdownit) {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  var I18N = typeof module === 'object' && module.exports ? require('./i18n') : self.NH.i18nCore;
  var DEFAULT_IMAGE_TYPES = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'];
  var SAFE = /^(https?:|mailto:|slack:|msteams:|ms-outlook:|outlook:|file:|nh:\/\/|#)/i;
  var md = markdownit({ html: false, linkify: true, typographer: false, breaks: false });
  var esc = md.utils.escapeHtml;
  var DIAGRAM_KINDS = ['graphviz', 'wavedrom', 'vegalite', 'nomnoml', 'svgbob', 'bytefield', 'plantuml', 'mermaid'];
  function diagramInfo(info) {
    var text = String(info || '').trim(),
      kind = text.split(/\s+/)[0].toLowerCase(),
      tail = text.slice(kind.length).trim(),
      match = /^file="([^"\r\n]+)"$/.exec(tail);
    if (kind === 'puml') kind = 'plantuml';
    if (DIAGRAM_KINDS.indexOf(kind) < 0) return null;
    return { kind: kind, file: match ? match[1] : '', error: tail && !match ? 'Use file="relative/path" after the diagram language.' : '' };
  }

  // Heading ids, so a link such as nh://item/12#agenda can scroll to a part of a note.
  function slug(s) {
    return (
      String(s)
        .toLowerCase()
        .replace(/<[^>]*>/g, '')
        .replace(/[^\p{L}\p{N}\s-]/gu, '')
        .trim()
        .replace(/\s+/g, '-') || 'section'
    );
  }
  md.core.ruler.push('slugs', function (state) {
    var T = state.tokens,
      seen = {};

    for (var i = 0; i < T.length; i++) {
      if (T[i].type !== 'heading_open' || !T[i + 1] || T[i + 1].type !== 'inline') continue;

      var s = slug(T[i + 1].content);
      seen[s] = (seen[s] || 0) + 1;

      if (seen[s] > 1) s += '-' + seen[s];

      T[i].attrSet('data-slug', s);
    }
  });
  function outline(text) {
    var T = md.parse(String(text || ''), {}),
      out = [],
      seen = {};

    for (var i = 0; i < T.length; i++) {
      if (T[i].type !== 'heading_open' || !T[i + 1]) continue;

      var tx = T[i + 1].content,
        s = slug(tx);
      seen[s] = (seen[s] || 0) + 1;

      if (seen[s] > 1) s += '-' + seen[s];

      out.push({ level: +T[i].tag.slice(1), text: tx, slug: s, line: T[i].map ? T[i].map[0] : 0 });
    }

    return out;
  }

  function extractUncheckedItems(text) {
    var tokens = md.parse(String(text || ''), {}),
      out = [];

    tokens.forEach(function (token, i) {
      if (
        token.type !== 'list_item_open' ||
        !tokens[i + 1] ||
        tokens[i + 1].type !== 'paragraph_open' ||
        !tokens[i + 2] ||
        tokens[i + 2].type !== 'inline'
      )
        return;

      if (token.attrGet('class') !== 'task') return;

      var content = tokens[i + 2].content.trim();

      // A line already made into a task (a link to it) is not offered again.
      if (content && !TASK_LINK.test(content)) out.push(content);
    });
    return [...new Set(out)];
  }

  // ---- Checkbox lines made into tasks: "- [ ] Title" becomes "- [ ] [Title](nh://item/ID)". The checkbox stays, so the note
  // still reads as a list, and it follows the task: done ticks it, reopened clears it (setLinkedTaskDone).
  var TASK_LINK = /^\[((?:\\.|[^\]\\])*)\]\(nh:\/\/item\/(\d+)\)$/;
  var CHECKBOX_LINE = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s+)(.*?)(\s*)$/;
  var FENCE = /^\s*(```|~~~)/;
  function escapeLinkText(text) {
    return String(text).replace(/([\\\[\]])/g, '\\$1');
  }
  // Calls visit(match, index) for each checkbox line outside fenced code; returns the lines, changed where visit returns a string.
  function eachCheckbox(text, visit) {
    var lines = String(text || '').split('\n'),
      fence = null;

    for (var i = 0; i < lines.length; i++) {
      var f = FENCE.exec(lines[i]);

      if (f) {
        if (!fence) fence = f[1];
        else if (f[1] === fence) fence = null;

        continue;
      }

      if (fence) continue;

      var m = CHECKBOX_LINE.exec(lines[i]);

      if (!m) continue;

      var next = visit(m, i);

      if (typeof next === 'string') lines[i] = next;
    }
    return lines.join('\n');
  }
  // The task a checkbox line links to, as { title, id }, or null.
  function linkedTask(content) {
    var m = TASK_LINK.exec(String(content || '').trim());
    return m ? { title: m[1].replace(/\\(.)/g, '$1'), id: Number(m[2]) } : null;
  }
  // Rewrites unchecked lines whose text is a made task's title into links to it. made: [{ id, title }]; each is used once.
  function linkTaskLines(text, made) {
    var left = (made || []).slice();
    return eachCheckbox(text, function (m) {
      if (m[2] !== ' ' || linkedTask(m[4])) return;

      var at = left.findIndex(function (t) {
        return String(t.title).trim() === m[4].trim();
      });

      if (at < 0) return;

      var task = left.splice(at, 1)[0];
      return m[1] + m[2] + m[3] + '[' + escapeLinkText(m[4].trim()) + '](nh://item/' + task.id + ')' + m[5];
    });
  }
  // Ticks (done) or clears every checkbox line that links to task id.
  function setLinkedTaskDone(text, id, done) {
    return eachCheckbox(text, function (m) {
      var task = linkedTask(m[4]);

      if (!task || task.id !== Number(id)) return;

      return m[1] + (done ? 'x' : ' ') + m[3] + m[4] + m[5];
    });
  }

  md.validateLink = function (u) {
    return SAFE.test(String(u).trim());
  };

  // <br>, <br/> and <br /> are the only HTML allowed: a line break, and on a line of its own an empty line.
  md.inline.ruler.before('autolink', 'br', function (state, silent) {
    if (state.src.charCodeAt(state.pos) !== 0x3c) return false;

    var m = /^<br\s*\/?>/i.exec(state.src.slice(state.pos));

    if (!m) return false;

    if (!silent) state.push('hardbreak', 'br', 0);

    state.pos += m[0].length;
    return true;
  });

  // A few text tags are allowed as HTML, rebuilt from an allow-list: kbd, abbr (title), q, cite, dfn, var, samp, and
  // span with a style limited to color, background-color, font-size and font-family. Anything else stays text.
  var TEXT_TAGS = ['kbd', 'abbr', 'q', 'cite', 'dfn', 'var', 'samp', 'span'];
  var COLOR_RE = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|[a-z]{3,20}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\))$/i;
  var STYLE_RULES = {
    color: COLOR_RE,
    'background-color': COLOR_RE,
    'font-size': /^(\d{1,2}(\.\d{1,2})?|0?\.\d{1,2})(em|rem|px|%)$/,
    'font-family': /^[\w\s,'-]{1,80}$/
  };
  function cleanStyle(style) {
    return String(style || '')
      .split(';')
      .map(function (part) {
        var i = part.indexOf(':'),
          key = i > 0 ? part.slice(0, i).trim().toLowerCase() : '',
          value = i > 0 ? part.slice(i + 1).trim() : '';
        return STYLE_RULES[key] && STYLE_RULES[key].test(value) ? key + ': ' + value : '';
      })
      .filter(Boolean)
      .join('; ');
  }
  function openTag(tag, attrText) {
    var attrs = {},
      re = /([a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
      a,
      extra = '';

    while ((a = re.exec(attrText || ''))) attrs[a[1].toLowerCase()] = a[2] != null ? a[2] : a[3];

    if (tag === 'abbr' && attrs.title) extra = ' title="' + esc(attrs.title) + '"';

    if (tag === 'span' && cleanStyle(attrs.style))
      extra = ' class="nh-style" style="' + esc(cleanStyle(attrs.style)) + '"';

    return '<' + tag + extra + '>';
  }
  var TAG_RE = TEXT_TAGS.join('|');
  var OPEN_RE = new RegExp('^<(' + TAG_RE + ')((?:\\s+[a-z-]+\\s*=\\s*(?:"[^"<>]*"|\'[^\'<>]*\'))*)\\s*>', 'i'),
    CLOSE_RE = new RegExp('^</(' + TAG_RE + ')\\s*>', 'i');
  md.inline.ruler.before('autolink', 'texttags', function (state, silent) {
    if (state.src.charCodeAt(state.pos) !== 0x3c) return false;

    var rest = state.src.slice(state.pos),
      m = CLOSE_RE.exec(rest),
      html = m ? '</' + m[1].toLowerCase() + '>' : null;

    if (!m) {
      m = OPEN_RE.exec(rest);

      if (!m) return false;

      html = openTag(m[1].toLowerCase(), m[2]);
    }

    if (!silent) state.push('html_inline', '', 0).content = html;

    state.pos += m[0].length;
    return true;
  });

  // ==highlight==, ++underline++, ^superscript^ and ~subscript~. Superscript and subscript hold no spaces, so
  // "2^10 apples" and "~5 minutes" stay plain text; ~~strike~~, === and +++ are left to their own rules.
  function pairRule(name, tag, code, double) {
    md.inline.ruler.before('emphasis', name, function (state, silent) {
      var src = state.src,
        pos = state.pos,
        max = state.posMax,
        size = double ? 2 : 1,
        start = pos + size,
        end = -1,
        i;

      for (i = 0; i < size; i++) if (src.charCodeAt(pos + i) !== code) return false;

      if (src.charCodeAt(start) === code) return false;

      if (double) {
        for (i = start + 1; i < max - 1; i++)
          if (src.charCodeAt(i) === code && src.charCodeAt(i + 1) === code && src.charCodeAt(i + 2) !== code) {
            end = i;
            break;
          }

        if (end < 0 || /\s/.test(src[start]) || /\s/.test(src[end - 1]) || src.slice(start, end).indexOf('\n') >= 0)
          return false;
      } else {
        for (i = start; i < max; i++) {
          if (src.charCodeAt(i) === code) {
            end = i;
            break;
          }

          if (/\s/.test(src[i])) return false;
        }

        if (end <= start || src.charCodeAt(end + 1) === code) return false;
      }

      if (!silent) {
        state.push(name + '_open', tag, 1);
        var oldMax = state.posMax;
        state.pos = start;
        state.posMax = end;
        state.md.inline.tokenize(state);
        state.posMax = oldMax;
        state.push(name + '_close', tag, -1);
      }

      state.pos = end + size;
      return true;
    });
  }
  pairRule('mark', 'mark', 0x3d, true);
  pairRule('ins', 'ins', 0x2b, true);
  pairRule('sup', 'sup', 0x5e, false);
  pairRule('sub', 'sub', 0x7e, false);

  // ::: center ... ::: aligns the blocks inside (left, center, right, justify). Containers can be nested.
  var ALIGNMENTS = ['left', 'center', 'right', 'justify'];
  var ALIGN_OPEN = /^:::\s*(left|center|right|justify)\s*$/,
    ALIGN_CLOSE = /^:::\s*$/;
  md.block.ruler.before(
    'fence',
    'align',
    function (state, startLine, endLine, silent) {
      if (state.sCount[startLine] - state.blkIndent >= 4) return false;

      var lineText = function (n) {
          return state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n]);
        },
        m = ALIGN_OPEN.exec(lineText(startLine));

      if (!m) return false;

      if (silent) return true;

      var next = startLine,
        depth = 1,
        closed = false;

      while (++next < endLine) {
        var text = lineText(next);

        if (text && state.sCount[next] < state.blkIndent) break;

        if (state.sCount[next] - state.blkIndent >= 4) continue;

        if (ALIGN_OPEN.test(text)) depth++;
        else if (ALIGN_CLOSE.test(text) && !--depth) {
          closed = true;
          break;
        }
      }

      var oldParent = state.parentType,
        oldMax = state.lineMax,
        token = state.push('align_open', 'div', 1);
      token.block = true;
      token.markup = ':::';
      token.info = m[1];
      token.map = [startLine, next];
      token.attrSet('class', 'align-' + m[1]);
      state.parentType = 'container';
      state.lineMax = next;
      state.md.block.tokenize(state, startLine + 1, next);
      token = state.push('align_close', 'div', -1);
      token.block = true;
      token.markup = ':::';
      state.parentType = oldParent;
      state.lineMax = oldMax;
      state.line = next + (closed ? 1 : 0);
      return true;
    },
    { alt: ['paragraph', 'reference', 'blockquote', 'list'] }
  );

  // [[Item title]]
  md.inline.ruler.before('link', 'wikilink', function (state, silent) {
    var src = state.src,
      pos = state.pos;

    if (src.charCodeAt(pos) !== 0x5b || src.charCodeAt(pos + 1) !== 0x5b) return false;

    var end = src.indexOf(']]', pos + 2);

    if (end < 0) return false;

    var title = src.slice(pos + 2, end);

    if (!title.trim() || title.indexOf('\n') >= 0) return false;

    if (!silent) state.push('wikilink', '', 0).content = title.trim();

    state.pos = end + 2;
    return true;
  });
  md.renderer.rules.wikilink = function (t, i) {
    return '<a href="#" class="wikilink" data-wiki="' + esc(t[i].content) + '">' + esc(t[i].content) + '</a>';
  };

  // Page lists, each on a line of its own: [[_TOC_]] lists the page's headings, [[_TOSP_]] lists what is under the page
  // (the host passes the tree as env.subPages; see subPagesHtml). Either may carry options as key=value pairs,
  // [[_TOSP_]](depth=3); the text in brackets is kept as written, so options added later round-trip.
  var PAGE_LIST = /^\[\[_(TOC|TOSP)_\]\](?:\(([^()\n]*)\))?[ \t]*$/;
  // "depth=3, sort=name" -> { depth: '3', sort: 'name' }. A bare number is the depth (the first form, "(3)").
  function pageListOptions(text) {
    var out = {};
    String(text || '')
      .split(',')
      .forEach(function (part) {
        var p = part.trim(),
          eq = p.indexOf('=');

        if (/^\d+$/.test(p)) out.depth = p;
        else if (eq > 0) out[p.slice(0, eq).trim().toLowerCase()] = p.slice(eq + 1).trim();
      });
    return out;
  }
  md.block.ruler.before(
    'paragraph',
    'pagelist',
    function (state, startLine, endLine, silent) {
      if (state.sCount[startLine] - state.blkIndent >= 4) return false;

      var m = PAGE_LIST.exec(state.src.slice(state.bMarks[startLine] + state.tShift[startLine], state.eMarks[startLine]));

      if (!m) return false;

      if (silent) return true;

      var token = state.push(m[1] === 'TOC' ? 'toc' : 'tosp', 'nav', 0);
      token.block = true;
      token.map = [startLine, startLine + 1];
      token.meta = { options: m[2] == null ? null : m[2], headings: [] };
      state.line = startLine + 1;
      return true;
    },
    { alt: ['paragraph', 'reference', 'blockquote', 'list'] }
  );
  // The headings a [[_TOC_]] lists: plain text and the same ids the headings get (see slugs above).
  function headingText(inline) {
    return (inline.children || [])
      .map(function (c) {
        return c.type === 'text' || c.type === 'code_inline' ? c.content : c.type === 'wikilink' ? c.content : '';
      })
      .join('')
      .trim();
  }
  md.core.ruler.push('pagelist', function (state) {
    var T = state.tokens,
      lists = [],
      headings = [];

    for (var i = 0; i < T.length; i++) {
      if (T[i].type === 'toc') lists.push(T[i]);
      else if (T[i].type === 'heading_open' && T[i + 1] && T[i + 1].type === 'inline')
        headings.push({ level: +T[i].tag.slice(1), text: headingText(T[i + 1]), slug: T[i].attrGet('data-slug') });
    }

    lists.forEach(function (t) {
      t.meta.headings = headings;
    });
  });
  function pageList(kind, title, body) {
    return '<nav class="nh-pagelist nh-' + kind + '" aria-label="' + title + '"><div class="nh-pagelist-title">' + title +
      '</div>' + body + '</nav>\n';
  }
  function empty(text) {
    return '<p class="nh-pagelist-empty">' + text + '</p>';
  }
  // headings: [{ level, text, slug }]. Levels are indented from the highest heading on the page.
  function tocHtml(headings) {
    if (!headings.length) return pageList('toc', tr('Contents'), empty(tr('Add headings to list them here.')));

    var top = Math.min.apply(
      null,
      headings.map(function (x) {
        return x.level;
      })
    );
    return pageList(
      'toc',
      tr('Contents'),
      '<ul>' +
        headings
          .map(function (x) {
            return '<li class="nh-toc-l' + (x.level - top + 1) + '"><a href="#" class="toclink" data-slug="' + esc(x.slug) +
              '">' + esc(x.text || tr('Untitled heading')) + '</a></li>';
          })
          .join('') +
        '</ul>'
    );
  }
  // subPages: { pages: [{ name, href, kind, children }], empty } from the host (a wiki page's sub-pages, or what is
  // under a list: its lists, folders and items), or nothing where a page has no sub-pages.
  function subPagesHtml(subPages, options) {
    if (!subPages)
      return pageList('tosp', tr('Sub-pages'), empty(tr('Sub-pages are listed here on wiki pages and lists.')));

    if (!subPages.pages || !subPages.pages.length)
      return pageList('tosp', tr('Sub-pages'), empty(esc(subPages.empty || tr('No sub-pages yet.'))));

    var max = Math.max(1, Math.min(6, Math.floor(+pageListOptions(options).depth) || 1));
    var level = function (nodes, n) {
      return (
        '<ul>' +
        nodes
          .map(function (p) {
            var a = linkAttrs(p.href),
              attrs = Object.keys(a)
                .map(function (k) {
                  return k === 'href' ? '' : ' ' + k + '="' + esc(a[k]) + '"';
                })
                .join('');
            return '<li' + (p.kind ? ' class="nh-tosp-' + esc(p.kind) + '"' : '') + '><a href="#"' + attrs + '>' +
              esc(p.name) + '</a>' + (n < max && p.children && p.children.length ? level(p.children, n + 1) : '') + '</li>';
          })
          .join('') +
        '</ul>'
      );
    };
    return pageList('tosp', tr('Sub-pages'), level(subPages.pages, 1));
  }
  md.renderer.rules.toc = function (t, i) {
    return tocHtml(t[i].meta.headings);
  };
  md.renderer.rules.tosp = function (t, i, options, env) {
    return subPagesHtml(env && env.subPages, t[i].meta.options);
  };

  // @Name mentions. The @ starts a word (so user@example.com stays an address). Names of people the host knows
  // (env.people, which may contain spaces) are matched first, longest first; otherwise the name is one word.
  var NAME_CHAR = /[\p{L}\p{N}_-]/u;
  md.inline.ruler.before('link', 'mention', function (state, silent) {
    var src = state.src,
      pos = state.pos;

    if (src.charCodeAt(pos) !== 0x40 || (pos > 0 && !/[\s([{"'*_~]/.test(src[pos - 1]))) return false;

    var people = (state.env && state.env.people) || [],
      name = '';

    for (var k = 0; k < people.length; k++) {
      var candidate = String(people[k] || '');

      if (candidate.length > name.length && src.startsWith(candidate, pos + 1) &&
          !NAME_CHAR.test(src.charAt(pos + 1 + candidate.length)))
        name = candidate;
    }

    if (!name) {
      var end = pos + 1;

      while (end < src.length && NAME_CHAR.test(src[end])) end++;

      name = src.slice(pos + 1, end).replace(/[-_]+$/, '');
    }

    if (!name) return false;

    if (!silent) state.push('mention', '', 0).attrSet('data-mention', name);

    state.pos = pos + 1 + name.length;
    return true;
  });
  md.renderer.rules.mention = function (t, i) {
    var name = t[i].attrGet('data-mention');
    return '<span class="nh-mention" data-mention="' + esc(name) + '">@' + esc(name) + '</span>';
  };

  // Dates inserted by /date: [YYYY-MM-DD|iso], [YYYY-MM-DD|short] or [YYYY-MM-DD|long].
  var DATE_FORMATS = ['iso', 'short', 'long'];
  // A real calendar day (2026-02-31 is not one, although Date would roll it over into March).
  function validDate(date) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date)),
      d = m && new Date(+m[1], +m[2] - 1, +m[3]);
    return !!d && d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3];
  }
  // The [YYYY-MM-DD|format] date around offset in a line of Markdown, or null: { from, to, date, format }.
  function dateTokenAt(line, offset) {
    var re = /\[(\d{4}-\d{2}-\d{2})\|(iso|short|long)\]/g,
      m;

    while ((m = re.exec(String(line)))) {
      if (offset >= m.index && offset <= m.index + m[0].length && validDate(m[1]))
        return { from: m.index, to: m.index + m[0].length, date: m[1], format: m[2] };
    }

    return null;
  }
  function formatDate(date, format) {
    if (!validDate(date)) return String(date || '');

    var d = new Date(date + 'T00:00:00');

    if (format === 'long')
      return d.toLocaleDateString(I18N.locale(), { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

    if (format === 'short') return d.toLocaleDateString(I18N.locale(), { weekday: 'short', month: 'short', day: 'numeric' });

    return date;
  }
  md.inline.ruler.before('link', 'datechip', function (state, silent) {
    if (state.src.charCodeAt(state.pos) !== 0x5b) return false;

    var m = /^\[(\d{4}-\d{2}-\d{2})\|(iso|short|long)\]/.exec(state.src.slice(state.pos));

    if (!m || !validDate(m[1])) return false;

    if (!silent) {
      var token = state.push('datechip', '', 0);
      token.attrSet('data-date', m[1]);
      token.attrSet('data-format', m[2]);
    }

    state.pos += m[0].length;
    return true;
  });
  md.renderer.rules.datechip = function (t, i) {
    var date = t[i].attrGet('data-date'),
      format = t[i].attrGet('data-format');
    return '<time class="nh-date" datetime="' + esc(date) + '" data-date="' + esc(date) + '" data-format="' + esc(format) +
      '">' + esc(formatDate(date, format)) + '</time>';
  };

  // - [ ] / - [x]  ->  checkbox carrying the source line so a click can toggle it
  md.core.ruler.after('inline', 'tasklist', function (state) {
    var T = state.tokens;

    for (var i = 2; i < T.length; i++) {
      if (T[i].type !== 'inline' || T[i - 1].type !== 'paragraph_open' || T[i - 2].type !== 'list_item_open') continue;

      var m = /^\[( |x|X)\](?:\s+|$)/.exec(T[i].content);

      if (!m) continue;

      var li = T[i - 2],
        done = m[1] !== ' ';
      li.attrJoin('class', 'task' + (done ? ' done' : ''));
      T[i].content = T[i].content.slice(m[0].length);
      var kids = T[i].children;

      if (kids.length && kids[0].type === 'text') kids[0].content = kids[0].content.replace(/^\[( |x|X)\](?:\s+|$)/, '');

      var cb = new state.Token('html_inline', '', 0);
      cb.content =
        '<input type="checkbox" data-line="' + (li.map ? li.map[0] : 0) + '"' + (done ? ' checked' : '') + '> ';
      kids.unshift(cb);
    }
  });

  function safeDecode(s) {
    try {
      return decodeURIComponent(s);
    } catch (e) {
      return s;
    }
  }
  // Web links open in the browser; nh:// and file: links are handled by the app. The attributes for each kind of link
  // (also used by the Visual editor, which draws links itself).
  function linkAttrs(href) {
    href = String(href || '');
    var m = /^nh:\/\/res\/(\d+)/.exec(href),
      nm = /^nh:\/\/node\/(\d+)/.exec(href),
      im = /^nh:\/\/item\/(\d+)(?:#(.*))?$/.exec(href),
      wm = /^nh:\/\/wiki\/([^\/]+)\/(.+)$/.exec(href);

    if (wm)
      return {
        href: '#',
        class: 'wikipage',
        'data-wiki': decodeURIComponent(wm[1]),
        'data-path': wm[2].split('/').map(decodeURIComponent).join('/')
      };

    if (im) {
      var a = { href: '#', class: 'itemlink', 'data-item': im[1] };

      if (im[2]) a['data-part'] = safeDecode(im[2]);

      return a;
    }

    if (nm) return { href: '#', class: 'nodelink', 'data-node': nm[1] };

    if (/^file:/i.test(href)) return { href: '#', class: 'filelink', 'data-file': href };

    if (m) return { href: '#', class: 'reslink', 'data-res': m[1] };

    if (/^(https?:|mailto:|slack:|msteams:|ms-outlook:|outlook:)/i.test(href))
      return { href: href, target: '_blank', rel: 'noreferrer' };

    return { href: href };
  }
  var defLink =
    md.renderer.rules.link_open ||
    function (t, i, o, e, s) {
      return s.renderToken(t, i, o);
    };
  md.renderer.rules.link_open = function (tokens, idx, options, env, self) {
    var t = tokens[idx],
      attrs = linkAttrs(t.attrGet('href'));
    Object.keys(attrs).forEach(function (k) {
      if (k === 'class') t.attrJoin('class', attrs[k]);
      else t.attrSet(k, attrs[k]);
    });
    return defLink(tokens, idx, options, env, self);
  };

  // Images: saved resources always; web images only if allowed and of a listed type; otherwise a link to open in the browser.
  // Size and alignment live in the address after a #: image.png#w=50p&a=center (w: 50p is 50%, 320 is 320 px; a: left, center or right).
  function imgOpts(src) {
    var w = '',
      a = '',
      m = /#([^#]*)$/.exec(src);

    if (m) {
      m[1].split('&').forEach(function (kv) {
        var p = kv.split('=');

        if (p[0] === 'w' && /^\d{1,4}p?$/.test(p[1] || '')) w = p[1];

        if (p[0] === 'a' && /^(left|center|right)$/.test(p[1] || '')) a = p[1];
      });
      src = src.slice(0, m.index);
    }

    return { src: src, w: w, a: a };
  }
  function imgAttrs(o) {
    return (
      (o.w
        ? ' data-w="' + o.w + '" style="width:' + (/p$/.test(o.w) ? parseInt(o.w, 10) + '%' : o.w + 'px') + '"'
        : '') +
      (o.a ? ' data-a="' + o.a + '"' : '') +
      ' class="mi' +
      (o.a ? ' mi-' + o.a : '') +
      '"'
    );
  }
  md.renderer.rules.image = function (tokens, idx, options, env) {
    var t = tokens[idx],
      io = imgOpts(t.attrGet('src') || ''),
      src = io.src,
      alt = esc(t.content || ''),
      o = env || {},
      types = o.imageTypes || DEFAULT_IMAGE_TYPES;
    var m = /^nh:\/\/res\/(\d+)/.exec(src);

    if (m)
      return (
        '<img data-res="' +
        m[1] +
        '" alt="' +
        alt +
        '" title="' +
        alt +
        '"' +
        imgAttrs(io) +
        (o.resourceSrc ? ' src="nh://res/' + m[1] + '"' : '') +
        ' loading="lazy">'
      );

    if (!/^https?:\/\//i.test(src)) return alt;

    var ext = ((/\.([a-z0-9]+)$/i.exec(src.replace(/[?#].*$/, '')) || [])[1] || '').toLowerCase();

    if (o.allowRemoteImages && ext && types.indexOf(ext) >= 0)
      return (
        '<img src="' + esc(src) + '" alt="' + alt + '"' + imgAttrs(io) + ' referrerpolicy="no-referrer" loading="lazy">'
      );

    return (
      '<a href="' +
      esc(src) +
      '" target="_blank" rel="noreferrer" class="blockedimg" title="Opens in your browser">Image: ' +
      (alt || esc(src)) +
      '</a>'
    );
  };

  // ```mermaid blocks keep their source in data-mermaid and show it as code until the preview draws the diagram (or if it cannot).
  var defFence = md.renderer.rules.fence;
  md.renderer.rules.fence = function (tokens, idx, options, env, self) {
    var t = tokens[idx];
    var lang0 = String(t.info || '')
      .trim()
      .split(/\s+/)[0]
      .toLowerCase();

    var diagram = diagramInfo(t.info);
    if (diagram) {
      return '<div class="source-diagram-block ' + diagram.kind + '-block" data-engine="' + diagram.kind +
        '" data-info="' + esc(t.info.trim()) + '" data-source-start="' + t.map[0] + '" data-source-end="' + t.map[1] +
        '" data-diagram-file="' + esc(diagram.file) +
        '" data-' + diagram.kind + '="' + esc(t.content) +
        '"><pre><code class="language-' + diagram.kind + '">' + esc(t.content) + '</code></pre></div>\n';
    }

    if (lang0 === 'table' || lang0 === 'form' || lang0 === 'chart') {
      return (
        '<div class="data-block" data-kind="' +
        lang0 +
        '" data-data="' +
        esc(t.content) +
        '"><pre><code class="language-' +
        lang0 +
        '">' +
        esc(t.content) +
        '</code></pre></div>\n'
      );
    }

    if (lang0 === 'diagram') {
      return (
        '<div class="diagram-block" data-diagram="' +
        esc(t.content) +
        '"><pre><code class="language-diagram">' +
        esc(t.content) +
        '</code></pre></div>\n'
      );
    }

    return defFence ? defFence(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options);
  };

  function render(text, opts) {
    return md.render(String(text == null ? '' : text), opts || {});
  }
  // The tokens markdown-it makes for a text, with every rule above applied (the Visual editor builds its document from them).
  function parse(text, opts) {
    return md.parse(String(text == null ? '' : text), opts || {});
  }

  function toggleTask(text, line) {
    var ls = String(text).split(/\r?\n/);
    ls[line] = ls[line].replace(/\[( |x|X)\]/, function (_, c) {
      return c === ' ' ? '[x]' : '[ ]';
    });
    return ls.join('\n');
  }
  // Aligns the lines from start to end (character offsets): wraps them in a ::: block, changes the block they are
  // already in, or removes it for left. Returns the new text and where the lines now are.
  function alignLines(text, start, end, kind) {
    text = String(text);
    var lineStart = text.lastIndexOf('\n', start - 1) + 1,
      nl = text.indexOf('\n', end > start && text[end - 1] === '\n' ? end - 1 : end),
      lineEnd = nl < 0 ? text.length : nl,
      before = text.slice(0, lineStart),
      body = text.slice(lineStart, lineEnd),
      after = text.slice(lineEnd),
      prevStart = before.lastIndexOf('\n', before.length - 2) + 1,
      prevLine = before.slice(prevStart).replace(/\n$/, '').trim(),
      nextLine = after.slice(1).split('\n')[0].trim(),
      head;

    if (before && ALIGN_OPEN.test(prevLine) && after && ALIGN_CLOSE.test(nextLine)) {
      head = before.slice(0, prevStart) + (kind === 'left' ? '' : '::: ' + kind + '\n');
      return {
        text: head + body + (kind === 'left' ? after.slice(1 + after.slice(1).split('\n')[0].length) : after),
        start: head.length,
        end: head.length + body.length
      };
    }

    if (kind === 'left') return { text: text, start: start, end: end };

    head = before + '::: ' + kind + '\n';
    return { text: head + body + '\n:::' + after, start: head.length, end: head.length + body.length };
  }
  return {
    render: render,
    parse: parse,
    diagramInfo: diagramInfo,
    DIAGRAM_KINDS: DIAGRAM_KINDS,
    linkAttrs: linkAttrs,
    slug: slug,
    outline: outline,
    tocHtml: tocHtml,
    subPagesHtml: subPagesHtml,
    pageListOptions: pageListOptions,
    formatDate: formatDate,
    validDate: validDate,
    DATE_FORMATS: DATE_FORMATS,
    dateTokenAt: dateTokenAt,
    extractUncheckedItems: extractUncheckedItems,
    linkedTask: linkedTask,
    linkTaskLines: linkTaskLines,
    setLinkedTaskDone: setLinkedTaskDone,
    toggleTask: toggleTask,
    cleanStyle: cleanStyle,
    alignLines: alignLines,
    TEXT_TAGS: TEXT_TAGS,
    ALIGNMENTS: ALIGNMENTS,
    DEFAULT_IMAGE_TYPES: DEFAULT_IMAGE_TYPES
  };
});
