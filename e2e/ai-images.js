// Real desktop chat with a local test provider: multiple pasted images, history, workspace isolation and cleanup.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const { _electron } = require('playwright');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-ai-images-'));
  const root = path.join(temp, 'root'), userData = path.join(temp, 'user-data'), appRoot = path.resolve(__dirname, '..');
  const requests = [];
  const server = http.createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    requests.push(JSON.parse(body));
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Two test images received.' } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 } }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(root, 'workspaces', 'default'), { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(root, 'workspaces', 'default', 'workspace.json'), JSON.stringify({ name: 'Default' }));
  let app;
  try {
    const executable = process.env.NOTEHUB_TEST_EXECUTABLE;
    app = await _electron.launch({
      executablePath: executable || require('electron'), args: executable ? [] : [appRoot], cwd: appRoot,
      env: { ...process.env, NOTEHUB_TEST_USER_DATA_DIR: userData }
    });
    const page = await app.firstWindow(), errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.waitForFunction(() => window.NH?.aiChat && window.NH.store.state.settings);
    await page.evaluate(async (port) => {
      await window.NH.store.saveSettings({ aiEnabled: true, tips: { enabled: false, asked: true, seen: {} } });
      await window.NH.api.ai.configure({ active: 'compatible', history: 'workspace',
        providers: { compatible: { baseUrl: 'http://127.0.0.1:' + port + '/v1', model: 'vision-test' } } });
    }, server.address().port);
    await page.locator('.ai-toggle').click();
    await page.locator('.ai-input').waitFor();
    await page.evaluate(() => {
      const files = new DataTransfer();
      files.items.add(new File(['not an image'], 'bad.gif', { type: 'image/gif' }));
      document.querySelector('.ai-input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: files, bubbles: true, cancelable: true }));
    });
    await page.getByText('Attach PNG, JPEG or WebP images only.', { exact: true }).waitFor();
    assert.equal(await page.locator('.ai-attachment').count(), 0);
    await page.evaluate(() => {
      const files = new DataTransfer();
      for (const name of ['one.png', 'two.png']) {
        const canvas = document.createElement('canvas');
        canvas.width = 3; canvas.height = 3;
        canvas.getContext('2d').fillRect(0, 0, 3, 3);
        const base64 = canvas.toDataURL('image/png').split(',')[1];
        files.items.add(new File([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], name, { type: 'image/png' }));
      }
      document.querySelector('.ai-input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: files, bubbles: true, cancelable: true }));
    });
    await page.waitForFunction(() => document.querySelectorAll('.ai-attachment img').length === 2 ||
      Array.from(document.querySelectorAll('.toast')).some((node) => /invalid|corrupt|symbolic|bytes/i.test(node.textContent)));
    assert.equal(await page.locator('.ai-attachment img').count(), 2, await page.locator('body').innerText());
    await page.locator('.ai-input').fill('Describe both images.');
    await page.locator('.ai-send-slot button').click();
    await page.getByText('Two test images received.', { exact: true }).waitFor();
    assert.equal(requests.length, 1);
    const message = requests[0].messages.find((entry) => entry.role === 'user');
    assert.equal(message.content.filter((entry) => entry.type === 'image_url').length, 2);
    assert.equal(message.content.find((entry) => entry.type === 'text').text, 'Describe both images.');
    const history = await page.evaluate(() => window.NH.api.ai.history());
    assert.equal(history.messages[0].images.length, 2);
    const workspace = path.join(root, 'workspaces', 'default');
    const json = fs.readFileSync(path.join(workspace, 'ai-chat.json'), 'utf8');
    assert.ok(!json.includes('data:image') && !json.includes('base64'), 'history stores image references, not encoded bytes');
    const imagesFolder = path.join(workspace, 'ai-chat', 'files');
    assert.equal(fs.readdirSync(imagesFolder).filter((name) => name.endsWith('.png')).length, 2);
    await page.locator('.ai-toggle').click();
    await page.locator('.ai-toggle').click();
    await page.waitForFunction(() => document.querySelectorAll('.ai-msg.user img').length === 2);
    await page.evaluate(async () => { await window.NH.api.ai.clear(); });
    assert.equal(fs.readdirSync(imagesFolder).length, 0);
    // Removal deletes a draft attachment; image-only prompts remain supported.
    await page.locator('.ai-toggle').click();
    await page.locator('.ai-toggle').click();
    const encodedImage = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 3;
      canvas.getContext('2d').fillRect(0, 0, 3, 3);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    const file = { name: 'draft.png', mimeType: 'image/png', buffer: Buffer.from(encodedImage, 'base64') };
    await page.locator('.ai-file-picker').setInputFiles(file);
    await page.locator('.ai-attachment img').waitFor();
    await page.getByRole('button', { name: 'Remove image', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.ai-attachment'));
    assert.equal(fs.readdirSync(imagesFolder).length, 0);
    await page.locator('.ai-file-picker').setInputFiles(file);
    await page.locator('.ai-attachment img').waitFor();
    await page.locator('.ai-send-slot button').click();
    await page.waitForFunction(() => document.querySelector('.ai-input')?.disabled === false);
    assert.equal(requests.length, 2);
    assert.equal(requests[1].messages.find((entry) => entry.role === 'user').content.filter((entry) => entry.type === 'image_url').length, 1);
    await page.locator('.ai-file-picker').setInputFiles(Array.from({ length: 11 }, (_, index) => ({
      ...file, name: 'limit-' + index + '.png'
    })));
    await page.getByText('Attach at most 10 images per prompt.', { exact: true }).waitFor();
    assert.equal(await page.locator('.ai-attachment').count(), 0);
    assert.deepEqual(errors, []);
    console.log('AI images E2E passed: multi-image paste, real adapter payload, saved thumbnails, removal, Clear and image-only prompts.');
  } finally {
    if (app) await app.close();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
