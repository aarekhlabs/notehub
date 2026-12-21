const test = require('node:test');
const assert = require('node:assert');
const AI = require('../src/shared/ai');
const createTools = require('../src/main/services/ai/tools');
const { check, coerceArgs } = require('../src/main/services/ai/tools/schema');

const tools = [
  {
    name: 'make_note',
    description: 'Makes a note.',
    schema: { type: 'object', properties: { title: { type: 'string', description: 'Title.' }, count: { type: 'number' } }, required: ['title'] }
  }
];
const base = { model: 'm', system: 'be brief', tools, key: 'k', baseUrl: '' };
const transcript = [
  { role: 'user', text: 'Make a note called Plan' },
  { role: 'assistant', text: 'Sure.', calls: [{ id: 'c1', name: 'make_note', args: { title: 'Plan' } }] },
  { role: 'tool', results: [{ id: 'c1', name: 'make_note', content: '{"id":4}', error: false }] }
];

test('ai settings: defaults, one active provider, unknown values fall back', () => {
  const s = AI.normalize({ active: 'nope', writeMode: 'x', mcp: { port: 10 } });
  assert.strictEqual(s.active, null);
  assert.strictEqual(s.writeMode, 'ask-risky');
  assert.strictEqual(s.mcp.port, 1024);
  assert.deepStrictEqual(Object.keys(s.providers).sort(), ['anthropic', 'compatible', 'gemini', 'openai']);
  const m = AI.merge(s, { active: 'openai', providers: { openai: { model: 'x' } } });
  assert.strictEqual(m.active, 'openai');
  assert.strictEqual(m.providers.openai.model, 'x');
  assert.strictEqual(m.providers.anthropic.model, '');
});

test('anthropic request and reply', () => {
  const r = AI.buildRequest('anthropic', { ...base, transcript });
  assert.match(r.url, /api\.anthropic\.com\/v1\/messages$/);
  assert.strictEqual(r.headers['x-api-key'], 'k');
  assert.strictEqual(r.body.messages[1].content[1].type, 'tool_use');
  assert.strictEqual(r.body.messages[2].content[0].type, 'tool_result');
  assert.strictEqual(r.body.tools[0].input_schema.required[0], 'title');
  const out = AI.parseResponse('anthropic', {
    content: [{ type: 'text', text: 'Done' }, { type: 'tool_use', id: 'x', name: 'make_note', input: { title: 'A' } }],
    usage: { input_tokens: 5, output_tokens: 2 }
  });
  assert.strictEqual(out.text, 'Done');
  assert.deepStrictEqual(out.calls[0], { id: 'x', name: 'make_note', args: { title: 'A' } });
  assert.deepStrictEqual(out.usage, { input: 5, output: 2 });
});

test('openai-compatible request and reply, key optional', () => {
  const r = AI.buildRequest('compatible', { ...base, key: '', baseUrl: 'http://localhost:11434/v1/', transcript });
  assert.strictEqual(r.url, 'http://localhost:11434/v1/chat/completions');
  assert.strictEqual(r.headers.authorization, undefined);
  assert.strictEqual(r.body.messages[0].role, 'system');
  assert.strictEqual(r.body.messages[2].tool_calls[0].function.arguments, '{"title":"Plan"}');
  assert.strictEqual(r.body.messages[3].role, 'tool');
  const out = AI.parseResponse('openai', {
    choices: [{ message: { content: null, tool_calls: [{ id: 'c', function: { name: 'make_note', arguments: '{"title":"B"}' } }] } }],
    usage: { prompt_tokens: 7, completion_tokens: 1 }
  });
  assert.deepStrictEqual(out.calls[0].args, { title: 'B' });
  assert.strictEqual(out.usage.input, 7);
  assert.deepStrictEqual(AI.parseResponse('openai', { choices: [{ message: { content: 'Hi', tool_calls: [{ function: { name: 'a', arguments: '{oops' } }] } }] }).calls[0].args, {});
});

test('gemini request uses upper-case types and keeps raw calls', () => {
  const r = AI.buildRequest('gemini', { ...base, transcript });
  assert.match(r.url, /models\/m:generateContent$/);
  assert.strictEqual(r.headers['x-goog-api-key'], 'k');
  assert.strictEqual(r.body.tools[0].functionDeclarations[0].parameters.type, 'OBJECT');
  assert.strictEqual(r.body.contents[2].parts[0].functionResponse.name, 'make_note');
  const out = AI.parseResponse('gemini', {
    candidates: [{ content: { parts: [{ text: 'ok' }, { functionCall: { name: 'make_note', args: { title: 'C' } }, thoughtSignature: 's' }] } }],
    usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 4 }
  });
  assert.strictEqual(out.calls[0].raw.thoughtSignature, 's');
  assert.throws(() => AI.parseResponse('gemini', { promptFeedback: { blockReason: 'SAFETY' } }), /SAFETY/);
});

test('model lists and error messages', () => {
  assert.deepStrictEqual(AI.parseModels('openai', { data: [{ id: 'b' }, { id: 'a' }] }), ['a', 'b']);
  assert.deepStrictEqual(
    AI.parseModels('gemini', { models: [{ name: 'models/g1', supportedGenerationMethods: ['generateContent'] }, { name: 'models/e', supportedGenerationMethods: ['embed'] }] }),
    ['g1']
  );
  assert.match(AI.errorMessage('openai', { error: { message: 'bad key' } }, 401), /rejected the key/);
});

