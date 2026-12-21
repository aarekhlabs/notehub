const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once, EventEmitter } = require('node:events');
const createMcp = require('../src/main/services/ai/mcp');
const createAi = require('../src/main/services/ai');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');

function request(info, message, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(info.url, {
      method: options.method || 'POST',
      headers: { authorization: 'Bearer ' + info.token, ...options.headers }
    }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body: body ? JSON.parse(body) : null }));
      res.on('error', reject);
    });
    req.on('error', (error) => {
      error.message += ' during ' + (options.method || 'POST') + ' ' + new URL(info.url).pathname + ' ' +
        (typeof message === 'string' ? message.slice(0, 80) : JSON.stringify(message).slice(0, 80));
      reject(error);
    });
    req.end(options.method === 'GET' ? undefined : typeof message === 'string' ? message : JSON.stringify(message));
  });
}

const rpc = (method, params, id = 1) => ({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) });
function keys() {
  const data = new Map();
  return { get: (key) => data.get(key), set: (key, value) => data.set(key, value) };
}

test('SDK transport preserves legacy JSON POST, authentication, loopback restrictions, batches and token rotation', async (t) => {
  const calls = [],
    tools = [{ name: 'read_note', description: 'Read a note.', schema: { type: 'object', properties: {} } }];
  const mcp = createMcp({
    tools: () => tools, keys: keys(), version: '0.1.0',
    execute: async (...args) => { calls.push(args); return { result: { title: 'Plan' } }; }
  });
  t.after(() => mcp.stop());
  assert.equal(await mcp.start(0), true);
  const info = mcp.info();
  assert.ok(info.url.startsWith('http://127.0.0.1:'));
  assert.equal((await request(info, rpc('ping'))).status, 200);
  for (const headers of [
    { authorization: '' }, { authorization: 'Bearer wrong' }
  ]) assert.equal((await request(info, rpc('tools/call', { name: 'read_note' }), { headers })).status, 401);
  for (const headers of [
    { host: 'outside.example' }, { origin: 'http://localhost' }, { origin: '' }
  ]) assert.equal((await request(info, rpc('tools/call', { name: 'read_note' }), { headers })).status, 403);
  assert.equal(calls.length, 0);
  assert.equal((await request(info, rpc('ping'), { method: 'GET' })).status, 405);
  assert.equal((await request({ ...info, url: info.url.replace('/mcp', '/other') }, rpc('ping'))).status, 405);
  const listed = await request(info, rpc('tools/list'));
  assert.deepEqual(listed.body.result.tools, tools.map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.schema })));
  const result = await request(info, rpc('tools/call', { name: 'read_note', arguments: { title: 'x' } }));
  assert.equal(result.body.result.content[0].text, '{\n  "title": "Plan"\n}');
  assert.deepEqual(calls[0], ['read_note', { title: 'x' }, 'mcp']);
  const batch = await request(info, [rpc('ping', null, 2), rpc('tools/list', null, 3)]);
  assert.deepEqual(batch.body.map((message) => message.id).sort(), [2, 3]);
  const notification = await request(info, { jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(notification.status, 202);
  assert.equal(notification.body, null);
  assert.equal((await request(info, '{bad')).status, 400);
  assert.equal((await request(info, 'null')).status, 400);
  assert.equal((await request(info, rpc('unknown'))).body.error.code, -32601);
  const before = calls.length;
  assert.equal((await request(info, JSON.stringify(rpc('tools/call', { name: 'read_note', arguments: { body: 'x'.repeat(1024 * 1024) } })))).status, 413);
  assert.equal(calls.length, before);
  mcp.newToken();
  assert.equal((await request(info, rpc('ping'))).status, 401);
  assert.equal((await request(mcp.info(), rpc('ping'))).status, 200);
  assert.equal(await mcp.start(mcp.status().port), true, 'restart on the same port must wait for the old listener to close');
});

test('official MCP client negotiates initialize and calls the same existing tools', async (t) => {
  const mcp = createMcp({
    tools: () => [{ name: 'read_note', description: 'Read a note.', schema: { type: 'object', properties: {} } }],
    execute: async () => ({ result: 'Ready' }), keys: keys(), version: '0.1.0'
  });
  assert.equal(await mcp.start(0), true);
  const info = mcp.info(),
    client = new Client({ name: 'notehub-test', version: '1.0.0' });
  t.after(async () => { await client.close(); await mcp.stop(); });
  await client.connect(new StreamableHTTPClientTransport(new URL(info.url), {
    requestInit: { headers: { authorization: 'Bearer ' + info.token } }
  }));
  assert.equal(client.getServerVersion().name, 'note-hub');
  assert.deepEqual(client.getServerCapabilities(), { tools: {} });
  assert.match(client.getInstructions(), /approval/);
  assert.equal((await client.listTools()).tools[0].name, 'read_note');
  assert.equal((await client.callTool({ name: 'read_note' })).content[0].text, 'Ready');
});

