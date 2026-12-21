// AI/MCP whiteboard tools use the same bounded, versioned scene operations as the editor.
const crypto = require('crypto');
const { str, num, bool, oneOf, arr, obj } = require('./schema');
const { clip, needItem } = require('./common');
const whiteboardOps = require('../../../../shared/whiteboardOps');

const MAX_COORDINATE = 1000000;
const MAX_ELEMENTS_PER_CALL = 50;
const ID_SCHEMA = {
  ...str('Stable element ID, using letters, numbers, dot, underscore, colon or hyphen.', {
    maxLength: 128,
    pattern: '^[A-Za-z0-9._:-]{1,128}$'
  })
};

function boundedNumber(description, minimum, maximum) {
  return { ...num(description), minimum, maximum };
}

function strictObject(properties, required = []) {
  return { ...obj(properties, required), additionalProperties: false };
}

function elementSchema() {
  return strictObject(
    {
      id: ID_SCHEMA,
      type: oneOf(['rectangle', 'diamond', 'ellipse', 'text'], 'Excalidraw element type.'),
      x: boundedNumber('Left position in whiteboard coordinates.', -MAX_COORDINATE, MAX_COORDINATE),
      y: boundedNumber('Top position in whiteboard coordinates.', -MAX_COORDINATE, MAX_COORDINATE),
      width: boundedNumber('Element width in whiteboard coordinates.', 1, MAX_COORDINATE),
      height: boundedNumber('Element height in whiteboard coordinates.', 1, MAX_COORDINATE),
      text: str('Text content, required for a text element.', { maxLength: 4000 }),
      fontSize: boundedNumber('Text font size.', 1, 200),
      textAlign: oneOf(['left', 'center', 'right'], 'Text alignment.'),
      verticalAlign: oneOf(['top', 'middle'], 'Vertical text alignment.'),
      strokeColor: str('Stroke color as transparent or #RRGGBB.', { pattern: '^(transparent|#[0-9a-fA-F]{6})$' }),
      backgroundColor: str('Fill color as transparent or #RRGGBB.', { pattern: '^(transparent|#[0-9a-fA-F]{6})$' }),
      fillStyle: oneOf(['solid', 'hachure', 'cross-hatch', 'zigzag', 'dots'], 'Shape fill style.'),
      strokeStyle: oneOf(['solid', 'dashed', 'dotted'], 'Shape stroke style.'),
      strokeWidth: boundedNumber('Shape stroke width.', 0, 100),
      roughness: boundedNumber('Shape roughness.', 0, 2),
      opacity: boundedNumber('Opacity from 0 to 100.', 0, 100),
      angle: boundedNumber('Rotation in degrees.', -360, 360)
    },
    ['id', 'type', 'x', 'y', 'width', 'height']
  );
}

function nonce() {
  return Math.floor(Math.random() * 0x7fffffff);
}

function makeElement(input) {
  if (input.type === 'text' && (typeof input.text !== 'string' || !input.text.trim()))
    throw new Error('Text elements need non-empty text.');
  if (input.type !== 'text' && input.text !== undefined)
    throw new Error('Add text as a separate text element.');
  if (input.x + input.width > MAX_COORDINATE || input.y + input.height > MAX_COORDINATE)
    throw new Error('Whiteboard element bounds are out of range.');

  const isText = input.type === 'text',
    fontSize = input.fontSize || 20,
    text = input.text || '';
  return {
    id: input.id,
    type: input.type,
    x: input.x,
    y: input.y,
    width: input.width,
    height: input.height,
    angle: input.angle || 0,
    strokeColor: input.strokeColor || '#1e1e1e',
    backgroundColor: input.backgroundColor || 'transparent',
    fillStyle: input.fillStyle || 'solid',
    strokeWidth: input.strokeWidth == null ? 1 : input.strokeWidth,
    strokeStyle: input.strokeStyle || 'solid',
    roughness: input.roughness == null ? 1 : input.roughness,
    opacity: input.opacity == null ? 100 : input.opacity,
    groupIds: [],
    frameId: null,
    roundness: null,
    seed: nonce(),
    version: 1,
    versionNonce: nonce(),
    isDeleted: false,
    boundElements: null,
    updated: Date.now(),
    link: null,
    locked: false,
    ...(isText
      ? {
          fontSize,
          fontFamily: 1,
          text,
          textAlign: input.textAlign || 'left',
          verticalAlign: input.verticalAlign || 'top',
          baseline: Math.round(fontSize * 0.8),
          containerId: null,
          originalText: text,
          lineHeight: 1.25
        }
      : {})
  };
}