test('all providers send multiple images and preserve legacy text-only request shapes', () => {
  const images = [{ mime: 'image/png', data: 'YWJj' }, { mime: 'image/jpeg', data: 'ZGVm' }];
  for (const id of ['anthropic', 'openai', 'compatible', 'gemini']) {
    const request = AI.buildRequest(id, { ...base, transcript: [{ role: 'user', text: 'Compare', images }] });
    if (id === 'anthropic') {
      assert.deepStrictEqual(request.body.messages[0].content.slice(1), images.map((image) => ({
        type: 'image', source: { type: 'base64', media_type: image.mime, data: image.data }
      })));
    } else if (id === 'gemini') {
      assert.deepStrictEqual(request.body.contents[0].parts.slice(1), images.map((image) => ({
        inlineData: { mimeType: image.mime, data: image.data }
      })));
    } else {
      assert.deepStrictEqual(request.body.messages[1].content.slice(1), images.map((image) => ({
        type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.data}` }
      })));
      assert.strictEqual(AI.buildRequest(id, { ...base, transcript: [{ role: 'user', text: 'Hello' }] })
        .body.messages[1].content, 'Hello');
    }
    const onlyImages = AI.buildRequest(id, { ...base, transcript: [{ role: 'user', text: '', images }] });
    const parts = id === 'gemini' ? onlyImages.body.contents[0].parts :
      onlyImages.body.messages[id === 'anthropic' ? 0 : 1].content;
    assert.strictEqual(parts.length, 2);
    assert.strictEqual(request.body.tools.length > 0, true);
  }
  assert.throws(() => AI.buildRequest('unknown', { ...base, transcript }), /Unsupported/);
  assert.throws(() => AI.buildRequest('openai', {
    ...base, model: 'gpt-3.5-turbo', transcript: [{ role: 'user', text: '', images }]
  }), /does not support images/);
  assert.throws(() => AI.buildRequest('compatible', {
    ...base, supportsImages: false, transcript: [{ role: 'user', text: '', images }]
  }), /does not support images/);
});

test('tool inputs are checked', () => {
  const s = tools[0].schema;
  assert.strictEqual(check(s, { title: 'x' }), '');
  assert.match(check(s, {}), /Missing "title"/);
  assert.match(check(s, { title: 3 }), /must be text/);
  assert.match(check(s, { title: 'x', count: 'a' }), /must be a number/);
});

test('Ajv preserves optional nulls, empty clearing values, unknown properties and provider JSON normalization', () => {
  const list = createTools({ repos: {}, config: { data: {} }, templates: {} });
  const update = list.find((tool) => tool.name === 'update_item').schema;
  const input = { id: 0, title: '', body: '', due: '', done: false, listId: null, tags: [], unknown: 'unchanged' };
  const copy = structuredClone(input);
  assert.strictEqual(check(update, input), '');
  assert.deepStrictEqual(input, copy);
  for (const value of [undefined, null, '']) assert.match(check(update, { id: value }), /Missing "id"/);
  assert.match(check(update, { id: '2' }), /must be a number/);
  assert.match(check(update, { id: NaN }), /must be a number/);
  assert.match(check(update, { id: Infinity }), /must be a number/);
  assert.match(check(update, { id: 2, done: 'false' }), /must be true or false/);
  assert.match(check(update, { id: 2, tags: [1] }), /tags.0.*text/);
  const table = list.find((tool) => tool.name === 'create_table').schema;
  const raw = { title: 'Budget', fields: '[{"label":"Amount","type":"number"}]', rows: ['{"Amount":0}', '{"Amount":12}'] };
  const args = coerceArgs(table, raw);
  assert.strictEqual(check(table, args), '');
  assert.strictEqual(typeof raw.fields, 'string', 'normalization must not mutate provider arguments');
  assert.match(check(table, { title: 'Budget', fields: [{ type: 'number' }] }), /Missing "fields.0.label"/);
  assert.match(check(table, { title: 'Budget', fields: [{ label: 'Amount', type: 'invalid' }] }), /fields.0.type.*one of/);
  assert.match(check(table, { title: 'Budget', fields: [{ label: 'Amount', type: 'number' }], rows: ['invalid'] }), /rows.0.*object/);
  assert.match(check(table, coerceArgs(table, { title: 'Budget', fields: '{bad' })), /fields.*list/);
  const setting = list.find((tool) => tool.name === 'set_setting').schema;
  assert.strictEqual(check(setting, { key: 'tablesEnabled', value: 'false' }), '');
  assert.match(check(setting, { key: 'tablesEnabled', value: false }), /must be text/);
});

test('every tool has a name, a description, a risk and a valid schema', () => {
  const list = createTools({ repos: {}, config: { data: {} }, templates: {} });
  const names = new Set();
  assert.ok(list.length >= 20);

  for (const t of list) {
    assert.match(t.name, /^[a-z][a-z0-9_]*$/);
    assert.ok(!names.has(t.name), 'duplicate ' + t.name);
    names.add(t.name);
    assert.ok(t.description.length > 10, t.name);
    assert.ok(['read', 'write', 'risky'].includes(t.risk), t.name);
    assert.strictEqual(t.schema.type, 'object', t.name);

    for (const r of t.schema.required) assert.ok(t.schema.properties[r], t.name + ' requires unknown ' + r);

    assert.strictEqual(typeof t.run, 'function');
    assert.strictEqual(typeof t.summary, 'function');
    check(t.schema, Object.fromEntries(t.schema.required.map((key) => [key, {}])));
  }

  // Deleting and changing settings must always be approved.
  assert.strictEqual(list.find((t) => t.name === 'delete_item').risk, 'risky');
  assert.strictEqual(list.find((t) => t.name === 'set_setting').risk, 'risky');
  assert.ok(list.filter((t) => t.risk === 'read').every((t) => !/^(create|update|delete|add|write)/.test(t.name)));
});