test('MCP reports occupied ports and retains in-memory authentication when protected storage is unavailable', async (t) => {
  const reservation = http.createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  t.after(() => new Promise((resolve) => reservation.close(resolve)));
  const mcp = createMcp({
    tools: () => [], execute: async () => ({ result: true }), version: '0.1.0',
    keys: { get: () => '', set: () => { throw new Error('No protected storage'); } }
  });
  t.after(() => mcp.stop());
  assert.equal(await mcp.start(port), false);
  assert.equal(mcp.status().running, false);
  assert.match(mcp.status().error, /already in use/);
  assert.equal(await mcp.start(0), true);
  const info = mcp.info();
  assert.equal(mcp.info().token, info.token);
  assert.equal((await request(info, rpc('ping'))).status, 200);
  mcp.newToken();
  assert.equal((await request(info, rpc('ping'))).status, 401);
  assert.equal((await request(mcp.info(), rpc('ping'))).status, 200);
});

test('MCP calls retain Ajv normalization, app restrictions, approval/decline, scheduling and exact undo', { timeout: 15000 }, async (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-ai-integration-')),
    events = [],
    items = new Map(),
    confirmations = new EventEmitter();
  let nextId = 1, scheduled = 0;
  const repos = {
    items: {
      get: (id) => items.get(id),
      create: (args) => {
        const item = { ...args, id: nextId++, type: args.type || 'note', tags: args.tags || [] };
        items.set(item.id, item);
        return item;
      },
      update: (id, patch) => {
        const item = { ...items.get(id), ...patch };
        items.set(id, item);
        return item;
      }
    },
    removeItem: (id) => items.delete(id),
    files: { schedule: () => { scheduled++; } },
    tree: {}, tasks: {}, taxonomy: {}, tables: {}, wiki: {}
  };
  const config = { baseDir: temp, workspace: { name: 'Test' }, data: { ai: { history: 'session' } } };
  config.save = (patch) => { Object.assign(config.data, patch); };
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(value),
    decryptString: (value) => value.toString()
  };
  const ai = createAi({
    app: { getPath: () => temp, getVersion: () => '0.1.0' },
    safeStorage, config, repos, templates: {},
    send: (channel, event) => {
      events.push({ channel, event });
      if (event && event.type === 'confirm') confirmations.emit('confirm', event.action);
    }
  });
  const reservation = http.createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise((resolve) => reservation.close(resolve));
  t.after(async () => { ai.stop(); await ai.configure({ mcp: { enabled: false } }); fs.rmSync(temp, { recursive: true, force: true }); });
  await ai.configure({ mcp: { enabled: true, port } });
  const info = ai.mcpInfo();
  const call = async (name, args) => (await request(info, rpc('tools/call', { name, arguments: args }))).body.result;
  const invalid = await call('create_item', { title: 'Bad', tags: '[1]' });
  assert.equal(invalid.isError, true);
  assert.match(invalid.content[0].text, /tags.0.*text/);
  assert.equal(items.size, 0);
  await ai.configure({ writeMode: 'read-only' });
  assert.equal((await call('create_item', { title: 'No change' })).isError, true);
  assert.equal(items.size, 0);
  await ai.configure({ writeMode: 'ask-all' });
  const confirmation = once(confirmations, 'confirm');
  const pending = call('create_item', { title: 'Plan', body: 'Original', tags: '["work"]' });
  const [approval] = await confirmation;
  assert.equal(items.size, 0, 'no writes before approval');
  assert.equal(approval.source, 'mcp');
  ai.confirm(approval.id, true);
  assert.equal((await pending).isError, false);
  assert.deepEqual(items.get(1).tags, ['work']);
  assert.equal(scheduled, 1);
  assert.equal(ai.undoList()[0].source, 'mcp');
  await ai.undo(ai.undoList()[0].id);
  assert.equal(items.size, 0);
  assert.equal(scheduled, 2);
  await ai.configure({ writeMode: 'ask-risky' });
  await call('create_item', { title: 'Keep', body: 'Original' });
  await call('append_to_item', { id: 2, text: 'Added' });
  assert.equal(items.get(2).body, 'Original\n\nAdded');
  await ai.undo(ai.undoList()[0].id);
  assert.equal(items.get(2).body, 'Original');
  events.length = 0;
  const deleteConfirmation = once(confirmations, 'confirm');
  const deletion = call('delete_item', { id: 2 });
  const [deleteApproval] = await deleteConfirmation;
  ai.confirm(deleteApproval.id, false);
  assert.equal((await deletion).isError, true);
  assert.ok(items.has(2));
  assert.equal((await call('set_setting', { key: 'baseDir', value: '/tmp' })).isError, true);
  items.set(3, { id: 3, type: 'document', title: 'Private', document: { storage_mode: 'vault' } });
  assert.match((await call('read_item', { id: 3 })).content[0].text, /vault/);
  assert.equal((await call('create_table', { title: 'Off', fields: [] })).isError, true);
  // Settings > Features > AI assistant off stops the server even though MCP is still set to run; on starts it again.
  config.data.aiEnabled = false;
  await ai.start();
  assert.equal(ai.status().mcp.running, false);
  await assert.rejects(request(info, rpc('tools/list')));
  config.data.aiEnabled = true;
  await ai.start();
  assert.equal(ai.status().mcp.running, true);
});