function duplicateLibraryElements(input, x, y) {
  if (!Array.isArray(input) || !input.length || input.length > MAX_ELEMENTS_PER_CALL)
    throw new Error('Insert a library item with 1 to ' + MAX_ELEMENTS_PER_CALL + ' elements.');
  const ids = new Set();
  input.forEach((element) => {
    if (
      !element ||
      typeof element.id !== 'string' ||
      !element.id ||
      ids.has(element.id) ||
      !Number.isFinite(element.x) ||
      !Number.isFinite(element.y) ||
      !Number.isFinite(element.width) ||
      !Number.isFinite(element.height)
    )
      throw new Error('This library item has invalid IDs or geometry.');
    ids.add(element.id);
  });
  const minX = Math.min(...input.map((element) => element.x)),
    minY = Math.min(...input.map((element) => element.y)),
    idMap = new Map(input.map((element) => [element.id, crypto.randomUUID()])),
    groupMap = new Map();
  const groupId = (id) => {
    if (!groupMap.has(id)) groupMap.set(id, crypto.randomUUID());
    return groupMap.get(id);
  };
  const reference = (id) => {
    if (id == null) return id;
    if (!idMap.has(id)) throw new Error('This library item refers to an element outside itself.');
    return idMap.get(id);
  };

  return input.map((original) => {
    const element = JSON.parse(JSON.stringify(original));
    element.id = idMap.get(original.id);
    element.x = x + original.x - minX;
    element.y = y + original.y - minY;
    if (
      element.x < -MAX_COORDINATE ||
      element.y < -MAX_COORDINATE ||
      element.x + element.width > MAX_COORDINATE ||
      element.y + element.height > MAX_COORDINATE
    )
      throw new Error('The copied library item would extend beyond whiteboard bounds.');
    element.version = 1;
    element.versionNonce = nonce();
    element.updated = Date.now();
    element.isDeleted = false;
    element.groupIds = (original.groupIds || []).map(groupId);
    element.frameId = reference(original.frameId);
    if (original.containerId != null) element.containerId = reference(original.containerId);
    if (Array.isArray(original.boundElements))
      element.boundElements = original.boundElements.map((bound) => ({ ...bound, id: reference(bound.id) }));
    ['startBinding', 'endBinding'].forEach((key) => {
      if (original[key]) element[key] = { ...original[key], elementId: reference(original[key].elementId) };
    });
    return element;
  });
}

