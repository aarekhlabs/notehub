// Editor refinement previews use the existing assistant provider and transport, never a chat session.
(function () {
  const NH = window.NH, { h } = NH.dom, ui = NH.ui;
  const strings = {
    'refine.open': 'Refine text with AI',
    'refine.title': 'Refine text',
    'refine.action': 'Action',
    'refine.grammar': 'Fix grammar',
    'refine.clarity': 'Improve clarity',
    'refine.concise': 'Make concise',
    'refine.expand': 'Expand',
    'refine.summarize': 'Summarize',
    'refine.tone': 'Change tone',
    'refine.translate': 'Translate',
    'refine.custom': 'Custom instruction',
    'refine.original': 'Original',
    'refine.proposed': 'Proposed',
    'refine.generate': 'Refine',
    'refine.replace': 'Replace',
    'refine.cancel': 'Cancel',
    'refine.close': 'Close'
  };
  if (NH.i18n?.EN) Object.assign(NH.i18n.EN, strings);
  const t = (key) => NH.t('refine.' + key, strings['refine.' + key]);
  let current = null;
  // Before an AI action (Refine, whiteboard AI): true when a provider is ready. Otherwise a small note at the button says
  // why, with the way to fix it, instead of a dialog that can only fail.
  NH.aiReady = async (anchor) => {
    let status = null;

    try {
      status = await NH.api.ai.status();
    } catch (e) {
      status = null;
    }

    if (status && !status.unavailable && status.enabled !== false && status.active) return true;

    const off = status && status.enabled === false,
      desktop = !NH.isElectron || !status || status.unavailable,
      r = anchor.getBoundingClientRect();
    ui.menu(r.left, r.bottom + 4, [
      { note: desktop ? NH.tr('AI works in the desktop app.') : off ? NH.tr('AI is switched off.') : NH.aiNeeds(status) },
      desktop
        ? null
        : off
          ? { label: NH.tr('Open Settings > Features'), onClick: () => NH.router.go('settings', 'features') }
          : { label: NH.aiNeedsAction(status), onClick: () => NH.router.go('settings', 'ai') }
    ]);
    return false;
  };
  // Why AI is not ready yet, for a provider-less status: nothing set up, or set up but none chosen.
  NH.aiNeeds = (status) =>
    (status.providers || []).some((p) => p.configured)
      ? NH.tr('A provider is set up but not chosen. Choose which one to use in Settings > AI assistant.')
      : NH.tr('No AI provider is set up yet. Add a key and choose a model in Settings > AI assistant.');
  NH.aiNeedsAction = (status) => ((status.providers || []).some((p) => p.configured) ? NH.tr('Choose a provider') : NH.tr('Set up AI'));
  NH.aiRefine = {
    open(snapshot) {
      current?.close();
      if (!NH.isElectron) {
        ui.toast(NH.tr('Text refinement is available in the desktop app.'), true);
        return;
      }
      if (!snapshot.text.trim()) {
        ui.toast(NH.tr('Write or select some text to refine.'), true);
        return;
      }
      let closed = false, busy = false, ready = false, stale = false, requestId = null, proposal = null;
      const status = h('p', { class: 'm sm', role: 'status', 'aria-live': 'polite' }, NH.tr('Checking the AI provider…'));
      const error = h('p', { class: 'ai-refine-error', role: 'alert' });
      const action = ui.select(
        ['grammar', 'clarity', 'concise', 'expand', 'summarize', 'tone', 'translate', 'custom']
          .map((value) => ({ value, label: t(value) })),
        'grammar', () => { proposal = null; drawParameters(); update(); }
      );
      action.setAttribute('aria-label', t('action'));
      const parameter = h('input', { type: 'text', class: 'ai-refine-parameter', maxlength: 2000 });
      const parameterLabel = h('label', { class: 'ai-refine-field' }, parameter);
      const parameters = h('div', { class: 'ai-refine-parameters' }, parameterLabel);
      const original = h('pre', { class: 'ai-refine-source' }, snapshot.text);
      const proposed = h('pre', { class: 'ai-refine-source', 'data-refine-proposal': '' });
      const generate = ui.btn(t('generate'), run, { kind: 'primary' });
      const replace = ui.btn(t('replace'), () => {
        if (!check() || proposal === null || busy) return;
        try {
          snapshot.replace(proposal);
          modal.close();
        } catch (err) {
          stale = true;
          fail(err);
          update();
        }
      }, { kind: 'primary' });
      const close = ui.act('close', () => modal.close());
      const body = h('div', { class: 'ai-refine-body' },
        h('div', { class: 'row' }, h('span', { class: 'grow m sm' },
          snapshot.selection ? NH.tr('Refines your selection. Nothing changes until you choose Replace.') :
            NH.tr('Refines the whole editor body. Nothing changes until you choose Replace.')), close),
        h('label', { class: 'ai-refine-field' }, t('action'), action), parameters, status, error,
        h('div', { class: 'ai-refine-comparison' },
          h('section', null, h('h4', null, t('original')), original),
          h('section', null, h('h4', null, t('proposed')), proposed)),
        h('div', { class: 'ai-refine-actions' }, ui.btn(t('cancel'), () => modal.close()), generate, replace));
      const modal = ui.modal({
        title: t('title'), width: 820, body,
        onClose: () => {
          if (closed) return;
          closed = true;
          observer.disconnect();
          window.removeEventListener('hashchange', invalidate);
          clearInterval(timer);
          if (requestId) NH.api.ai.refineStop(requestId).catch(() => {});
          if (current === modal) current = null;
        }
      });
      modal.box.classList.add('ai-refine-modal');
      current = modal;
      const invalidate = () => { stale = true; check(); };
      window.addEventListener('hashchange', invalidate);
      const observer = new MutationObserver(() => check());
      observer.observe(document.querySelector('.main-body') || document.body, { childList: true, subtree: true });
      const timer = setInterval(check, 150);
      parameter.addEventListener('input', () => { proposal = null; update(); });
      drawParameters();
      update();
      NH.api.ai.status().then((result) => {
        if (closed) return;
        if (result?.unavailable) throw new Error(NH.tr('Text refinement is available in the desktop app.'));
        if (!result?.active) throw new Error(NH.tr('No AI provider is active. Set one up in Settings > AI assistant.'));
        ready = true;
        status.textContent = NH.tr('Your active AI provider will receive only the text shown here and your refinement instruction.');
        update();
      }).catch((err) => { if (!closed) { status.textContent = ''; fail(err); update(); } });

      function drawParameters() {
        const labels = { tone: NH.tr('Tone'), translate: NH.tr('Language'), custom: NH.tr('Instruction') };
        parameters.hidden = !labels[action.value];
        parameter.value = '';
        parameter.placeholder = { tone: NH.tr('For example, professional or friendly'), translate: NH.tr('For example, French'),
          custom: NH.tr('Describe how to refine this text') }[action.value] || '';
        parameter.setAttribute('aria-label', labels[action.value] || 'Instruction');
        parameterLabel.replaceChildren(labels[action.value] || '', parameter);
      }
      function fail(err) {
        error.textContent = String(err?.message || err).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
      }
      function check() {
        if (closed) return false;
        if (!stale && !snapshot.valid()) stale = true;
        if (stale && error.textContent !== 'The editor changed. Close this preview and refine the current text.') {
          error.textContent = NH.tr('The editor changed. Close this preview and refine the current text.');
          update();
        }
        return !stale;
      }
      function update() {
        action.disabled = busy;
        parameter.disabled = busy;
        generate.disabled = !ready || busy || stale || (!parameters.hidden && !parameter.value.trim());
        replace.disabled = proposal === null || busy || stale;
        proposed.textContent = proposal === null ? '' : proposal;
      }
      async function run() {
        if (!ready || busy || !check() || (!parameters.hidden && !parameter.value.trim())) return;
        busy = true;
        proposal = null;
        error.textContent = '';
        status.textContent = NH.tr('Refining text…');
        requestId = 'refine-' + crypto.randomUUID();
        const id = requestId;
        update();
        try {
          const result = await NH.api.ai.refine({
            id, text: snapshot.text, action: action.value,
            instruction: parameters.hidden ? '' : parameter.value.trim()
          });
          if (closed || id !== requestId) return;
          if (!result || typeof result.text !== 'string' || !result.text.trim())
            throw new Error(NH.tr('The AI provider returned no text. Try again.'));
          if (check()) proposal = result.text;
        } catch (err) {
          if (!closed && check()) fail(err);
        } finally {
          if (!closed && id === requestId) {
            requestId = null;
            busy = false;
            status.textContent = proposal === null ? NH.tr('No changes were made.') : NH.tr('Review the proposal, then choose Replace or Cancel.');
            update();
          }
        }
      }
    }
  };
})();
