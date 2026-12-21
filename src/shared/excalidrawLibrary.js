// Parses and bounds offline Excalidraw library files before they reach the renderer.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.NH = root.NH || {};
    root.NH.excalidrawLibrary = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  const whiteboardOps =
    typeof require === 'function'
      ? require('./whiteboardOps')
      : typeof window !== 'undefined' && window.NH.whiteboardOps;
  const MAX_BYTES = 20 * 1024 * 1024;
  const MAX_ITEMS = 500;
  const MAX_ELEMENTS = 10000;
  const MAX_ELEMENTS_PER_ITEM = 1000;
  const MAX_COORDINATE = 1000000;
  const MAX_ELEMENT_BYTES = 1024 * 1024;
  const ELEMENT_TYPES = new Set([
    'arrow', 'diamond', 'draw', 'ellipse', 'embeddable', 'frame', 'freedraw', 'iframe', 'image', 'line',
    'magicframe', 'rectangle', 'selection', 'text'
  ]);
  const COLOR = /^(?:transparent|none|#[\da-f]{3,4}|#[\da-f]{6}(?:[\da-f]{2})?|[a-z]{1,32}|(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\([a-z\d#.,%+\-/\s]+\)|url\(\s*#[\w.-]{1,128}\s*\))$/i;
  const SAFE_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'nh:', 'tel:']);

  function clone(value) {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (error) {
      throw new Error(tr('The Excalidraw library must contain plain JSON data.'));
    }
  }

  function byteLength(value) {
    return typeof TextEncoder === 'function' ? new TextEncoder().encode(value).length : value.length;
  }

  function legacyId(item, index) {
    const text = JSON.stringify(item);
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    return 'legacy-' + (hash >>> 0).toString(36) + '-' + index.toString(36);
  }

  function normalizeItems(input) {
    if (!Array.isArray(input) || input.length > MAX_ITEMS)
      throw new Error(tr('An Excalidraw library can contain up to 500 items.'));

    let totalElements = 0;
    const ids = new Set();
    return input.map((item, index) => {
      let normalized;
      if (Array.isArray(item)) {
        normalized = { id: legacyId(item, index), status: 'published', created: 0, elements: item };
      } else {
        if (!item || typeof item !== 'object' || Array.isArray(item))
          throw new Error(tr('An Excalidraw library item is invalid.'));
        normalized = {
          ...clone(item),
          id: String(item.id || ''),
          status: item.status === 'unpublished' ? 'unpublished' : 'published',
          created: Number.isFinite(item.created) && item.created >= 0 ? item.created : 0
        };
      }

      if (!normalized.id || normalized.id.length > 128 || ids.has(normalized.id))
        throw new Error(tr('Excalidraw library item IDs must be unique.'));
      ids.add(normalized.id);
      if (normalized.name != null && (typeof normalized.name !== 'string' || normalized.name.length > 120))
        throw new Error(tr('Excalidraw library item names must be 120 characters or fewer.'));
      if (
        !Array.isArray(normalized.elements) ||
        !normalized.elements.length ||
        normalized.elements.length > MAX_ELEMENTS_PER_ITEM
      )
        throw new Error(tr('Each Excalidraw library item needs 1 to 1,000 elements.'));

      totalElements += normalized.elements.length;
      if (totalElements > MAX_ELEMENTS) throw new Error(tr('An Excalidraw library can contain up to 10,000 elements.'));
      normalized.elements = normalized.elements.map((element) => {
        const copy = clone(element);
        validateElement(copy);
        return copy;
      });
      return normalized;
    });
  }

  function bounded(value, label, min, max) {
    if (!Number.isFinite(value) || value < min || value > max)
      throw new Error(tr('An Excalidraw library {label} is out of range.', { label: label }));
  }

  function validateColor(value, label) {
    if (value != null && (typeof value !== 'string' || value.length > 128 || !COLOR.test(value)))
      throw new Error(tr('An Excalidraw library {label} is invalid.', { label: label }));
  }

  function validateBinding(binding, label) {
    if (binding == null) return;
    if (
      typeof binding !== 'object' ||
      Array.isArray(binding) ||
      typeof binding.elementId !== 'string' ||
      !binding.elementId ||
      binding.elementId.length > 128
    )
      throw new Error(tr('An Excalidraw library {label} is invalid.', { label: label }));
    if (binding.focus != null) bounded(binding.focus, label + ' focus', -MAX_COORDINATE, MAX_COORDINATE);
    if (binding.gap != null) bounded(binding.gap, label + ' gap', 0, MAX_COORDINATE);
    if (binding.fixedPoint != null) {
      if (!Array.isArray(binding.fixedPoint) || binding.fixedPoint.length !== 2)
        throw new Error(tr('An Excalidraw library {label} is invalid.', { label: label }));
      binding.fixedPoint.forEach((point) => bounded(point, tr('{label} fixed point', { label: label }), 0, 1));
    }
  }

  function validateElement(element) {
    if (!element || typeof element !== 'object' || Array.isArray(element))
      throw new Error(tr('Excalidraw library elements must be objects.'));
    if (!ELEMENT_TYPES.has(element.type)) throw new Error(tr('This Excalidraw library element type is not supported.'));
    if (typeof element.id !== 'string' || !element.id || element.id.length > 128)
      throw new Error(tr('Excalidraw library elements need a valid stable ID.'));
    ['x', 'y'].forEach((key) => bounded(element[key], key, -MAX_COORDINATE, MAX_COORDINATE));
    ['width', 'height'].forEach((key) => bounded(element[key], key, 0, MAX_COORDINATE));
    if (element.angle != null) bounded(element.angle, 'angle', -360, 360);
    if (element.opacity != null) bounded(element.opacity, 'opacity', 0, 100);
    if (element.strokeWidth != null) bounded(element.strokeWidth, tr('stroke width'), 0, 1000);
    if (element.text != null && (typeof element.text !== 'string' || element.text.length > 10000))
      throw new Error(tr('Excalidraw library text must be 10,000 characters or fewer.'));
    ['strokeColor', 'backgroundColor'].forEach((key) => validateColor(element[key], key));
    ['startBinding', 'endBinding'].forEach((key) => validateBinding(element[key], key));
    if (element.link != null) {
      if (typeof element.link !== 'string' || element.link.length > 2048)
        throw new Error(tr('Excalidraw library links must be 2,048 characters or fewer.'));
      const scheme = /^([a-z][a-z\d+.-]*:)/i.exec(element.link);
      if (scheme && !SAFE_LINK_PROTOCOLS.has(scheme[1].toLowerCase()))
        throw new Error(tr('This Excalidraw library link protocol is not allowed.'));
    }
    if (element.points != null) {
      if (!Array.isArray(element.points) || element.points.length > 2000)
        throw new Error(tr('Excalidraw library line points are invalid.'));
      element.points.forEach((point) => {
          if (!Array.isArray(point) || (point.length !== 2 && point.length !== 3))
          throw new Error(tr('Excalidraw library line points are invalid.'));
          point.slice(0, 2).forEach((coordinate) => bounded(coordinate, tr('line point'), -MAX_COORDINATE, MAX_COORDINATE));
          if (point.length === 3) bounded(point[2], tr('line point pressure'), 0, 1);
      });
    }
    if (byteLength(JSON.stringify(element)) > MAX_ELEMENT_BYTES)
      throw new Error(tr('An Excalidraw library element is larger than 1 MB.'));
  }

  function parse(text) {
    if (typeof text !== 'string' || byteLength(text) > MAX_BYTES)
      throw new Error(tr('An Excalidraw library must be 20 MB or smaller.'));

    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      throw new Error(tr('This is not a valid Excalidraw library file.'));
    }
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.type !== 'excalidrawlib')
      throw new Error(tr('This is not an Excalidraw library file.'));
    if (data.version != null && (!Number.isSafeInteger(data.version) || data.version < 1 || data.version > 100))
      throw new Error(tr('This Excalidraw library version is not supported.'));

    const items = data.libraryItems || data.library;
    if (!Array.isArray(items)) throw new Error(tr('This Excalidraw library has no item list.'));
    return {
      items: normalizeItems(items),
      source: typeof data.source === 'string' ? data.source.slice(0, 2048) : '',
      version: data.version || 1
    };
  }

  function serialize(items) {
    const normalized = normalizeItems(items);
    const text = JSON.stringify({ type: 'excalidrawlib', version: 2, source: 'Note Hub', libraryItems: normalized });
    if (byteLength(text) > MAX_BYTES) throw new Error(tr('An Excalidraw library must be 20 MB or smaller.'));
    return text;
  }

  return { MAX_BYTES, MAX_ITEMS, MAX_ELEMENTS, parse, serialize };
});
