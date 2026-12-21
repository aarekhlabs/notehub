// Real renderer sanitizer checks and desktop MCP approval/undo through the same IPC and repositories as the UI.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const { _electron } = require('playwright');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-libraries-')),
    userData = path.join(temp, 'user-data'),
    root = path.join(temp, 'root'),
    appRoot = path.resolve(__dirname, '..'),
    executable = process.env.NOTEHUB_TEST_EXECUTABLE;
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(root, 'workspaces', 'default'), { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(root, 'workspaces', 'default', 'workspace.json'), JSON.stringify({ name: 'Default' }));
  let app;

  try {
    app = await _electron.launch({
      executablePath: executable || require('electron'), args: executable ? [] : [appRoot], cwd: appRoot,
      env: { ...process.env, NOTEHUB_TEST_USER_DATA_DIR: userData }
    });
    assert.equal(path.resolve(await app.evaluate(({ app }) => app.getPath('userData'))), path.resolve(userData));
    const page = await app.firstWindow(), errors = [], requests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (request.url().includes('blocked.example')) requests.push(request.url());
    });
    await page.waitForFunction(() => window.NH?.sanitize && window.NH.store.state.settings);
    await page.evaluate(async () => {
      await window.NH.store.saveSettings({ aiEnabled: true, tips: { enabled: false, asked: true, seen: {} }, allowRemoteImages: false });
    });
    const sanitized = await page.evaluate(() => {
      const NH = window.NH;
      const html = NH.sanitize.html(
        '<h2>Heading</h2><p><strong>Bold</strong><em>Italic</em><u>Underline</u>' +
        '<span style="color: red; font-size: 20px">Color</span></p><table><tr><td>Cell</td></tr></table>' +
        '<a href="nh://item/1" target="_blank" onclick="alert(1)">Note</a><a href="mailto:test@example.com">Mail</a>' +
        '<a href="javascript:alert(1)">Bad</a><a href="vbscript:bad">Bad2</a><a href="relative.html">Relative</a>' +
        '<script>alert(1)</script><form><input name="x"></form><iframe src="https://blocked.example"></iframe>' +
        '<style>@import "https://blocked.example/style";</style>' +
        '<img src="https://blocked.example/image.png" onerror="alert(1)">' +
        '<img src="data:image/png;base64,AA=="><img src="data:text/html;base64,AA==">' +
        '<img src="data:image/svg+xml;base64,AA==">' +
        '<p style="background-image:url(https://blocked.example/style)">No remote CSS</p>' +
        '<p style="background-image:u\\72l(https://blocked.example/style)">No escaped CSS</p>'
      );
      const container = document.createElement('div');
      container.innerHTML = html;
      document.body.append(container);
      const svg = NH.sanitize.svg(
        '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
        '<defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient></defs>' +
        '<style>text { font-family: sans-serif; }</style><use href="#g"/><g transform="translate(2 3)">' +
        '<rect width="20" height="30" fill="url(#g)" stroke="blue"/><text x="10" y="15">Diagram</text></g>' +
        '<script>alert(1)</script><foreignObject><div>Bad</div></foreignObject>' +
        '<a href="https://example.com" onclick="alert(1)"><text>Link</text></a>' +
        '<a href="javascript:alert(1)"><text>Bad</text></a>' +
        '<image href="https://blocked.example/image.png"/><use href="https://blocked.example/use.svg#id"/>' +
        '<rect fill="url(https://blocked.example/fill.svg#id)"/></svg>'
      );
      let invalid = '';
      try { NH.sanitize.svg('<p>not SVG</p>'); } catch (error) { invalid = error.message; }
      return { html, svg, invalid };
    });
    assert.match(sanitized.html, /<h2>Heading<\/h2>/);
    for (const tag of ['strong', 'em', 'u', 'table']) assert.ok(sanitized.html.includes('<' + tag));
    assert.match(sanitized.html, /color: red/);
    assert.match(sanitized.html, /href="nh:\/\/item\/1"/);
    assert.match(sanitized.html, /href="mailto:/);
    assert.match(sanitized.html, /rel="noreferrer"/);
    assert.match(sanitized.html, /src="data:image\/png/);
    assert.ok(!/script|iframe|<form|<input|onerror|onclick|javascript:|vbscript:|target=|href="relative|src="data:text|src="data:image\/svg|blocked\.example/.test(sanitized.html), sanitized.html);
    assert.match(sanitized.svg, /viewBox="0 0 200 100"/);
    assert.match(sanitized.svg, /linearGradient/);
    assert.match(sanitized.svg, /fill="url\(#g\)"/);
    assert.match(sanitized.svg, /transform="translate\(2 3\)"/);
    assert.match(sanitized.svg, /font-family: sans-serif/);
    assert.match(sanitized.svg, /href="https:\/\/example.com"/);
    assert.match(sanitized.svg, /<use href="#g"/);
    assert.ok(!/script|foreignObject|onclick|javascript:|blocked\.example/.test(sanitized.svg));
    assert.match(sanitized.invalid, /invalid SVG/);
    assert.deepEqual(requests, [], 'sanitized content must not fetch blocked remote resources');
    await page.evaluate(async () => {
      await window.NH.store.saveSettings({ allowRemoteImages: true, imageTypes: ['png'] });
    });
    const enabled = await page.evaluate(() => ({
      html: window.NH.sanitize.html('<img src="https://example.com/a.png"><img src="https://example.com/a.svg"><img src="//example.com/a.png"><img src="nh://res/12">'),
      svg: window.NH.sanitize.svg('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.com/a.png"/></svg>')
    }));
    assert.match(enabled.html, /src="https:\/\/example.com\/a.png"/);
    assert.match(enabled.html, /src="nh:\/\/res\/12"/);
    assert.ok(!enabled.html.includes('a.svg') && !enabled.html.includes('src="//'));
    assert.match(enabled.svg, /href="https:\/\/example.com\/a.png"/);
    console.log('DOMPurify HTML and SVG policy checks passed.');

    await page.addScriptTag({ url: 'vendor/preview/jszip.min.js' });
    await page.evaluate(async () => {
      const zip = new window.JSZip();
      zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
      zip.file('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
      zip.file('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Word preview text</w:t></w:r></w:p><w:p><w:hyperlink r:id="rId2"><w:r><w:t>Unsafe link</w:t></w:r></w:hyperlink></w:p></w:body></w:document>');
      zip.file('word/_rels/document.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="javascript:alert(1)" TargetMode="External"/></Relationships>');
      const bytes = await zip.generateAsync({ type: 'uint8array' });
      const original = window.NH.api.documents.bytes;
      window.NH.api.documents.bytes = (id) => id === -1 ? Promise.resolve({ bytes }) : original(id);
      const preview = window.NH.FilePreview({ id: -1, title: 'Test Word preview', document: { file_name: 'test.docx' } });
      preview.id = 'library-word-test';
      document.body.append(preview);
    });
    await page.locator('#library-word-test strong').waitFor();
    assert.equal(await page.locator('#library-word-test strong').textContent(), 'Word preview text');
    assert.ok(!(await page.locator('#library-word-test').innerHTML()).includes('javascript:'));
    console.log('Word preview rendered through DOMPurify.');

    await page.evaluate(() => {
      const block = document.createElement('div');
      block.id = 'library-diagram-test';
      block.innerHTML = window.NH.markdown.render('```plantuml\n@startuml\nAlice -> Bob: Hello\n@enduml\n```');
      document.body.append(block);
      window.NH.plantuml.mount(block);
    });
    await page.locator('#library-diagram-test .plantuml-block.rendered svg').waitFor({ timeout: 30000 });
    assert.match(await page.locator('#library-diagram-test svg').textContent(), /Alice/);
    await page.evaluate(async () => {
      const original = window.NH.sanitize.svg;
      window.librarySanitizations = 0;
      window.NH.sanitize.svg = (value) => {
        window.librarySanitizations++;
        return original(value);
      };
      await window.NH.store.saveSettings({ allowRemoteImages: false });
      window.NH.plantuml.mount(document.querySelector('#library-diagram-test'));
    });
    await page.waitForFunction(() => window.librarySanitizations === 1);
    for (const theme of ['dark', 'solarized', 'light']) {
      await page.evaluate((theme) => {
        document.documentElement.classList.toggle('dark', theme === 'dark');
        document.documentElement.dataset.theme = theme;
        window.NH.plantuml.mount(document.querySelector('#library-diagram-test'));
      }, theme);
      await page.waitForFunction(() => !document.querySelector('#library-diagram-test .pending'));
      assert.match(await page.locator('#library-diagram-test svg').textContent(), /Alice/);
    }
    await page.evaluate(() => {
      document.documentElement.classList.remove('dark');
      const original = window.NH.sanitize.svg;
      window.libraryThemeSanitizations = 0;
      window.NH.sanitize.svg = (value) => {
        window.libraryThemeSanitizations++;
        if (window.libraryThemeSanitizations === 1) document.documentElement.classList.add('dark');
        return original(value);
      };
      const block = document.createElement('div');
      block.id = 'library-theme-race-test';
      block.innerHTML = window.NH.markdown.render('```plantuml\n@startuml\nAlice -> Bob: Theme changed while rendering\n@enduml\n```');
      document.body.append(block);
      window.NH.plantuml.mount(block);
    });
    await page.locator('#library-theme-race-test .plantuml-block.rendered svg').waitFor({ timeout: 30000 });
    await page.evaluate(() => window.NH.plantuml.mount(document.querySelector('#library-theme-race-test')));
    await page.waitForFunction(() => window.libraryThemeSanitizations === 2);
    await page.evaluate(() => {
      document.documentElement.classList.remove('dark');
      window.NH.plantuml.mount(document.querySelector('#library-theme-race-test'));
    });
    assert.equal(await page.evaluate(() => window.libraryThemeSanitizations), 2);
    console.log('PlantUML rendered through DOMPurify, including theme changes during rendering.');

    const reservation = http.createServer();
    reservation.listen(0, '127.0.0.1');
    await once(reservation, 'listening');
    const port = reservation.address().port;
    await new Promise((resolve) => reservation.close(resolve));
    const info = await page.evaluate(async (port) => {
      await window.NH.api.ai.configure({ active: 'compatible', providers: { compatible: { model: 'mcp-test' } }, writeMode: 'ask-all', mcp: { enabled: true, port } });
      return window.NH.api.ai.mcpInfo();
    }, port);
    const call = async (name, args) => {
      const response = await fetch(info.url, {
        method: 'POST', headers: { authorization: 'Bearer ' + info.token, 'content-type': 'application/json' },
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })
      });
      assert.equal(response.status, 200);
      return (await response.json()).result;
    };
    const pending = call('create_item', { title: 'Approved by MCP', body: 'Original', tags: '["test"]' });
    await page.getByRole('button', { name: 'Approve', exact: true }).waitFor();
    assert.equal(await page.evaluate(async () => (await window.NH.api.items.list()).filter((item) => item.title === 'Approved by MCP').length), 0);
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    const made = await pending;
    assert.equal(made.isError, false);
    const created = JSON.parse(made.content[0].text);
    assert.deepEqual(created.tags, ['test']);
    const undo = await page.evaluate(() => window.NH.api.ai.undoList());
    assert.equal(undo[0].source, 'mcp');
    await page.evaluate((id) => window.NH.api.ai.undo(id), undo[0].id);
    assert.equal(await page.evaluate((id) => window.NH.api.items.get(id), created.id), null);
    await page.evaluate(() => window.NH.api.ai.configure({ writeMode: 'read-only' }));
    const denied = await call('create_item', { title: 'Must not exist' });
    assert.equal(denied.isError, true);
    const invalid = await call('create_item', { title: 'Bad inputs', tags: '[1]' });
    assert.equal(invalid.isError, true);
    assert.match(invalid.content[0].text, /tags.0.*text/);
    await page.evaluate(() => window.NH.api.ai.configure({ mcp: { enabled: false } }));
    await page.evaluate(() => window.NH.router.go('settings', 'about'));
    await page.waitForFunction(() => window.NH_LICENSES?.libs.some((library) => library.id === 'mcp-sdk'));
    const notices = await page.evaluate(() => window.NH_LICENSES.libs
      .filter((library) => ['dompurify', 'ajv', 'mcp-sdk'].includes(library.id))
      .map((library) => ({ id: library.id, text: library.text })));
    assert.equal(notices.length, 3);
    assert.ok(notices.every((notice) => notice.text.length > 1000));
    assert.ok(!notices.some((notice) => /No licence text/.test(notice.text)));
    assert.deepEqual(errors, []);
    console.log('Library E2E passed: DOMPurify formatting/SVG/link/image restrictions, real PlantUML and MCP desktop approval/undo.');
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