module.exports = function whiteboardTools({ repos, config, whiteboardImages }) {
  const { items, whiteboards, libraries } = repos;
  const requireEnabled = () => {
    if (config.data.whiteboardsEnabled === false)
      throw new Error('Whiteboards are switched off. Switch them on with set_setting (whiteboardsEnabled) if the user agrees.');
  };
  const requireBoard = (id) => {
    requireEnabled();
    const item = needItem(repos, id);
    if (item.type !== 'whiteboard') throw new Error('Item ' + id + ' is not a whiteboard.');
    return item;
  };
  const assertExpected = (state, args) => {
    if (state.workspace !== args.workspace)
      throw new Error('The workspace changed. Read the whiteboard scene again before editing.');
    if (state.version !== args.version)
      throw new Error('This whiteboard changed. Read the scene again before editing.');
  };
  const readScene = (args) => {
    const item = requireBoard(args.id),
      state = whiteboards.readState(item.id);
    assertExpected(state, args);
    return { item, state, scene: whiteboardOps.normalizeScene(state.json) };
  };
  const apply = (args, operation, result) => {
    const item = requireBoard(args.id),
      saved = whiteboards.applyOperation(item.id, operation, {
        workspace: args.workspace,
        version: args.version
      });
    items.touch(item.id);
    return {
      result: {
        whiteboardId: item.id,
        ...result,
        workspace: saved.workspace,
        version: saved.version
      },
      undo: () => {
        whiteboards.restore(item.id, saved.undo);
        items.touch(item.id);
      }
    };
  };
  const expectedProperties = {
    id: num('Whiteboard item ID.'),
    workspace: str('Workspace token returned by whiteboard_read_scene.'),
    version: str('Scene version returned by whiteboard_read_scene.')
  };
  const expectedRequired = ['id', 'workspace', 'version'];
  const patchSchema = strictObject({
    x: boundedNumber('New left position.', -MAX_COORDINATE, MAX_COORDINATE),
    y: boundedNumber('New top position.', -MAX_COORDINATE, MAX_COORDINATE),
    width: boundedNumber('New width.', 0, MAX_COORDINATE),
    height: boundedNumber('New height.', 0, MAX_COORDINATE),
    angle: boundedNumber('Rotation in degrees.', -360, 360),
    locked: bool('Whether the element is locked.'),
    text: str('New text content.', { maxLength: 10000 }),
    fontSize: boundedNumber('Text font size.', 1, 200),
    textAlign: oneOf(['left', 'center', 'right'], 'Text alignment.'),
    verticalAlign: oneOf(['top', 'middle'], 'Vertical text alignment.'),
    strokeColor: str('Stroke color as transparent or #RRGGBB.', { pattern: '^(transparent|#[0-9a-fA-F]{6})$' }),
    backgroundColor: str('Fill color as transparent or #RRGGBB.', { pattern: '^(transparent|#[0-9a-fA-F]{6})$' }),
    fillStyle: oneOf(['solid', 'hachure', 'cross-hatch', 'zigzag', 'dots'], 'Shape fill style.'),
    strokeStyle: oneOf(['solid', 'dashed', 'dotted'], 'Shape stroke style.'),
    strokeWidth: boundedNumber('Shape stroke width.', 0, 100),
    roughness: boundedNumber('Shape roughness.', 0, 2),
    opacity: boundedNumber('Opacity from 0 to 100.', 0, 100)
  });
  const updateSpec = strictObject({ id: ID_SCHEMA, patch: patchSchema }, ['id', 'patch']);
  const expectedPropertiesSchema = (properties) => ({ ...expectedProperties, ...properties });
  const expectedInput = (properties, required) =>
    strictObject(expectedPropertiesSchema(properties), [...expectedRequired, ...required]);

  return [
    {
      name: 'read_whiteboard_scene',
      risk: 'read',
      description:
        'Reads a selected whiteboard scene without returning embedded image bytes. Read the scene before editing; use elementIds for a selection or offset and limit to page through the full scene. The returned workspace and version tokens are required for every edit.',
      schema: strictObject(
        {
          id: expectedProperties.id,
          elementIds: { ...arr(str('Stable Excalidraw element ID.'), 'Only these selected elements.'), maxItems: 50 },
          offset: boundedNumber('First element to return when paging.', 0, 100000),
          limit: boundedNumber('Elements per page, up to 20.', 1, 20)
        },
        ['id']
      ),
      summary: (args) => 'Read whiteboard ' + args.id,
      run(args) {
        requireBoard(args.id);
        const state = whiteboards.readState(args.id),
          scene = whiteboardOps.normalizeScene(state.json),
          active = scene.elements.filter((element) => !element.isDeleted),
          selected = Array.isArray(args.elementIds)
            ? active.filter((element) => args.elementIds.includes(element.id))
            : active,
          offset = Math.floor(args.offset || 0),
          limit = Math.min(20, Math.max(1, Math.floor(args.limit || 10))),
          page = selected.slice(offset, offset + limit);
        const elements = page.map((element) => ({
          id: element.id,
          type: element.type,
          x: element.x,
          y: element.y,
          width: element.width,
          height: element.height,
          angle: element.angle || 0,
          ...(typeof element.text === 'string'
            ? { text: clip(element.text, 250), textLength: element.text.length }
            : {}),
          ...(element.type === 'image' ? { fileId: element.fileId, mimeType: scene.files[element.fileId]?.mimeType } : {}),
          ...(element.startBinding ? { startBindingId: element.startBinding.elementId } : {}),
          ...(element.endBinding ? { endBindingId: element.endBinding.elementId } : {}),
          ...(Array.isArray(element.boundElements)
            ? { boundElementIds: element.boundElements.filter((entry) => entry && typeof entry.id === 'string').map((entry) => entry.id) }
            : {}),
          ...(element.customData?.notehubSource?.kind
            ? { sourceKind: element.customData.notehubSource.kind }
            : {})
        }));
        return {
          result: {
            whiteboardId: args.id,
            title: needItem(repos, args.id).title,
            workspace: state.workspace,
            version: state.version,
            total: selected.length,
            offset,
            limit,
            hasMore: offset + page.length < selected.length,
            imageCount: Object.keys(scene.files).length,
            elements
          }
        };
      }
    },
    {
      name: 'add_whiteboard_elements',
      risk: 'write',
      description:
        'Adds 1 to 50 rectangle, diamond, ellipse or text elements to a whiteboard. Supply stable IDs and positions from the current scene; text is a separate element. Read the scene first and pass its workspace and version tokens.',
      schema: expectedInput(
        { elements: { ...arr(elementSchema(), 'Elements to add.'), minItems: 1, maxItems: MAX_ELEMENTS_PER_CALL } },
        ['elements']
      ),
      summary: (args) => 'Add ' + args.elements.length + ' elements to whiteboard ' + args.id,
      run(args) {
        const elements = args.elements.map(makeElement);
        return apply(args, { type: 'add', elements, source: { kind: 'ai' } }, { addedElementIds: elements.map((element) => element.id) });
      }
    },
    {
      name: 'update_whiteboard_elements',
      risk: 'write',
      description:
        'Moves or updates existing elements by stable ID. Supply only changed geometry, text or style fields. Read the scene first and pass its current workspace and version tokens.',
      schema: expectedInput(
        { updates: { ...arr(updateSpec, 'Element IDs and property patches.'), minItems: 1, maxItems: 100 } },
        ['updates']
      ),
      summary: (args) => 'Update ' + args.updates.length + ' elements on whiteboard ' + args.id,
      run(args) {
        return apply(args, { type: 'update', updates: args.updates }, { updatedElementIds: args.updates.map((entry) => entry.id) });
      }
    },
    {
      name: 'connect_whiteboard_elements',
      risk: 'write',
      description:
        'Connects two existing rectangle, diamond, ellipse or frame elements with one bound arrow. Read the scene first and pass its current workspace and version tokens.',
      schema: expectedInput(
        {
          fromElementId: ID_SCHEMA,
          toElementId: ID_SCHEMA,
          strokeColor: str('Arrow color as transparent or #RRGGBB.', { pattern: '^(transparent|#[0-9a-fA-F]{6})$' }),
          strokeWidth: boundedNumber('Arrow width.', 0, 100),
          strokeStyle: oneOf(['solid', 'dashed', 'dotted'], 'Arrow stroke style.')
        },
        ['fromElementId', 'toElementId']
      ),
      summary: (args) => 'Connect elements on whiteboard ' + args.id,
      run(args) {
        const { scene } = readScene(args),
          from = scene.elements.find((element) => element.id === args.fromElementId && !element.isDeleted),
          to = scene.elements.find((element) => element.id === args.toElementId && !element.isDeleted);
        if (!from || !to) throw new Error('A connected element no longer exists. Read the scene again.');
        if (from.id === to.id) throw new Error('Connect two different whiteboard elements.');
        const fromX = from.x + from.width / 2,
          fromY = from.y + from.height / 2,
          toX = to.x + to.width / 2,
          toY = to.y + to.height / 2;
        if (fromX === toX && fromY === toY)
          throw new Error('Move the elements apart before connecting them.');
        const x = Math.min(fromX, toX),
          y = Math.min(fromY, toY),
          width = Math.abs(toX - fromX),
          height = Math.abs(toY - fromY),
          elementId = crypto.randomUUID(),
          arrow = {
            id: elementId,
            type: 'arrow',
            x,
            y,
            width,
            height,
            angle: 0,
            strokeColor: args.strokeColor || '#1e1e1e',
            backgroundColor: 'transparent',
            fillStyle: 'solid',
            strokeWidth: args.strokeWidth == null ? 2 : args.strokeWidth,
            strokeStyle: args.strokeStyle || 'solid',
            roughness: 1,
            opacity: 100,
            groupIds: [],
            frameId: null,
            roundness: null,
            seed: nonce(),
            version: 1,
            versionNonce: nonce(),
            isDeleted: false,
            boundElements: null,
            updated: Date.now(),
            link: null,
            locked: false,
            points: [
              [fromX - x, fromY - y],
              [toX - x, toY - y]
            ],
            startBinding: { elementId: from.id, focus: 0, gap: 1 },
            endBinding: { elementId: to.id, focus: 0, gap: 1 },
            startArrowhead: null,
            endArrowhead: 'arrow'
          };
        return apply(
          args,
          { type: 'add', elements: [arrow], source: { kind: 'ai' } },
          { connected: [from.id, to.id], arrowId: elementId }
        );
      }
    },
    {
      name: 'remove_whiteboard_elements',
      risk: 'risky',
      description:
        'Removes 1 to 100 elements by stable ID. Connected arrows are removed with a shape. This always requires approval. Read the scene first and pass its current workspace and version tokens.',
      schema: expectedInput(
        { elementIds: { ...arr(str('Stable element ID to remove.'), 'Elements to remove.'), minItems: 1, maxItems: 100 } },
        ['elementIds']
      ),
      summary: (args) => 'Remove ' + args.elementIds.length + ' elements from whiteboard ' + args.id,
      run(args) {
        const { scene } = readScene(args),
          operation = { type: 'remove', ids: args.elementIds },
          preview = whiteboardOps.apply(scene, operation),
          removedElementIds = preview.scene.elements
            .filter((element, index) => !scene.elements[index].isDeleted && element.isDeleted)
            .map((element) => element.id);
        return apply(args, operation, { removedElementIds });
      }
    },
    {
      name: 'search_whiteboard_library',
      risk: 'read',
      description:
        'Searches enabled local Excalidraw libraries. Returns stable catalogId and libraryItemId values for insertion.',
      schema: obj({ query: str('Words in the item name or text.'), limit: boundedNumber('Maximum matches, up to 50.', 1, 50) }),
      summary: () => 'Searched local whiteboard libraries',
      run(args) {
        requireEnabled();
        const state = libraries.read(),
          query = String(args.query || '').trim().toLocaleLowerCase(),
          limit = Math.min(50, Math.max(1, Math.floor(args.limit || 20))),
          matches = [];
        state.catalogs
          .filter((catalog) => catalog.enabled)
          .forEach((catalog) => {
            (catalog.libraryItems || []).forEach((item) => {
              const text = item.elements.map((element) => element.text || '').join(' '),
                name = String(item.name || ''),
                searchable = (name + ' ' + text).toLocaleLowerCase();
              if (!query || searchable.includes(query))
                matches.push({
                  catalogId: catalog.id,
                  catalogName: catalog.name,
                  libraryItemId: item.id,
                  name: name || clip(text, 80),
                  elementCount: item.elements.length,
                  elementTypes: [...new Set(item.elements.map((element) => element.type))],
                  text: clip(text, 300)
                });
            });
          });
        return { result: { libraryVersion: state.version, total: matches.length, items: matches.slice(0, limit) } };
      }
    },
    {
      name: 'insert_whiteboard_library_item',
      risk: 'write',
      description:
        'Inserts a copy of a library item by its catalogId and libraryItemId. Use IDs returned by search_whiteboard_library. Items already on the canvas do not depend on the catalog. Read the whiteboard scene first and pass its workspace and version tokens.',
      schema: expectedInput(
        {
          catalogId: str('Catalog ID returned by search_whiteboard_library.'),
          libraryItemId: str('Stable item ID returned by search_whiteboard_library.'),
          libraryVersion: str('Library version returned by search_whiteboard_library.'),
          x: boundedNumber('Left position for the copied item.', -MAX_COORDINATE, MAX_COORDINATE),
          y: boundedNumber('Top position for the copied item.', -MAX_COORDINATE, MAX_COORDINATE)
        },
        ['catalogId', 'libraryItemId', 'libraryVersion']
      ),
      summary: (args) => 'Insert a local library item on whiteboard ' + args.id,
      run(args) {
        const state = libraries.read();
        if (state.version !== args.libraryVersion)
          throw new Error('The local libraries changed. Search again before inserting an item.');
        const catalog = state.catalogs.find((entry) => entry.id === args.catalogId && entry.enabled),
          item = catalog && (catalog.libraryItems || []).find((entry) => entry.id === args.libraryItemId);
        if (!item) throw new Error('That enabled library item no longer exists. Search again.');
        const elements = duplicateLibraryElements(item.elements, args.x || 0, args.y || 0);
        return apply(args, { type: 'add', elements, source: { kind: 'ai' } }, {
          catalogId: catalog.id,
          libraryItemId: item.id,
          addedElementIds: elements.map((element) => element.id)
        });
      }
    },
    {
      name: 'insert_whiteboard_image',
      risk: 'risky',
      description:
        'Inserts one image after approval. Choose a saved document by ID, provide a public image URL, or choose a local image in the file picker. URL downloads use the app public-network and image checks; vault documents need the whiteboard Insert image confirmation and cannot be copied through this tool.',
      schema: expectedInput(
        {
          sourceType: oneOf(['document', 'url', 'file'], 'Image source.'),
          documentId: num('Saved image document ID. Required for sourceType document.', { minimum: 1 }),
          url: str('Explicit public HTTP(S) image URL. Required for sourceType url.'),
          x: boundedNumber('Left position in whiteboard coordinates.', -MAX_COORDINATE, MAX_COORDINATE),
          y: boundedNumber('Top position in whiteboard coordinates.', -MAX_COORDINATE, MAX_COORDINATE)
        },
        ['sourceType']
      ),
      summary: (args) =>
        args.sourceType === 'document'
          ? 'Insert saved image document ' + args.documentId + ' on whiteboard ' + args.id
          : args.sourceType === 'url'
            ? 'Download and insert image from "' + clip(args.url, 100) + '" on whiteboard ' + args.id
            : 'Choose and insert a local image on whiteboard ' + args.id,
      async run(args) {
        if (!whiteboardImages) throw new Error('Whiteboard image insertion is unavailable.');
        const item = requireBoard(args.id);
        if (args.sourceType === 'document' && !Number.isSafeInteger(args.documentId))
          throw new Error('Choose a saved image document ID.');
        if (args.sourceType === 'url' && !args.url) throw new Error('Enter an explicit public image URL.');
        if (args.sourceType !== 'document' && args.documentId != null)
          throw new Error('Choose a document source or remove documentId.');
        if (args.sourceType !== 'url' && args.url != null) throw new Error('Choose a URL source or remove url.');
        const image =
          args.sourceType === 'document'
            ? await whiteboardImages.fromDocument(args.documentId, false)
            : args.sourceType === 'url'
              ? await whiteboardImages.download(args.url)
              : await whiteboardImages.pickLocal();
        if (!image) throw new Error('No image was selected. Nothing changed.');
        if (image.needsVaultConfirmation)
          throw new Error('Use Insert image on the whiteboard to confirm copying a vault image.');

        const fileId = crypto.randomUUID(),
          elementId = crypto.randomUUID(),
          scale = Math.min(1, 700 / image.width, 500 / image.height),
          width = Math.max(1, image.width * scale),
          height = Math.max(1, image.height * scale),
          file = { id: fileId, dataURL: image.dataURL, mimeType: image.mimeType, created: Date.now() },
          element = {
            id: elementId,
            type: 'image',
            x: args.x == null ? 0 : args.x,
            y: args.y == null ? 0 : args.y,
            width,
            height,
            angle: 0,
            strokeColor: 'transparent',
            backgroundColor: 'transparent',
            fillStyle: 'solid',
            strokeWidth: 1,
            strokeStyle: 'solid',
            roughness: 1,
            opacity: 100,
            groupIds: [],
            frameId: null,
            roundness: null,
            seed: nonce(),
            version: 1,
            versionNonce: nonce(),
            isDeleted: false,
            boundElements: null,
            updated: Date.now(),
            link: null,
            locked: false,
            fileId,
            status: 'saved',
            scale: [1, 1]
          };
        if (
          element.x < -MAX_COORDINATE ||
          element.y < -MAX_COORDINATE ||
          element.x + element.width > MAX_COORDINATE ||
          element.y + element.height > MAX_COORDINATE
        )
          throw new Error('The image would extend beyond whiteboard bounds.');
        const saved = apply(
          { ...args, id: item.id },
          { type: 'add', elements: [element], files: { [fileId]: file }, source: image.source },
          { elementId, image: { width: image.width, height: image.height, mimeType: image.mimeType } }
        );
        return saved;
      }
    }
  ];
};
