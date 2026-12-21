// Documents (links and files): add, open, attach to items, read link titles, refresh titles.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;
  const R = (NH.resources = {});

  // Lets open views update when a background title read finishes. A listener tied to an element is dropped once that
  // element has left the page, so a closed note (and its editor) is not kept in memory by it.
  const subs = new Set();
  const prune = () =>
    subs.forEach((s) => {
      if (s.el && !s.el.isConnected) subs.delete(s);
    });
  R.prune = prune;
  R.on = (fn, el) => {
    const s = { fn, el };
    setTimeout(prune, 0);
    subs.add(s);
    return () => subs.delete(s);
  };
  R.emit = (id) => subs.forEach((s) => s.fn(id));

  // "Slack", "Email", "Web" for links; "PDF", "Sheet"... for files.
  R.kindLabel = (it) => {
    const k = U.resourceKind(it);
    return !k ? '' : k === 'link' ? U.LINK_FORMATS[U.linkFormat(it)].label : U.RESOURCE_KINDS[k].one;
  };

  R.open = async (it) => {
    if (it.type === 'link') {
      if (!it.url) return;

      if (/^file:/i.test(it.url)) {
        const r = await api.resources.openPath(it.url);

        if (!r.ok)
          ui.toast(
            r.error === 'missing'
              ? NH.tr('The file is not there any more. A file link points at the original location, so it breaks if the file is moved or renamed. Edit the address to fix it.')
              : r.error,
            true
          );

        return;
      }

      window.open(it.url, '_blank', 'noopener');
      return;
    }

    const d = it.document;

    if (d && d.storage_mode === 'vault' && !(await api.vault.status()).unlocked && !(await NH.dialogs.vault())) return;

    const r = await api.documents.open(it.id);

    if (!r.ok) ui.toast(r.error === 'missing' ? NH.tr('File not found. Open the item and use Locate file.') : r.error, true);
  };

  // Creates the link right away with the host name as a placeholder, then reads the page title in the background.
  async function fillTitle(it) {
    try {
      const r = await api.resources.fetchTitle(it.url),
        now = new Date().toISOString();

      if (r.title) await api.items.update(it.id, { title: r.title, sourceTitle: r.title, titleCheckedAt: now });
      else {
        await api.items.update(it.id, { titleCheckedAt: now });
        ui.toast(NH.tr('Couldn\'t read the page title{value}. You can edit it.', { value: (r.error ? ' (' + r.error + ')' : '') }), true);
      }

      R.emit(it.id);
      return r.title || null;
    } catch (e) {
      ui.fail(e);
      return null;
    }
  }
  // Web links get their title read from the page. Slack, Google Chat, Teams and email links need a sign-in, so they get a plain name.
  // A local path (C:\\docs\\a.pdf, /Users/me/a.pdf) becomes a file: address. Like a web link it only points there; nothing is copied.
  const toFileUrl = (p) => {
    p = String(p).trim().replace(/^"|"$/g, '');

    if (/^file:/i.test(p)) return p;

    const enc = (s) =>
      s
        .split('/')
        .map((x, i) => (i === 0 && /^[a-zA-Z]:$/.test(x) ? x : encodeURIComponent(x)))
        .join('/');

    if (/^[a-zA-Z]:[\\/]/.test(p)) return 'file:///' + enc(p.replace(/\\/g, '/'));

    if (/^\\\\[^\\]/.test(p)) return 'file:' + enc(p.replace(/\\/g, '/'));

    if (p.startsWith('/')) return 'file://' + enc(p);

    return null;
  };
  R.fileName = (url) => {
    try {
      return decodeURIComponent(
        String(url)
          .replace(/[?#].*$/, '')
          .split('/')
          .filter(Boolean)
          .pop() || ''
      );
    } catch (e) {
      return '';
    }
  };
  R.addLink = async ({ url, parentId, folder }) => {
    url = String(url).trim();
    const fu = toFileUrl(url);

    if (fu) url = fu;
    else if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;

    const fmt = U.linkFormat({ url }),
      web = fmt === 'web';
    const it = await api.items.create({
      type: 'link',
      title: fmt === 'file' ? R.fileName(url) || NH.tr('File') : web ? U.hostOf(url) || url : U.LINK_FORMATS[fmt].fallback,
      url,
      folder: folder || undefined
    });

    if (parentId) await api.links.add(parentId, it.id);

    it.titlePromise = web ? fillTitle(it) : Promise.resolve(it.title);
    return it;
  };
  R.promptLink = ({ listId, parentId, folder, onDone }) => {
    const input = h('input', {
      type: 'text',
      placeholder: 'https://\u2026  or a file path such as C:\\Docs\\plan.pdf',
      style: { width: '100%' }
    });
    const go = async () => {
      const url = input.value.trim();

      if (!url) return false;

      try {
        const it = await R.addLink({ url, listId, parentId, folder });
        NH.store.refreshMeta();
        onDone && onDone(it);
      } catch (e) {
        ui.fail(e);
        return false;
      }
    };
    const m = ui.modal({
      title: NH.tr('Add link'),
      width: 480,
      body: h(
        'div',
        { style: { display: 'grid', gap: '8px' } },
        input,
        NH.isElectron
          ? h(
              'div',
              null,
              ui.btn(
                NH.tr('Choose a file\u2026'),
                async () => {
                  const p = (await api.documents.pick())[0];

                  if (p) input.value = p;
                },
                { sm: true }
              )
            )
          : null,
        h(
          'div',
          { class: 'm sm' },
          NH.tr('A link only points at the address. Web pages and files are not copied, so a link stops working if the page or file moves, is renamed or is removed. To keep a copy, add the file instead.')
        )
      ),
      actions: [{ label: NH.tr('Cancel') }, { label: NH.tr('Add'), kind: 'primary', onClick: go }]
    });
    input.addEventListener('keydown', async (e) => {
      if (e.key === 'Enter' && (await go()) !== false) m.close();
    });
    setTimeout(() => input.focus(), 0);
  };
  // What an editor needs to save pasted images and files, links and image picks as documents.
  R.hooks = (parentId) => ({
    onFile: (f) => R.pasteFile(f, { parentId: parentId || null }),
    onUrl: async (url) => {
      const it = await R.addLink({ url, parentId: parentId || null });
      NH.store.refreshMeta();
      R.emit(it.id);
      return it.titlePromise;
    },
    onPickImage: () => R.pickImage({ parentId: parentId || null }),
    onResourceClick: async (id) => {
      const it = await api.items.get(id);

      if (it) R.open(it);
    }
  });
  R.addFiles = async ({ listId, parentId, folder, onDone: done0 }) => {
    const onDone = folder
      ? async (items) => {
          for (const x of items || []) await api.items.update(x.id, { folder });

          done0 && done0(items);
        }
      : done0;

    // The browser preview cannot read files by path, so it takes the file's bytes through a file input.
    if (!NH.isElectron) {
      const inp = h('input', { type: 'file', multiple: true });
      inp.addEventListener('change', async () => {
        for (const f of Array.from(inp.files)) {
          try {
            await R.pasteFile(f, { parentId });
          } catch (e) {
            ui.fail(e);
          }
        }

        NH.store.refreshMeta();

        if (parentId && onDone) onDone([]);
        else NH.router.refresh();
      });
      inp.click();
      return;
    }

    const paths = await api.documents.pick();

    if (!paths.length) return;

    NH.dialogs.addDocuments({
      paths,
      listId,
      onDone: async (items) => {
        if (parentId) for (const x of items) await api.links.add(parentId, x.id);

        NH.store.refreshMeta();
        onDone && onDone(items);
      }
    });
  };

  // Checks the page again. Unchanged: say so. Changed: show old and new and let the user choose.
  R.refreshTitle = async (it, onDone) => {
    if (U.linkFormat(it) !== 'web')
      return ui.toast(NH.tr('Titles are not read for Slack, Google Chat, Teams or email links.'));

    let r;

    try {
      r = await api.resources.refreshTitle(it.id);
    } catch (e) {
      return ui.fail(e);
    }

    if (r.status === 'error') return ui.toast(NH.tr('Could not check the title: {error}', { error: r.error }), true);

    if (r.status === 'same') {
      ui.toast(NH.tr('Title is unchanged'));
      return onDone && onDone();
    }

    const now = new Date().toISOString();
    ui.modal({
      title: NH.tr('The page title changed'),
      width: 520,
      body: h(
        'div',
        { style: { display: 'grid', gap: '8px' } },
        h('div', null, h('div', { class: 'eyebrow' }, NH.tr('Before')), h('div', null, r.previous)),
        h('div', null, h('div', { class: 'eyebrow' }, NH.tr('Now')), h('b', null, r.title))
      ),
      actions: [
        {
          label: NH.tr('Keep mine'),
          onClick: async () => {
            await api.items.update(it.id, { sourceTitle: r.title, titleCheckedAt: now });
            onDone && onDone();
          }
        },
        {
          label: NH.tr('Update title'),
          kind: 'primary',
          onClick: async () => {
            await api.items.update(it.id, { title: r.title, sourceTitle: r.title, titleCheckedAt: now });
            onDone && onDone();
          }
        }
      ]
    });
  };

  // ---- Saving files: names, duplicates, replacing, pasted images and files ----
  const IMG_MIME = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/svg+xml': 'svg',
    'image/bmp': 'bmp',
    'image/avif': 'avif'
  };
  const extOf = (n) => ((/\.([a-z0-9]+)$/i.exec(n || '') || [])[1] || '').toLowerCase();
  const label = (s) => String(s).replace(/[\[\]]/g, '\\$&');
  const stamp = () => {
    const d = new Date(),
      p = (n) => String(n).padStart(2, '0');
    return (
      d.getFullYear() +
      '-' +
      p(d.getMonth() + 1) +
      '-' +
      p(d.getDate()) +
      ' ' +
      p(d.getHours()) +
      '.' +
      p(d.getMinutes())
    );
  };

  R.ensureVault = async () => (await api.vault.status()).unlocked || (await NH.dialogs.vault());

  async function uniqueTitle(title, sha) {
    const m = /^(.*?)(\.[A-Za-z0-9]{1,6})?$/.exec(title),
      base = m[1],
      ext = m[2] || '';

    for (let n = 2; n < 60; n++) {
      const cand = base + ' (' + n + ')' + ext;

      if (!(await api.documents.inspect({ title: cand, sha256: sha })).sameName) return cand;
    }

    return title + ' ' + Date.now();
  }

  // Adds a file (by path, or pasted bytes) as a resource. Same content: offer the existing one.
  // Same name, different content: save as new, or replace (same resource, new version).
  R.saveFile = async ({ path, bytes, name, title, mode, tags, parentId, originalPath }) => {
    const src = path ? { path } : { bytes };
    const ins = await api.documents.inspect({ ...src, title });
    const attach = async (it) => {
      if (parentId) await api.links.add(parentId, it.id);

      return it;
    };

    if (ins.sameHash) {
      const c = await ui.choose({
        title: NH.tr('Already saved'),
        body: NH.tr('"{title}" is the same file as the existing document "{title2}".', { title: title, title2: ins.sameHash.title }),
        choices: [
          { key: 'use', label: NH.tr('Use existing'), kind: 'primary' },
          { key: 'new', label: NH.tr('Add anyway') }
        ]
      });

      if (!c) return null;

      if (c === 'use') return attach(ins.sameHash);
    } else if (ins.sameName) {
      const canReplace = ins.sameName.document && ins.sameName.document.storage_mode !== 'link';
      const c = await ui.choose({
        title: NH.tr('Name already used'),
        body:
          canReplace
            ? NH.tr(
                'A document named "{title}" already exists with different content. Replace keeps the same document, so every note using it shows the new file. The old version is kept.',
                { title }
              )
            : NH.tr('A document named "{title}" already exists with different content.', { title }),
        choices: [
          { key: 'new', label: NH.tr('Save as new'), kind: 'primary' },
          ...(canReplace ? [{ key: 'replace', label: NH.tr('Replace') }] : [])
        ]
      });

      if (!c) return null;

      if (c === 'replace') {
        const it = await api.documents.replace({ id: ins.sameName.id, ...src, name });
        ui.toast(NH.tr('Replaced "{title}" (version {version})', { title: it.title, version: it.document.version }));
        return attach(it);
      }

      title = await uniqueTitle(title, ins.sha256);
    }

    const made = path
      ? (await api.documents.add({ paths: [path], mode, tags, title }))[0]
      : await api.documents.addBytes({ bytes, name, title, mode, tags, originalPath });
    return attach(made);
  };

  R.nameDialog = ({ title, name, hint }) =>
    new Promise((resolve) => {
      let done = false;
      const input = h('input', { type: 'text', value: name, style: { width: '100%' } });
      const sens = h('input', { type: 'checkbox' });
      const go = () => {
        const v = input.value.trim();

        if (!v) return false;

        done = true;
        resolve({ name: v, sensitive: sens.checked });
      };
      const m = ui.modal({
        title,
        width: 440,
        onClose: () => {
          if (!done) resolve(null);
        },
        body: h(
          'div',
          { style: { display: 'grid', gap: '10px' } },
          h('div', { class: 'm sm' }, hint),
          input,
          h('label', { class: 'row' }, sens, NH.tr('Sensitive (encrypt in the vault)'))
        ),
        actions: [{ label: NH.tr('Cancel') }, { label: NH.tr('Save'), kind: 'primary', onClick: go }]
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && go() !== false) m.close();
      });
      setTimeout(() => {
        input.focus();
        input.select();
      }, 0);
    });

  // A file pasted into a note: ask for a name, save it as a resource, attach it, return the markdown to insert.
  R.pasteFile = async (file, { parentId } = {}) => {
    const s = NH.store.state.settings,
      maxMB = s.maxFileMB || 50;

    if (file.size > maxMB * 1048576) {
      ui.toast(
        NH.tr('"{value}" is larger than {maxMB} MB. Add it from Documents with "Keep at its original location", or raise the limit in Settings > Storage.', { value: (file.name || NH.tr('File')), maxMB: maxMB }),
        true
      );
      return null;
    }

    const ext = extOf(file.name) || IMG_MIME[file.type] || '';
    const isImg = (file.type || '').startsWith('image/') && (s.imageTypes || []).includes(ext);
    const ask = await R.nameDialog({
      title: isImg ? NH.tr('Save image') : NH.tr('Save file'),
      name: isImg ? 'Image ' + stamp() : file.name || 'File ' + stamp(),
      hint: NH.tr('This name is how you find it again. You can reuse it in other notes.')
    });

    if (!ask) return null;

    if (ask.sensitive && !(await R.ensureVault())) return null;

    const fileName = isImg
      ? ask.name.replace(/[\\/:*?"<>|]/g, '_') + '.' + ext
      : file.name || ask.name + (ext ? '.' + ext : '');

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const it = await R.saveFile({
        bytes,
        name: fileName,
        title: ask.name,
        mode: ask.sensitive ? 'vault' : 'copy',
        parentId,
        originalPath: api.pathForFile(file) || null
      });

      if (!it) return null;

      NH.store.refreshMeta();
      R.emit(it.id);
      return (isImg ? '!' : '') + '[' + label(it.title) + '](nh://res/' + it.id + ')';
    } catch (e) {
      ui.fail(e);
      return null;
    }
  };

  // Insert image: pick a saved image (reuse) or upload a new one.
  R.pickImage = ({ parentId } = {}) =>
    new Promise(async (resolve) => {
      let out = null,
        m;
      const types = NH.store.state.settings.imageTypes || [];
      const imgs = await api.items.list({ resource: 'image', limit: 200 });
      const q = h('input', { type: 'search', placeholder: NH.tr('Search saved images\u2026'), style: { width: '100%' } });
      const list = h('div', { style: { maxHeight: '300px', overflow: 'auto' } });
      const file = h('input', {
        type: 'file',
        accept: types.map((e) => '.' + e).join(','),
        style: { display: 'none' }
      });
      const draw = () => {
        clear(list);
        const f = imgs.filter((i) => i.title.toLowerCase().includes(q.value.toLowerCase()));

        if (!f.length) list.append(ui.empty(NH.tr('No saved images yet. Upload one, or paste an image into the note.')));

        f.forEach((it) =>
          list.append(
            h(
              'div',
              {
                class: 'linkrow',
                onclick: async () => {
                  if (parentId) await api.links.add(parentId, it.id);

                  R.emit(it.id);
                  out = '![' + label(it.title) + '](nh://res/' + it.id + ')';
                  m.close();
                }
              },
              ui.typeBadge('document'),
              h('span', { class: 't' }, it.title)
            )
          )
        );
      };
      q.addEventListener('input', draw);
      draw();
      file.addEventListener('change', async () => {
        if (!file.files[0]) return;

        const s = await R.pasteFile(file.files[0], { parentId });

        if (s) {
          out = s;
          m.close();
        }
      });
      m = ui.modal({
        title: NH.tr('Insert image'),
        width: 480,
        onClose: () => resolve(out),
        body: h(
          'div',
          { style: { display: 'grid', gap: '8px' } },
          h(
            'div',
            { class: 'row' },
            q,
            ui.btn(NH.tr('Upload new\u2026'), () => file.click(), { sm: true }),
            file
          ),
          list
        ),
        actions: [{ label: NH.tr('Cancel') }]
      });
      setTimeout(() => q.focus(), 0);
    });

  // "Resources" section on a note or task: linked links and files.
  R.section = (parent, { onOpen }) => {
    const box = h('div', { class: 'card' });
    const row = (it) =>
      h(
        'div',
        { class: 'linkrow', onclick: () => onOpen(it.id) },
        ui.pill(R.kindLabel(it)),
        h('span', { class: 't' }, it.title),
        it.type === 'link' ? h('span', { class: 'm sm' }, U.hostOf(it.url)) : null,
        ui.btn(
          NH.tr('Open'),
          (e) => {
            e.stopPropagation();
            R.open(it);
          },
          { sm: true }
        ),
        h(
          'button',
          {
            class: 'xbtn',
            title: NH.tr('Remove from this item'),
            onclick: async (e) => {
              e.stopPropagation();
              await api.links.remove(parent.id, it.id);
              load();
            }
          },
          '\u00d7'
        )
      );
    async function load() {
      const r = await api.items.related(parent.id),
        seen = new Set();
      const res = [...r.out, ...r.in].filter((x) => U.isResource(x) && !seen.has(x.id) && seen.add(x.id));
      clear(box);
      box.append(
        h(
          'div',
          { class: 'row wrap', style: { marginBottom: '8px' } },
          h('h3', { style: { margin: 0 } }, NH.tr('Documents{value}', { value: (res.length ? ' \u00b7 ' + res.length : '') })),
          h(
            'span',
            { class: 'row right' },
            ui.iconBtn('link', NH.tr('Add a link'), () =>
              R.promptLink({ listId: parent.list_id, parentId: parent.id, onDone: load })
            ),
            ui.iconBtn('file', NH.tr('Add a file'), () =>
              R.addFiles({ listId: parent.list_id, parentId: parent.id, onDone: load })
            ),
            ui.iconBtn('attach', NH.tr('Attach a document you already saved'), () =>
              NH.dialogs.linkPicker({
                excludeId: parent.id,
                only: 'resources',
                onPick: async (it) => {
                  await api.links.add(parent.id, it.id);
                  load();
                }
              })
            )
          )
        )
      );
      res.forEach((it) => box.append(row(it)));

      if (!res.length)
        box.append(
          h(
            'div',
            { class: 'm sm' },
            NH.tr('Add a link or file, or attach one you already saved. Pasting a link reads its page title.')
          )
        );
    }
    const off = R.on(() => {
      if (!box.isConnected) off();
      else load();
    }, box);
    load();
    return box;
  };

  // On a link or file: every note and task that uses it, as a list or a graph. One resource can be used by many items.
  R.usedIn = (res, { onOpen }) => {
    const box = h('div', { class: 'card' });
    let view = 'list';
    async function load() {
      const r = await api.items.related(res.id),
        seen = new Set();
      const used = [...r.out, ...r.in].filter((x) => !U.isResource(x) && !seen.has(x.id) && seen.add(x.id));
      clear(box);
      box.append(
        h(
          'div',
          { class: 'row wrap', style: { marginBottom: '8px' } },
          h('h3', { style: { margin: 0 } }, NH.tr('Used in{value}', { value: (used.length ? ' \u00b7 ' + used.length : '') })),
          h(
            'span',
            { class: 'row', style: { gap: '4px' } },
            [
              ['list', NH.tr('List')],
              ['graph', NH.tr('Graph')]
            ].map(([k, l]) =>
              h(
                'button',
                {
                  class: 'chip' + (view === k ? ' on' : ''),
                  type: 'button',
                  onclick: () => {
                    view = k;
                    load();
                  }
                },
                l
              )
            )
          ),
          h(
            'span',
            { class: 'right' },
            ui.iconBtn('item', NH.tr('Add this to an item'), () =>
              NH.dialogs.linkPicker({
                excludeId: res.id,
                only: 'items',
                onPick: async (it) => {
                  await api.links.add(it.id, res.id);
                  load();
                }
              })
            )
          )
        )
      );

      if (view === 'graph') {
        if (!used.length) {
          box.append(h('div', { class: 'm sm' }, NH.tr('Nothing uses this yet.')));
          return;
        }

        const g = await api.items.graph(res.id, 1);
        box.append(
          NH.Graph(g, {
            onOpen: (n) => {
              if (n.kind === 'item') onOpen(n.itemId);
              else if (n.kind === 'list' || n.kind === 'folder') NH.router.go('list', n.listId);
            }
          }),
          h(
            'div',
            { class: 'm sm', style: { marginTop: '6px' } },
            NH.tr('The items that use this, and the lists they are in. Click a node to open it.')
          )
        );
        return;
      }

      used.forEach((it) =>
        box.append(
          h(
            'div',
            { class: 'linkrow', onclick: () => onOpen(it.id) },
            ui.typeBadge(it.type),
            h('span', { class: 't' }, it.title),
            h(
              'button',
              {
                class: 'xbtn',
                title: NH.tr('Remove from this item'),
                onclick: async (e) => {
                  e.stopPropagation();
                  await api.links.remove(it.id, res.id);
                  load();
                }
              },
              '\u00d7'
            )
          )
        )
      );

      if (!used.length)
        box.append(
          h(
            'div',
            { class: 'm sm' },
            NH.tr('Not used by any note or task yet. Use + Add to item, or open an item and choose Documents > Attach existing.')
          )
        );
    }
    load();
    return box;
  };
})();
