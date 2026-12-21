const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const registerIpc = require('../src/main/ipc');
const { buildNumber, version } = require('../package.json');

function setup() {
  const handlers = {};
  let scheduled = 0;
  registerIpc({
    ipcMain: {
      handle: (channel, handler) => {
        handlers[channel] = handler;
      }
    },
    app: { getVersion: () => version },
    config: {
      baseDir: '/tmp/notehub-test',
      rootDir: '/tmp/notehub-test',
      data: {},
      app: {},
      workspace: { id: 'default', name: 'Default' },
      firstRun: false,
      dbFile: () => '/tmp/notehub-test/notehub.db',
      dir: () => '/tmp/notehub-test'
    },
    repos: {
      files: {
        schedule: () => {
          scheduled++;
        },
        sync: () => {}
      },
      items: { list: () => [] }
    },
    dialog: {},
    shell: {},
    vault: {}
  });
  const frame = { url: pathToFileURL(path.resolve(__dirname, '../src/renderer/index.html')).href, parent: null };
  return { handlers, frame, scheduled: () => scheduled };
}

test('IPC rejects non-renderer and subframe senders', async () => {
  const { handlers, scheduled } = setup();
  await assert.rejects(
    handlers['items:list']({ senderFrame: { url: 'https://example.com', parent: null } }),
    /Untrusted IPC sender/
  );
  await assert.rejects(
    handlers['items:list']({ senderFrame: { url: 'file:///untrusted.html', parent: {} } }),
    /Untrusted IPC sender/
  );
  assert.strictEqual(scheduled(), 0);
});

test('IPC accepts the app main frame and rejects excess arguments', async () => {
  const { handlers, frame, scheduled } = setup();
  assert.deepStrictEqual(await handlers['items:list']({ senderFrame: frame }, {}), []);
  await assert.rejects(handlers['items:list']({ senderFrame: frame }, {}, 'extra'), /Too many arguments/);
  assert.strictEqual(scheduled(), 1);
});

test('IPC accepts the app main frame with a query or fragment', async () => {
  const { handlers, frame } = setup();

  for (const suffix of ['?route=settings', '#templates']) {
    assert.deepStrictEqual(
      await handlers['items:list']({ senderFrame: { ...frame, url: frame.url + suffix } }, {}),
      []
    );
  }
});

test('app info shows the major.minor.build version', async () => {
  const { handlers, frame } = setup();
  const info = await handlers['app:info']({ senderFrame: frame });
  assert.strictEqual(info.version, version);
  assert.strictEqual(info.fullVersion, version);
  assert.strictEqual(version.split('.')[2], String(buildNumber));
  assert.strictEqual(info.buildNumber, String(buildNumber));
});
