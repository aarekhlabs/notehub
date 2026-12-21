// Validates and applies atomic, undoable operations to Excalidraw scenes.
(function (root, factory) {
  const imageResource =
    typeof module === 'object' && module.exports ? require('./imageResource') : root.NH && root.NH.imageResource;
  const api = factory(imageResource);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.NH = root.NH || {};
    root.NH.whiteboardOps = api;
  }
})(typeof self !== 'undefined' ? self : this, function (imageResource) {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  const ELEMENT_TYPES = new Set(['arrow', 'diamond', 'ellipse', 'frame', 'freedraw', 'image', 'line', 'rectangle', 'text']);
  const PATCH_FIELDS = new Set([
    'angle', 'backgroundColor', 'fillStyle', 'fontFamily', 'fontSize', 'height', 'locked', 'opacity', 'roughness',
    'strokeColor', 'strokeStyle', 'strokeWidth', 'text', 'textAlign', 'verticalAlign', 'width', 'x', 'y'
  ]);
  const COLORS = /^(transparent|#(?:[\da-f]{3,4}|[\da-f]{6}(?:[\da-f]{2})?))$/i;
  const MAX_COORDINATE = 1000000;
  const MAX_ELEMENTS = 10000;
  const MAX_ELEMENT_BYTES = 1024 * 1024;
  const MAX_IMAGE_BYTES = imageResource.MAX_BYTES;

  function clone(value) {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (error) {
      throw new Error(tr('Whiteboard data must be plain JSON.'));
    }
  }

  function normalizeScene(value) {
    if (value == null || value === '') return { type: 'excalidraw', version: 2, source: 'Note Hub', elements: [], appState: {}, files: {} };

    const scene = clone(typeof value === 'string' ? parse(value) : value);
    if (!scene || typeof scene !== 'object' || Array.isArray(scene) || !Array.isArray(scene.elements))
      throw new Error(tr('The whiteboard scene is invalid.'));
    if (scene.files == null) scene.files = {};
    if (!scene.files || typeof scene.files !== 'object' || Array.isArray(scene.files))
      throw new Error(tr('The whiteboard image data is invalid.'));

    const ids = new Set();
    scene.elements.forEach((element) => {
      if (!element || typeof element.id !== 'string' || !element.id || ids.has(element.id))
        throw new Error(tr('The whiteboard contains an invalid or repeated element ID.'));
      ids.add(element.id);
    });
    if (scene.elements.length > MAX_ELEMENTS) throw new Error(tr('This whiteboard has too many elements to edit at once.'));

    return scene;
  }

  function parse(value) {
    try {
      return JSON.parse(value);
    } catch (error) {
      throw new Error(tr('The whiteboard file is not valid JSON.'));
    }
  }

  function finite(value, label, min, max) {
    if (!Number.isFinite(value) || value < min || value > max) throw new Error(tr('Whiteboard {label} is out of range.', { label: label }));
  }

  function validateColor(value, label) {
    if (value != null && !COLORS.test(String(value))) throw new Error(tr('Whiteboard {label} is invalid.', { label: label }));
  }

  function validateBinding(binding, label) {
    if (binding == null) return;
    if (!binding || typeof binding !== 'object' || Array.isArray(binding) ||
      typeof binding.elementId !== 'string' || !binding.elementId)
      throw new Error(tr('Whiteboard {label} is invalid.', { label: label }));
    if (binding.focus != null) finite(binding.focus, label + ' focus', -1, 1);
    if (binding.gap != null) finite(binding.gap, label + ' gap', 0, 1000);
    if (binding.fixedPoint != null) {
      if (!Array.isArray(binding.fixedPoint) || binding.fixedPoint.length !== 2)
        throw new Error(tr('Whiteboard {label} is invalid.', { label: label }));
      binding.fixedPoint.forEach((point) => finite(point, tr('{label} fixed point', { label: label }), 0, 1));
    }
  }

  function bump(element) {
    element.version = Math.max(0, Number(element.version) || 0) + 1;
    element.versionNonce = Math.floor(Math.random() * 0x7fffffff);
    element.updated = Date.now();
  }

  function validateImageFile(fileId, file) {
    if (!file || typeof file.dataURL !== 'string') throw new Error(tr('An inserted image needs embedded image data.'));
    if (!fileId || String(fileId).length > 128 || String(file.id || fileId) !== String(fileId))
      throw new Error(tr('The whiteboard image is invalid.'));
    const info = imageResource.inspectDataURL(file.dataURL);
    if (file.mimeType && file.mimeType !== info.mimeType) throw new Error(tr('The image content does not match its file type.'));
    if (info.size > MAX_IMAGE_BYTES) throw new Error(tr('The whiteboard image is larger than 10 MB.'));
  }

  function validateElement(element, files) {
    if (!element || typeof element !== 'object' || Array.isArray(element))
      throw new Error(tr('Whiteboard elements must be objects.'));
    if (!ELEMENT_TYPES.has(element.type)) throw new Error(tr('This whiteboard element type is not supported for insertion.'));
    if (typeof element.id !== 'string' || !element.id || element.id.length > 128)
      throw new Error(tr('Whiteboard elements need a valid stable ID.'));
    ['x', 'y'].forEach((key) => finite(element[key], key, -MAX_COORDINATE, MAX_COORDINATE));
    ['width', 'height'].forEach((key) => finite(element[key], key, 0, MAX_COORDINATE));
    if (element.angle != null) finite(element.angle, 'angle', -360, 360);
    if (element.opacity != null) finite(element.opacity, 'opacity', 0, 100);
    if (element.strokeWidth != null) finite(element.strokeWidth, tr('stroke width'), 0, 1000);
    if (element.text != null && (typeof element.text !== 'string' || element.text.length > 10000))
      throw new Error(tr('Whiteboard text must be 10,000 characters or fewer.'));
    validateColor(element.strokeColor, tr('stroke color'));
    validateColor(element.backgroundColor, tr('background color'));
    validateBinding(element.startBinding, tr('start binding'));
    validateBinding(element.endBinding, tr('end binding'));
    if ((element.startBinding || element.endBinding) && element.type !== 'arrow')
      throw new Error(tr('Only arrows can be bound to whiteboard elements.'));
    if (element.type === 'image') validateImageFile(element.fileId, files[element.fileId]);
    if (element.points != null) {
      if (!Array.isArray(element.points) || element.points.length > 2000)
        throw new Error(tr('Whiteboard line points are invalid.'));
      element.points.forEach((point) => {
        if (!Array.isArray(point) || point.length !== 2) throw new Error(tr('Whiteboard line points are invalid.'));
        finite(point[0], tr('line point'), -MAX_COORDINATE, MAX_COORDINATE);
        finite(point[1], tr('line point'), -MAX_COORDINATE, MAX_COORDINATE);
      });
    }
    if (byteLength(JSON.stringify(element)) > MAX_ELEMENT_BYTES)
      throw new Error(tr('A whiteboard element is larger than 1 MB.'));
  }

  function byteLength(value) {
    return typeof TextEncoder === 'function' ? new TextEncoder().encode(value).length : value.length;
  }

  function sourceMetadata(source) {
    if (source == null) return null;
    if (!source || typeof source !== 'object' || Array.isArray(source))
      throw new Error(tr('Whiteboard source metadata is invalid.'));
    const kind = String(source.kind || '');
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(kind)) throw new Error(tr('Whiteboard source metadata needs a valid kind.'));
    const result = { kind };
    ['id', 'resourceId', 'path', 'url'].forEach((key) => {
      if (source[key] == null) return;
      const value = String(source[key]);
      if (value.length > 2048) throw new Error(tr('Whiteboard source metadata is too long.'));
      result[key] = value;
    });
    return result;
  }

  function add(scene, operation) {
    if (!Array.isArray(operation.elements) || !operation.elements.length)
      throw new Error(tr('Add at least one whiteboard element.'));
    if (scene.elements.length + operation.elements.length > MAX_ELEMENTS)
      throw new Error(tr('This whiteboard has reached its 10,000 element limit.'));

    const additions = operation.elements.map((element) => clone(element));
    const files = { ...scene.files };
    const incomingFiles = operation.files || {};
    if (!incomingFiles || typeof incomingFiles !== 'object' || Array.isArray(incomingFiles))
      throw new Error(tr('Whiteboard image data is invalid.'));
    Object.entries(incomingFiles).forEach(([id, file]) => {
      if (Object.prototype.hasOwnProperty.call(files, id)) throw new Error(tr('That whiteboard image ID is already in use.'));
      validateImageFile(id, file);
      files[id] = clone(file);
    });

    const ids = new Set(scene.elements.map((element) => element.id));
    const source = sourceMetadata(operation.source);
    additions.forEach((element) => {
      if (ids.has(element.id)) throw new Error(tr('That whiteboard element ID is already in use.'));
      validateElement(element, files);
      ids.add(element.id);
      if (source) {
        element.customData = { ...(element.customData || {}), notehubSource: clone(source) };
      }
    });
    const byId = new Map([...scene.elements, ...additions].map((element) => [element.id, element]));
    additions.forEach((element) => {
      [element.startBinding, element.endBinding].forEach((binding) => {
        if (!binding) return;
        const target = byId.get(binding.elementId);
        if (
          !target ||
          target.isDeleted ||
          target.id === element.id ||
          !['rectangle', 'diamond', 'ellipse', 'frame'].includes(target.type)
        )
          throw new Error(tr('A whiteboard arrow must bind to an existing shape. Read the scene again.'));
      });
    });
    scene.files = files;
    scene.elements.push(...additions);
    const addedIds = new Set(additions.map((element) => element.id));
    additions.forEach((element) => {
      [element.startBinding, element.endBinding].forEach((binding) => {
        if (!binding) return;
        const target = byId.get(binding.elementId),
          boundElements = Array.isArray(target.boundElements) ? target.boundElements : [];
        if (!boundElements.some((entry) => entry && entry.id === element.id))
          target.boundElements = [...boundElements, { id: element.id, type: element.type }];
        if (!addedIds.has(target.id)) bump(target);
      });
    });
  }

  function update(scene, operation) {
    if (!Array.isArray(operation.updates) || !operation.updates.length)
      throw new Error(tr('Choose at least one whiteboard element to update.'));
    const updated = new Set();
    operation.updates.forEach((entry) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry))
        throw new Error(tr('Whiteboard update data is invalid.'));
      const { id, patch } = entry;
      if (!id || updated.has(id)) throw new Error(tr('Whiteboard updates need unique element IDs.'));
      updated.add(id);
      const element = scene.elements.find((current) => current.id === id && !current.isDeleted);
      if (!element) throw new Error(tr('A whiteboard element no longer exists. Read the scene again.'));
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error(tr('Whiteboard update data is invalid.'));
      Object.keys(patch).forEach((key) => {
        if (!PATCH_FIELDS.has(key)) throw new Error(tr('This whiteboard property cannot be changed.'));
      });
      const next = { ...element, ...clone(patch) };
      validateElement(next, scene.files);
      bump(next);
      Object.assign(element, next);
    });
  }

  function remove(scene, operation) {
    if (!Array.isArray(operation.ids) || !operation.ids.length) throw new Error(tr('Choose at least one whiteboard element to remove.'));
    const ids = new Set();
    operation.ids.forEach((id) => {
      if (typeof id !== 'string' || !id || ids.has(id)) throw new Error(tr('Whiteboard element IDs must be unique.'));
      ids.add(id);
      const element = scene.elements.find((current) => current.id === id && !current.isDeleted);
      if (!element) throw new Error(tr('A whiteboard element no longer exists. Read the scene again.'));
    });

    let changed = true;
    while (changed) {
      changed = false;
      scene.elements.forEach((element) => {
        if (
          element.isDeleted ||
          ids.has(element.id) ||
          element.type !== 'arrow' ||
          ![element.startBinding, element.endBinding].some((binding) => binding && ids.has(binding.elementId))
        )
          return;
        ids.add(element.id);
        changed = true;
      });
    }

    scene.elements.forEach((element) => {
      if (ids.has(element.id)) {
        element.isDeleted = true;
        bump(element);
      } else if (Array.isArray(element.boundElements) && element.boundElements.some((entry) => entry && ids.has(entry.id))) {
        const remaining = element.boundElements.filter((entry) => !entry || !ids.has(entry.id));
        element.boundElements = remaining.length ? remaining : null;
        bump(element);
      }
    });
  }

  function replaceImage(scene, operation) {
    const element = scene.elements.find((current) => current.id === operation.id && !current.isDeleted);
    if (!element || element.type !== 'image') throw new Error(tr('The whiteboard image no longer exists. Read the scene again.'));
    const fileId = String(operation.fileId || '');
    if (!fileId || fileId.length > 128 || Object.prototype.hasOwnProperty.call(scene.files, fileId))
      throw new Error(tr('The replacement image ID is invalid or already in use.'));
    validateImageFile(fileId, operation.file);
    const source = sourceMetadata(operation.source);
    scene.files[fileId] = clone(operation.file);
    element.fileId = fileId;
    element.status = 'saved';
    element.version = Math.max(0, Number(element.version) || 0) + 1;
    element.versionNonce = Math.floor(Math.random() * 0x7fffffff);
    element.updated = Date.now();
    if (source) element.customData = { ...(element.customData || {}), notehubSource: clone(source) };
    validateElement(element, scene.files);
  }

  function apply(input, operation, options = {}) {
    const before = normalizeScene(input);
    if (!operation || typeof operation !== 'object' || Array.isArray(operation))
      throw new Error(tr('A whiteboard operation is required.'));

    if (operation.type === 'replace') {
      if (options.confirmedReplacement !== true)
        throw new Error(tr('Replacing this whiteboard requires explicit confirmation.'));
      return { scene: normalizeScene(operation.scene), undo: before };
    }

    const next = clone(before);
    if (operation.type === 'add') add(next, operation);
    else if (operation.type === 'update') update(next, operation);
    else if (operation.type === 'remove') remove(next, operation);
    else if (operation.type === 'replaceImage') replaceImage(next, operation);
    else throw new Error(tr('This whiteboard operation is not supported.'));

    return { scene: next, undo: before };
  }

  return { apply, normalizeScene, validateElement };
});
