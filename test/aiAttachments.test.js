const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const createAttachments = require('../src/main/services/ai/attachments');
const createAi = require('../src/main/services/ai');
const { skipWithoutSymlinks } = require('./symlinkSupport');

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64');

function fixture(t) {
  const root = path.resolve('.ai-test-' + crypto.randomBytes(8).toString('hex'));
  const first = path.join(root, 'first'), second = path.join(root, 'second');
  fs.mkdirSync(first, { recursive: true }); fs.mkdirSync(second);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const config = {
    baseDir: first, workspace: { name: 'First' },
    data: { ai: { active: 'compatible', providers: { compatible: { model: 'vision' } }, history: 'workspace' } },
    save(patch) { Object.assign(this.data, patch); }
  };
  const ai = createAi({
    config, app: { getPath: () => root, getVersion: () => '1' }, safeStorage: {},
    repos: {}, templates: {}, send: () => {}
  });
  return { root, first, second, config, ai };
}

test('attachments validate bytes, MIME, magic, corruption and per-image limits', () => {
  assert.match(createAttachments.validate(png, 'image/png'), /^data:image\/png;base64,/);
  assert.throws(() => createAttachments.validate(png, 'image/gif'), /PNG, JPEG or WebP/);
  assert.throws(() => createAttachments.validate(png, 'image/jpeg'), /not a valid/);
  assert.throws(() => createAttachments.validate(Buffer.alloc(0), 'image/png'), /not empty/);
  assert.throws(() => createAttachments.validate(Buffer.alloc(10 * 1024 * 1024 + 1), 'image/png'), /10 MB/);
  const corrupt = Buffer.from(png); corrupt[40] ^= 1;
  assert.throws(() => createAttachments.validate(corrupt, 'image/png'), /not a valid/);
  assert.throws(() => createAttachments.validate(png.subarray(0, 40), 'image/png'), /not a valid/);
  assert.throws(() => createAttachments.validate(png, 'image/png', {
    createFromBuffer: () => ({ isEmpty: () => true })
  }), /not a valid/);
});

test('workspace images persist opaque metadata, previews and safe unsent removal', (t) => {
  const { first } = fixture(t);
  const store = createAttachments();
  const attached = store.attach(first, 'workspace', { name: '../../hello.png', mime: 'image/png', bytes: new Uint8Array(png) });
  assert.deepEqual(Object.keys(attached).sort(), ['id', 'mime', 'name', 'size', 'src']);
  assert.equal(attached.size, png.length);
  const folder = path.join(first, 'ai-chat/files');
  assert.equal(fs.existsSync(folder), false, 'unsent drafts are never included in workspace backups');
  store.commit(first, 'workspace', [attached]);
  assert.equal(fs.readdirSync(folder).length, 2);
  const fresh = createAttachments();
  assert.deepEqual(fresh.preview(first, attached.id), attached);
  assert.deepEqual(fresh.hydrate(first, [{ id: attached.id }]), [{ mime: 'image/png', data: png.toString('base64') }]);
  assert.throws(() => fresh.preview(first, '../../vault/password'), /Unknown/);
  assert.throws(() => fresh.attach(first, 'workspace', { name: 'x', mime: 'image/png', bytes: '/vault/file' }), /bytes/);
  fresh.remove(first, attached.id);
  assert.equal(fs.readdirSync(folder).length, 0);
});

test('temporary images stay in memory; limits reject whole selection and cleanup preserves pending/shared images', (t) => {
  const { first, second } = fixture(t);
  const store = createAttachments();
  const one = store.attach(first, 'session', { mime: 'image/png', bytes: png });
  assert.equal(fs.existsSync(path.join(first, 'ai-chat')), false);
  assert.throws(() => store.preview(second, one.id), /missing or unsafe/);
  assert.throws(() => store.select(first, Array(11).fill(one.id)), /at most 10/);
  assert.throws(() => store.select(first, [one.id, one.id]), /twice/);
  store.cleanup(first, new Set());
  assert.equal(store.preview(first, one.id).id, one.id);
  store.commit(first, 'session', [one]);
  store.cleanup(first, new Set());
  assert.throws(() => store.preview(first, one.id), /missing/);
  const folder = path.join(first, 'ai-chat/files');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'shared.png'), png);
  const ids = Array.from({ length: 3 }, () => crypto.randomBytes(16).toString('hex'));
  for (const id of ids) fs.writeFileSync(path.join(folder, id + '.json'), JSON.stringify({
    owner: 'notehub-ai-image-v1', id, name: 'Large', mime: 'image/png', size: 9 * 1024 * 1024
  }));
  assert.throws(() => store.select(first, ids), /25 MB/);
  store.cleanup(first, new Set(), true);
  assert.equal(fs.existsSync(path.join(folder, 'shared.png')), true);
});

test('symlinks never permit attachment reads, writes or cleanup outside a workspace', { skip: skipWithoutSymlinks }, (t) => {
  const { first, second } = fixture(t);
  fs.symlinkSync(second, path.join(first, 'ai-chat'), 'dir');
  const store = createAttachments();
  assert.throws(() => store.attach(first, 'workspace', { mime: 'image/png', bytes: png }), /symbolic links/);
  assert.throws(() => store.cleanup(first, new Set(), true), /symbolic links/);
  assert.deepEqual(fs.readdirSync(second), []);
});

