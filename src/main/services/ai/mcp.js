// Official MCP protocol and Streamable HTTP transport behind Note Hub's loopback, host and bearer-token restrictions.
// All tools still use the assistant's execute() path, including input normalization, approvals and undo.
const http = require('http');
const crypto = require('crypto');
const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { ListToolsRequestSchema, CallToolRequestSchema } = require('@modelcontextprotocol/sdk/types.js');

const MAX_BODY = 1024 * 1024;

module.exports = function createMcp({ tools, execute, keys, version }) {
  let server = null,
    port = 0,
    lastError = '',
    session = '';
  const connections = new Set();

  // The token is kept with the keys. Where protected storage is unavailable it only lives until the app closes.
  const store = (value) => {
    session = value;

    try {
      keys.set('mcp-token', value);
    } catch (error) {
      console.warn('The MCP token could not be saved to protected storage; it will be kept in memory for this session.');
    }
  };
  const token = () => {
    const value = keys.get('mcp-token') || session;

    if (value) return value;

    store(crypto.randomBytes(24).toString('hex'));
    return session;
  };
  const same = (a, b) => {
    const x = Buffer.from(String(a)),
      y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
  };
  const reply = (res, status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const text = (value) => (typeof value === 'string' ? value : JSON.stringify(value, null, 2));

  async function listener(req, res) {
    const host = String(req.headers.host || '').replace(/:\d+$/, '');

    if (!['127.0.0.1', 'localhost'].includes(host) || req.headers.origin !== undefined)
      return reply(res, 403, { error: 'Forbidden' });

    const auth = String(req.headers.authorization || '');

    if (!auth.startsWith('Bearer ') || !same(auth.slice(7), token())) return reply(res, 401, { error: 'Unauthorized' });

    if (req.method !== 'POST' || req.url.split('?')[0] !== '/mcp') return reply(res, 405, { error: 'Use POST /mcp' });

    // Legacy clients sent only JSON. The endpoint never opens an SSE channel, but the SDK negotiates both response types.
    const header = (name, value) => {
      req.headers[name] = value;
      for (let i = req.rawHeaders.length - 2; i >= 0; i -= 2)
        if (req.rawHeaders[i].toLowerCase() === name) req.rawHeaders.splice(i, 2);

      req.rawHeaders.push(name, value);
    };
    header('accept', 'application/json, text/event-stream');
    if (!req.headers['content-type']) header('content-type', 'application/json');

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
      maxRequestBodySize: MAX_BODY
    });
    // Low-level Server preserves the existing JSON Schemas and delegates normalization to execute(), not Zod.
    const protocol = new Server({ name: 'note-hub', version }, {
      capabilities: { tools: {} },
      instructions:
        'Note Hub keeps notes, tasks, tables and wikis as files on this computer. Call get_overview first. Changes may ask the user for approval in the Note Hub window.'
    });
    protocol.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: tools().map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.schema }))
    }));
    protocol.setRequestHandler(CallToolRequestSchema, async (request) => {
      const params = request.params;
      const out = await execute(params.name, params.arguments || {}, 'mcp');
      return { content: [{ type: 'text', text: text(out.error ? out.error : out.result) }], isError: !!out.error };
    });
    connections.add(protocol);
    let closed = false;
    const close = () => {
      if (closed) return;

      closed = true;
      connections.delete(protocol);
      protocol.close().catch((error) => console.warn('The MCP connection could not close:', error.message));
    };
    res.on('close', close);

    try {
      await protocol.connect(transport);
      await transport.handleRequest(req, res);
    } catch (error) {
      console.warn('The MCP request failed:', error.message);

      if (!res.headersSent) reply(res, 500, { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'MCP request failed.' } });
      else res.end();

      close();
    }
  }

  async function stop() {
    const current = server;
    server = null;
    const closed = current ? new Promise((resolve, reject) =>
      current.close((error) => error ? reject(error) : resolve())
    ) : Promise.resolve();
    await Promise.all([...connections].map((connection) => connection.close()));
    connections.clear();

    if (current) current.closeAllConnections();

    await closed;
  }

  return {
    status: () => ({ running: !!server, port: server ? port : 0, error: lastError }),
    info: () => ({ url: 'http://127.0.0.1:' + port + '/mcp', token: token() }),
    newToken() {
      store(crypto.randomBytes(24).toString('hex'));
    },
    async start(wanted) {
      await stop();
      lastError = '';
      return new Promise((resolve) => {
        const current = http.createServer(listener);
        current.on('error', (error) => {
          lastError = error.code === 'EADDRINUSE' ? 'Port ' + wanted + ' is already in use. Choose another.' : error.message;

          if (server === current) server = null;

          resolve(false);
        });
        current.listen(wanted, '127.0.0.1', () => {
          server = current;
          port = current.address().port;
          resolve(true);
        });
      });
    },
    stop
  };
};
