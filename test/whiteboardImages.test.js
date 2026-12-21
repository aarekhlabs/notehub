const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const createImages = require('../src/main/services/whiteboardImages');
const imageResource = require('../src/shared/imageResource');

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/4L8AAAAASUVORK5CYII=',
  'base64'
);

function harness(overrides = {}) {
  const calls = { lookup: [], request: [], opened: [] };
  const images = createImages({
    dialog: overrides.dialog || { async showOpenDialog() { return { canceled: true, filePaths: [] }; } },
    shell: {
      async openPath(filePath) {
        calls.opened.push(filePath);
        return '';
      },
      async openExternal(url) {
        calls.opened.push(url);
      }
    },
    documents: overrides.documents || {
      bytes() {
        return { error: 'missing' };
      },
      open() {
        return { ok: false, error: 'Not a document' };
      }
    },
    config: overrides.config,
    vault: overrides.vault,
    lookup: async (hostname, options) => {
      calls.lookup.push(hostname);
      return overrides.lookup ? overrides.lookup(hostname, options) : [{ address: '93.184.216.34', family: 4 }];
    },
    request: async (url, resolved) => {
      calls.request.push({ url: url.href, resolved });
      return overrides.request
        ? overrides.request(url, resolved)
        : { statusCode: 200, headers: { 'content-type': 'image/png' }, body: png };
    }
  });
  return { images, calls };
}

