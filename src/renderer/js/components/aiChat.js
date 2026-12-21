// The assistant's chat panel: a button in the top bar (after Capture) and a panel docked on the right, under the top bar.
// The conversation itself runs in the main process (services/ai); this file draws it and relays what the user does:
//   send a message, stop, approve or decline a change, undo, clear.
// The panel works on whatever page is open: it sends the page (and any text selected on it) as context, and shows that
// as chips above the message box so it can be left out.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    ui = NH.ui,
    api = NH.api;
  const OPEN_KEY = 'nh-ai-open';
  const IMAGE_LIMIT = 10, IMAGE_BYTES = 10 * 1024 * 1024, TOTAL_IMAGE_BYTES = 25 * 1024 * 1024;
  const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
  Object.assign(NH.i18n.EN, {
    'ai.attachImages': 'Attach images', 'ai.removeImage': 'Remove image',
    'ai.imageHint': 'Paste or attach up to 10 PNG, JPEG or WebP images. The active model must support images.'
  });
  const PAGE_NAMES = {
    dashboard: NH.tr('Dashboard'),
    all: NH.tr('Everything'),
    board: NH.tr('Board view'),
    calendar: NH.tr('Calendar'),
    gantt: NH.tr('Gantt'),
    review: NH.tr('Weekly review'),
    search: NH.tr('Search'),
    settings: NH.tr('Settings'),
    resource: NH.tr('Documents'),
    type: 'Types',
    person: NH.tr('People'),
    tag: 'Tags'
  };
  const PROMPTS = [
    NH.tr('Give me an overview of this workspace.'),
    NH.tr('What is overdue or due this week?'),
    NH.tr('Summarize the page I have open.'),
    NH.tr('Create a table to track ')
  ];
  const STATUS_TEXT = {
    running: NH.tr('Working'),
    waiting: NH.tr('Needs your approval'),
    done: NH.tr('Done'),
    denied: NH.tr('Declined'),
    error: NH.tr('Failed')
  };

  NH.aiChat = {
    // host: the element that holds the page and the panel (it gets the class "ai-open" while the panel is shown).
    create(host) {
      const state = {
        status: null,
        messages: [],
        usage: 0,
        busy: false,
        live: null, // actions of the message being worked on
        external: [], // actions from an assistant connected through MCP
        undone: new Set(),
        selection: '',
        pageLabel: '',
        useTitle: true,
        useSelection: true
      };
      let attachments = [], upload = Promise.resolve(), uploading = false, generation = 0, refreshSequence = 0;
      const attachmentPreviews = new Map();
      const list = h('div', { class: 'ai-msgs', role: 'log', 'aria-live': 'polite' });
      const chips = h('div', { class: 'ai-chips' });
      const input = h('textarea', {
        class: 'ai-input',
        rows: 2,
        placeholder: NH.tr('Ask about this page, or tell me what to set up'),
        'aria-label': NH.tr('Message to the assistant')
      });
      const sendSlot = h('span', { class: 'ai-send-slot' });
      const attachmentList = h('div', { class: 'ai-attachments', 'aria-label': NH.tr('Attached images') });
      const picker = h('input', { type: 'file', multiple: true, accept: IMAGE_TYPES.join(','), class: 'ai-file-picker',
        'aria-label': NH.t('ai.attachImages', 'Attach images') });
      const attachButton = ui.btn(NH.t('ai.attachImages', 'Attach images'), () => picker.click(), { sm: true });
      const imageHint = h('div', { class: 'ai-image-hint m sm' }, NH.t('ai.imageHint'));
      const safePreview = (value) => typeof value === 'string' && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
      function thumbnail(image) {
        return h('img', { class: 'ai-image-thumb', src: image.src, alt: image.name || NH.tr('Attached image') });
      }
      function drawAttachments() {
        clear(attachmentList);
        attachments.forEach((image) => {
          const remove = ui.btn(NH.t('ai.removeImage', 'Remove image'), async () => {
            try {
              await api.ai.removeAttachment(image.id);
              attachments = attachments.filter((entry) => entry.id !== image.id);
              drawAttachments();
            } catch (error) { ui.fail(error); }
          }, { sm: true });
          remove.disabled = state.busy || uploading;
          attachmentList.append(h('div', { class: 'ai-attachment' }, thumbnail(image),
            h('span', { class: 'm sm' }, image.name), remove));
        });
        attachButton.disabled = state.busy || uploading || attachments.length >= IMAGE_LIMIT;
      }
      async function addImages(files) {
        if (state.busy) throw new Error(NH.tr('Wait for the current reply before attaching images.'));
        const selected = Array.from(files);
        if (!selected.length) return;
        if (selected.some((file) => !IMAGE_TYPES.includes(file.type)))
          throw new Error(NH.tr('Attach PNG, JPEG or WebP images only.'));
        if (attachments.length + selected.length > IMAGE_LIMIT) throw new Error(NH.tr('Attach at most 10 images per prompt.'));
        if (selected.some((file) => file.size > IMAGE_BYTES)) throw new Error(NH.tr('Each image must be 10 MB or smaller.'));
        if (attachments.reduce((sum, image) => sum + image.size, 0) + selected.reduce((sum, file) => sum + file.size, 0) > TOTAL_IMAGE_BYTES)
          throw new Error(NH.tr('Attached images must total 25 MB or less.'));
        const current = generation, accepted = [];
        uploading = true;
        drawAttachments();
        drawComposer();
        try {
          for (const file of selected) {
            if (current !== generation) throw new Error(NH.tr('The workspace changed. Attach images again in the selected workspace.'));
            const result = await api.ai.attach({ name: file.name, mime: file.type, bytes: new Uint8Array(await file.arrayBuffer()) });
            if (current !== generation) throw new Error(NH.tr('The workspace changed. Attach images again in the selected workspace.'));
            if (!safePreview(result.src)) throw new Error(NH.tr('The attachment preview is invalid.'));
            accepted.push(result);
          }
          attachments.push(...accepted);
        } catch (error) {
          if (current === generation) {
            for (const image of accepted) {
              try { await api.ai.removeAttachment(image.id); }
              catch (cleanupError) { ui.fail(cleanupError); }
            }
          }
          throw error;
        } finally {
          uploading = false;
          drawAttachments();
          drawComposer();
        }
      }
      function queueImages(files) {
        const selected = Array.from(files);
        upload = upload.then(() => addImages(selected)).catch((error) => ui.fail(error));
      }
      picker.addEventListener('change', () => {
        queueImages(picker.files);
        picker.value = '';
      });
      input.addEventListener('paste', (event) => {
        const files = Array.from(event.clipboardData?.files || []);
        if (!files.length) return;
        event.preventDefault();
        queueImages(files);
        const pastedText = event.clipboardData.getData('text/plain');
        if (pastedText) input.setRangeText(pastedText, input.selectionStart, input.selectionEnd, 'end');
      });
      const meta = h('div', { class: 'ai-meta m sm' });
      const subtitle = h('div', { class: 'ai-sub m sm' });
      const body = h('div', { class: 'ai-body' });
      const panel = h(
        'aside',
        { class: 'ai-panel', 'aria-label': NH.tr('AI assistant') },
        h(
          'div',
          { class: 'ai-head' },
          h('div', { class: 'ai-title' }, h('b', null, NH.tr('Assistant')), subtitle),
          h(
            'span',
            { class: 'row' },
            ui.act('aiActivity', () => showActivity()),
            ui.act('aiClear', () => clearChat()),
            ui.act('close', () => setOpen(false))
          )
        ),
        body
      );
      const splitter = ui.splitter({
        target: () => panel,
        cssVar: '--ai-w',
        min: 320,
        max: 760,
        def: 400,
        invert: true,
        cls: 'ai-split'
      });
      const button = ui.act('ai', () => setOpen(!host.classList.contains('ai-open')));
      button.classList.add('ai-toggle');
      const active = () => !!(state.status && state.status.active && !state.status.unavailable);

      // ---- context: the open page and the selected text
      async function labelPage() {
        const r = NH.router.parse();

        try {
          if (r.sel) {
            const it = await api.items.get(r.sel);

            if (it) return it.title;
          }

          if (r.name === 'list' && r.arg) {
            const l = NH.store.state.lists.find((x) => String(x.id) === String(r.arg));

            if (l) return l.name;
          }
        } catch (e) {
          /* fall through */
        }

        if (r.name === 'wiki' && r.arg) return NH.tr('Wiki {arg}', { arg: r.arg });

        return PAGE_NAMES[r.name || NH.store.state.settings.startView || 'dashboard'] || NH.tr('This page');
      }
      const drawChips = () => {
        clear(chips);
        const mode = (state.status && state.status.context) || 'page';

        if (mode === 'none') return;

        const chip = (text, on, toggle) =>
          h(
            'button',
            {
              type: 'button',
              class: 'ai-chip' + (on ? ' on' : ''),
              'aria-pressed': String(on),
              title: on ? NH.tr('Sent with your next message. Click to leave it out.') : NH.tr('Left out. Click to send it.'),
              onclick: toggle
            },
            text
          );
        chips.append(
          chip(NH.tr('Page: {value}', { value: (state.pageLabel || '...') }), state.useTitle, () => {
            state.useTitle = !state.useTitle;
            drawChips();
          })
        );

        if (mode === 'page' && state.selection)
          chips.append(
            chip(NH.tr('Selection: {n} characters', { n: state.selection.length }), state.useSelection, () => {
              state.useSelection = !state.useSelection;
              drawChips();
            })
          );
      };
      const refreshContext = async () => {
        state.selection = '';
        state.pageLabel = await labelPage();
        drawChips();
      };
      document.addEventListener('selectionchange', () => {
        const s = window.getSelection(),
          text = s ? String(s.toString()).trim() : '';

        if (!text) return;

        const n = s.anchorNode,
          content = document.querySelector('.content');

        if (content && n && content.contains(n.nodeType === 1 ? n : n.parentNode)) {
          state.selection = text.slice(0, 4000);
          drawChips();
        }
      });
      window.addEventListener('hashchange', () => {
        if (host.classList.contains('ai-open')) refreshContext();
      });
      function messageImages(message) {
        const box = h('div', { class: 'ai-message-images' }), current = generation;
        for (const image of message.images || []) {
          const slot = h('div', { class: 'ai-message-image' }, h('span', { class: 'm sm' }, image.name || NH.tr('Attached image')));
          box.append(slot);
          if (safePreview(image.src)) slot.prepend(thumbnail(image));
          else if (attachmentPreviews.has(image.id)) slot.prepend(thumbnail(attachmentPreviews.get(image.id)));
          else api.ai.attachment(image.id).then((preview) => {
            if (current !== generation || !slot.isConnected) return;
            if (!safePreview(preview.src)) throw new Error(NH.tr('The attachment preview is invalid.'));
            attachmentPreviews.set(image.id, preview);
            slot.prepend(thumbnail(preview));
          }).catch((error) => {
            if (current === generation && slot.isConnected)
              slot.append(h('div', { class: 'ai-error' }, error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')));
          });
        }
        return box;
      }

      // ---- drawing
      const actionRow = (a) => {
        const row = h(
          'div',
          { class: 'ai-act ' + a.status },
          h('span', { class: 'ai-dot', 'aria-hidden': 'true' }),
          h(
            'span',
            { class: 'ai-act-text' },
            a.summary,
            h(
              'span',
              { class: 'm sm' },
              ' · ' + (state.undone.has(a.undoId) ? NH.tr('Undone') : STATUS_TEXT[a.status] || a.status) + (a.detail && a.status !== 'done' ? ': ' + a.detail : '')
            )
          )
        );

        if (a.status === 'waiting')
          row.append(
            h(
              'span',
              { class: 'row' },
              ui.btn(NH.tr('Approve'), () => api.ai.confirm(a.id, true), { sm: true, kind: 'primary' }),
              ui.btn(NH.tr('Decline'), () => api.ai.confirm(a.id, false), { sm: true })
            )
          );

        if (a.status === 'done' && a.undoId && !state.undone.has(a.undoId))
          row.append(
            ui.btn(
              NH.tr('Undo'),
              async () => {
                try {
                  await api.ai.undo(a.undoId);
                  state.undone.add(a.undoId);
                  drawMessages();
                } catch (e) {
                  ui.fail(e);
                }
              },
              { sm: true }
            )
          );

        return row;
      };
      const reply = (m) => {
        const wrap = h('div', { class: 'ai-msg assistant' });

        if ((m.actions || []).length) wrap.append(h('div', { class: 'ai-acts' }, m.actions.map(actionRow)));

        if (m.text) {
          const text = h('div', { class: 'ai-text md-prev ai-md', html: NH.markdown.render(m.text, {}) });
          text.addEventListener('click', openLink);
          wrap.append(text);
        }

        if (m.error) wrap.append(h('div', { class: 'ai-error', role: 'alert' }, m.error));

        if (m.stopped) wrap.append(h('div', { class: 'm sm' }, NH.tr('Stopped.')));

        if (m.text)
          wrap.append(
            h(
              'div',
              { class: 'ai-foot' },
              ui.btn(NH.tr('Copy'), () => navigator.clipboard.writeText(m.text).then(() => ui.toast(NH.tr('Copied'))), { sm: true, kind: 'ghost' }),
              ui.btn(NH.tr('Save as a note'), () => saveAsNote(m.text), { sm: true, kind: 'ghost' })
            )
          );

        return wrap;
      };
      // Links the assistant writes to items and lists open them inside the app.
      const openLink = (e) => {
        const a = e.target.closest && e.target.closest('a'),
          m = a && /^nh:\/\/(item|node)\/(\d+)/.exec(a.getAttribute('href') || '');

        if (!m) return;

        e.preventDefault();

        if (m[1] === 'item') NH.openItem(Number(m[2]));
        else NH.router.go('list', m[2]);
      };
      async function saveAsNote(text) {
        const first = text.replace(/[#*_`>\[\]]/g, '').split('\n').find((l) => l.trim()) || NH.tr('Assistant reply');

        try {
          const it = await api.items.create({ type: 'note', title: first.trim().slice(0, 60), body: text });
          await NH.store.refreshMeta();
          NH.router.refresh();
          ui.toast(NH.tr('Saved as a note in {value}', { value: NH.store.listName(it.list_id) }));
        } catch (e) {
          ui.fail(e);
        }
      }
      function drawMessages() {
        clear(list);

        if (!state.messages.length && !state.live)
          list.append(
            h(
              'div',
              { class: 'ai-empty' },
              h('div', { class: 'm' }, NH.tr('Ask a question, or tell me what to set up. I can read your notes, tasks and tables, and change them when you ask.')),
              h(
                'div',
                { class: 'ai-prompts' },
                PROMPTS.map((p) =>
                  h(
                    'button',
                    {
                      type: 'button',
                      class: 'ai-prompt',
                      onclick: () => {
                        input.value = p;
                        input.focus();
                      }
                    },
                    p.trim()
                  )
                )
              )
            )
          );

        state.messages.forEach((m) =>
          list.append(m.role === 'user' ? h('div', { class: 'ai-msg user' }, m.images?.length ? messageImages(m) : null,
            m.text ? h('div', { class: 'ai-text' }, m.text) : null) : reply(m))
        );

        if (state.live)
          list.append(
            h(
              'div',
              { class: 'ai-msg assistant' },
              h('div', { class: 'ai-acts' }, state.live.map(actionRow)),
              h('div', { class: 'ai-working m sm' }, NH.tr('Working on it...'))
            )
          );

        if (state.external.length)
          list.append(
            h(
              'div',
              { class: 'ai-msg assistant' },
              h('div', { class: 'm sm' }, NH.tr('From an assistant connected to Note Hub')),
              h('div', { class: 'ai-acts' }, state.external.map(actionRow))
            )
          );

        list.scrollTop = list.scrollHeight;
      }
      function drawComposer() {
        clear(sendSlot);
        sendSlot.append(state.busy ? ui.act('aiStop', () => api.ai.stop(), { kind: 'danger' }) : ui.act('aiSend', send, { kind: 'primary' }));
        const sendButton = sendSlot.querySelector('button');
        if (sendButton && !state.busy) sendButton.disabled = uploading;
        input.disabled = state.busy;
        drawAttachments();
        meta.textContent = state.usage ? state.usage.toLocaleString() + ' tokens in this chat' : '';
      }
      function drawBody() {
        clear(body);
        const s = state.status;

        if (!NH.isElectron || !s || s.unavailable) {
          body.append(h('div', { class: 'ai-notice m' }, NH.tr('The assistant works in the desktop app. The browser preview cannot keep keys safely, so it is switched off here.')));
          return;
        }

        if (!active()) {
          body.append(
            h(
              'div',
              { class: 'ai-notice' },
              h('div', { class: 'm' }, NH.tr('{value} You pay your provider directly; nothing goes through Note Hub.', { value: NH.aiNeeds(s) })),
              ui.btn(NH.aiNeedsAction(s), () => NH.router.go('settings', 'ai'), { kind: 'primary' })
            )
          );
          return;
        }

        const p = s.providers.find((x) => x.id === s.active);
        subtitle.textContent = p.name + ' · ' + p.model;
        drawMessages();
        drawChips();
        drawComposer();
        body.append(list, h('div', { class: 'ai-composer' }, chips, attachmentList, input, imageHint, picker,
          h('div', { class: 'ai-bar' }, attachButton, meta, sendSlot)));
      }

      // ---- actions
      async function refresh() {
        if (!NH.isElectron) return drawBody();
        const current = ++refreshSequence;
        try {
          const status = await api.ai.status();
          if (current !== refreshSequence) return;
          if (state.status?.workspace && state.status.workspace !== status.workspace) {
            ++generation;
            attachments = [];
            attachmentPreviews.clear();
            input.value = '';
            state.live = null;
            state.external = [];
            state.messages = [];
          }
          state.status = status;

          if (active()) {
            const hist = await api.ai.history();
            if (current !== refreshSequence) return;
            state.messages = hist.messages;
            state.usage = hist.usage;
            state.busy = hist.running;
          }
        } catch (e) {
          state.status = { unavailable: true };
          ui.fail(e);
        }

        subtitle.textContent = '';
        drawBody();
        refreshContext();
      }
      async function send() {
        const text = input.value.trim();

        if ((!text && !attachments.length) || state.busy || uploading) return;
        const images = attachments.slice(), current = generation;

        const mode = state.status.context;
        const context =
          mode === 'none'
            ? undefined
            : {
                route: state.useTitle ? NH.router.parse() : undefined,
                selection: mode === 'page' && state.useSelection ? state.selection : ''
              };
        input.value = '';
        attachments = [];
        state.messages.push({ role: 'user', text, images });
        state.live = [];
        state.busy = true;
        drawMessages();
        drawComposer();

        try {
          const done = await api.ai.send({ text, context, images: images.map((image) => image.id) });
          if (current !== generation) return;
          state.messages.push(done);
          state.usage += (done.usage.input || 0) + (done.usage.output || 0);
        } catch (e) {
          if (current !== generation) return;
          attachments = images;
          input.value = text;
          state.messages.push({ role: 'assistant', text: '', error: e.message && e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') });
        }

        state.live = null;
        state.busy = false;
        drawMessages();
        drawComposer();
        input.focus();
      }
      async function clearChat() {
        if (state.busy || uploading) return ui.fail(new Error(NH.tr('Stop the current request before clearing this chat.')));
        if (state.messages.length && !(await ui.confirm(NH.tr('Clear this chat? The assistant forgets it. Changes it made stay.'), NH.tr('Clear'))))
          return;

        try {
          await api.ai.clear();
          ++generation;
          attachments = [];
          attachmentPreviews.clear();
          state.messages = [];
          state.usage = 0;
          drawMessages();
          drawComposer();
        } catch (error) { ui.fail(error); }
      }
      function showActivity() {
        const box = h('div', { class: 'ai-activity' });
        const draw = async () => {
          clear(box);
          let rows = [];

          try {
            rows = await api.ai.undoList();
          } catch (e) {
            ui.fail(e);
          }

          if (!rows.length) return box.append(h('div', { class: 'm' }, NH.tr('Nothing yet. Changes the assistant makes are listed here, and can be undone until you quit Note Hub.')));

          rows.forEach((r) =>
            box.append(
              h(
                'div',
                { class: 'ai-act-row' },
                h('span', { class: 'grow' }, r.summary, h('span', { class: 'm sm' }, ' · ' + new Date(r.ts).toLocaleTimeString(NH.i18n.locale()) + (r.source === 'mcp' ? ' · external' : ''))),
                r.undone
                  ? h('span', { class: 'm sm' }, NH.tr('Undone'))
                  : ui.btn(
                      NH.tr('Undo'),
                      async () => {
                        try {
                          await api.ai.undo(r.id);
                          draw();
                        } catch (e) {
                          ui.fail(e);
                        }
                      },
                      { sm: true }
                    )
              )
            )
          );
        };
        draw();
        ui.modal({ title: NH.tr('What the assistant changed'), width: 560, body: box, actions: [{ label: NH.tr('Close'), kind: 'primary' }] });
      }
      function setOpen(on) {
        host.classList.toggle('ai-open', on);
        button.classList.toggle('on', on);
        button.setAttribute('aria-pressed', String(on));

        try {
          localStorage.setItem(OPEN_KEY, on ? '1' : '0');
        } catch (e) {
          /* ignore */
        }

        if (on) {
          refresh();
          setTimeout(() => input.focus(), 0);
        }

        setTimeout(() => window.dispatchEvent(new Event('resize')), 80);
      }

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          send();
        }
      });
      // Progress from the main process: actions as they run, approval requests, and settings changed by the assistant.
      const upsert = (listOf, a) => {
        const i = listOf.findIndex((x) => x.id === a.id);

        if (i < 0) listOf.push(a);
        else listOf[i] = a;
      };
      NH.on('ai:event', (e) => {
        if (e.type === 'action' || e.type === 'confirm') {
          if (e.action.source === 'mcp') {
            upsert(state.external, e.action);
            state.external = state.external.slice(-8);
          } else if (state.live) upsert(state.live, e.action);

          if (e.type === 'confirm' && !host.classList.contains('ai-open')) setOpen(true);
          else if (active()) drawMessages();
        } else if (e.type === 'settings')
          api.settings.get().then((s) => {
            NH.store.set({ settings: s });
            NH.applyTheme();
          });
      });

      if (NH.isElectron) {
        let on = false;

        try {
          // Settings > Features can switch AI off; the panel then stays shut until it is back on.
          on = localStorage.getItem(OPEN_KEY) === '1' && NH.store.state.settings.aiEnabled === true;
        } catch (e) {
          /* ignore */
        }

        setOpen(on);
      } else {
        drawBody();
      }

      return { button, splitter, panel, refresh, open: () => setOpen(true), close: () => setOpen(false) };
    }
  };
})();
