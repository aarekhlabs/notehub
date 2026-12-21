const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { EventEmitter, once } = require('node:events');
const createAi = require('../src/main/services/ai');
const whiteboardOps = require('../src/shared/whiteboardOps');

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/4L8AAAAASUVORK5CYII=';

function rectangle(id, x, y) {
  return {
    id,
    type: 'rectangle',
    x,
    y,
    width: 100,
    height: 60,
    angle: 0,
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 2,
    roughness: 1,
    opacity: 100,
    version: 1,
    versionNonce: 1,
    isDeleted: false,
    groupIds: [],
    frameId: null,
    boundElements: null,
    updated: 1,
    link: null,
    locked: false
  };
}

function replyText(response) {
  return response.content && response.content[0] ? response.content[0].text : '';
}

test('AI/MCP whiteboard tools use versioned operations, approvals, library copies, images and undo', { timeout: 15000 }, async (t) => {
  const scratch = path.join(__dirname, '.test-tmp'),
    workspacePath = path.join(scratch, 'whiteboard-ai-' + crypto.randomUUID()),
    userData = path.join(workspacePath, 'user-data'),
    events = new EventEmitter(),
    items = new Map([[1, { id: 1, type: 'whiteboard', title: 'Board' }]]);
  fs.mkdirSync(userData, { recursive: true });
  t.after(() => fs.rmSync(workspacePath, { recursive: true, force: true }));

  let scene = {
    type: 'excalidraw',
    version: 2,
    source: 'Note Hub',
    elements: [rectangle('shape-a', 0, 0), rectangle('shape-b', 200, 0)],
    appState: {},
    files: {}
  };
  let workspaceId = 'workspace-one';
  const workspaceToken = () =>
      crypto.createHash('sha256').update(path.resolve(workspacePath) + '\0' + workspaceId).digest('hex'),
    state = () => {
      const json = JSON.stringify(scene);
      return {
        json,
        workspace: workspaceToken(),
        version: crypto.createHash('sha256').update(json).digest('hex')
      };
    };
  let scheduled = 0;
  const repos = {
    items: {
      get: (id) => items.get(id),
      touch: () => {}
    },
    files: { schedule: () => scheduled++ },
    whiteboards: {
      readState: () => state(),
      applyOperation(id, operation, expected) {
        const current = state();
        if (expected.workspace !== current.workspace) throw new Error('The workspace changed.');
        if (expected.version !== current.version) throw new Error('The whiteboard changed.');
        const before = current.json;
        scene = whiteboardOps.apply(scene, operation).scene;
        const saved = state();
        return {
          workspace: saved.workspace,
          version: saved.version,
          undo: { json: before, workspace: saved.workspace, version: saved.version }
        };
      },
      restore(id, snapshot) {
        const current = state();
        if (snapshot.workspace !== current.workspace || snapshot.version !== current.version)
          throw new Error('The whiteboard changed.');
        scene = JSON.parse(snapshot.json);
      }
    },
    libraries: {
      read: () => ({
        version: 'library-v1',
        catalogs: [{
          id: 'catalog-1',
          name: 'Local',
          enabled: true,
          libraryItems: [{
            id: 'item-1',
            name: 'Bound pair',
            elements: [
              { ...rectangle('library-a', 0, 0), boundElements: [{ id: 'library-arrow', type: 'arrow' }] },
              rectangle('library-b', 200, 0),
              {
                id: 'library-arrow',
                type: 'arrow',
                x: 50,
                y: 30,
                width: 200,
                height: 0,
                points: [[0, 0], [200, 0]],
                startBinding: { elementId: 'library-a', focus: 0, gap: 1 },
                endBinding: { elementId: 'library-b', focus: 0, gap: 1 },
                version: 1,
                versionNonce: 1,
                isDeleted: false,
                boundElements: null
              }
            ]
          }]
        }]
      })
    }
  };
  const imageCalls = [],
    whiteboardImages = {
      async fromDocument(id, allowVault) {
        imageCalls.push({ id, allowVault });
        if (id === 10) return { needsVaultConfirmation: true };
        return {
          dataURL: png,
          mimeType: 'image/png',
          width: 1,
          height: 1,
          source: { kind: 'image', resourceId: 'document-' + id, id: String(id) }
        };
      },
      async download() {
        throw new Error('Network access is not available in this test.');
      },
      async pickLocal() {
        return null;
      }
    };
  const config = {
      baseDir: workspacePath,
      workspaceId,
      workspace: { name: 'Test' },
      data: { ai: { history: 'session' }, whiteboardsEnabled: true },
      save(patch) {
        Object.assign(this.data, patch);
      }
    },
    safeStorage = {
      isEncryptionAvailable: () => true,
      encryptString: (value) => Buffer.from(value),
      decryptString: (value) => value.toString()
    },
    ai = createAi({
      app: { getPath: () => userData, getVersion: () => '0.1.0' },
      safeStorage,
      config,
      repos,
      templates: {},
      whiteboardImages,
      send(channel, event) {
        if (channel === 'ai:event' && event && event.type === 'confirm') events.emit('confirm', event.action);
      }
    });
  const reservation = http.createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise((resolve) => reservation.close(resolve));
  t.after(async () => {
    ai.stop();
    await ai.configure({ mcp: { enabled: false } });
  });
  await ai.configure({ mcp: { enabled: true, port } });
  const info = ai.mcpInfo(),
    call = async (name, args) => {
      const response = await new Promise((resolve, reject) => {
        const req = http.request(info.url, {
          method: 'POST',
          headers: { authorization: 'Bearer ' + info.token }
        }, (res) => {
          let body = '';
          res.on('data', (chunk) => { body += chunk; });
          res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(body) }));
          res.on('error', reject);
        });
        req.on('error', reject);
        req.end(JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: args }
        }));
      });
      assert.equal(response.status, 200);
      return response.body.result;
    },
    parsed = (response) => {
      const text = replyText(response);
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    },
    approvedCall = async (name, args, approve = true) => {
      const confirmation = once(events, 'confirm'),
        pending = call(name, args),
        [action] = await confirmation;
      ai.confirm(action.id, approve);
      return pending;
    },
    read = async (options = {}) => parsed(await call('read_whiteboard_scene', { id: 1, ...options }));

  const listed = await new Promise((resolve, reject) => {
    const req = http.request(info.url, { method: 'POST', headers: { authorization: 'Bearer ' + info.token } }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve(JSON.parse(body)));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }));
  });
  const toolNames = listed.result.tools.map((tool) => tool.name);
  for (const name of [
    'read_whiteboard_scene',
    'add_whiteboard_elements',
    'update_whiteboard_elements',
    'connect_whiteboard_elements',
    'remove_whiteboard_elements',
    'search_whiteboard_library',
    'insert_whiteboard_library_item',
    'insert_whiteboard_image'
  ])
    assert.ok(toolNames.includes(name), 'registered ' + name);

  const firstPage = await read({ limit: 1 });
  assert.equal(firstPage.total, 2);
  assert.equal(firstPage.elements[0].id, 'shape-a');
  assert.equal(firstPage.hasMore, true);
  const secondPage = await read({ offset: 1, limit: 1 });
  assert.equal(secondPage.elements[0].id, 'shape-b');

  await ai.configure({ writeMode: 'ask-all' });
  const beforeAdd = JSON.stringify(scene),
    addPending = approvedCall('add_whiteboard_elements', {
      id: 1,
      workspace: firstPage.workspace,
      version: firstPage.version,
      elements: [{ id: 'shape-c', type: 'rectangle', x: 400, y: 0, width: 100, height: 60 }]
    });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(JSON.stringify(scene), beforeAdd, 'ask-all does not write before approval');
  assert.equal(parsed(await addPending).whiteboardId, 1);
  let current = await read();
  const addTokens = { id: 1, workspace: current.workspace, version: current.version };

  const updated = await call('update_whiteboard_elements', {
    ...addTokens,
    updates: [{ id: 'shape-c', patch: { x: 450, unexpected: true } }]
  });
  assert.equal(updated.isError, true, 'unknown patch values are rejected by the schema');
  current = await read();
  const updatedResponse = await approvedCall('update_whiteboard_elements', {
    id: 1,
    workspace: current.workspace,
    version: current.version,
    updates: [{ id: 'shape-c', patch: { x: 450 } }]
  });
  assert.equal(updatedResponse.isError, false);
  current = await read();
  const connectResponse = await approvedCall('connect_whiteboard_elements', {
    id: 1,
    workspace: current.workspace,
    version: current.version,
    fromElementId: 'shape-a',
    toElementId: 'shape-b'
  });
  assert.equal(connectResponse.isError, false);
  const connected = parsed(connectResponse),
    arrowId = connected.arrowId;
  assert.ok(scene.elements.find((element) => element.id === 'shape-a').boundElements.some((element) => element.id === arrowId));
  assert.equal(scene.elements.find((element) => element.id === arrowId).endBinding.elementId, 'shape-b');

  const staleState = current;
  await ai.configure({ writeMode: 'ask-risky' });
  const stale = await call('add_whiteboard_elements', {
    id: 1,
    workspace: staleState.workspace,
    version: staleState.version,
    elements: [{ id: 'stale-shape', type: 'ellipse', x: 500, y: 0, width: 80, height: 50 }]
  });
  assert.equal(stale.isError, true);
  assert.match(replyText(stale), /changed|scene/i);
  assert.equal(scene.elements.some((element) => element.id === 'stale-shape'), false);

  current = await read();
  const beforeDeniedRemoval = JSON.stringify(scene),
    denied = await approvedCall(
      'remove_whiteboard_elements',
      { id: 1, workspace: current.workspace, version: current.version, elementIds: ['shape-a'] },
      false
    );
  assert.equal(denied.isError, true);
  assert.equal(JSON.stringify(scene), beforeDeniedRemoval);

  current = await read();
  const removed = parsed(await approvedCall('remove_whiteboard_elements', {
    id: 1,
    workspace: current.workspace,
    version: current.version,
    elementIds: ['shape-a']
  }));
  assert.deepEqual(new Set(removed.removedElementIds), new Set(['shape-a', arrowId]));
  assert.equal(scene.elements.find((element) => element.id === 'shape-a').isDeleted, true);
  assert.equal(scene.elements.find((element) => element.id === arrowId).isDeleted, true);
  assert.equal(scene.elements.find((element) => element.id === 'shape-b').boundElements, null);

  const found = parsed(await call('search_whiteboard_library', { query: 'bound', limit: 10 }));
  assert.equal(found.items[0].catalogId, 'catalog-1');
  current = await read();
  const beforeLibraryInsert = JSON.stringify(scene),
    inserted = parsed(await call('insert_whiteboard_library_item', {
      id: 1,
      workspace: current.workspace,
      version: current.version,
      catalogId: found.items[0].catalogId,
      libraryItemId: found.items[0].libraryItemId,
      libraryVersion: found.libraryVersion,
      x: 500,
      y: 100
    }));
  assert.equal(inserted.addedElementIds.length, 3);
  const insertedIds = new Set(inserted.addedElementIds);
  assert.equal(insertedIds.has('library-a'), false);
  const copiedArrow = scene.elements.find((element) => insertedIds.has(element.id) && element.type === 'arrow');
  assert.ok(insertedIds.has(copiedArrow.startBinding.elementId));
  assert.ok(insertedIds.has(copiedArrow.endBinding.elementId));
  await ai.undo(ai.undoList()[0].id);
  assert.equal(JSON.stringify(scene), beforeLibraryInsert, 'one undo restores the exact pre-insert scene');

  current = await read();
  const beforeVaultAttempt = JSON.stringify(scene),
    vaultInsert = await approvedCall('insert_whiteboard_image', {
      id: 1,
      workspace: current.workspace,
      version: current.version,
      sourceType: 'document',
      documentId: 10
    });
  assert.equal(vaultInsert.isError, true);
  assert.match(replyText(vaultInsert), /Insert image|vault/i);
  assert.deepEqual(imageCalls.at(-1), { id: 10, allowVault: false });
  assert.equal(JSON.stringify(scene), beforeVaultAttempt);

  current = await read();
  const imageInsert = parsed(await approvedCall('insert_whiteboard_image', {
    id: 1,
    workspace: current.workspace,
    version: current.version,
    sourceType: 'document',
    documentId: 11,
    x: 300,
    y: 200
  }));
  assert.equal(imageInsert.image.mimeType, 'image/png');
  const imageElement = scene.elements.find((element) => element.id === imageInsert.elementId);
  assert.ok(imageElement);
  assert.equal(scene.files[imageElement.fileId].dataURL, png);
  const imageRead = await read({ elementIds: [imageElement.id] });
  assert.equal(JSON.stringify(imageRead).includes(png), false, 'scene reads do not disclose embedded image bytes');
  const beforeImageUndo = JSON.stringify(scene);
  await ai.undo(ai.undoList()[0].id);
  assert.notEqual(JSON.stringify(scene), beforeImageUndo);
  assert.equal(scene.elements.some((element) => element.id === imageElement.id), false);

  current = await read();
  workspaceId = 'workspace-two';
  const staleWorkspace = await call('add_whiteboard_elements', {
    id: 1,
    workspace: current.workspace,
    version: current.version,
    elements: [{ id: 'wrong-workspace', type: 'rectangle', x: 10, y: 500, width: 40, height: 40 }]
  });
  assert.equal(staleWorkspace.isError, true);
  assert.match(replyText(staleWorkspace), /workspace changed/i);
  assert.equal(scene.elements.some((element) => element.id === 'wrong-workspace'), false);
  assert.ok(scheduled >= 7, 'approved changes and undo are scheduled through the shared AI execution path');
});
