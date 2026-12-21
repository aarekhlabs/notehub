// Isolated real-engine checks: offline SVG, all editor modes, file creation/editing/conflicts and local chart data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { fillSource, sourceText } = require('./editorHelpers');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-source-diagrams-'));
  const root = path.join(temp, 'root'), userData = path.join(temp, 'user-data'), appRoot = path.resolve(__dirname, '..');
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
    assert.equal(path.resolve(await app.evaluate(({ app }) => app.getPath('userData'))), path.resolve(userData));
    const page = await app.firstWindow(), errors = [], network = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (/^https?:/.test(request.url())) network.push(request.url());
    });
    await page.route(/^https?:/, (route) => route.abort());
    await page.waitForFunction(() => window.NH?.sourceDiagrams && window.NH.store.state.settings);
    const notes = await page.evaluate(async () => {
      const NH = window.NH;
      await NH.store.saveSettings({ editorModes: 'both', tips: { enabled: false, asked: true, seen: {} } });
      const body = Object.entries(NH.sourceDiagrams.EXAMPLES).map(([kind, source]) =>
        '## ' + kind + '\n\n```' + kind + '\n' + source + '\n```').join('\n\n');
      const note = await NH.api.items.create({ type: 'note', title: 'Every diagram engine', body });
      const other = await NH.api.items.create({ type: 'note', title: 'Other test note', body: 'Text' });
      await NH.store.refreshMeta();
      NH.router.go('all', '', note.id);
      return { note: note.id, other: other.id, body };
    });
    const visual = page.locator('.md-visual.ProseMirror');
    await visual.waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.md-visual .source-diagram-block.rendered,.md-visual .source-diagram-block.failed').length === 8,
      null, { timeout: 90000 });
    assert.deepEqual(await visual.locator('.source-diagram-block.failed').allTextContents(), []);
    const sizes = await visual.locator('.source-diagram-content svg').evaluateAll((svgs) => svgs.map((svg) => {
      const bounds = svg.getBoundingClientRect();
      return { width: bounds.width, height: bounds.height, text: svg.textContent };
    }));
    assert.ok(sizes.every((size) => size.width > 20 && size.height > 10), JSON.stringify(sizes));
    for (let i = 0; i < 2; i++) {
      await page.getByRole('button', { name: 'Markdown', exact: true }).click();
      assert.equal(await sourceText(page), notes.body);
      await page.getByRole('button', { name: 'Visual', exact: true }).click();
    }
    const graph = visual.locator('.graphviz-block');
    await graph.getByRole('button', { name: 'Edit source', exact: true }).click();
    const popup = page.locator('.modal');
    await popup.locator('textarea').fill('digraph G { Changed -> Diagram; }');
    await popup.locator('svg').waitFor();
    await popup.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    assert.equal(await sourceText(page), notes.body);
    await page.getByRole('button', { name: 'Visual', exact: true }).click();
    await graph.getByRole('button', { name: 'Edit source', exact: true }).click();
    await popup.locator('textarea').fill('digraph G { Changed -> Diagram; }');
    await popup.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.md-visual .graphviz-block')?.dataset.graphviz.includes('Changed'));
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.md-visual .graphviz-block')?.dataset.graphviz.includes('Start'));
    await graph.getByRole('button', { name: 'Create diagram file', exact: true }).click();
    await popup.locator('input').fill('architecture.dot');
    await popup.getByRole('button', { name: 'OK', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.md-visual .graphviz-block')?.dataset.diagramFile === 'architecture.dot');
    const workspace = path.join(root, 'workspaces', 'default'), sourcePath = path.join(workspace, 'items', 'architecture.dot');
    assert.ok(fs.existsSync(sourcePath), 'diagram created beside authoritative note file');
    const original = fs.readFileSync(sourcePath, 'utf8');
    assert.match(original, /digraph/);
    await graph.getByRole('button', { name: 'Edit source', exact: true }).click();
    assert.equal(await popup.locator('textarea').inputValue(), original);
    await popup.locator('textarea').fill('digraph G { Saved -> Source; }');
    await popup.getByRole('button', { name: 'Save', exact: true }).click();
    await popup.waitFor({ state: 'detached' });
    assert.equal(fs.readFileSync(sourcePath, 'utf8'), 'digraph G { Saved -> Source; }');
    await graph.getByRole('button', { name: 'Edit source', exact: true }).click();
    fs.writeFileSync(sourcePath, 'digraph G { Outside -> Edit; }');
    await popup.locator('textarea').fill('digraph G { MustNot -> Overwrite; }');
    await popup.getByRole('button', { name: 'Save', exact: true }).click();
    await popup.getByRole('status').waitFor();
    assert.equal(fs.readFileSync(sourcePath, 'utf8'), 'digraph G { Outside -> Edit; }');
    assert.ok(await popup.isVisible(), 'conflict keeps editor open');
    await popup.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    const fileBody = await sourceText(page);
    assert.match(fileBody, /```graphviz file="architecture.dot"\n```/);
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.md-prev .graphviz-block svg')?.textContent.includes('Outside'));
    await page.locator('.md-prev .graphviz-block').getByRole('button', { name: 'Edit source', exact: true }).click();
    assert.equal(await popup.locator('textarea').inputValue(), 'digraph G { Outside -> Edit; }');
    await popup.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.evaluate((id) => window.NH.router.go('all', '', id), notes.other);
    await page.waitForFunction(() => document.querySelector('.ttl-in')?.value === 'Other test note');
    await page.evaluate((id) => window.NH.router.go('all', '', id), notes.note);
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    assert.equal(await sourceText(page), fileBody);
    // A named non-empty block creates once. A second rendering must not overwrite an outside edit.
    await fillSource(page, '```nomnoml file="model.nomnoml"\n[A] -> [B]\n```');
    await page.getByRole('button', { name: 'Visual', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.nomnoml-block.rendered svg'));
    const modelPath = path.join(workspace, 'items', 'model.nomnoml');
    assert.equal(fs.readFileSync(modelPath, 'utf8').trim(), '[A] -> [B]');
    fs.writeFileSync(modelPath, '[Outside] -> [Wins]');
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    assert.equal(await sourceText(page), '```nomnoml file="model.nomnoml"\n```');
    // Existing files win over non-empty content.
    await fillSource(page, '```nomnoml file="model.nomnoml"\n[Must] -> [Not overwrite]\n```');
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.md-prev .nomnoml-block svg')?.textContent.includes('Outside'));
    assert.equal(fs.readFileSync(modelPath, 'utf8'), '[Outside] -> [Wins]');
    // Missing empty reference is explicit and editable.
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    await fillSource(page, '```graphviz file="missing.dot"\n```');
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.locator('.md-prev .source-diagram-block.failed').waitFor();
    await page.locator('.md-prev .graphviz-block').getByRole('button', { name: 'Edit source', exact: true }).click();
    await popup.locator('textarea').fill('digraph G { New -> File; }');
    await popup.getByRole('button', { name: 'Save', exact: true }).click();
    assert.ok(fs.existsSync(path.join(workspace, 'items', 'missing.dot')));
    // All file-backed engines, local chart data, unsupported paths and remote data.
    fs.writeFileSync(path.join(workspace, 'items', 'values.csv'), 'name,value\nLocal,7\nData,3\n');
    const engineResults = await page.evaluate(async (itemId) => {
      const NH = window.NH, context = { itemId }, output = [];
      const extensions = { graphviz: 'dot', wavedrom: 'json', vegalite: 'json', nomnoml: 'nomnoml',
        svgbob: 'bob', bytefield: 'edn', plantuml: 'puml', mermaid: 'mmd' };
      for (const [kind, source] of Object.entries(NH.sourceDiagrams.EXAMPLES)) {
        const file = 'engine-' + kind + '.' + extensions[kind];
        await NH.api.diagramFiles.create(context, file, source);
        const loaded = await NH.api.diagramFiles.read(context, file);
        const svg = await NH.sourceDiagrams.render(kind, loaded.source, context, file);
        output.push({ kind, svg: svg.startsWith('<svg') });
      }
      const spec = JSON.parse(NH.sourceDiagrams.EXAMPLES.vegalite);
      spec.data = { url: 'values.csv' };
      const local = await NH.sourceDiagrams.render('vegalite', JSON.stringify(spec), context);
      spec.data = { url: 'https://blocked.example/data.json' };
      let remote = '';
      try { await NH.sourceDiagrams.render('vegalite', JSON.stringify(spec), context); } catch (error) { remote = error.message; }
      spec.data = { values: [{ image: 'https://blocked.example/image.png' }] };
      spec.mark = 'image'; spec.encoding = { url: { field: 'image' } };
      let image = '';
      try { await NH.sourceDiagrams.render('vegalite', JSON.stringify(spec), context); } catch (error) { image = error.message; }
      return { output, local, remote, image };
    }, notes.note);
    assert.ok(engineResults.output.every((result) => result.svg));
    assert.match(engineResults.local, /Local/);
    assert.ok(engineResults.remote && engineResults.image, 'remote chart data and image marks are rejected');
    for (const theme of ['light', 'dark', 'solarized']) {
      await page.evaluate(async (theme) => {
        document.documentElement.classList.toggle('dark', theme === 'dark');
        document.documentElement.dataset.theme = theme;
        const box = document.createElement('div');
        box.id = 'diagram-theme-check';
        box.innerHTML = Object.entries(window.NH.sourceDiagrams.EXAMPLES).map(([kind, source]) =>
          window.NH.markdown.render('```' + kind + '\n' + source + '\n```')).join('');
        document.body.append(box);
        window.NH.sourceDiagrams.mount(box);
      }, theme);
      await page.waitForFunction(() => document.querySelectorAll('#diagram-theme-check .rendered svg').length === 8);
      await page.evaluate(() => document.querySelector('#diagram-theme-check').remove());
    }
    await page.evaluate((id) => window.NH.router.go('all', '', id), notes.other);
    await page.waitForFunction(() => document.querySelector('.ttl-in')?.value === 'Other test note');
    for (const kind of ['graphviz', 'wavedrom', 'vegalite', 'nomnoml', 'svgbob', 'bytefield']) {
      await page.getByRole('button', { name: 'Markdown', exact: true }).click();
      await fillSource(page, '');
      await page.getByRole('button', { name: 'Visual', exact: true }).click();
      await visual.click();
      await page.keyboard.type('/' + kind);
      await page.locator('.cmd-menu').getByText('/' + kind, { exact: true }).click();
      await page.getByRole('button', { name: 'Markdown', exact: true }).click();
      assert.ok((await sourceText(page)).includes('```' + kind + '\n'));
    }
    await page.evaluate((id) => window.NH.router.go('all', '', id), notes.note);
    await page.waitForFunction(() => document.querySelector('.ttl-in')?.value === 'Every diagram engine');
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.locator('.md-prev .graphviz-block.rendered svg').waitFor();
    await resizeWindow(app, page, 640, 720);
    await page.locator('.md-prev .graphviz-block').getByRole('button', { name: 'Edit source', exact: true }).click();
    const bounds = await popup.boundingBox();
    assert.ok(bounds.width <= 640 && bounds.x >= 0, 'popup fits narrow screen');
    await popup.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.evaluate(() => window.NH.router.go('settings', 'about'));
    await page.waitForFunction(() => window.NH_LICENSES?.libs.length > 27);
    const licenseChecks = await page.evaluate(() => ['graphviz', 'wavedrom', 'vega-lite', 'nomnoml', 'svgbob', 'bytefield']
      .map((engine) => {
        const library = window.NH_LICENSES.libs.find((entry) => (entry.id + ' ' + entry.name).toLowerCase().includes(engine));
        return { engine, present: !!library, text: library?.text || '' };
      }));
    assert.ok(licenseChecks.every((entry) => entry.present && entry.text.length > 100), JSON.stringify(licenseChecks));
    assert.deepEqual(network.filter((url) => !url.startsWith('https://fonts.')), [], 'no executable or data network downloads');
    assert.deepEqual(errors, []);
    console.log('Source diagram E2E passed: eight offline engines, files, source popup, conflicts, local data and themes.');
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
