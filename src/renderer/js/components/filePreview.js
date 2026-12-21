// File preview: images, PDF, Word, spreadsheets and CSV, PowerPoint (text), video, audio and text. The libraries load the first time they are needed.
// The main process sends the file's bytes (vault files only when unlocked); everything is drawn here. Nothing runs from inside a file.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;
  const BASE = 'vendor/preview/',
    libs = {};
  const script = (src) =>
    new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = () => rej(new Error(NH.tr('Could not load {src}', { src: src })));
      document.head.append(s);
    });
  const lib = (k) =>
    libs[k] ||
    (libs[k] = {
      pdf: () =>
        script(BASE + 'pdf.min.js').then(() => {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.js';
        }),
      docx: () => script(BASE + 'mammoth.browser.min.js'),
      xlsx: () => script(BASE + 'xlsx.full.min.js'),
      zip: () => script(BASE + 'jszip.min.js')
    }
      [k]()
      .catch((e) => {
        delete libs[k];
        throw e;
      }));
  const ext = (n) => ((String(n).match(/\.([^.]+)$/) || [])[1] || '').toLowerCase();
  const KIND = {};
  // File extensions for each kind of preview (data, not text to translate).
  [
    ['image', 'png jpg jpeg gif webp bmp svg'], // i18n-ignore
    ['pdf', 'pdf'],
    ['docx', 'docx'],
    ['sheet', 'xlsx xls ods csv tsv'], // i18n-ignore
    ['pptx', 'pptx'],
    ['video', 'mp4 webm mov m4v'], // i18n-ignore
    ['audio', 'mp3 wav ogg m4a aac flac'], // i18n-ignore
    ['markdown', 'md markdown'], // i18n-ignore
    ['text', 'txt log json xml yml yaml js ts css html py sql ini sh'] // i18n-ignore
  ].forEach(([k, l]) =>
    l.split(' ').forEach((e) => {
      KIND[e] = k;
    })
  );
  const MIME = {
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    m4v: 'video/mp4',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    flac: 'audio/flac'
  };
  const buf = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);

  async function pdf(box, bytes) {
    await lib('pdf');
    const doc = await window.pdfjsLib.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise;
    let scale = 1.2,
      next = 1;
    const pages = h('div', { class: 'fp-pages' }),
      more = h('div'),
      label = h('span', { class: 'm sm' });
    async function draw(upTo) {
      for (; next <= Math.min(upTo, doc.numPages); next++) {
        const page = await doc.getPage(next),
          vp = page.getViewport({ scale }),
          c = h('canvas');
        c.width = vp.width;
        c.height = vp.height;
        c.style.maxWidth = '100%';
        c.style.height = 'auto';
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        pages.append(c);
      }

      clear(more);
      label.textContent = doc.numPages + (doc.numPages === 1 ? ' page' : ' pages');

      if (next <= doc.numPages)
        more.append(
          ui.btn(NH.tr('Show more pages ({value} left)', { value: (doc.numPages - next + 1) }), () => draw(next + 9), { sm: true })
        );
    }
    const zoom = (f) => {
      scale = Math.max(0.6, Math.min(3, scale * f));
      clear(pages);
      next = 1;
      draw(10);
    };
    box.append(
      h(
        'div',
        { class: 'fp-bar' },
        ui.btn('\u2212', () => zoom(0.8), { sm: true, title: NH.tr('Zoom out') }),
        ui.btn('+', () => zoom(1.25), { sm: true, title: NH.tr('Zoom in') }),
        label
      ),
      pages,
      more
    );
    await draw(10);
  }

  async function docx(box, bytes) {
    await lib('docx');
    const r = await window.mammoth.convertToHtml({ arrayBuffer: buf(bytes) });
    const out = h('div', {
      class: 'md-prev fp-doc',
      html: NH.sanitize.html(r.value) || '<p class="m">This document has no text.</p>'
    });
    box.append(h('div', { class: 'm sm' }, NH.tr('Shown as simple text. Page layout is not reproduced.')), out);
  }

  async function sheet(box, bytes, name) {
    await lib('xlsx');
    const wb = window.XLSX.read(new Uint8Array(bytes), { type: 'array', sheetRows: 501, cellDates: true });
    const holder = h('div', { class: 'fp-doc' }),
      tabs = h('div', { class: 'row wrap', style: { gap: '4px' } });
    function show(n) {
      const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' }),
        cols = Math.min(
          50,
          rows.reduce((m, r) => Math.max(m, r.length), 0)
        );
      clear(holder);

      if (!rows.length) {
        holder.append(h('div', { class: 'm' }, NH.tr('This sheet is empty.')));
        return;
      }

      holder.append(
        h(
          'table',
          { class: 'fp-table' },
          h(
            'tbody',
            null,
            rows.slice(0, 500).map((r, i) =>
              h(
                'tr',
                null,
                h('th', null, String(i + 1)),
                Array.from({ length: cols }, (_, c) =>
                  h(
                    i === 0 ? 'td' : 'td',
                    i === 0 ? { style: { fontWeight: '600' } } : null,
                    String(r[c] == null ? '' : r[c])
                  )
                )
              )
            )
          )
        )
      );

      if (rows.length > 500 || rows.reduce((m, r) => Math.max(m, r.length), 0) > 50)
        holder.append(
          h(
            'div',
            { class: 'm sm', style: { marginTop: '6px' } },
            NH.tr('Showing the first 500 rows and 50 columns. Open the file for the rest.')
          )
        );
    }
    const draw = (cur) => {
      clear(tabs);

      if (wb.SheetNames.length > 1)
        wb.SheetNames.forEach((n) =>
          tabs.append(
            h(
              'button',
              {
                type: 'button',
                class: 'chip' + (n === cur ? ' on' : ''),
                onclick: () => {
                  draw(n);
                  show(n);
                }
              },
              n
            )
          )
        );
    };
    draw(wb.SheetNames[0]);
    show(wb.SheetNames[0]);
    box.append(tabs, holder);
  }

  // PowerPoint: the text and speaker notes of each slide. Slides are not drawn.
  async function pptx(box, bytes) {
    await lib('zip');
    const zip = await window.JSZip.loadAsync(bytes),
      xml = async (p) =>
        zip.file(p) ? new DOMParser().parseFromString(await zip.file(p).async('string'), 'application/xml') : null;
    const nums = Object.keys(zip.files)
      .map((f) => (/^ppt\/slides\/slide(\d+)\.xml$/.exec(f) || [])[1])
      .filter(Boolean)
      .map(Number)
      .sort((a, b) => a - b);

    if (!nums.length) {
      box.append(h('div', { class: 'm' }, NH.tr('No slides found.')));
      return;
    }

    const paras = (sp) =>
      Array.from(sp.getElementsByTagName('a:p'))
        .map((p) => {
          const pr = p.getElementsByTagName('a:pPr')[0];
          return {
            lvl: pr && pr.getAttribute('lvl') ? Number(pr.getAttribute('lvl')) : 0,
            text: Array.from(p.getElementsByTagName('a:t'))
              .map((t) => t.textContent)
              .join('')
          };
        })
        .filter((p) => p.text.trim());
    const phType = (sp) => {
      const ph = sp.getElementsByTagName('p:ph')[0];
      return ph ? ph.getAttribute('type') || 'body' : null;
    };
    const slides = [];

    for (const n of nums) {
      const d = await xml('ppt/slides/slide' + n + '.xml'),
        notes = await xml('ppt/notesSlides/notesSlide' + n + '.xml');
      let title = '',
        body = [];
      Array.from(d.getElementsByTagName('p:sp')).forEach((sp) => {
        const t = phType(sp),
          ps = paras(sp);

        if (t === 'title' || t === 'ctrTitle') title = ps.map((p) => p.text).join(' ');
        else body.push(...ps);
      });

      if (!title && body.length) title = body.shift().text;

      const nt = notes
        ? Array.from(notes.getElementsByTagName('p:sp'))
            .filter((sp) => phType(sp) === 'body')
            .flatMap(paras)
            .map((p) => p.text)
            .join('\n')
        : '';
      slides.push({ n, title: title || NH.tr('Slide {n}', { n: n }), body, notes: nt });
    }

    let cur = 0;
    const list = h('div', { class: 'fp-slides' }),
      view = h('div', { class: 'fp-slide' });
    const draw = () => {
      clear(list);
      clear(view);
      slides.forEach((s, i) =>
        list.append(
          h(
            'div',
            {
              class: 'fp-sl' + (i === cur ? ' on' : ''),
              onclick: () => {
                cur = i;
                draw();
              }
            },
            h('span', { class: 'm', style: { width: '18px' } }, String(i + 1)),
            h('span', null, s.title)
          )
        )
      );
      const s = slides[cur];
      view.append(
        h('div', { class: 'm sm' }, NH.tr('Slide {value} of {n}', { value: (cur + 1), n: slides.length })),
        h('h2', { style: { margin: '6px 0 10px' } }, s.title),
        s.body.length
          ? h(
              'ul',
              { style: { margin: 0, paddingLeft: '20px', display: 'grid', gap: '4px' } },
              s.body.map((p) => h('li', { style: { marginLeft: p.lvl * 18 + 'px' } }, p.text))
            )
          : h('div', { class: 'm' }, NH.tr('No text on this slide.')),
        s.notes
          ? h(
              'div',
              { style: { borderTop: NH.tr('1px solid var(--border)'), marginTop: '12px', paddingTop: '8px' } },
              h('div', { class: 'eyebrow', style: { marginBottom: '4px' } }, NH.tr('SPEAKER NOTES')),
              h('div', { style: { whiteSpace: 'pre-wrap' } }, s.notes)
            )
          : null,
        h(
          'div',
          { class: 'row', style: { marginTop: '10px' } },
          ui.btn(
            NH.tr('\u2039 Previous'),
            () => {
              cur = Math.max(0, cur - 1);
              draw();
            },
            { sm: true, disabled: cur === 0 }
          ),
          ui.btn(
            NH.tr('Next \u203a'),
            () => {
              cur = Math.min(slides.length - 1, cur + 1);
              draw();
            },
            { sm: true, disabled: cur === slides.length - 1 }
          )
        )
      );
    };
    box.append(
      h(
        'div',
        { class: 'fp-note' },
        NH.tr('Text only. Layout, pictures and animations are not shown. Open the file for the real slides.')
      ),
      h('div', { class: 'fp-ppt' }, list, view)
    );
    draw();
  }

  NH.FilePreview = function (item, opts = {}) {
    const d = item.document,
      e = ext(d ? d.file_name : item.title),
      kind = KIND[e];
    const box = h(
      'div',
      { class: 'fp' + (opts.full ? ' full' : '') },
      h('div', { class: 'm', style: { padding: '12px' } }, NH.tr('Loading preview\u2026'))
    );
    const fail = (msg) => {
      clear(box);
      box.append(
        h(
          'div',
          { class: 'fp-empty' },
          h('div', { class: 'fp-msg' }, msg),
          opts.open ? ui.btn(NH.tr('Open in default app'), opts.open, { sm: true }) : null
        )
      );
    };
    (async () => {
      try {
        if (!d) return fail(NH.tr('No file to preview.'));

        if (!kind) return fail(NH.tr('No preview for .{value} files.', { value: (e || 'this') }));

        if (kind === 'image') {
          const r = await api.documents.preview(item.id);

          if (r.kind === 'image') {
            clear(box);
            box.append(h('img', { src: r.src, class: 'fp-img', alt: item.title }));
            return;
          }

          return fail(
            r.kind === 'missing'
              ? NH.tr('File not found. Use Locate file.')
              : r.kind === 'locked'
                ? NH.tr('Unlock the vault to preview.')
                : r.kind === 'none' && !NH.isElectron
                  ? NH.tr('The browser preview has no copy of this file. Only files added by paste, drop or the file picker can be shown here. The desktop app reads the real file.')
                  : NH.tr('This image is too large to preview.')
          );
        }

        const r = await api.documents.bytes(item.id);

        if (r.error === 'too-large') return fail(NH.tr('Too large to preview ({value}).', { value: U.fmtSize(r.size) }));

        if (r.error === 'locked') return fail(NH.tr('Unlock the vault to preview.'));

        if (r.error === 'missing') return fail(NH.tr('File not found. Use Locate file.'));

        if (r.error) return fail(NH.tr('Not available in the browser preview. Use the desktop app.'));

        clear(box);

        if (kind === 'pdf') await pdf(box, r.bytes);
        else if (kind === 'docx') await docx(box, r.bytes);
        else if (kind === 'sheet') await sheet(box, r.bytes, d.file_name);
        else if (kind === 'pptx') await pptx(box, r.bytes);
        else if (kind === 'video' || kind === 'audio') {
          const url = URL.createObjectURL(new Blob([r.bytes], { type: MIME[e] || '' })),
            el = h(kind, { src: url, controls: true, class: 'fp-media' });
          el.addEventListener('error', () => fail(NH.tr('This file cannot be played here. Use Open in default app.')));
          box.append(el);
        } else {
          const text = new TextDecoder('utf-8').decode(r.bytes.subarray(0, 2 * 1024 * 1024));

          if (kind === 'markdown') {
            const md = h('div', { class: 'md-prev fp-doc', html: window.NH.markdown.render(text, {}) });
            box.append(md);
            NH.highlight.root(md);
          } else {
            const lang = NH.highlight.canon(
              {
                js: 'javascript',
                ts: 'typescript',
                json: 'json',
                css: 'css',
                html: 'markup',
                xml: 'markup',
                py: 'python',
                sql: 'sql',
                yml: 'yaml',
                yaml: 'yaml',
                sh: 'bash'
              }[e] || ''
            );
            const pre = h('pre', { class: 'fp-text' }, h('code', { class: lang ? 'language-' + lang : null }, text));
            box.append(pre);

            if (lang) NH.highlight.root(pre);
          }

          if (r.bytes.length > 2 * 1024 * 1024) box.append(h('div', { class: 'm sm' }, NH.tr('Showing the first 2 MB.')));
        }
      } catch (err) {
        fail(NH.tr('The preview could not be shown: {message}', { message: err.message }));
      }
    })();
    return box;
  };

  // Quick look: the same preview in a window.
  NH.quickLook = (it) =>
    ui.modal({
      title: it.title,
      width: 960,
      body: NH.FilePreview(it, { full: true, open: () => api.documents.open(it.id) }),
      actions: [{ label: NH.tr('Close') }]
    });
})();
