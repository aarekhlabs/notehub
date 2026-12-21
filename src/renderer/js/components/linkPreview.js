// Hover cards for links in Visual and Preview. A document link (nh://res/ID) shows the document's name, type, size and,
// for a picture, a small preview. A web link shows the page's title, description and picture, read by the main process,
// only when Settings > Editor > Link previews is on. One card at a time; installed once for the whole app.
(function () {
  const NH = window.NH,
    { h } = NH.dom,
    ui = NH.ui,
    api = NH.api;
  const { computePosition, flip, offset, shift } = window.NHFloating;
  const SEL = '.md-prev a.reslink[data-res], .md-prev a[target="_blank"][href^="http"]';
  const SHOW_MS = 450,
    HIDE_MS = 250;
  const IMG = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;
  let card = null,
    anchor = null,
    showTimer = 0,
    hideTimer = 0,
    token = 0;

  const on = () => !!(NH.store && NH.store.state.settings && NH.store.state.settings.linkPreviews);
  const inCard = (n) => !!(card && n && card.contains(n));

  function hide() {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    token++;
    anchor = null;

    if (card) card.remove();

    card = null;
  }

  function place() {
    if (!card || !anchor || !anchor.isConnected) return hide();

    const c = card;
    computePosition(anchor, c, {
      strategy: 'fixed',
      placement: 'bottom-start',
      middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })]
    }).then(({ x, y }) => {
      if (c !== card) return;

      c.style.left = x + 'px';
      c.style.top = y + 'px';
    });
  }

  function fill(...kids) {
    if (!card) return;

    card.replaceChildren(...kids.filter(Boolean));
    place();
  }

  const btn = (label, fn) =>
    ui.btn(
      label,
      (e) => {
        e.preventDefault();
        hide();
        fn();
      },
      { sm: true, text: true }
    );

  function copy(url) {
    navigator.clipboard.writeText(url).then(
      () => ui.toast(NH.tr('Address copied')),
      () => ui.toast(NH.tr('The address could not be copied.'), true)
    );
  }

  async function webBody(url, t, knownTitle) {
    let host = url;

    try {
      host = new URL(url).hostname.replace(/^www\./, '');
    } catch (e) {
      /* keep the address */
    }

    const actions = h(
      'div',
      { class: 'lp-actions' },
      btn(NH.tr('Open in browser'), () => window.open(url, '_blank', 'noopener')),
      btn(NH.tr('Copy address'), () => copy(url))
    );
    fill(
      h('div', { class: 'lp-host' }, host),
      knownTitle ? h('div', { class: 'lp-title' }, knownTitle) : null,
      h('div', { class: 'lp-desc m' }, NH.tr('Reading the page…')),
      actions
    );
    let r;

    try {
      r = await api.resources.linkPreview(url);
    } catch (e) {
      r = { error: e.message };
    }

    if (t !== token) return;

    if (r.error)
      return fill(
        h('div', { class: 'lp-host' }, host),
        knownTitle ? h('div', { class: 'lp-title' }, knownTitle) : null,
        h('div', { class: 'lp-desc m' }, r.error),
        actions
      );

    fill(
      r.image ? h('img', { class: 'lp-img', src: r.image, alt: '' }) : null,
      h('div', { class: 'lp-host' }, r.site ? r.site + ' · ' + (r.host || host) : r.host || host),
      h('div', { class: 'lp-title' }, r.title || knownTitle || url),
      r.description ? h('div', { class: 'lp-desc' }, r.description) : null,
      actions
    );
  }

  async function documentBody(id, t) {
    let it = null;

    try {
      it = await api.items.get(id);
    } catch (e) {
      it = null;
    }

    if (t !== token) return;

    if (!it) return fill(h('div', { class: 'lp-desc m' }, NH.tr('This document no longer exists.')));

    if (it.type === 'link') {
      if (/^https?:/i.test(it.url || '') && on()) return webBody(it.url, t, it.title);

      return fill(
        h('div', { class: 'lp-title' }, it.title),
        h('div', { class: 'lp-host' }, it.url || ''),
        h(
          'div',
          { class: 'lp-actions' },
          btn(NH.tr('Open'), () => NH.resources.open(it)),
          btn(NH.tr('Show item'), () => NH.openItem(it.id))
        )
      );
    }

    const d = it.document || {},
      name = d.file_name || it.title || '',
      ext = (/\.([a-z0-9]+)$/i.exec(name) || [])[1],
      vault = d.storage_mode === 'vault';
    const meta = [ext ? ext.toUpperCase() : 'File', d.size != null ? NH.util.fmtSize(d.size) : null, vault ? 'In the vault' : null]
      .filter(Boolean)
      .join(' · ');
    const thumb = IMG.test(name) && !vault ? h('div', { class: 'lp-thumb' }, NH.FilePreview(it)) : null;
    fill(
      thumb,
      h('div', { class: 'lp-title' }, it.title || name),
      h('div', { class: 'lp-host' }, meta),
      h(
        'div',
        { class: 'lp-actions' },
        btn(NH.tr('Open'), () => NH.resources.open(it)),
        btn(NH.tr('Show item'), () => NH.openItem(it.id))
      )
    );
  }

  function show(a) {
    const isDoc = a.classList.contains('reslink');

    if (!isDoc && !on()) return;

    hide();
    anchor = a;
    const t = token;
    card = h('div', { class: 'lp-card', role: 'tooltip' }, h('div', { class: 'lp-desc m' }, NH.tr('Loading…')));
    document.body.append(card);
    place();

    if (isDoc) documentBody(+a.dataset.res, t);
    else webBody(a.getAttribute('href'), t, '');
  }

  function scheduleHide() {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, HIDE_MS);
  }

  function over(e) {
    const t = e.target;

    if (inCard(t)) return clearTimeout(hideTimer);

    const a = t.closest && t.closest(SEL);

    if (!a) return;

    if (a === anchor) return clearTimeout(hideTimer);

    clearTimeout(showTimer);
    showTimer = setTimeout(() => a.isConnected && a.matches(':hover') && show(a), SHOW_MS);
  }

  function out(e) {
    const to = e.relatedTarget,
      from = e.target.closest && e.target.closest(SEL + ', .lp-card');

    if (!from) return;

    if (to && ((anchor && anchor.contains(to)) || inCard(to) || (from.contains && from.contains(to)))) return;

    if (card) scheduleHide();
    else clearTimeout(showTimer);
  }

  NH.linkPreview = { hide };
  document.addEventListener('mouseover', over);
  document.addEventListener('mouseout', out);
  document.addEventListener('mousedown', (e) => !inCard(e.target) && card && hide(), true);
  document.addEventListener('keydown', () => card && hide(), true);
  document.addEventListener('scroll', (e) => card && !inCard(e.target) && hide(), true);
  window.addEventListener('hashchange', hide);
  window.addEventListener('blur', hide);
})();
