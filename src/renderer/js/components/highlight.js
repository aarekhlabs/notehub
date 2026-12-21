// Code coloring. Prism (MIT, vendored) colors code blocks in previews, Visual, wiki and text files, and the fenced code inside the Markdown box.
// NH.highlight.md(text) colors markdown source for the Markdown box. It only changes colors, never the size or weight of the text, so it lines up with the text box.
(function () {
  const NH = window.NH;
  const ALIAS = {
    js: 'javascript',
    jsx: 'javascript',
    ts: 'typescript',
    html: 'markup',
    xml: 'markup',
    svg: 'markup',
    py: 'python',
    sh: 'bash',
    shell: 'bash',
    zsh: 'bash',
    yml: 'yaml',
    cs: 'csharp',
    'c++': 'cpp',
    md: 'markdown',
    golang: 'go',
    rs: 'rust'
  };
  const canon = (l) => {
    l = String(l || '').toLowerCase();
    return ALIAS[l] || l;
  };
  const waiting = [];
  let loading = null;
  const ready = () => !!(window.Prism && window.Prism.highlight);
  function ensure(cb) {
    if (ready()) {
      if (cb) cb();

      return;
    }

    if (cb) waiting.push(cb);

    if (loading) return;

    window.Prism = { manual: true };
    loading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'vendor/prism.js';
      s.onload = res;
      s.onerror = rej;
      document.head.append(s);
    })
      .then(() => waiting.splice(0).forEach((f) => f()))
      .catch(() => {
        loading = null;
        window.Prism = undefined;
      });
  }
  // Colors every <pre><code class="language-x"> under el.
  function root(el) {
    const codes = Array.from(el.querySelectorAll('pre > code')).filter(
      (c) => /language-[\w+#-]+/.test(c.className) && !/language-(mermaid|none|text)\b/.test(c.className)
    );

    if (!codes.length) return;

    ensure(() =>
      codes.forEach((c) => {
        const l = canon((/language-([\w+#-]+)/.exec(c.className) || [])[1]);

        if (!window.Prism.languages[l]) return;

        c.className = 'language-' + l;

        try {
          window.Prism.highlightElement(c);
        } catch (e) {
          /* leave it plain */
        }
      })
    );
  }

  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const RE =
    /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(~~[^~\n]+~~)|(\[\[[^\]\n]+\]\])|(!?\[[^\]\n]*\]\([^)\n]*\))|(\*[^*\n]+\*)|((?:^|\s)[#@][\w-]+)/g;
  const inline = (line) =>
    esc(line).replace(
      RE,
      (m, code, bold, strike, wiki, link, em, tag) =>
        '<span class="mdh-' +
        (code ? 'code' : bold ? 'b' : strike ? 'q' : wiki ? 'wiki' : link ? 'link' : em ? 'em' : 'tag') +
        '">' +
        m +
        '</span>'
    );
  function md(text) {
    const out = [],
      lines = String(text).split('\n');
    let fence = null,
      buf = [];
    const flush = () => {
      if (!buf.length) return;

      const code = buf.join('\n'),
        l = canon(fence.lang);
      let html = null;

      if (ready() && l && window.Prism.languages[l]) {
        try {
          html = window.Prism.highlight(code, window.Prism.languages[l], l);
        } catch (e) {
          html = null;
        }
      }

      out.push(html != null ? html : '<span class="mdh-code">' + esc(code) + '</span>');
      buf = [];
    };

    for (const line of lines) {
      if (fence) {
        if (/^\s*```/.test(line)) {
          flush();
          out.push('<span class="mdh-fence">' + esc(line) + '</span>');
          fence = null;
        } else buf.push(line);

        continue;
      }

      const f = /^\s*```(\S*)/.exec(line);

      if (f) {
        fence = { lang: f[1] };
        out.push('<span class="mdh-fence">' + esc(line) + '</span>');
        continue;
      }

      let m;

      if (/^#{1,6}\s/.test(line)) out.push('<span class="mdh-h">' + esc(line) + '</span>');
      else if (/^\s*>/.test(line)) out.push('<span class="mdh-q">' + esc(line) + '</span>');
      else if (/^(-{3,}|\*{3,})\s*$/.test(line)) out.push('<span class="mdh-m">' + esc(line) + '</span>');
      else if ((m = /^(\s*)([-*+]|\d+\.)(\s+)(\[[ xX]\]\s+)?(.*)$/.exec(line)))
        out.push(
          esc(m[1]) +
            '<span class="mdh-m">' +
            esc(m[2]) +
            '</span>' +
            m[3] +
            (m[4] ? '<span class="mdh-m">' + esc(m[4]) + '</span>' : '') +
            inline(m[5])
        );
      else out.push(inline(line));
    }

    flush();
    return out.join('\n');
  }
  // Colors one code element (after the cursor leaves it, or its language changes).
  function one(c) {
    ensure(() => {
      const l = canon((/language-([\w+#-]+)/.exec(c.className) || [])[1]);

      if (!window.Prism.languages[l]) return;

      c.className = 'language-' + l;

      try {
        window.Prism.highlightElement(c);
      } catch (e) {
        /* leave plain */
      }
    });
  }
  NH.highlight = { ensure, root, one, md, canon, ready };
})();
