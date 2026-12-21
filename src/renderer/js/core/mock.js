// In-memory/localStorage implementation of every IPC channel. Used only when running outside Electron (browser preview).
(function () {
  const mockPacks = () => {
    try {
      return JSON.parse(localStorage.getItem('nh-mock-lang-packs')) || {};
    } catch (e) {
      return {};
    }
  };
  const NH = window.NH,
    U = NH.util,
    KEY = 'nh-mock-v11',
    TR = NH.tree,
    DP = NH.deps,
    FD = NH.fields,
    WL = NH.wikiLib;
  let D = null;
  const ts = () => new Date().toISOString();
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(D));
    } catch (e) {
      /* quota */
    }
  };
  const find = (id) => D.items.find((i) => i.id === id);
  const hyd = (i) =>
    i && {
      ...i,
      done: !!i.done,
      tags: [...(i.tags || [])],
      people: (i.personIds || []).map((id) => D.people.find((p) => p.id === id)).filter(Boolean),
      document: i.document || null,
      milestones: NH.milestones.normalize(i.milestones),
      ...taskExtras(i)
    };
  const nextId = () => ++D.seq;
  const mockLibraryState = () => {
    D.whiteboardLibraries = D.whiteboardLibraries || [];
    const text = JSON.stringify(D.whiteboardLibraries);
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    return { catalogs: D.whiteboardLibraries, version: (hash >>> 0).toString(36) };
  };
  const checkLibraryVersion = (expected) => {
    if (!expected || expected !== mockLibraryState().version)
      throw new Error('The local libraries changed elsewhere. Reopen this whiteboard before saving library changes.');
  };

  function syncWiki(it) {
    D.links = D.links.filter((l) => !(l.src === it.id && l.kind === 'wiki'));
    U.extractWikiLinks(it.body).forEach((t) => {
      const o = D.items.find((x) => x.id !== it.id && x.title.toLowerCase() === t.toLowerCase());

      if (o && !D.links.some((l) => l.src === it.id && l.dst === o.id))
        D.links.push({ src: it.id, dst: o.id, kind: 'wiki' });
    });
  }
  function seed() {
    const t = U.dayKey(),
      d = (n) => U.addDays(t, n),
      now = ts();
    const mk = (id, type, title, o) => ({
      id,
      type,
      title,
      body: '',
      url: null,
      list_id: null,
      done: 0,
      due_at: null,
      tags: [],
      personIds: [],
      created_at: now,
      updated_at: new Date(Date.now() - id * 3600e3).toISOString(),
      ...o
    });
    D = {
      seq: 100,
      links: [],
      vault: { initialized: false, unlocked: false, pw: '' },
      settings: {
        theme: 'system',
        startView: 'dashboard',
        defaultStorageMode: 'copy',
        launchAtLogin: false,
        vaultAutoLockMin: 10,
        editorView: 'tabs',
        imageTypes: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'],
        allowRemoteImages: false,
        linkPreviews: false,
        maxFileMB: 50,
        baseDir: '~/.notehub',
        dirs: { docs: '~/.notehub/docs', lists: '~/.notehub/lists', vault: '~/.notehub/vault' }
      },
      lists: [
        { id: 1, kind: 'list', name: 'Royal Park', notes: '', favorite: 0, tags: [] },
        { id: 2, kind: 'list', name: 'Condor', notes: '', favorite: 0, tags: [] },
        { id: 3, kind: 'list', name: 'Vendor management', notes: '', favorite: 0, tags: [] },
        {
          id: 20,
          kind: 'folder',
          name: 'Projects',
          notes: 'Active builds and programs. Each list holds the notes and tasks for one build.',
          favorite: 0,
          tags: ['active']
        },
        { id: 23, kind: 'list', name: 'Permits', notes: '', favorite: 0, tags: [] },
        { id: 24, kind: 'list', name: 'Procurement', notes: '', favorite: 0, tags: [] },
        { id: 25, kind: 'folder', name: 'Archive', notes: '', favorite: 0, tags: [] }
      ],
      edges: [
        { id: 1, parent_id: 20, child_id: 1, alias: 0 },
        { id: 2, parent_id: 20, child_id: 2, alias: 0 },
        { id: 3, parent_id: null, child_id: 3, alias: 0 },
        { id: 4, parent_id: null, child_id: 20, alias: 0 },
        { id: 5, parent_id: 1, child_id: 23, alias: 0 },
        { id: 6, parent_id: 1, child_id: 24, alias: 0 },
        { id: 7, parent_id: null, child_id: 25, alias: 0 },
        { id: 8, parent_id: 3, child_id: 24, alias: 1 }
      ],
      people: [
        { id: 1, name: 'Steven Truong', email: 'steven@example.com' },
        { id: 2, name: 'Maria Lopez', email: '' }
      ],
      items: [
        mk(1, 'task', 'Submit building permit application', {
          list_id: 1,
          due_at: t,
          tags: ['permits'],
          personIds: [1],
          body: 'Include the structural drawings and the permit checklist.'
        }),
        mk(2, 'note', 'City office call notes', {
          list_id: 1,
          tags: ['permits'],
          personIds: [2],
          body: '# City permit call\n\nSpoke with **Maria** about timing.\n\n## Decisions\n\n- Approval takes ~3 weeks\n- [ ] Submit app by the due date\n\nSee [[Submit building permit application]] and [[permit_checklist.pdf]].'
        }),
        mk(3, 'link', 'Fibre build specification', {
          list_id: 1,
          url: 'https://www.example.com',
          tags: ['reference'],
          source_title: 'Fibre build specification',
          title_checked_at: now
        }),
        mk(4, 'document', 'permit_checklist.pdf', {
          list_id: 1,
          tags: ['permits'],
          document: {
            storage_mode: 'copy',
            path: 'docs/2026/06/permit_checklist.pdf',
            original_path: 'C:/Docs/permits/permit_checklist.pdf',
            file_name: 'permit_checklist.pdf',
            mime: 'application/pdf',
            size: 245760,
            sha256: '9f2c41d0a7b3e8c1d5f60a2b94c7e013',
            version: 1,
            status: 'ok',
            added_at: now
          }
        }),
        mk(5, 'note', 'Slack: Steven re permit', {
          list_id: 1,
          personIds: [1],
          tags: ['slack'],
          body: 'Steven: city wants the updated drawings before they schedule the review.'
        }),
        mk(6, 'note', 'Royal Park weekly sync', {
          list_id: 1,
          personIds: [1, 2],
          body: '## Agenda\n\n- Permit status\n- Cabinet order\n\n## Notes\n\nPermit is the critical path.\n\n## Action items\n\n- [ ] Confirm cabinet order\n- [ ] Send updated drawings to the city'
        }),
        mk(7, 'task', 'Order cabinet', { list_id: 1, due_at: d(3), personIds: [2] }),
        mk(8, 'task', 'Update RAID log', { list_id: 2, due_at: d(-1) }),
        mk(9, 'task', 'Evaluate vendor B', { list_id: 3 }),
        mk(10, 'link', 'Utility portal', { url: 'https://example.com/utility' }),
        mk(11, 'note', 'Idea: weekly review checklist', {
          body: 'Open tasks, lists, waiting on, next week.'
        }),
        mk(12, 'note', 'Email: vendor quote follow-up', {
          tags: ['email'],
          body: 'Quote valid until end of month.'
        }),
        mk(13, 'document', 'vendor_quotes.xlsx', {
          list_id: 3,
          tags: ['quotes'],
          document: {
            storage_mode: 'copy',
            path: 'docs/2026/06/vendor_quotes.xlsx',
            original_path: 'C:/Docs/vendor_quotes.xlsx',
            file_name: 'vendor_quotes.xlsx',
            mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            size: 88000,
            sha256: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
            version: 1,
            status: 'ok',
            added_at: now
          }
        }),
        mk(14, 'document', 'Kickoff deck.pptx', {
          list_id: 1,
          document: {
            storage_mode: 'copy',
            path: 'docs/2026/06/Kickoff deck.pptx',
            original_path: 'C:/Docs/Kickoff deck.pptx',
            file_name: 'Kickoff deck.pptx',
            mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            size: 1480000,
            sha256: 'f0e1d2c3b4a5968778695a4b3c2d1e0f',
            version: 1,
            status: 'ok',
            added_at: now
          }
        }),
        mk(15, 'link', 'Utility upgrade agreement', { url: 'https://example.com/wiki/utility-upgrade-agreement' }),
        mk(16, 'link', 'Slack message', { url: 'https://example.slack.com/archives/C01/p1700000000' }),
        mk(17, 'link', 'Email', { url: 'https://outlook.office.com/mail/id/AAMkAD' }),
        mk(18, 'link', 'Google Chat message', { url: 'https://chat.google.com/room/AAAA/abc' }),
        mk(30, 'task', 'Check permit portal', {
          due_at: t,
          recur: { freq: 'daily', interval: 1, anchor: +t.slice(8, 10), month: +t.slice(5, 7) - 1 },
          series_id: 30
        }),
        mk(31, 'task', 'Send weekly status update', {
          due_at: d((5 - new Date().getDay() + 7) % 7),
          recur: { freq: 'weekly', interval: 1, days: [5], anchor: 1, month: 0 },
          series_id: 31,
          personIds: [1]
        }),
        mk(32, 'task', 'Pay vendor invoices', {
          due_at: U.dayKey(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1)),
          recur: { freq: 'monthly', interval: 1, anchor: 1, month: 0 },
          series_id: 32
        }),
        mk(33, 'task', 'Renew site permit', {
          due_at: d(120),
          recur: { freq: 'yearly', interval: 1, anchor: +d(120).slice(8, 10), month: +d(120).slice(5, 7) - 1 },
          series_id: 33
        }),
        mk(40, 'whiteboard', 'Site layout sketch', { list_id: 1 })
      ]
    };
    D.items.forEach(syncWiki);
    D.checklist = [
      { id: 900, task_id: 1, text: 'Gather the structural drawings', done: 1, pos: 0 },
      { id: 901, task_id: 1, text: 'Fill in the application form', done: 0, pos: 1 },
      { id: 902, task_id: 1, text: 'Pay the fee', done: 0, pos: 2 },
      { id: 903, task_id: 1, text: 'Submit to the city office', done: 0, pos: 3 }
    ];
    D.deps = [
      { id: 950, task_id: 7, target_id: 1, kind: 'blocked_by' },
      { id: 951, task_id: 1, target_id: 8, kind: 'blocked_by' },
      { id: 952, task_id: 9, target_id: 8, kind: 'waiting_for' }
    ];
    [
      [1, 23],
      [2, 23],
      [7, 24]
    ].forEach(([i, l]) => {
      D.items.find((x) => x.id === i).list_id = l;
    });
    D.links.push(
      { src: 6, dst: 7, kind: 'manual' },
      { src: 2, dst: 3, kind: 'manual' },
      { src: 6, dst: 14, kind: 'manual' },
      { src: 6, dst: 15, kind: 'manual' },
      { src: 5, dst: 16, kind: 'manual' },
      { src: 12, dst: 17, kind: 'manual' },
      { src: 6, dst: 18, kind: 'manual' }
    );
    D.items.forEach((i) => {
      if (i.type === 'link' || i.type === 'document') {
        i.list_id = null;
      }
    });
  }

  try {
    D = JSON.parse(localStorage.getItem(KEY));
  } catch (e) {
    D = null;
  }

  if (!D) {
    seed();
    D.items = [];
    D.lists = [];
    D.edges = [];
    D.people = [];
    D.links = [];
    D.checklist = [];
    D.deps = [];
    D.fieldDefs = [];
    D.fieldVals = [];
    D.whiteboards = {};
    D.tagMeta = {};
    D.tagColors = {};
    D.favTags = [];
    D.blobs = {};
    D.settings.showAllSections = false;
  }

  // Like the app (items.generalIn): every note, task, whiteboard and table has a list. Without one it goes to the list named
  // General at the top level; added to a folder, to the General list inside it. A shortcut named General counts.
  const listless = (type) => type === 'link' || type === 'document';
  const isGeneral = (nm) => /^general$/i.test(String(nm).trim());
  const generalIn = (parentId) => {
    const pid = parentId == null ? null : parentId;
    const here = D.edges
      .filter((e) => (e.parent_id == null ? null : e.parent_id) === pid)
      .map((e) => D.lists.find((x) => x.id === e.child_id))
      .filter((x) => x && isGeneral(x.name));
    const l = here.find((x) => x.kind === 'list');

    if (l) return l.id;

    if (here.length) throw new Error('A folder named "General" is in the way. Rename it so new items have a list to go to.');

    const n = { id: nextId(), kind: 'list', name: 'General', notes: '', favorite: 0, color: null, tags: [] };
    D.lists.push(n);
    D.edges.push({ id: nextId(), parent_id: pid, child_id: n.id, alias: 0 });
    return n.id;
  };
  const homeList = () => generalIn(null);
  const FOLDER_GENERAL = 'A folder cannot be called General: that name is for the list where new items go. Choose another name.';
  const target = (listId) => {
    const l = D.lists.find((x) => x.id === Number(listId));

    if (!l) throw new Error('List not found');

    return l.kind === 'list' ? l.id : generalIn(l.id);
  };
  const orphan = (i) => !listless(i.type) && !D.lists.some((x) => x.id === i.list_id && x.kind === 'list');
  if (D.items.some(orphan)) {
    const home = homeList();
    D.items.forEach((i) => {
      if (orphan(i)) i.list_id = home;
    });
  }

  // Drop items of the removed Message type from data saved earlier.
  {
    const gone = new Set(D.items.filter((i) => i.type === 'message').map((i) => i.id));
    D.items = D.items.filter((i) => !gone.has(i.id));
    D.links = D.links.filter((l) => !gone.has(l.src) && !gone.has(l.dst));
  }

  const wkGet = (w) => {
    const x = (D.wikis || {})[w];

    if (!x) throw new Error('Wiki not found');

    return x;
  };
  const wkSibs = (w, parent) => {
    const find = (ns) => {
      if (!parent) return ns;

      for (const n of ns) {
        if (n.path === parent) return n.children;

        const r = find(n.children);

        if (r) return r;
      }

      return null;
    };
    return (find(WL.tree(Object.keys(wkGet(w).pages), {})) || []).map((n) => n.name);
  };
  function wkRewrite(w, from, to, nw) {
    const re = WL.linkRe(w, from),
      r = WL.href(nw || w, to);
    D.items.forEach((i) => {
      if (i.body) i.body = i.body.replace(re, r);
    });
    Object.keys(D.wikis).forEach((ww) =>
      Object.keys(D.wikis[ww].pages).forEach((pp) => {
        D.wikis[ww].pages[pp] = D.wikis[ww].pages[pp].replace(WL.linkRe(w, from), r);
      })
    );
  }
  // Custom fields, same rules as the app (shared/fields.js).
  const fdefs = () =>
    (D.fieldDefs || []).map((d) => ({ ...d, used: (D.fieldVals || []).filter((v) => v.field_id === d.id).length }));
  function fsave(o, id) {
    D.fieldDefs = D.fieldDefs || [];
    const all = fdefs(),
      cur = id ? all.find((d) => d.id === id) : null,
      kind = cur && cur.used ? cur.kind : o.kind || (cur && cur.kind);

    if (!FD.KINDS[kind]) throw new Error('Choose a field type');

    if (cur && o.kind && o.kind !== cur.kind && cur.used)
      throw new Error(
        'The type cannot change after the field has values. Delete the values first or make a new field.'
      );

    const targets = [...new Set(o.targets || [])].filter((t) => FD.TARGETS[t]);

    if (!targets.length) throw new Error('Choose where the field applies');

    const err = FD.nameError(all, o.name, targets, id || null);

    if (err) throw new Error(err);

    const options = FD.cleanOptions(kind, o.options),
      name = String(o.name).trim();

    if (cur && FD.CHOICE[kind]) {
      const rows = (D.fieldVals || []).filter((v) => v.field_id === cur.id).map((v) => FD.parseValue(cur, v.value)),
        gone = cur.options
          .filter((x) => options.indexOf(x) < 0)
          .filter((x) => rows.some((v) => (Array.isArray(v) ? v.indexOf(x) >= 0 : v === x)));

      if (gone.length) throw new Error('The option "' + gone[0] + '" is in use. Clear it on those pages first.');
    }

    if (cur)
      Object.assign(
        D.fieldDefs.find((d) => d.id === id),
        { name, kind, options, targets }
      );
    else D.fieldDefs.push({ id: nextId(), name, kind, options, targets });

    save();
    return fdefs().find((d) => d.name === name);
  }

  // Checklists and task dependencies, same rules as the app.
  const chk = (id) => (D.checklist || []).filter((r) => r.task_id === id);
  function openBlockers(id) {
    return (D.deps || [])
      .filter((d) => d.task_id === id && d.kind === 'blocked_by')
      .map((d) => find(d.target_id))
      .filter((t) => t && !t.done);
  }
  function isWaiting(id) {
    return (D.deps || []).some((d) => {
      if (d.task_id !== id || d.kind !== 'waiting_for') return false;

      const t = find(d.target_id);
      return !!t && t.type === 'task' && !t.done;
    });
  }
  const taskExtras = (i) =>
    i.type === 'task'
      ? {
          checklist: { total: chk(i.id).length, done: chk(i.id).filter((r) => r.done).length },
          blocked: openBlockers(i.id).length > 0,
          waiting: isWaiting(i.id)
        }
      : {};
  const depRow = (t, d) => {
    const due = t.due_at;
    return {
      depId: d.id,
      kind: d.kind,
      id: t.id,
      type: t.type,
      title: t.title,
      done: !!t.done,
      due: due ? due.slice(0, 10) : null,
      resolved: !!t.done
    };
  };

  // Repeating tasks, same rules as the app: the next occurrence is created when one is completed, or when its due date arrives.
  function spawnNext(it) {
    if (!it.recur || it.spawned || !it.due_at) return;

    it.spawned = 1;
    const n = it.recur_n || 1;

    if (it.recur.end && it.recur.end.count && n >= it.recur.end.count) return;

    const today = U.dayKey();
    let next = U.nextDue(it.recur, it.due_at),
      g = 0;

    while (next && next <= today && g++ < 2000) next = U.nextDue(it.recur, next);

    if (!next) return;

    const made = H['items:create']({
      type: 'task',
      title: it.title,
      body: it.body,
      listId: it.list_id,
      due: next,
      tags: it.tags,
      personIds: it.personIds
    });
    const m = find(made.id);
    m.recur = it.recur;
    m.series_id = it.series_id || it.id;
    m.recur_n = n + 1;
    m.spawned = 0;
    m.board_col = it.board_col;
    chk(it.id).forEach((r) => D.checklist.push({ ...r, id: nextId(), task_id: m.id, done: 0 }));
  }
  function sweepRecurring() {
    const t = U.dayKey();
    D.items
      .filter((i) => i.type === 'task' && i.recur && !i.done && !i.spawned && i.due_at && i.due_at.slice(0, 10) <= t)
      .forEach(spawnNext);
    save();
  }
  function repeatingList() {
    const t = U.dayKey(),
      seen = new Set(),
      out = [];
    D.items
      .filter((i) => i.type === 'task' && i.recur && !i.done && i.due_at && i.due_at.slice(0, 10) >= t)
      .sort((a, b) => (a.due_at < b.due_at ? -1 : 1))
      .forEach((i) => {
        const k = i.series_id || i.id;

        if (!seen.has(k)) {
          seen.add(k);
          out.push(hyd(i));
        }
      });
    return out;
  }

  // When a tag was created and last added to something (preview data has no history, so it is read from the items).
  function tagStamp(name, which) {
    const m = D.tagMeta && D.tagMeta[name];

    if (m) return m[which];

    const its = D.items
      .filter((i) => (i.tags || []).includes(name))
      .map((i) => (which === 'created' ? i.created_at : i.updated_at));
    return its.length ? its.reduce((a, b) => ((which === 'created' ? a < b : a > b) ? a : b)) : '';
  }

  // Lists and folders: the same tree rules as the app, from shared/tree.js.
  function nodeCtx() {
    const ix = TR.index(D.lists, D.edges),
      own = new Map(),
      byList = new Map();
    D.items.forEach((i) => {
      if (!i.list_id) return;

      own.set(i.list_id, (own.get(i.list_id) || 0) + 1);

      if (!(i.type === 'task' && i.done)) {
        if (!byList.has(i.list_id)) byList.set(i.list_id, []);

        byList.get(i.list_id).push(i.id);
      }
    });
    return { ix, own, byList, count: TR.counts(ix, D.lists, byList) };
  }

  // Preview helpers for pasted files (the real app does this in the main process).
  const hashBytes = (b) => {
    let h = 2166136261 >>> 0;

    for (let i = 0; i < b.length; i++) {
      h ^= b[i];
      h = Math.imul(h, 16777619) >>> 0;
    }

    return h.toString(16).padStart(8, '0') + b.length.toString(16).padStart(8, '0');
  };
  const dataUrl = (b, mime) => {
    let s = '';

    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));

    return 'data:' + mime + ';base64,' + btoa(s);
  };
  const mimeByName = (n) =>
    ({
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      gif: 'image/gif',
      webp: 'image/webp',
      svg: 'image/svg+xml',
      bmp: 'image/bmp',
      avif: 'image/avif'
    })[String(n).split('.').pop().toLowerCase()] || 'application/octet-stream';
  function inspectDoc({ path: p, bytes, sha256, title }) {
    const b = bytes ? new Uint8Array(bytes) : null,
      sha = sha256 || (b ? hashBytes(b) : p ? 'path:' + p : null);
    const docs = D.items.filter((i) => i.type === 'document' && i.document);
    const h1 = sha && docs.find((i) => i.document.sha256 === sha),
      h2 = title && docs.find((i) => i.title.toLowerCase() === title.toLowerCase() && i.document.sha256 !== sha);
    return { sha256: sha, size: b ? b.length : 0, sameHash: h1 ? hyd(h1) : null, sameName: h2 ? hyd(h2) : null };
  }

  function list(f = {}) {
    const t = U.dayKey();
    let r = D.items.filter((i) => {
      if (f.type && i.type !== f.type) return false;

      if (f.resource && !(i.type === 'link' || i.type === 'document')) return false;

      if (f.resource && f.resource !== 'all' && U.resourceKind(i) !== f.resource) return false;

      if (
        f.resource &&
        f.folder != null &&
        (f.folder === '' ? !!i.folder : !(i.folder === f.folder || String(i.folder || '').startsWith(f.folder + '/')))
      )
        return false;

      if (f.listId === 'none' ? i.list_id : f.listId && i.list_id !== f.listId) return false;

      if (f.done != null && !!i.done !== !!f.done) return false;

      if (f.tag && !i.tags.includes(f.tag)) return false;

      if (f.personId && !i.personIds.includes(f.personId)) return false;

      if (f.hasPeople && !i.personIds.length) return false;

      const dd = i.due_at && i.due_at.slice(0, 10);

      switch (f.due) {
        case 'overdue':
          if (!dd || dd >= t) return false;

          break;
        case 'today':
          if (dd !== t) return false;

          break;
        case 'soon':
          if (!dd || dd > U.addDays(t, 1)) return false;

          break;
        case 'dueNow':
          if (!dd || dd > t) return false;

          break;
        case 'week':
          if (!dd || dd <= t || dd > U.addDays(t, 7)) return false;

          break;
        case 'later':
          if (!dd || dd <= U.addDays(t, 7)) return false;

          break;
        case 'none':
          if (dd) return false;

          break;
      }

      return true;
    });
    r.sort(NH.itemOrder.compare(f.order));
    return r.slice(0, f.limit || 500).map(hyd);
  }
  function snippet(text, toks) {
    const low = text.toLowerCase();
    let at = -1;

    for (const k of toks) {
      at = low.indexOf(k);

      if (at >= 0) break;
    }

    if (at < 0) return text.slice(0, 80);

    let s = text.slice(Math.max(0, at - 30), at + 60);
    toks.forEach((k) => {
      s = s.replace(new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), (m) => '\u0001' + m + '\u0002');
    });
    return s.replace(/\s+/g, ' ');
  }
  function setLists(id, patch) {
    const it = find(id);
    const map = {
      title: 'title',
      body: 'body',
      url: 'url',
      listId: 'list_id',
      due: 'due_at',
      start: 'start_at',
      done: 'done',
      sourceTitle: 'source_title',
      titleCheckedAt: 'title_checked_at',
      boardCol: 'board_col',
      recur: 'recur',
      boardPos: 'board_pos',
      cardColor: 'card_color',
      folder: 'folder',
      milestones: 'milestones'
    };
    Object.keys(map).forEach((k) => {
      if (patch[k] !== undefined) {
        let v = patch[k];

        if (typeof v === 'boolean') v = v ? 1 : 0;

        if (v === '' && k !== 'title' && k !== 'body') v = null;

        if (k === 'milestones') v = NH.milestones.serialize(v);

        it[map[k]] = v;
      }
    });

    if (!it.list_id && !listless(it.type)) it.list_id = homeList();

    if (patch.tags) {
      const next = patch.tags.map((x) => String(x).replace(/^#/, '').toLowerCase()).filter(Boolean);
      D.tagMeta = D.tagMeta || {};
      next.forEach((tg) => {
        if (!(it.tags || []).includes(tg))
          D.tagMeta[tg] = { created: (D.tagMeta[tg] && D.tagMeta[tg].created) || ts(), used: ts() };
      });
      it.tags = next;
    }

    if (patch.personIds) it.personIds = patch.personIds;

    it.updated_at = ts();
    syncWiki(it);
    return it;
  }

  const H = {
    'items:list': list,
    'items:get': (id) => hyd(find(id)),
    'items:create': (d) => {
      if (!U.TYPES[d.type || 'note']) throw new Error('Unknown item type');

      if (d.listId) d = { ...d, listId: target(d.listId) };

      const it = {
        id: nextId(),
        type: d.type || 'note',
        title: d.title || 'Untitled',
        body: d.body || '',
        url: d.url || null,
        list_id: d.listId || (listless(d.type || 'note') ? null : homeList()),
        done: 0,
        due_at: d.due || null,
        tags: [],
        personIds: [],
        created_at: ts(),
        updated_at: ts()
      };
      D.items.push(it);
      setLists(it.id, { tags: d.tags || [], personIds: d.personIds || [], folder: d.folder || '' });
      save();
      return hyd(it);
    },
    'items:update': (id, p) => {
      if (p.listId) p = { ...p, listId: target(p.listId) };

      const was = find(id) && find(id).done;
      const it = setLists(id, p);

      if (p.recur && !it.series_id) it.series_id = it.id;

      if (p.done && !was) spawnNext(it);

      save();
      return hyd(it);
    },
    'items:delete': (id) => {
      if (D.tables) delete D.tables[id];

      D.deps = (D.deps || []).filter((d) => d.task_id !== id && d.target_id !== id);
      D.checklist = (D.checklist || []).filter((r) => r.task_id !== id);
      D.items = D.items.filter((i) => i.id !== id);
      D.links = D.links.filter((l) => l.src !== id && l.dst !== id);
      save();
    },
    // Whiteboard drawings: in the app these are files; here they are kept in local storage.
    // Wikis: same rules as the app (shared/wiki.js). Pages are kept as { path: text }.
    'wiki:wikis': () => Object.keys(D.wikis || {}).sort((a, b) => a.localeCompare(b)),
    'wiki:createWiki': (n) => {
      const e = WL.invalidName(n);

      if (e) throw new Error(e);

      D.wikis = D.wikis || {};

      if (Object.keys(D.wikis).some((x) => x.toLowerCase() === n.toLowerCase()))
        throw new Error('A wiki named "' + n + '" already exists');

      D.wikis[n] = { pages: {}, order: {} };
      save();
      return n;
    },
    'wiki:renameWiki': (o, n) => {
      const e = WL.invalidName(n);

      if (e) throw new Error(e);

      if (o !== n && Object.keys(D.wikis).some((x) => x.toLowerCase() === n.toLowerCase()))
        throw new Error('A wiki named "' + n + '" already exists');

      D.wikis[n] = D.wikis[o];

      if (o !== n) delete D.wikis[o];

      Object.keys(D.wikis[n].pages).forEach((p) => wkRewrite(o, p, p, n));
      save();
      return n;
    },
    'wiki:deleteWiki': (n) => {
      delete D.wikis[n];
      save();
    },
    'wiki:meta': (w) => ({ ...(wkGet(w).mtimes || {}) }),
    'wiki:find': (w, q) => {
      const s = String(q || '')
          .trim()
          .toLowerCase(),
        out = [];

      if (!s) return out;

      const x = wkGet(w);
      Object.keys(x.pages).forEach((p) => {
        const t = p.split('/').pop(),
          tx = x.pages[p],
          i = tx.toLowerCase().indexOf(s);

        if (!t.toLowerCase().includes(s) && i < 0) return;

        out.push({
          path: p,
          title: t,
          snippet: i >= 0 ? tx.slice(Math.max(0, i - 40), i + 80).replace(/\s+/g, ' ') : ''
        });
      });
      return out;
    },
    'wiki:tree': (w) => WL.tree(Object.keys(wkGet(w).pages), wkGet(w).order),
    'wiki:read': (w, p) => wkGet(w).pages[p] || '',
    'wiki:write': (w, p, t) => {
      const x = wkGet(w);
      x.pages[p] = String(t);
      (x.mtimes = x.mtimes || {})[p] = Date.now();
      save();
    },
    'wiki:createPage': (w, parent, n) => {
      const e = WL.invalidName(n);

      if (e) throw new Error(e);

      const p = (parent ? parent + '/' : '') + n;

      if (wkSibs(w, parent || '').some((x) => x.toLowerCase() === n.toLowerCase()))
        throw new Error('"' + n + '" already exists here');

      const x0 = wkGet(w);
      x0.pages[p] = '# ' + n + '\n';
      (x0.mtimes = x0.mtimes || {})[p] = Date.now();
      save();
      return p;
    },
    'wiki:renamePage': (w, p, n) => {
      const e = WL.invalidName(n);

      if (e) throw new Error(e);

      const parent = p.split('/').slice(0, -1).join('/'),
        to = (parent ? parent + '/' : '') + n;

      if (to === p) return p;

      if (wkSibs(w, parent).some((x) => x.toLowerCase() === n.toLowerCase() && x !== p.split('/').pop()))
        throw new Error('"' + n + '" already exists here');

      const x = wkGet(w),
        keys = Object.keys(x.pages),
        nk = WL.renamePaths(keys, p, to);
      const np = {};
      keys.forEach((k, i) => {
        np[nk[i]] = x.pages[k];
      });
      x.pages = np;
      {
        const mt = {};
        keys.forEach((k, i) => {
          if ((x.mtimes || {})[k]) mt[nk[i]] = x.mtimes[k];
        });
        mt[to] = Date.now();
        x.mtimes = mt;
      }

      if (x.order[parent]) x.order[parent] = x.order[parent].map((m) => (m === p.split('/').pop() ? n : m));

      wkRewrite(w, p, to);
      save();
      return to;
    },
    'wiki:deletePage': (w, p) => {
      const x = wkGet(w);
      Object.keys(x.pages).forEach((k) => {
        if (k === p || k.indexOf(p + '/') === 0) delete x.pages[k];
      });
      save();
    },
    'wiki:reorder': (w, parent, names) => {
      wkGet(w).order[parent] = names;
      save();
    },
    'wiki:backlinks': (w, p) => {
      const re = WL.linkRe(w, p),
        out = { items: [], pages: [] };
      D.items.forEach((i) => {
        if (new RegExp(re.source).test(i.body || '')) out.items.push({ id: i.id, type: i.type, title: i.title });
      });
      Object.keys(D.wikis || {}).forEach((ww) =>
        Object.keys(D.wikis[ww].pages).forEach((pp) => {
          if (!(ww === w && pp === p) && new RegExp(re.source).test(D.wikis[ww].pages[pp]))
            out.pages.push({ wiki: ww, path: pp });
        })
      );
      return out;
    },
    'wiki:search': (q) => {
      const s = String(q || '')
          .trim()
          .toLowerCase(),
        out = [];
      Object.keys(D.wikis || {}).forEach((w) =>
        Object.keys(D.wikis[w].pages).forEach((p) => {
          const t = p.split('/').pop(),
            tx = D.wikis[w].pages[p],
            i = s ? tx.toLowerCase().indexOf(s) : -1;

          if (s && !t.toLowerCase().includes(s) && i < 0) return;

          if (out.length < 20)
            out.push({
              wiki: w,
              path: p,
              title: t,
              snippet: i >= 0 ? tx.slice(Math.max(0, i - 40), i + 80).replace(/\s+/g, ' ') : ''
            });
        })
      );
      return out;
    },
    'documents:bytes': () => ({ error: 'unavailable' }),
    'files:rebuild': () => ({ items: D.items.length, skipped: [] }),
    'files:report': () => null,
    'backup:create': () => {
      throw new Error('Backups are available in the desktop app.');
    },
    'backup:info': () => {
      throw new Error('Backups are available in the desktop app.');
    },
    'backup:restore': () => {
      throw new Error('Backups are available in the desktop app.');
    },
    'diagrams:list': () =>
      Object.keys(D.diagrams || {})
        .map((file) => ({ file, mtime: 0 }))
        .reverse(),
    'diagrams:read': (f) => (D.diagrams || {})[f] || null,
    'diagrams:write': (f, json) => {
      D.diagrams = D.diagrams || {};
      D.diagrams[f] = json;
      save();
      return { bytes: json.length };
    },
    'diagramFiles:read': (context, file) => {
      const value = (D.diagramSources || {})[JSON.stringify([context.itemId || context.wiki, context.path || '', file])];
      if (!value) throw new Error('Diagram file not found. Create it with Edit source.');
      return { ...value, path: file };
    },
    'diagramFiles:create': (context, file, source) => {
      if (!context.itemId && !context.wiki) throw new Error('Save this note before using diagram files.');
      if (!file || /(^\/|\\|:|(^|\/)\.\.(\/|$))/.test(file)) throw new Error('Use a relative path inside the workspace.');
      D.diagramSources = D.diagramSources || {};
      const key = JSON.stringify([context.itemId || context.wiki, context.path || '', file]);
      if (D.diagramSources[key]) throw new Error('The diagram file already exists.');
      D.diagramSources[key] = { source, version: 1 };
      save();
      return { ...D.diagramSources[key], path: file };
    },
    'diagramFiles:write': (context, file, source, version) => {
      const key = JSON.stringify([context.itemId || context.wiki, context.path || '', file]);
      const value = (D.diagramSources || {})[key];
      if (!value) throw new Error('Diagram file not found.');
      if (value.version !== version) throw new Error('The diagram file changed. Reopen it before saving.');
      D.diagramSources[key] = { source, version: version + 1 };
      save();
      return { ...D.diagramSources[key], path: file };
    },
    'diagramFiles:data': (context, file) => H['diagramFiles:read'](context, file).source,
    // Tables: in the app these are folders of JSON files; here each table is kept in local storage.
    'tables:open': (id, title) => {
      const TB = NH.table;
      D.tables = D.tables || {};
      let t = D.tables[id];

      if (!t) {
        const bad = TB.badName(title);

        if (bad) throw new Error(bad);

        t = D.tables[id] = { name: title, def: TB.newDef(title), data: TB.emptyData(), form: null, charts: [] };
      } else if (title && t.name !== title && !TB.badName(title)) {
        t.name = title;
        t.def.name = title;
        save();
      }

      return {
        name: t.name,
        def: t.def,
        data: t.data,
        form: t.form,
        charts: t.charts,
        problems: TB.checkManifest({ definition: 'd', data: 'd', form: t.form ? 'f' : null }, t.def, t.form, t.charts, [
          'd',
          'f'
        ])
      };
    },
    'tables:list': () =>
      Object.keys(D.tables || {}).map((k) => ({
        item: Number(k),
        name: D.tables[k].name,
        form: !!D.tables[k].form,
        charts: (D.tables[k].charts || []).map((c) => ({ file: c.file, name: c.chart && c.chart.name }))
      })),
    'tables:saveDef': (id, def) => {
      const e = NH.table.validateDef(def);

      if (e.length) throw new Error(e[0]);

      def.name = D.tables[id].name;
      D.tables[id].def = def;
      save();
    },
    'tables:saveData': (id, data) => {
      if (data.rows.length > NH.table.LIM.rows)
        throw new Error('A table can hold up to ' + NH.table.LIM.rows + ' rows.');

      D.tables[id].data = data;
      const it = find(id);

      if (it) it.updated_at = ts();

      save();
      return { rows: data.rows.length };
    },
    'tables:saveForm': (id, f) => {
      D.tables[id].form = f;
      save();
    },
    'tables:deleteForm': (id) => {
      D.tables[id].form = null;
      save();
    },
    'tables:saveChart': (id, c, old) => {
      const t = D.tables[id],
        file = NH.table.slug(c.name) + '-chart.json';

      if (!c.name || !String(c.name).trim()) throw new Error('A chart needs a name');

      if (t.charts.some((x) => x.file === file && file !== old))
        throw new Error('This table already has a chart with that name.');

      t.charts = t.charts.filter((x) => x.file !== old && x.file !== file).concat({ file, chart: c });
      save();
      return file;
    },
    'tables:deleteChart': (id, f) => {
      const t = D.tables[id];
      t.charts = t.charts.filter((x) => x.file !== f);
      save();
    },
    'whiteboards:read': (id) => (D.whiteboards || {})[id] || null,
    'whiteboards:write': (id, json) => {
      D.whiteboards = D.whiteboards || {};
      D.whiteboards[id] = json;
      const it = find(id);

      if (it) it.updated_at = ts();

      save();
      return { bytes: json.length };
    },
    'whiteboards:readState': (id) => {
      const json = (D.whiteboards || {})[id] || null;
      const text = json == null ? '\0' : String(json);
      let hash = 2166136261;
      for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
      return { json, workspace: String(D.settings.baseDir || 'mock'), version: (hash >>> 0).toString(36) };
    },
    'whiteboards:writeState': (id, json, expected) => {
      const current = NH.api.whiteboards.readState(id);
      if (!expected || expected.workspace !== current.workspace)
        throw new Error('The workspace changed. Reopen this whiteboard before saving.');
      if (expected.version !== current.version)
        throw new Error('This whiteboard changed elsewhere. Reopen it before saving.');
      D.whiteboards = D.whiteboards || {};
      D.whiteboards[id] = json;
      const it = find(id);
      if (it) it.updated_at = ts();
      save();
      return NH.api.whiteboards.readState(id);
    },
    'whiteboards:applyOperation': (id, operation, expected) => {
      const current = NH.api.whiteboards.readState(id);
      if (!expected || expected.workspace !== current.workspace)
        throw new Error('The workspace changed. Reopen this whiteboard before saving.');
      if (expected.version !== current.version)
        throw new Error('This whiteboard changed elsewhere. Reopen it before saving.');
      const result = NH.whiteboardOps.apply(current.json, operation);
      return NH.api.whiteboards.writeState(id, JSON.stringify(result.scene), current);
    },
    'whiteboards:pickImage': () => {
      throw new Error('Choose image files in the Note Hub desktop app.');
    },
    'whiteboards:readImageDocument': () => {
      throw new Error('Choose saved image documents in the Note Hub desktop app.');
    },
    'whiteboards:downloadImage': () => {
      throw new Error('Download images in the Note Hub desktop app.');
    },
    'whiteboards:refreshImage': () => {
      throw new Error('Refresh images in the Note Hub desktop app.');
    },
    'whiteboards:openImageSource': () => {
      throw new Error('Open image sources in the Note Hub desktop app.');
    },
    'libraries:list': () => {
      const state = mockLibraryState();
      return {
        catalogs: state.catalogs.map((entry) => ({ ...entry, itemCount: (entry.libraryItems || []).length })),
        version: state.version
      };
    },
    'libraries:read': () => mockLibraryState(),
    'libraries:import': () => {
      throw new Error('Import local libraries in the desktop app.');
    },
    'libraries:rename': (id, name, expected) => {
      checkLibraryVersion(expected);
      const catalog = mockLibraryState().catalogs.find((entry) => entry.id === id);
      if (!catalog) throw new Error('Local library not found.');
      catalog.name = String(name || '').trim();
      save();
      return mockLibraryState();
    },
    'libraries:setEnabled': (id, enabled, expected) => {
      checkLibraryVersion(expected);
      const catalog = mockLibraryState().catalogs.find((entry) => entry.id === id);
      if (!catalog) throw new Error('Local library not found.');
      catalog.enabled = !!enabled;
      save();
      return mockLibraryState();
    },
    'libraries:remove': (id, expected) => {
      checkLibraryVersion(expected);
      D.whiteboardLibraries = mockLibraryState().catalogs.filter((entry) => entry.id !== id);
      save();
      return mockLibraryState();
    },
    'libraries:save': (changes) => {
      checkLibraryVersion(changes && changes.expectedVersion);
      const catalogs = mockLibraryState().catalogs;
      (changes.updates || []).forEach((update) => {
        const catalog = catalogs.find((entry) => entry.id === update.id);
        if (catalog) catalog.libraryItems = update.libraryItems;
      });
      if (changes.newLibraryItems && changes.newLibraryItems.length)
        catalogs.push({
          id: 'mock-' + Date.now(),
          name: 'My library',
          enabled: true,
          libraryItems: changes.newLibraryItems
        });
      save();
      return mockLibraryState();
    },
    'libraries:export': () => {
      throw new Error('Export local libraries in the desktop app.');
    },
    'fields:list': () => fdefs(),
    'fields:create': (o) => fsave(o, null),
    'fields:update': (id, o) => fsave(o, id),
    'fields:delete': (id) => {
      D.fieldDefs = (D.fieldDefs || []).filter((d) => d.id !== id);
      D.fieldVals = (D.fieldVals || []).filter((v) => v.field_id !== id);
      save();
    },
    'fields:reorder': (ids) => {
      D.fieldDefs = ids.map((id) => D.fieldDefs.find((d) => d.id === id)).filter(Boolean);
      save();
    },
    'fields:get': (entity, id, target) =>
      fdefs()
        .filter((d) => d.targets.includes(target))
        .map((d) => {
          const v = (D.fieldVals || []).find((x) => x.field_id === d.id && x.entity === entity && x.entity_id === id);
          return { ...d, value: FD.parseValue(d, v ? v.value : null) };
        }),
    'fields:set': (fid, entity, id, value) => {
      const d = fdefs().find((x) => x.id === fid),
        v = FD.cleanValue(d, value);
      D.fieldVals = (D.fieldVals || []).filter(
        (x) => !(x.field_id === fid && x.entity === entity && x.entity_id === id)
      );

      if (v != null) D.fieldVals.push({ field_id: fid, entity, entity_id: id, value: v });

      save();
    },
    'fields:values': (entity, ids, fids) => {
      const out = {};
      (D.fieldVals || [])
        .filter((v) => v.entity === entity && ids.includes(v.entity_id) && fids.includes(v.field_id))
        .forEach((v) => {
          (out[v.entity_id] = out[v.entity_id] || {})[v.field_id] = FD.parseValue(
            fdefs().find((d) => d.id === v.field_id),
            v.value
          );
        });
      return out;
    },
    'items:blockers': (id) => openBlockers(id).map((t) => ({ id: t.id, title: t.title })),
    'checklist:list': (tid) =>
      chk(tid)
        .sort((a, b) => a.pos - b.pos || a.id - b.id)
        .map((r) => ({ ...r, done: !!r.done })),
    'checklist:add': (tid, text, o = {}) => {
      const t = String(text || '')
        .trim()
        .slice(0, 300);

      if (!t) throw new Error('Write something for the checklist item');

      D.checklist = D.checklist || [];
      const r = {
        id: nextId(),
        task_id: tid,
        text: t,
        done: o.done ? 1 : 0,
        pos: o.pos != null ? o.pos : chk(tid).reduce((m, x) => Math.max(m, x.pos), -1) + 1
      };
      D.checklist.push(r);
      save();
      return { ...r, done: !!r.done };
    },
    'checklist:update': (id, p) => {
      const r = D.checklist.find((x) => x.id === id);

      if (p.text !== undefined) {
        const t = String(p.text).trim().slice(0, 300);

        if (!t) throw new Error('Write something for the checklist item');

        r.text = t;
      }

      if (p.done !== undefined) r.done = p.done ? 1 : 0;

      save();
      return { ...r, done: !!r.done };
    },
    'checklist:delete': (id) => {
      const r = D.checklist.find((x) => x.id === id);
      D.checklist = D.checklist.filter((x) => x.id !== id);
      save();
      return r ? { ...r, done: !!r.done } : null;
    },
    'checklist:reorder': (tid, ids) => {
      ids.forEach((id, i) => {
        const r = D.checklist.find((x) => x.id === id && x.task_id === tid);

        if (r) r.pos = i;
      });
      save();
      return H['checklist:list'](tid);
    },
    'deps:get': (id) => {
      const out = { blockedBy: [], blocks: [], waitingFor: [], awaitedBy: [] };
      (D.deps || []).forEach((d) => {
        if (d.task_id === id)
          out[d.kind === 'blocked_by' ? 'blockedBy' : 'waitingFor'].push(depRow(find(d.target_id), d));

        if (d.target_id === id) out[d.kind === 'blocked_by' ? 'blocks' : 'awaitedBy'].push(depRow(find(d.task_id), d));
      });
      return out;
    },
    'deps:add': ({ taskId, targetId, kind }) => {
      const t = find(taskId),
        x = find(targetId);

      if (!t || t.type !== 'task') throw new Error('Only tasks can have dependencies');

      if (!x) throw new Error('Not found');

      if (taskId === targetId) throw new Error('A task cannot depend on itself');

      if (kind === 'blocked_by' && x.type !== 'task') throw new Error('A task can only be blocked by another task');

      if (x.type !== 'task') throw new Error('Choose a task');

      D.deps = D.deps || [];

      if (D.deps.some((d) => d.task_id === taskId && d.target_id === targetId)) throw new Error('Already added');

      if (DP.wouldLoop(D.deps, taskId, targetId))
        throw new Error('That would create a loop: "' + x.title + '" already depends on this task');

      D.deps.push({ id: nextId(), task_id: taskId, target_id: targetId, kind });
      save();
    },
    'deps:edges': (ids) =>
      (D.deps || [])
        .filter((d) => d.kind === 'blocked_by' && ids.includes(d.task_id) && ids.includes(d.target_id))
        .map((d) => ({ task: d.task_id, blocker: d.target_id })),
    'deps:remove': (depId) => {
      D.deps = (D.deps || []).filter((d) => d.id !== depId);
      save();
    },
    'deps:graph': (id, depth) => {
      const edges = D.deps || [],
        max = depth ? Number(depth) : 40,
        ids = new Set([id]),
        today = U.dayKey();
      const walk = (up) => {
        let fr = [id];

        for (let k = 0; k < max && fr.length; k++) {
          const next = [];
          edges.forEach((e) =>
            fr.forEach((f) => {
              const from = up ? e.task_id : e.target_id,
                to = up ? e.target_id : e.task_id;

              if (from === f && !ids.has(to) && ids.size < 60) {
                ids.add(to);
                next.push(to);
              }
            })
          );
          fr = next;
        }
      };
      walk(true);
      walk(false);
      const nodes = [...ids].map((n) => {
        const r = find(n),
          due = r.due_at;
        return {
          id: n,
          title: r.title,
          type: r.type,
          done: !!r.done,
          overdue: r.type === 'task' && !r.done && !!due && due.slice(0, 10) < today,
          blocked: r.type === 'task' && openBlockers(n).length > 0,
          center: n === id
        };
      });
      return {
        center: id,
        nodes,
        edges: edges
          .filter((e) => ids.has(e.task_id) && ids.has(e.target_id))
          .map((e) => ({ from: e.target_id, to: e.task_id, kind: e.kind }))
      };
    },
    'items:calendar': ({ from, to, types }) =>
      D.items
        .filter((i) => (types || []).includes(i.type))
        .map((i) => ({
          id: i.id,
          type: i.type,
          title: i.title,
          done: !!i.done,
          list_id: i.list_id,
          blocked: i.type === 'task' && openBlockers(i.id).length > 0,
          date:
            i.type === 'task'
              ? (i.due_at || '').slice(0, 10)
              : U.dayKey(new Date(i.updated_at))
        }))
        .filter((r) => r.date && r.date >= from && r.date <= to),
    'items:related': (id) => ({
      out: D.links.filter((l) => l.src === id && find(l.dst)).map((l) => ({ ...hyd(find(l.dst)), link_kind: l.kind })),
      in: D.links.filter((l) => l.dst === id && find(l.src)).map((l) => ({ ...hyd(find(l.src)), link_kind: l.kind }))
    }),
    'items:graph': (id, depth = 1) => {
      const root = find(id),
        nodes = new Map(),
        edges = [],
        seen = new Set([id]);
      const add = (i) =>
        nodes.set('i' + i.id, { id: 'i' + i.id, kind: 'item', itemId: i.id, type: i.type, label: i.title });
      add(root);
      let fr = [id];

      for (let d = 0; d < depth; d++) {
        const nx = [];
        fr.forEach((c) =>
          D.links
            .filter((l) => l.src === c || l.dst === c)
            .forEach((l) => {
              const o = l.src === c ? l.dst : l.src,
                it = find(o);

              if (!it) return;

              add(it);
              edges.push({ from: 'i' + l.src, to: 'i' + l.dst });

              if (!seen.has(o)) {
                seen.add(o);
                nx.push(o);
              }
            })
        );
        fr = nx;
      }

      if (root.type === 'link' || root.type === 'document')
        [...nodes.values()].forEach((n) => {
          if (n.kind !== 'item' || n.itemId === id) return;

          const it = find(n.itemId),
            l = it && it.list_id ? D.lists.find((x) => x.id === it.list_id) : null;

          if (l) {
            nodes.set('l' + l.id, { id: 'l' + l.id, kind: l.kind, listId: l.id, label: l.name });
            edges.push({ from: 'i' + n.itemId, to: 'l' + l.id });
          }
        });

      {
        const ix = TR.index(D.lists, D.edges);
        let lid = root.list_id,
          prev = 'i' + id,
          guard = 0;

        while (lid && guard++ < 30) {
          const l = ix.byId.get(lid);

          if (!l) break;

          nodes.set('l' + l.id, { id: 'l' + l.id, kind: l.kind, listId: l.id, label: l.name });
          edges.push({ from: prev, to: 'l' + l.id });
          prev = 'l' + l.id;
          lid = TR.realParent(ix, lid);
        }
      }
      root.personIds.forEach((pid) => {
        const p = D.people.find((x) => x.id === pid);
        nodes.set('p' + pid, { id: 'p' + pid, kind: 'person', personId: pid, label: p.name });
        edges.push({ from: 'i' + id, to: 'p' + pid });
      });
      return { center: 'i' + id, nodes: [...nodes.values()], edges };
    },
    'lists:list': () => {
      const c = nodeCtx();
      return TR.listing(c.ix, D.lists, c);
    },
    'lists:tree': (id) => {
      const c = nodeCtx();
      return c.ix.byId.has(id) ? TR.treeFor(c.ix, id, c) : null;
    },
    'lists:get': (id) => {
      const c = nodeCtx(),
        n = c.ix.byId.get(id);
      return n ? TR.detail(c.ix, n, c) : null;
    },
    'lists:create': ({ name, kind, parentId, color }) => {
      name = String(name || '').trim();

      if (!name) throw new Error('Name is required');

      if (kind === 'folder' && isGeneral(name)) throw new Error(FOLDER_GENERAL);

      const c = nodeCtx(),
        parent = parentId == null ? null : parentId;

      if (parent != null && !c.ix.byId.has(parent)) throw new Error('Destination not found');

      if (TR.nameClash(c.ix, parent, name))
        throw new Error('A list or folder named "' + name + '" already exists here');

      const n = {
        id: nextId(),
        kind: kind === 'folder' ? 'folder' : 'list',
        name,
        notes: '',
        favorite: 0,
        color: color || null,
        tags: []
      };
      D.lists.push(n);
      D.edges.push({ id: nextId(), parent_id: parent, child_id: n.id, alias: 0 });
      save();
      return H['lists:get'](n.id);
    },
    'lists:update': (id, p) => {
      const n = D.lists.find((x) => x.id === id),
        c = nodeCtx();

      if (p.name !== undefined) {
        const nm = String(p.name).trim(),
          err = TR.renameError(c.ix, id, nm);

        if (err) throw new Error(err);

        if (n.kind === 'folder' && isGeneral(nm)) throw new Error(FOLDER_GENERAL);

        n.name = nm;
      }

      if (p.notes !== undefined) n.notes = p.notes;

      if (p.favorite !== undefined) n.favorite = p.favorite ? 1 : 0;

      if (p.color !== undefined) n.color = p.color;

      if (p.tags) n.tags = p.tags.map((x) => String(x).replace(/^#/, '').toLowerCase()).filter(Boolean);

      save();
      return H['lists:get'](id);
    },
    'lists:move': ({ id, parentId }) => {
      const c = nodeCtx(),
        parent = parentId == null ? null : parentId,
        err = TR.placeError(c.ix, { parentId: parent, childId: id, alias: false });

      if (err) throw new Error(err);

      D.edges.find((e) => e.child_id === id && !e.alias).parent_id = parent;
      save();
    },
    'lists:addShortcut': ({ listId, parentId }) => {
      const err = TR.placeError(nodeCtx().ix, {
        parentId: parentId == null ? null : parentId,
        childId: listId,
        alias: true
      });

      if (err) throw new Error(err);

      D.edges.push({ id: nextId(), parent_id: parentId, child_id: listId, alias: 1 });
      save();
    },
    'lists:removeShortcut': (edgeId) => {
      D.edges = D.edges.filter((e) => !(e.id === edgeId && e.alias));
      save();
    },
    'lists:deleteInfo': (id) => {
      const c = nodeCtx();
      return TR.deleteInfo(c.ix, id, c.own);
    },
    'lists:delete': (id) => {
      const c = nodeCtx(),
        info = TR.deleteInfo(c.ix, id, c.own),
        set = new Set(info.ids);
      D.items.filter((i) => set.has(i.list_id)).forEach((i) => H['items:delete'](i.id));
      D.lists = D.lists.filter((n) => !set.has(n.id));
      D.edges = D.edges.filter((e) => !set.has(e.child_id) && !set.has(e.parent_id));
      save();
      return { deleted: info.ids.length };
    },
    'lists:graph': (id) => {
      const c = nodeCtx();
      return TR.graph(c.ix, id);
    },
    'lists:export': (id) => ({ path: D.settings.dirs.lists + '/' + D.lists.find((l) => l.id === id).name + '.md' }),
    'tags:list': () => {
      const c = {};
      D.items.forEach((i) =>
        i.tags.forEach((t) => {
          c[t] = (c[t] || 0) + 1;
        })
      );
      D.lists.forEach((l) =>
        (l.tags || []).forEach((t) => {
          c[t] = (c[t] || 0) + 1;
        })
      );
      const fv = D.favTags || [];
      return Object.keys(c)
        .sort()
        .map((name) => ({
          name,
          favorite: fv.includes(name) ? 1 : 0,
          count: c[name],
          color: (D.tagColors || {})[name] || null,
          created_at: tagStamp(name, 'created'),
          last_used_at: tagStamp(name, 'used')
        }))
        .sort((a, b) => b.favorite - a.favorite || a.name.localeCompare(b.name));
    },
    'tags:rename': (from, to) => {
      to = String(to).replace(/^#+/, '').trim().toLowerCase();

      if (!/^[\p{L}\p{N}_-]+$/u.test(to)) throw new Error('Tags are one word. Use - or _ between words.');

      const fix = (arr) => [...new Set((arr || []).map((t) => (t === from ? to : t)))];
      D.items.forEach((i) => {
        i.tags = fix(i.tags);
      });
      D.lists.forEach((l) => {
        l.tags = fix(l.tags);
      });
      D.favTags = fix(D.favTags);

      if (D.tagColors && D.tagColors[from]) {
        D.tagColors[to] = D.tagColors[to] || D.tagColors[from];
        delete D.tagColors[from];
      }

      save();
      return { merged: false };
    },
    'tags:delete': (name) => {
      D.items.forEach((i) => {
        i.tags = (i.tags || []).filter((t) => t !== name);
      });
      D.lists.forEach((l) => {
        l.tags = (l.tags || []).filter((t) => t !== name);
      });
      D.favTags = (D.favTags || []).filter((t) => t !== name);

      if (D.tagColors) delete D.tagColors[name];

      save();
    },
    'tags:update': (name, p) => {
      if (p.favorite !== undefined) {
        D.favTags = (D.favTags || []).filter((x) => x !== name);

        if (p.favorite) D.favTags.push(name);
      }

      if (p.color !== undefined) {
        D.tagColors = D.tagColors || {};

        if (p.color) D.tagColors[name] = p.color;
        else delete D.tagColors[name];
      }

      save();
      return { name };
    },
    'people:list': () =>
      D.people
        .map((p) => ({ ...p, count: D.items.filter((i) => i.personIds.includes(p.id)).length }))
        .sort((a, b) => !!b.favorite - !!a.favorite || a.name.localeCompare(b.name)),
    'people:create': ({ name, email }) => {
      const ex = D.people.find((p) => p.name.toLowerCase() === name.trim().toLowerCase());

      if (ex) return ex;

      const p = { id: nextId(), name: name.trim(), email: email || '' };
      D.people.push(p);
      save();
      return p;
    },
    'people:update': (id, p) => {
      const x = D.people.find((q) => q.id === id);
      const patch = { ...p };

      if (patch.name !== undefined) {
        patch.name = String(patch.name || '').trim();

        if (!patch.name) throw new Error('Name is required');

        if (D.people.some((q) => q.id !== id && q.name.toLowerCase() === patch.name.toLowerCase()))
          throw new Error('A person with this name already exists');
      }

      Object.assign(x, patch);
      save();
      return x;
    },
    'people:delete': (id) => {
      D.people = D.people.filter((p) => p.id !== id);
      D.items.forEach((item) => {
        item.personIds = (item.personIds || []).filter((personId) => personId !== id);
      });
      D.fieldVals = (D.fieldVals || []).filter((value) => !(value.entity === 'person' && value.entity_id === id));
      save();
    },
    'links:add': (a, b, kind) => {
      if (a === b) return;

      kind = ['manual', 'related', 'previous'].includes(kind) ? kind : 'manual';

      if (kind !== 'manual')
        D.links = D.links.filter(
          (l) => !(l.src === b && l.dst === a && ['manual', 'related', 'previous'].includes(l.kind))
        );

      const ex = D.links.find((l) => l.src === a && l.dst === b);

      if (ex) ex.kind = kind;
      else D.links.push({ src: a, dst: b, kind });

      save();
    },
    'links:remove': (a, b) => {
      D.links = D.links.filter((l) => !((l.src === a && l.dst === b) || (l.src === b && l.dst === a)));
      save();
    },
    'documents:pick': () => ['C:/Docs/quote_v2.xlsx', 'C:/Docs/site_photo.png'],
    'documents:add': ({ paths, mode, listId, tags, title }) =>
      paths.map((p) => {
        if ((mode || D.settings.defaultStorageMode) === 'vault' && !D.vault.unlocked)
          throw new Error('Vault is locked');

        const name = p.split(/[\\/]/).pop(),
          it = H['items:create']({ type: 'document', title: title || name, tags });
        find(it.id).document = {
          storage_mode: mode || 'copy',
          path: mode === 'link' ? p : 'docs/2026/06/' + name,
          original_path: p,
          file_name: name,
          mime: 'application/octet-stream',
          size: 88000,
          sha256: Math.random().toString(16).slice(2).padEnd(32, '0'),
          version: 1,
          status: 'ok',
          added_at: ts()
        };
        save();
        return hyd(find(it.id));
      }),
    // Opening a file, showing its folder and locating it need the desktop app.
    'documents:open': () => ({
      ok: false,
      error: 'Opening files needs the desktop app. The browser preview has no access to your disk.'
    }),
    'documents:reveal': () => {
      NH.ui.toast('Showing a folder needs the desktop app. The browser preview has no access to your disk.', true);
      return { ok: false };
    },
    'documents:locate': () => {
      NH.ui.toast('Locating a file needs the desktop app. The browser preview has no access to your disk.', true);
      return null;
    },
    'documents:preview': (id) => (D.blobs && D.blobs[id] ? { kind: 'image', src: D.blobs[id] } : { kind: 'none' }),
    'documents:inspect': (o) => inspectDoc(o),
    'documents:addBytes': ({ bytes, name, title, mode, tags }) => {
      const b = new Uint8Array(bytes),
        it = H['items:create']({ type: 'document', title: title || name, tags }),
        x = find(it.id);
      x.document = {
        storage_mode: mode === 'vault' ? 'vault' : 'copy',
        path: 'docs/2026/06/' + name,
        original_path: null,
        file_name: name,
        mime: mimeByName(name),
        size: b.length,
        sha256: hashBytes(b),
        version: 1,
        status: 'ok',
        added_at: ts()
      };

      if (x.document.mime.startsWith('image/')) {
        D.blobs = D.blobs || {};
        D.blobs[it.id] = dataUrl(b, x.document.mime);
      }

      save();
      return hyd(x);
    },
    'documents:replace': ({ id, bytes, path: p, name }) => {
      const x = find(id),
        d = x.document;

      if (d.storage_mode === 'link') throw new Error('Linked files cannot be replaced.');

      const b = bytes ? new Uint8Array(bytes) : null;
      d.version++;
      d.sha256 = b ? hashBytes(b) : 'path:' + p;

      if (b) d.size = b.length;

      if (name) {
        d.file_name = name;
        d.mime = mimeByName(name);
      }

      if (b && d.mime.startsWith('image/')) {
        D.blobs = D.blobs || {};
        D.blobs[id] = dataUrl(b, d.mime);
      }

      x.updated_at = ts();
      save();
      return hyd(x);
    },
    'documents:checkMissing': () => ({ missing: 0 }),
    'search:query': (q, f = {}) => {
      const toks = (q || '').toLowerCase().match(/[\p{L}\p{N}_]+/gu) || [];

      if (!toks.length) return [];

      return D.items
        .filter((i) => (!f.type || i.type === f.type) && (!f.listId || i.list_id === f.listId))
        .map((i) => {
          const text = [i.body, i.url, i.tags.join(' '), i.document ? i.document.file_name : ''].join(' ');
          const hay = (i.title + ' ' + text).toLowerCase();
          return toks.every((k) => hay.includes(k))
            ? {
                id: i.id,
                type: i.type,
                title: i.title,
                list_id: i.list_id,
                due_at: i.due_at,
                done: !!i.done,
                repeats: !!i.recur,
                updated_at: i.updated_at,
                snippet: snippet(text, toks)
              }
            : null;
        })
        .filter(Boolean)
        .slice(0, 100);
    },
    // Browser preview: the same syntax as the app (shared/searchQuery.js), matched by plain text rather than an index.
    'search:full': (q, o = {}) => {
      const SQ = NH.searchQuery,
        p = SQ.parse(q),
        type = p.type || o.type || '',
        since = o.since || '';
      const has = (hay, c) => (c.phrase ? hay.includes(c.words.join(' ')) : c.words.every((w) => hay.includes(w)));
      const textOk = (hay) =>
        p.clauses.every((g) => g.some((c) => has(hay, c))) && !p.exclude.some((c) => has(hay, c));

      if (!p.clauses.length && !SQ.hasFilters(p)) return { results: [], total: 0, suggestion: '' };

      const people = p.people.map((n) => (D.people.find((x) => x.name.toLowerCase().startsWith(n.toLowerCase())) || {}).id);
      const lists = p.list ? D.lists.filter((l) => l.name.toLowerCase().startsWith(p.list.toLowerCase())).map((l) => l.id) : null;
      const out = D.items
        .filter((i) => {
          const hay = [i.title, i.body, i.url].join(' ').toLowerCase();
          return (
            (!type || i.type === type) &&
            (!o.listId || i.list_id === o.listId) &&
            (!lists || lists.includes(i.list_id)) &&
            p.tags.every((t) => i.tags.includes(t)) &&
            people.every((id) => id && i.personIds.includes(id)) &&
            (!since || String(i.updated_at) >= since) &&
            textOk(hay)
          );
        })
        .map((i) => ({
          kind: 'item',
          id: i.id,
          type: i.type,
          title: i.title,
          list_id: i.list_id,
          due_at: i.due_at,
          done: !!i.done,
          updated_at: i.updated_at,
          score: p.clauses.length && textOk(i.title.toLowerCase()) ? -2 : -1,
          snippet: ''
        }));

      if (NH.store.state.settings.wikiEnabled && (!type || type === 'wiki') && !o.listId && !p.tags.length && !p.people.length)
        Object.keys(D.wikis || {}).forEach((w) =>
          Object.keys(D.wikis[w].pages).forEach((pg) => {
            if (p.list && w.toLowerCase() !== p.list.toLowerCase()) return;

            const hay = (pg.split('/').pop() + ' ' + D.wikis[w].pages[pg]).toLowerCase();

            if (p.clauses.length && textOk(hay))
              out.push({ kind: 'wiki', wiki: w, path: pg, title: pg.split('/').pop(), snippet: '', score: -1, updated_at: '' });
          })
        );

      if (o.sort === 'recent') out.sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
      else out.sort((a, b) => a.score - b.score);

      return { results: out.slice(0, 200), total: out.length, suggestion: '' };
    },
    // Browser preview only: workspaces are listed and renamed, but the data is not separated.
    'workspaces:list': () => {
      D.workspaces = D.workspaces || [{ id: 'default', name: 'Default' }];
      D.wsCurrent = D.wsCurrent || 'default';
      return {
        current: D.workspaces.find((w) => w.id === D.wsCurrent),
        workspaces: D.workspaces.slice(),
        named: D.wsNamed !== false
      };
    },
    'workspaces:create': (o) => {
      const bad = NH.workspaceLib.invalidName(o && o.name);

      if (bad) throw new Error(bad);

      H['workspaces:list']();

      if (D.workspaces.some((w) => w.name.toLowerCase() === o.name.trim().toLowerCase()))
        throw new Error('A workspace named "' + o.name.trim() + '" already exists');

      const id = NH.workspaceLib.slug(
        o.name,
        D.workspaces.map((w) => w.id)
      );
      D.workspaces.push({ id, name: o.name.trim() });
      save();
      return { id, name: o.name.trim() };
    },
    'workspaces:rename': (id, name) => {
      const bad = NH.workspaceLib.invalidName(name);

      if (bad) throw new Error(bad);

      H['workspaces:list']();

      if (D.workspaces.some((w) => w.id !== id && w.name.toLowerCase() === name.trim().toLowerCase()))
        throw new Error('A workspace named "' + name.trim() + '" already exists');

      D.workspaces.find((w) => w.id === id).name = name.trim();

      if (id === D.wsCurrent) D.wsNamed = true;

      save();
      return H['workspaces:list']();
    },
    'workspaces:switch': (id) => {
      H['workspaces:list']();
      D.wsCurrent = id;
      save();
      NH.ui.toast('Preview only: in the desktop app each workspace has its own data.');
    },
    'workspaces:delete': (id) => {
      H['workspaces:list']();

      if (id === D.wsCurrent) throw new Error('Switch to another workspace before deleting this one');

      D.workspaces = D.workspaces.filter((w) => w.id !== id);
      save();
      return { workspaces: D.workspaces.slice() };
    },
    'templates:list': () => [],
    'templates:listNotes': () => [
      { id: 'meeting.json', name: 'Meeting notes', body: '## Agenda\n\n- \n\n## Notes\n\n\n## Action items\n\n- [ ] ' },
      { id: 'daily-note.json', name: 'Daily note', body: '## Priorities\n\n- [ ] \n\n## Notes\n\n\n## Follow-up\n\n- [ ] ' },
      { id: 'project-update.json', name: 'Project update', body: '## Progress\n\n\n## Decisions\n\n\n## Risks\n\n\n## Next steps\n\n- [ ] ' }
    ],
    'items:createTasks': (id, selected) => {
      const source = find(id);

      if (!source || !['note', 'task'].includes(source.type)) throw new Error('Choose a note or task');

      const found = new Set(NH.markdown.extractUncheckedItems(source.body));

      if (!Array.isArray(selected) || !selected.length || selected.some((title) => !found.has(title)))
        throw new Error('Choose unchecked items from the current content');

      const linked = H['items:related'](id),
        have = new Set([...linked.out, ...linked.in].filter((item) => item.type === 'task').map((item) => item.title)),
        made = [];

      for (const title of new Set(selected)) {
        if (have.has(title)) continue;

        const task = H['items:create']({ type: 'task', title, listId: source.list_id });
        H['links:add'](id, task.id, 'related');
        made.push(task);
      }
      return made;
    },
    'templates:create': () => {
      throw new Error('Templates need the desktop app.');
    },
    'templates:export': () => {
      NH.ui.toast('Saving a template needs the desktop app.', true);
      return null;
    },
    'templates:install': (k) => {
      NH.ui.toast('Installing a template needs the desktop app.', true);
      return null;
    },
    'resources:openPath': () => ({
      ok: false,
      error: 'Opening files needs the desktop app. The browser preview has no access to your disk.'
    }),
    'resources:folders': () => {
      const mp = new Map(),
        add = (p, n) => {
          const parts = p.split('/');

          for (let i = 1; i <= parts.length; i++) {
            const q = parts.slice(0, i).join('/');

            if (!mp.has(q)) mp.set(q, 0);
          }

          mp.set(p, mp.get(p) + n);
        };
      (D.settings.documentFolders || []).forEach((p) => add(p, 0));
      D.items.filter((i) => (i.type === 'link' || i.type === 'document') && i.folder).forEach((i) => add(i.folder, 1));
      return [...mp].map(([path, count]) => ({ path, count })).sort((a, b) => a.path.localeCompare(b.path));
    },
    'resources:createFolder': (p) => {
      p = String(p || '')
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean)
        .join('/');

      if (!p) throw new Error('Give the folder a name');

      D.settings.documentFolders = [...new Set([...(D.settings.documentFolders || []), p])];
      save();
      return H['resources:folders']();
    },
    'resources:renameFolder': (from, to) => {
      to = String(to || '')
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean)
        .join('/');

      if (!to) throw new Error('Give the folder a name');

      if (to.startsWith(from + '/')) throw new Error('A folder cannot be moved into itself');

      const mv = (x) => (x === from || x.startsWith(from + '/') ? to + x.slice(from.length) : x);
      D.items.forEach((i) => {
        if (i.folder) i.folder = mv(i.folder);
      });
      D.settings.documentFolders = [...new Set([...(D.settings.documentFolders || []).map(mv), to])];
      save();
      return H['resources:folders']();
    },
    'resources:deleteFolder': (p) => {
      const parent = p.split('/').slice(0, -1).join('/');
      let n = 0;
      D.items.forEach((i) => {
        if (i.folder === p || String(i.folder || '').startsWith(p + '/')) {
          i.folder = (parent + i.folder.slice(p.length)).replace(/^\//, '') || null;
          n++;
        }
      });
      D.settings.documentFolders = (D.settings.documentFolders || []).filter((x) => x !== p && !x.startsWith(p + '/'));
      save();
      return { moved: n, folders: H['resources:folders']() };
    },
    'resources:counts': () => {
      const c = { all: 0 };
      D.items.forEach((i) => {
        const k = U.resourceKind(i);

        if (k) {
          c.all++;
          c[k] = (c[k] || 0) + 1;
        }
      });
      return c;
    },
    // Preview only: the real app reads the page. Here a title is made up from the URL.
    // The preview has no network; it returns a made-up card so the hover card can be seen.
    'resources:linkPreview': (url) => {
      if (!D.settings.linkPreviews) return { error: 'Link previews are off. Turn them on in Settings > Editor.' };
      try {
        const u = new URL(url),
          host = u.hostname.replace(/^www\./, '');
        return { url, host, title: 'Page at ' + host, description: 'A sample description of the page. The desktop app reads the real one.', site: '', image: '' };
      } catch (e) {
        return { error: 'Only public web addresses can be read.' };
      }
    },
    'resources:fetchTitle': (url) => {
      try {
        const u = new URL(url),
          seg = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || ''),
          host = u.hostname.replace(/^www\./, ''),
          base = seg ? seg.replace(/\.[a-z0-9]+$/i, '').replace(/[-_+]/g, ' ') : host;
        return { title: base.charAt(0).toUpperCase() + base.slice(1) + ' | ' + host };
      } catch (e) {
        return { title: null, error: 'Invalid URL' };
      }
    },
    'resources:refreshTitle': (id) => {
      const it = find(id),
        prev = it.source_title || it.title;

      if (id === 3 && !D.demoRefreshed) {
        D.demoRefreshed = true;
        save();
        return { status: 'changed', title: 'Fibre build specification (rev. 3)', previous: prev };
      }

      it.title_checked_at = ts();
      save();
      return { status: 'same', title: prev };
    },
    'dashboard:summary': () => ({
      reminders: (sweepRecurring(), list({ type: 'task', done: false, due: 'soon', order: 'due' })),
      repeating: repeatingList(),
      due: [
        ...list({ type: 'task', done: false, due: 'overdue', order: 'due' }),
        ...list({ type: 'task', done: false, due: 'today', order: 'due' })
      ],
      recent: list({ limit: 8 }),
      waiting: list({ type: 'task', done: false, hasPeople: true, order: 'due', limit: 8 }),
      lists: H['lists:list']()
        .filter((l) => l.parent_id == null)
        .slice(0, 8),
      counts: D.items.reduce((c, i) => {
        c[i.type] = (c[i.type] || 0) + 1;
        return c;
      }, {})
    }),
    // Language packs: files in the desktop app; kept in local storage in the browser preview.
    'languages:list': () =>
      Object.values(mockPacks())
        .map((p) => ({ code: p.code, name: p.name, version: p.version, count: Object.keys(p.strings).length }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    'languages:get': (code) => mockPacks()[code] || null,
    'languages:install': (json) => {
      const p = NH.i18nCore.clean(json);

      if (!p) throw new Error(NH.tr('This is not a language pack. It needs a code, a name and a strings list.'));

      if (p.code === 'en') throw new Error(NH.tr('English is built in.'));

      const all = mockPacks();
      all[p.code] = p;
      localStorage.setItem('nh-mock-lang-packs', JSON.stringify(all));
      return { code: p.code, name: p.name, version: p.version, count: Object.keys(p.strings).length };
    },
    'languages:remove': (code) => {
      const all = mockPacks();
      delete all[code];
      localStorage.setItem('nh-mock-lang-packs', JSON.stringify(all));
      return [];
    },
    'settings:get': () => ({ ...D.settings }),
    'settings:set': (p) => {
      Object.assign(D.settings, p);
      save();
      return { ...D.settings };
    },
    'settings:chooseFolder': () => '~/Documents/NoteHub',
    'settings:setBaseDir': ({ dir }) => {
      D.settings.baseDir = dir;
      D.settings.baseConfirmed = true;
      save();
    },
    'settings:openFolder': () => '',
    'vault:status': () => ({ initialized: D.vault.initialized, unlocked: D.vault.unlocked }),
    'vault:init': (pw) => {
      if (!pw || pw.length < 8) throw new Error('Use at least 8 characters');

      D.vault = { initialized: true, unlocked: true, pw };
      save();
      return H['vault:status']();
    },
    'vault:unlock': (pw) => {
      if (pw !== D.vault.pw) throw new Error('Wrong password');

      D.vault.unlocked = true;
      save();
      return H['vault:status']();
    },
    'vault:lock': () => {
      D.vault.unlocked = false;
      save();
      return H['vault:status']();
    },
    'settings:confirmBase': () => {
      D.settings.baseConfirmed = true;
      save();
    },
    // The assistant needs the desktop app (system key storage, network access from the main process). The preview only shows a notice.
    'ai:status': () => ({ unavailable: true }),
    'ai:attach': () => { throw new Error('Image attachments work in the desktop app.'); },
    'ai:attachment': () => { throw new Error('Image attachments work in the desktop app.'); },
    'ai:removeAttachment': () => { throw new Error('Image attachments work in the desktop app.'); },
    'ai:refine': () => { throw new Error('AI refinement works in the desktop app.'); },
    'ai:refineStop': () => {},
    'ai:configure': () => {
      throw new Error('The assistant works in the desktop app.');
    },
    'ai:history': () => ({ messages: [], running: false, usage: 0 }),
    'ai:undoList': () => [],
    'app:info': () => ({
      version: '0.1.0 (browser preview)',
      platform: 'browser',
      baseDir: D.settings.baseDir,
      rootDir: D.settings.baseDir,
      dbFile: D.settings.baseDir + '/notehub.db',
      firstRun: !D.settings.baseConfirmed,
      workspace: H['workspaces:list']().current,
      workspaceNamed: D.wsNamed !== false
    })
  };
  // Tasks with a start date are returned for every day range they cross, with their start (same rules as the app).
  {
    const _cal = H['items:calendar'];
    H['items:calendar'] = (o) => {
      const base = _cal(o),
        ids = new Set(base.map((r) => r.id));

      if ((o.types || []).includes('task'))
        D.items
          .filter(
            (i) =>
              i.type === 'task' &&
              i.start_at &&
              i.due_at &&
              !i.recur &&
              !ids.has(i.id) &&
              i.start_at.slice(0, 10) <= o.to &&
              i.due_at.slice(0, 10) >= o.from
          )
          .forEach((i) =>
            base.push({
              id: i.id,
              type: 'task',
              title: i.title,
              done: !!i.done,
              list_id: i.list_id,
              blocked: false,
              date: i.due_at.slice(0, 10)
            })
          );

      if ((o.types || []).includes('milestone'))
        D.items
          .filter((i) => i.type === 'task' && i.milestones)
          .forEach((i) =>
            NH.milestones.inRange(i.milestones, o.from, o.to).forEach((m, n) =>
              base.push({ id: i.id, type: 'milestone', key: i.id + '-' + m.date + '-' + n, title: m.label, task: i.title, done: !!i.done, list_id: i.list_id, blocked: false, date: m.date })
            )
          );

      base.forEach((r) => {
        if (r.type === 'task') {
          const i = find(r.id);
          r.start = i && i.start_at && !i.recur ? i.start_at.slice(0, 10) : null;
        }
      });
      return base;
    };
  }
  // Wiki page tags, people and linked items: same rules as the app (shared/wikiMeta.js), kept beside each wiki's pages.
  {
    const WM = NH.wikiMeta;
    const wikisAll = () => Object.keys(D.wikis || {});
    const metaOf = (w) => (D.wikis[w].meta = WM.file(D.wikis[w].meta));
    const everyMeta = (fn) => wikisAll().forEach((w) => (D.wikis[w].meta = fn(metaOf(w))));
    H['wiki:pageMeta'] = (w, p) => WM.get(metaOf(w), p);
    H['wiki:setPageMeta'] = (w, p, patch) => {
      if (!(p in D.wikis[w].pages)) throw new Error('That page no longer exists');

      D.wikis[w].meta = WM.set(metaOf(w), p, patch);
      save();
      return WM.get(D.wikis[w].meta, p);
    };
    H['wiki:pagesWith'] = (key, value) =>
      wikisAll().flatMap((w) => WM.pagesWith(metaOf(w), key, value).map((p) => ({ wiki: w, path: p })));
    const wrap = (name, after, before) => {
      const f = H[name];
      H[name] = (...a) => {
        if (before) before(...a);

        const r = f(...a);

        if (after) after(r, ...a);

        save();
        return r;
      };
    };
    wrap('wiki:renamePage', (to, w, p) => (D.wikis[w].meta = WM.move(metaOf(w), p, to)));
    wrap('wiki:deletePage', (r, w, p) => (D.wikis[w].meta = WM.drop(metaOf(w), p)));
    wrap('tags:rename', null, (from, to) => everyMeta((m) => WM.renameTag(m, from, to)));
    wrap('tags:delete', null, (name) => everyMeta((m) => WM.dropTag(m, name)));
    wrap('people:delete', null, (id) => everyMeta((m) => WM.dropPerson(m, id)));
    wrap('items:delete', null, (id) => everyMeta((m) => WM.dropLink(m, id)));
    const tagList = H['tags:list'];
    H['tags:list'] = () => {
      const extra = {};
      wikisAll().forEach((w) => WM.tagCounts(metaOf(w), extra));
      const rows = tagList(),
        known = new Set(rows.map((t) => t.name));
      rows.forEach((t) => (t.count += extra[t.name] || 0));
      Object.keys(extra)
        .filter((n) => !known.has(n))
        .forEach((name) =>
          rows.push({ name, favorite: (D.favTags || []).includes(name) ? 1 : 0, count: extra[name], color: (D.tagColors || {})[name] || null })
        );
      return rows.sort((a, b) => b.favorite - a.favorite || a.name.localeCompare(b.name));
    };
  }
  const _sq = H['search:query'];
  H['search:query'] = (q, f = {}) =>
    (f.type || f.listId || f.tag || f.personId ? [] : TR.searchNodes(TR.index(D.lists, D.edges), D.lists, q)).concat(
      _sq(q, f)
    );
  NH.mock = {
    invoke: (ch, ...a) =>
      new Promise((res, rej) => {
        setTimeout(() => {
          try {
            res(JSON.parse(JSON.stringify(H[ch](...a) ?? null)));
          } catch (e) {
            rej(e);
          }
        }, 5);
      })
  };
})();
