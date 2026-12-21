// Settings > AI assistant: which provider to use (one at a time), keys, models, how changes are approved, and the local MCP server.
(function () {
  const NH = window.NH,
    { h, clear } = NH.dom,
    ui = NH.ui,
    api = NH.api;
  const { row, segmented } = NH.settingsUi;
  const WRITE_MODES = [
    ['ask-risky', NH.tr('Ask for risky changes')],
    ['ask-all', NH.tr('Ask for every change')],
    ['read-only', NH.tr('Read-only')]
  ];
  const CONTEXT_MODES = [
    ['page', NH.tr('Page and selection')],
    ['page-only', NH.tr('Page only')],
    ['none', NH.tr('Nothing')]
  ];
  const HISTORY_MODES = [
    ['workspace', NH.tr('Keep in this workspace')],
    ['session', NH.tr('Keep until the app closes')],
    ['none', NH.tr('Do not keep')]
  ];
  const copy = (text) => navigator.clipboard.writeText(text).then(() => ui.toast(NH.tr('Copied')));

  NH.settingsSections.ai = function (ctx) {
    const title = h('h2', null, NH.tr('AI assistant'));

    if (!NH.isElectron)
      return [title, h('div', { class: 'm' }, NH.tr('The assistant works in the desktop app. The browser preview cannot keep keys safely.'))];

    const box = h('div', { class: 'stack-10' }, h('div', { class: 'm' }, NH.tr('Loading...')));
    const models = {}; // models loaded for each provider, for the suggestions list

    async function draw() {
      let status = null;

      try {
        status = await api.ai.status();
      } catch (e) {
        return box.replaceChildren(h('div', { class: 'm' }, NH.tr('The assistant could not be loaded: {message}', { message: e.message })));
      }

      let mcp = null;

      // Off: only the switch is shown; nothing else here does anything until AI is on.
      if (NH.store.state.settings.aiEnabled !== true) {
        clear(box);
        box.append(
          h(
            'div',
            { class: 'ai-notice ai-off-notice' },
            h('div', { class: 'm' }, NH.tr('AI is off. Switch it on to show the AI buttons and set up a provider here. You can switch it off again in Settings > Features.')),
            ui.btn(NH.tr('Switch AI on'), () => ctx.save({ aiEnabled: true }), { sm: true, kind: 'primary' })
          )
        );
        return;
      }

      if (status.mcp.enabled)
        try {
          mcp = await api.ai.mcpInfo();
        } catch (e) {
          /* shown as not running */
        }

      clear(box);
      box.append(...paint(status, mcp));
    }
    // Saves a change to the AI settings, then redraws.
    async function apply(patch) {
      try {
        await api.ai.configure(patch);
      } catch (e) {
        ui.fail(e);
      }

      draw();
    }
    async function saveKey(id, input) {
      try {
        await api.ai.setKey(id, input.value);
        input.value = '';
        ui.toast(NH.tr('Key saved'));
      } catch (e) {
        ui.fail(e);
      }

      draw();
    }

    function providerCard(p, status) {
      const key = h('input', {
        type: 'password',
        autocomplete: 'off',
        spellcheck: false,
        placeholder: p.hasKey ? NH.tr('Paste a new key to replace the saved one') : p.keyOptional ? NH.tr('Not needed for local models') : NH.tr('Paste your key'),
        style: { width: '100%' }
      });
      const list = h('datalist', { id: 'ai-models-' + p.id }, (models[p.id] || []).map((m) => h('option', { value: m })));
      const model = h('input', {
        type: 'text',
        value: p.model,
        list: 'ai-models-' + p.id,
        placeholder: NH.tr('Choose or type a model'),
        style: { width: '100%' },
        onchange: (e) => apply({ providers: { [p.id]: { model: e.target.value.trim() } } })
      });
      const load = async () => {
        try {
          models[p.id] = await api.ai.models(p.id);
          ui.toast(NH.tr('{n} models found', { n: models[p.id].length }));
          draw();
        } catch (e) {
          ui.fail(e);
        }
      };

      return h(
        'div',
        { class: 'card stack-10' },
        h(
          'div',
          { class: 'row wrap' },
          h('b', { class: 'grow' }, p.name),
          status.active === p.id
            ? ui.pill(NH.tr('In use'), 'ok')
            : p.configured
              ? ui.btn(NH.tr('Use this one'), () => apply({ active: p.id }), { sm: true })
              : null,
          ui.pill(p.configured ? NH.tr('Set up') : !p.hasKey && !p.keyOptional ? NH.tr('Needs a key') : NH.tr('Needs a model'), p.configured ? 'ok' : 'warn')
        ),
        row(
          NH.tr('Key'),
          h(
            'div',
            { class: 'row' },
            h('div', { class: 'grow' }, key),
            ui.btn(NH.tr('Save key'), () => saveKey(p.id, key), { sm: true, kind: 'primary' }),
            p.hasKey
              ? ui.btn(
                  NH.tr('Remove'),
                  async () => {
                    if (!(await ui.confirm(NH.tr('Remove the saved key for {name}?', { name: p.name }), NH.tr('Remove')))) return;

                    try {
                      await api.ai.removeKey(p.id);
                    } catch (e) {
                      ui.fail(e);
                    }

                    draw();
                  },
                  { sm: true }
                )
              : null
          )
        ),
        p.id === 'compatible'
          ? row(
              NH.tr('Address'),
              h('input', {
                type: 'text',
                value: p.baseUrl,
                style: { width: '100%' },
                onchange: (e) => apply({ providers: { compatible: { baseUrl: e.target.value.trim() } } })
              }),
              NH.tr('Ollama and LM Studio listen on this computer, for example http://localhost:11434/v1. Nothing leaves your computer then.')
            )
          : null,
        row(
          NH.tr('Model'),
          h('div', { class: 'row' }, h('div', { class: 'grow' }, model, list), ui.btn(NH.tr('Load models'), load, { sm: true })),
          NH.tr('Load models asks the provider which ones your key can use.')
        )
      );
    }

    function mcpRows(status, mcp) {
      const m = status.mcp;
      const rows = [
        row(
          NH.tr('Let other assistants connect'),
          h(
            'label',
            { class: 'row' },
            h('input', { type: 'checkbox', checked: m.enabled, onchange: (e) => apply({ mcp: { enabled: e.target.checked } }) }),
            NH.tr('On')
          ),
          NH.tr('Starts a small server on this computer only, protected by a secret token. Claude Desktop, Claude Code, Cursor and other tools that speak MCP can then read and change Note Hub with the same tools as the chat, under the same approval rules. Off by default.')
        )
      ];

      if (!m.enabled) return rows;

      rows.push(
        row(
          NH.tr('Port'),
          h('input', {
            type: 'number',
            min: 1024,
            max: 65535,
            value: m.port,
            style: { width: '110px' },
            onchange: (e) => apply({ mcp: { port: Number(e.target.value) } })
          }),
          m.running ? NH.tr('Running on 127.0.0.1.') : m.error || NH.tr('Not running.')
        )
      );

      if (!mcp || !m.running) return rows;

      const snippets = [
        [NH.tr('Claude Code'), 'claude mcp add --transport http note-hub ' + mcp.url + ' --header "Authorization: Bearer ' + mcp.token + '"'],
        [
          NH.tr('Claude Desktop (claude_desktop_config.json)'),
          JSON.stringify({ mcpServers: { 'note-hub': { command: 'npx', args: ['-y', 'mcp-remote', mcp.url, '--header', NH.tr('Authorization: Bearer {token}', { token: mcp.token })] } } }, null, 2)
        ],
        [NH.tr('Cursor (mcp.json)'), JSON.stringify({ mcpServers: { 'note-hub': { url: mcp.url, headers: { Authorization: 'Bearer ' + mcp.token } } } }, null, 2)]
      ];
      rows.push(
        row(
          NH.tr('Address and token'),
          h(
            'div',
            { class: 'stack-6' },
            h('div', { class: 'row' }, h('code', { class: 'grow tree code-pad' }, mcp.url), ui.btn(NH.tr('Copy address'), () => copy(mcp.url), { sm: true })),
            h('div', { class: 'row' }, h('code', { class: 'grow tree code-pad' }, '\u2022'.repeat(24)), ui.btn(NH.tr('Copy token'), () => copy(mcp.token), { sm: true }), ui.btn(
              NH.tr('New token'),
              async () => {
                if (!(await ui.confirm(NH.tr('Make a new token? Assistants using the old one stop working until you update them.'), NH.tr('New token')))) return;

                try {
                  await api.ai.mcpNewToken();
                } catch (e) {
                  ui.fail(e);
                }

                draw();
              },
              { sm: true }
            ))
          ),
          NH.tr('Treat the token like a password. Anyone who has it and can reach this computer can use these tools.')
        ),
        row(
          NH.tr('Connect a tool'),
          h(
            'div',
            { class: 'stack-8' },
            snippets.map(([name, text]) =>
              h(
                'div',
                { class: 'stack-6' },
                h('div', { class: 'row' }, h('b', { class: 'grow' }, name), ui.btn(NH.tr('Copy'), () => copy(text), { sm: true })),
                h('pre', { class: 'tree code-pad' }, text.split(mcp.token).join('\u2022\u2022\u2022\u2022'))
              )
            )
          ),
          NH.tr('The copies include the real token; the preview hides it.')
        )
      );
      return rows;
    }

    // The three steps, each ticked when done, and the one to do next called out.
    function steps(status) {
      const ready = status.providers.filter((p) => p.configured),
        done = [ready.length > 0, !!status.active, !!status.active];
      const items = [
        [NH.tr('Set up a provider below'), NH.tr('Paste its key and choose a model (Load models lists them). A local model through Ollama or LM Studio needs only the address and a model.')],
        [NH.tr('Choose the one to use'), NH.tr('In "Assistant in use". Only providers that are set up are listed; with just one, it is chosen for you.')],
        [NH.tr('Use AI'), NH.tr('Open the chat with the AI button in the top bar, or select text in a note and choose Refine.')]
      ];
      const next = done.indexOf(false);
      return h(
        'ol',
        { class: 'ai-steps' },
        items.map(([t, d], i) =>
          h(
            'li',
            { class: done[i] ? 'done' : i === next ? 'next' : '' },
            h('span', { class: 'ai-step-mark', 'aria-hidden': 'true' }, done[i] ? '\u2713' : String(i + 1)),
            h('div', null, h('b', null, t), h('div', { class: 'm' }, d))
          )
        )
      );
    }
    function chooser(status) {
      const ready = status.providers.filter((p) => p.configured);

      if (!ready.length)
        return row(
          NH.tr('Assistant in use'),
          ui.select([{ value: '', label: NH.tr('Set up a provider below first') }], '', () => {}, { disabled: true }),
          NH.tr('Only providers that are set up (a key, or none needed, and a model) can be chosen.')
        );

      const pick = ui.select(
        [...(status.active ? [] : [{ value: '', label: NH.tr('Choose a provider') }]), ...ready.map((p) => ({ value: p.id, label: p.name + ' \u00b7 ' + p.model }))],
        status.active || '',
        (v) => v && apply({ active: v })
      );
      return row(
        NH.tr('Assistant in use'),
        h(
          'div',
          { class: 'stack-6' },
          pick,
          status.active
            ? null
            : h('div', { class: 'ai-error ai-choose', role: 'alert' }, NH.tr('Choose which provider to use. Until you do, the AI buttons only point you here.'))
        ),
        NH.tr('One provider is used at a time. Only providers that are set up are listed.')
      );
    }

    function paint(status, mcp) {
      return [
        h(
          'div',
          { class: 'm' },
          NH.tr('Bring your own AI. Note Hub has no server and sends nothing to anyone but the provider you turn on, with your own key. You pay the provider directly.')
        ),
        status.encryption.available
          ? null
          : h(
              'div',
              { class: 'ai-error', role: 'alert' },
              NH.tr('This computer has no protected storage for keys (no system keychain), so Note Hub will not save keys here. Local models that need no key still work.')
            ),
        steps(status),
        chooser(status),
        ...status.providers.map((p) => providerCard(p, status)),
        row(
          NH.tr('When the assistant changes things'),
          segmented(WRITE_MODES, status.writeMode, (v) => apply({ writeMode: v })),
          NH.tr('Deleting and changing settings always ask first, except in Read-only, where nothing is changed. Every change can be undone from the activity list until you quit Note Hub.')
        ),
        row(
          NH.tr('What the chat sees'),
          segmented(CONTEXT_MODES, status.context, (v) => apply({ context: v })),
          NH.tr('The open page (its title, not its whole text) and any text you selected are sent with your message, and shown above the message box so you can leave them out. The assistant reads more only through tools. Files in the vault are never readable.')
        ),
        row(
          NH.tr('Chat history'),
          h(
            'div',
            { class: 'stack-8' },
            segmented(HISTORY_MODES, status.history, (v) => apply({ history: v })),
            h(
              'div',
              null,
              ui.btn(
                NH.tr('Clear this workspace\'s chat'),
                async () => {
                  try {
                    await api.ai.clear();
                    ui.toast(NH.tr('Chat cleared'));
                  } catch (e) {
                    ui.fail(e);
                  }
                },
                { sm: true }
              )
            )
          ),
          NH.tr('Kept in ai-chat.json inside the workspace folder. Backups and templates do not include keys.')
        ),
        ...mcpRows(status, mcp)
      ].filter(Boolean);
    }

    draw();
    return [title, box];
  };
})();
