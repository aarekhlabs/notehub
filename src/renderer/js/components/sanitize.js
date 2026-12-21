// DOMPurify policies for converted document HTML and diagram SVG. Markdown keeps its own raw-HTML-off renderer.
(function () {
  const NH = window.NH,
    create = window.NHTiptap.createDOMPurify,
    html = create(window),
    svg = create(window);
  const safeLink = /^(https?:|mailto:|slack:|msteams:|ms-outlook:|outlook:|file:|nh:\/\/|#)/i;
  const imageData = /^data:image\/(?:png|jpe?g|gif|webp|bmp);base64,/i;
  const forbidden = ['script', 'iframe', 'object', 'embed', 'link', 'meta', 'form', 'base', 'foreignObject'];
  const uri = /^(?:(?:https?|mailto|slack|msteams|ms-outlook|outlook|file|nh):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i;
  const unsafeCss = (value) => /@import|expression\s*\(|\\/i.test(value) ||
    [...value.matchAll(/url\s*\(([^)]*)\)/gi)].some((match) => !/^['"]?#/.test(match[1].trim()));

  const hook = (node, data, config) => {
    const name = data.attrName.toLowerCase(),
      value = data.attrValue.trim();

    if (name === 'href' || name === 'xlink:href') data.keepAttr = safeLink.test(value);

    if (['style', 'fill', 'stroke', 'filter', 'clip-path', 'mask', 'cursor', 'marker-start', 'marker-mid', 'marker-end'].includes(name) &&
        unsafeCss(value)) data.keepAttr = false;

    if (config.noteHubSvg && (name === 'href' || name === 'xlink:href') && !['a', 'image'].includes(node.localName))
      data.keepAttr = /^#/.test(value);

    if (name === 'src' || name === 'srcset' || ((name === 'href' || name === 'xlink:href') && node.localName === 'image')) {
      // Embedded document images do not contact a server. External images obey the same opt-in and type list as Markdown.
      const extension = ((/\.([a-z0-9]+)$/i.exec(value.replace(/[?#].*$/, '')) || [])[1] || '').toLowerCase();
      data.keepAttr = name !== 'srcset' && (
        imageData.test(value) ||
        /^nh:\/\/res\/\d+(?:[?#]|$)/i.test(value) ||
        (config.noteHubRemoteImages && /^https?:\/\//i.test(value) && config.noteHubImageTypes.includes(extension))
      );
    }
  };
  html.addHook('uponSanitizeAttribute', hook);
  svg.addHook('uponSanitizeAttribute', hook);
  svg.addHook('uponSanitizeElement', (node) => {
    if (node.localName === 'style' && unsafeCss(node.textContent)) node.remove();
  });
  html.addHook('afterSanitizeAttributes', (node) => {
    if (node.localName === 'a') {
      node.setAttribute('rel', 'noreferrer');
      node.removeAttribute('target');
    }

    if (node.localName === 'img') node.setAttribute('referrerpolicy', 'no-referrer');
  });

  const options = () => {
    const settings = NH.store.state.settings;
    return {
      FORBID_TAGS: forbidden,
      FORBID_CONTENTS: forbidden,
      FORBID_ATTR: ['srcset', 'target'],
      ALLOWED_URI_REGEXP: uri,
      noteHubRemoteImages: !!settings.allowRemoteImages,
      noteHubImageTypes: settings.imageTypes || NH.markdown.DEFAULT_IMAGE_TYPES
    };
  };
  NH.sanitize = {
    html: (value) => html.sanitize(value, {
      ...options(), USE_PROFILES: { html: true }, FORBID_TAGS: [...forbidden, 'style'],
      FORBID_CONTENTS: [...forbidden, 'style']
    }),
    svg: (value) => {
      const result = svg.sanitize(value, {
        ...options(), USE_PROFILES: { svg: true, svgFilters: true }, ADD_TAGS: ['use'],
        RETURN_DOM_FRAGMENT: true, noteHubSvg: true
      });
      const root = result.firstElementChild;

      if (!root || root.localName !== 'svg' || result.children.length !== 1) throw new Error(NH.tr('The diagram engine returned invalid SVG.'));

      return root.outerHTML;
    }
  };
})();