test('local image selection reads a bounded raster file and stores its canonical source', async (t) => {
  const root = fs.mkdtempSync(path.join(__dirname, '.whiteboard-images-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'chosen.png');
  fs.writeFileSync(file, png);
  const { images } = harness({
    dialog: { async showOpenDialog() { return { canceled: false, filePaths: [file] }; } }
  });
  const result = await images.pickLocal();
  assert.equal(result.mimeType, 'image/png');
  assert.equal(result.width, 1);
  assert.equal(result.height, 1);
  assert.equal(result.source.path, fs.realpathSync(file));
  assert.match(result.source.resourceId, /^[0-9a-f-]{36}$/);
  assert.equal(result.dataURL, 'data:image/png;base64,' + png.toString('base64'));
});

test('local image selection rejects oversize files and cancellation stays explicit', async (t) => {
  const root = fs.mkdtempSync(path.join(__dirname, '.whiteboard-images-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'large.png');
  fs.writeFileSync(file, Buffer.alloc(imageResource.MAX_BYTES + 1));
  const large = harness({
    dialog: { async showOpenDialog() { return { canceled: false, filePaths: [file] }; } }
  });
  await assert.rejects(large.images.pickLocal(), /at most 10 MB/);
  assert.equal(await harness().images.pickLocal(), null);
});

test('local file selection does not bypass locked-vault storage', async (t) => {
  const root = fs.mkdtempSync(path.join(__dirname, '.whiteboard-images-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const vaultDir = path.join(root, 'vault');
  fs.mkdirSync(vaultDir);
  const file = path.join(vaultDir, 'private.png');
  fs.writeFileSync(file, png);
  const create = (unlocked) =>
    harness({
      config: {
        baseDir: root,
        dir: () => vaultDir
      },
      vault: { status: () => ({ unlocked }) },
      dialog: { async showOpenDialog() { return { canceled: false, filePaths: [file] }; } }
    });
  await assert.rejects(create(false).images.pickLocal(), /vault is locked/i);
  await assert.rejects(create(true).images.pickLocal(), /vault image from Documents/);
});

test('web image downloads validate each public redirect and preserve the original source URL', async () => {
  const { images, calls } = harness({
    request: async (url) =>
      url.hostname === 'images.example.com'
        ? { statusCode: 302, headers: { location: 'https://cdn.example.com/picture.png' }, body: Buffer.alloc(0) }
        : { statusCode: 200, headers: { 'content-type': 'image/png' }, body: png }
  });
  const result = await images.download('https://images.example.com/image');
  assert.equal(result.mimeType, 'image/png');
  assert.equal(result.source.url, 'https://images.example.com/image');
  assert.equal(result.width, 1);
  assert.deepEqual(calls.lookup, ['images.example.com', 'cdn.example.com']);
  assert.deepEqual(calls.request.map((call) => call.url), [
    'https://images.example.com/image',
    'https://cdn.example.com/picture.png'
  ]);
});

test('web image downloads block private addresses before sending a request', async () => {
  const localAddress = harness();
  await assert.rejects(localAddress.images.download('http://127.0.0.1/image.png'), /private or local/);
  assert.equal(localAddress.calls.request.length, 0);

  const privateDns = harness({ lookup: () => [{ address: '10.0.0.4', family: 4 }] });
  await assert.rejects(privateDns.images.download('https://images.example.com/image.png'), /private or local/);
  assert.equal(privateDns.calls.request.length, 0);

  const privateRedirect = harness({
    request: async () => ({
      statusCode: 302,
      headers: { location: 'http://192.168.1.20/image.png' },
      body: Buffer.alloc(0)
    })
  });
  await assert.rejects(privateRedirect.images.download('https://images.example.com/image.png'), /private or local/);
  assert.equal(privateRedirect.calls.request.length, 1);
});

test('web downloads reject unsafe URL forms and content that does not match an allowed image', async () => {
  const { images } = harness();
  await assert.rejects(images.download('https://user:pass@images.example.com/a.png'), /public HTTP or HTTPS/);
  await assert.rejects(images.download('https://images.example.com:8443/a.png'), /standard web port/);
  const mismatch = harness({
    request: async () => ({
      statusCode: 200,
      headers: { 'content-type': 'image/jpeg' },
      body: png
    })
  });
  await assert.rejects(mismatch.images.download('https://images.example.com/a.jpg'), /does not match/);
});

test('local and web image sources open only after source validation', async (t) => {
  const root = fs.mkdtempSync(path.join(__dirname, '.whiteboard-images-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'source.png');
  fs.writeFileSync(file, png);
  const { images, calls } = harness();
  assert.deepEqual(await images.openSource({ kind: 'image', resourceId: 'local-1', path: file }), { ok: true });
  assert.equal(calls.opened[0], file);
  assert.deepEqual(
    await images.openSource({ kind: 'image', resourceId: 'web-1', url: 'https://images.example.com/a.png' }),
    { ok: true }
  );
  assert.equal(calls.opened[1], 'https://images.example.com/a.png');
  await assert.rejects(images.openSource({ kind: 'image', url: 'http://127.0.0.1/a.png' }), /private or local/);
});

test('saved Document images require an unlocked vault and confirmation before embedding', async () => {
  const locked = harness({
    documents: {
      bytes() {
        return { error: 'locked' };
      },
      open() {
        return { ok: false, error: 'Vault is locked' };
      }
    }
  });
  assert.throws(() => locked.images.fromDocument(8), /vault is locked/i);
  await assert.rejects(
    locked.images.openSource({ kind: 'image', id: '8', resourceId: 'document-8' }),
    /Vault is locked/
  );

  const unlocked = harness({
    documents: {
      bytes() {
        return { name: 'vault.png', mime: 'image/png', storageMode: 'vault', bytes: png };
      },
      open() {
        return { ok: true, path: '/decrypted/vault.png' };
      }
    }
  });
  assert.deepEqual(await unlocked.images.fromDocument(8), { needsVaultConfirmation: true });
  const approved = await unlocked.images.fromDocument(8, true);
  assert.equal(approved.source.id, '8');
  assert.equal(approved.source.resourceId, 'document-8');
  assert.equal(approved.dataURL, 'data:image/png;base64,' + png.toString('base64'));
  await unlocked.images.openSource(approved.source);
  assert.equal(unlocked.calls.opened[0], '/decrypted/vault.png');
});

test('public-address checks exclude reserved IPv4 and IPv6 ranges', () => {
  for (const address of [
    '127.0.0.1', '10.1.2.3', '172.20.1.2', '192.168.0.1', '203.0.113.1', '::1', 'fc00::1', 'fe80::1'
  ]) {
    assert.equal(createImages.ipIsPublic(address), false, address);
  }
  assert.equal(createImages.ipIsPublic('93.184.216.34'), true);
  assert.equal(createImages.ipIsPublic('2606:4700:4700::1111'), true);
});