test('canonical workspace roots accept OS-style ancestor aliases but still reject descendant symlinks', { skip: skipWithoutSymlinks }, (t) => {
  const { root, first, second } = fixture(t);
  const alias = path.join(root, 'workspace-alias');
  fs.symlinkSync(first, alias, 'dir');
  const store = createAttachments();
  const image = store.attach(alias, 'workspace', { mime: 'image/png', bytes: png });
  store.commit(alias, 'workspace', [image]);
  assert.equal(store.preview(alias, image.id).src, image.src);
  store.atomic(path.join(alias, 'ai-chat.json'), JSON.stringify({ messages: [] }));
  assert.equal(fs.existsSync(path.join(first, 'ai-chat.json')), true);
  store.cleanup(alias, new Set(), true);
  fs.rmdirSync(path.join(first, 'ai-chat/files'));
  fs.symlinkSync(second, path.join(first, 'ai-chat/files'), 'dir');
  assert.throws(() => store.attach(alias, 'workspace', { mime: 'image/png', bytes: png }), /symbolic links/);
  assert.throws(() => store.cleanup(alias, new Set(), true), /symbolic links/);
  assert.deepEqual(fs.readdirSync(second), []);
});

test('image-only send hydrates history, clear rejects busy chat, trim/clear remove only unreferenced owned files', async (t) => {
  const { ai, first } = fixture(t);
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (url, options) => {
    requests.push(JSON.parse(options.body));
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'Seen' } }] }) };
  };
  t.after(() => { global.fetch = originalFetch; });
  const image = ai.attach({ mime: 'image/png', bytes: png });
  const sending = ai.send({ images: [image.id] });
  assert.equal(fs.existsSync(path.join(first, 'ai-chat/files')), false);
  assert.throws(() => ai.clear(), /Stop the assistant/);
  assert.equal((await sending).text, 'Seen');
  assert.deepEqual(ai.history().messages[0].images, [{ id: image.id, name: 'Image', mime: 'image/png', size: png.length }]);
  assert.throws(() => ai.removeAttachment(image.id), /referenced/);
  assert.equal(JSON.stringify(ai.history()).includes(png.toString('base64')), false);
  await ai.send({ text: 'Again' });
  assert.equal(requests[1].messages[1].content[0].image_url.url, image.src);
  const shared = path.join(first, 'ai-chat/files/shared.png'); fs.writeFileSync(shared, png);
  const history = Array.from({ length: 200 }, (_, index) => ({
    role: index % 2 ? 'assistant' : 'user', text: 'old'
  }));
  history[0].images = ai.history().messages[0].images;
  fs.writeFileSync(path.join(first, 'ai-chat.json'), JSON.stringify({ messages: history }));
  await ai.send({ text: 'Trim' });
  assert.throws(() => ai.attachment(image.id), /missing/);
  assert.equal(fs.existsSync(shared), true);
  ai.clear();
  assert.equal(ai.history().messages.length, 0);
  assert.equal(fs.existsSync(shared), true);
});

test('in-flight workspace switches reject explicitly and never write into the new workspace', async (t) => {
  const { ai, config, first, second } = fixture(t);
  const originalFetch = global.fetch;
  let resolve;
  global.fetch = () => new Promise((done) => { resolve = done; });
  t.after(() => { global.fetch = originalFetch; });
  const image = ai.attach({ mime: 'image/png', bytes: png });
  const pending = ai.send({ text: 'Look', images: [image.id] });
  config.baseDir = second;
  resolve({ ok: true, json: async () => ({ choices: [{ message: { content: 'Done' } }] }) });
  await assert.rejects(pending, /workspace changed/);
  assert.equal(ai.status().workspace, second);
  assert.equal(ai.history().workspace, second);
  assert.deepEqual(fs.readdirSync(second), []);
  assert.equal(fs.existsSync(path.join(first, 'ai-chat.json')), false);
});

test('failed history persistence rolls promoted images back into unsent drafts', async (t) => {
  const { ai, first } = fixture(t);
  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'Reply' } }] }) });
  t.after(() => { global.fetch = originalFetch; });
  const image = ai.attach({ mime: 'image/png', bytes: png });
  fs.mkdirSync(path.join(first, 'ai-chat.json'));
  await assert.rejects(ai.send({ images: [image.id] }));
  assert.deepEqual(fs.readdirSync(path.join(first, 'ai-chat/files')), []);
  assert.deepEqual(fs.readdirSync(path.join(first, 'ai-chat/tmp')), []);
  assert.equal(ai.attachment(image.id).src, image.src);
  fs.rmdirSync(path.join(first, 'ai-chat.json'));
  await ai.send({ images: [image.id] });
  assert.equal(ai.history().messages[0].images[0].id, image.id);
});

test('session memory is workspace-scoped and session/none never write chat files', async (t) => {
  const { ai, config, first, second } = fixture(t);
  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'Reply' } }] }) });
  t.after(() => { global.fetch = originalFetch; });
  config.data.ai.history = 'session';
  const image = ai.attach({ mime: 'image/png', bytes: png });
  await ai.send({ images: [image.id] });
  config.baseDir = second;
  assert.equal(ai.history().messages.length, 0);
  assert.throws(() => ai.attachment(image.id), /missing/);
  config.baseDir = first;
  assert.equal(ai.history().messages.length, 2);
  config.data.ai.history = 'none';
  await ai.send({ text: 'Fresh' });
  assert.equal(ai.history().messages.length, 2);
  assert.equal(fs.existsSync(path.join(first, 'ai-chat.json')), false);
  assert.equal(fs.existsSync(path.join(first, 'ai-chat')), false);
});
