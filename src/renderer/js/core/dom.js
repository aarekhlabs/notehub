// Tiny DOM helpers. h('div', {class:'x', onclick:fn}, child, [children]) -> Element
(function () {
  const NH = (window.NH = window.NH || {});
  function add(el, kids) {
    for (const k of kids.flat(Infinity)) {
      if (k == null || k === false) continue;

      el.append(k.nodeType ? k : document.createTextNode(String(k)));
    }
  }
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);

    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;

      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k in el && k !== 'list') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }

    add(el, kids);
    return el;
  }
  function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);

    return el;
  }
  function mount(el, ...kids) {
    clear(el);
    add(el, kids);
    return el;
  }
  NH.dom = { h, clear, mount, add };
})();
