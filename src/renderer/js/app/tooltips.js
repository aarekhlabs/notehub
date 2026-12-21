// Tooltips: an instant popup for truncated sidebar names, and one for every icon-only control.
(function () {
  const NH = window.NH,
    { h } = NH.dom;
  let tip = null;
  // Instant tooltip for truncated sidebar names (native title tooltips are slow and unreliable).
  const hideTip = () => {
    if (tip) {
      tip.remove();
      tip = null;
    }
  };
  function showTip(row, text) {
    hideTip();
    tip = h('div', { class: 'tip' }, text);
    document.body.append(tip);
    const r = row.getBoundingClientRect(),
      t = tip.getBoundingClientRect();
    tip.style.left = Math.min(r.right + 8, window.innerWidth - t.width - 8) + 'px';
    tip.style.top = Math.max(8, Math.min(r.top + (r.height - t.height) / 2, window.innerHeight - t.height - 8)) + 'px';
  }
  function wireTips(el) {
    el.addEventListener('mouseover', (e) => {
      const row = e.target.closest('.nav'),
        l = row && row.querySelector('.lbl');

      if (l && l.scrollWidth > l.clientWidth) showTip(row, l.textContent);
      else hideTip();
    });
    el.addEventListener('mouseleave', hideTip);
    el.addEventListener('scroll', hideTip, true);
    el.addEventListener('click', hideTip);
  }

  // Every icon-only control names itself in a popup when you point at it (its title or accessible label).
  function wireTips2() {
    let timer = null,
      target = null;
    const off = () => {
      clearTimeout(timer);
      timer = null;
      target = null;
      hideTip();
    };
    document.addEventListener('mouseover', (e) => {
      const el =
        e.target.closest &&
        e.target.closest(
          '[title],[data-tip],button,[role=button],a,.tb,.pick-add,input[type=checkbox],.edge-toggle,.dbr-ic,.dbr-glyph'
        );

      if (!el || el === target) return;

      off();

      if (el.getAttribute('title')) {
        el.dataset.tip = el.getAttribute('title');
        el.removeAttribute('title');
      }

      const label = el.dataset.tip || (!el.textContent.trim() ? el.getAttribute('aria-label') : '') || '';

      if (!label) return;

      target = el;
      timer = setTimeout(() => {
        if (!el.isConnected) return;

        hideTip();
        tip = h('div', { class: 'tip' }, label);
        document.body.append(tip);
        const r = el.getBoundingClientRect(),
          b = tip.getBoundingClientRect(),
          inToolbar = el.closest('.md-tools, .md-bar');
        let left, top;
        if (inToolbar) {
          // Toolbar buttons: prefer left or right of cursor to avoid overlap
          const spaceLeft = r.left,
            spaceRight = window.innerWidth - r.right;
          if (spaceLeft > b.width + 8) {
            left = r.left - b.width - 8;
          } else if (spaceRight > b.width + 8) {
            left = r.right + 8;
          } else {
            left = Math.max(8, Math.min(r.left + r.width / 2 - b.width / 2, window.innerWidth - b.width - 8));
          }
          top = Math.max(8, Math.min(r.top + (r.height - b.height) / 2, window.innerHeight - b.height - 8));
        } else {
          // Non-toolbar elements: use default above/below positioning
          left = Math.max(8, Math.min(r.left + r.width / 2 - b.width / 2, window.innerWidth - b.width - 8));
          top = (r.bottom + 8 + b.height > window.innerHeight ? Math.max(8, r.top - b.height - 8) : r.bottom + 8);
        }
        tip.style.left = left + 'px';
        tip.style.top = top + 'px';
      }, 300);
    });
    document.addEventListener('mouseout', (e) => {
      if (target && !(e.relatedTarget && target.contains(e.relatedTarget))) off();
    });
    document.addEventListener('mousedown', off, true);
    document.addEventListener('scroll', off, true);
  }
  NH.tooltips = { hide: hideTip, wireSidebar: wireTips, wireGlobal: wireTips2 };
})();
