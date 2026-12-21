// Isolated desktop checks for the fixes from the requirements plan: items open in their own list (C1), the @ menu
// closes after a pick (E4), dates can be changed (E5), no headings in list items (B1), "On this page" jumps (B3),
// the Markdown box, fold arrows and list indents (M1 to M3), menu text size (I2), diagrams beside the bullet (V1), list marker spacing (V2, V3) and the whiteboard tools (I4 to I6).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { fillSource, sourceText } = require('./editorHelpers');
const { resizeWindow } = require('./windowHelpers');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-plan-fixes-')),
    userData = path.join(temp, 'user-data'),
    root = path.join(temp, 'root'),
    appRoot = path.resolve(__dirname, '..'),
    shots = process.env.NOTEHUB_SHOTS || '';
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(root, 'workspaces', 'default'), { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(root, 'workspaces', 'default', 'workspace.json'), JSON.stringify({ name: 'Default' }));
  let app;

  try {
    // NOTEHUB_EXE runs the same checks against a packaged build (for example dist/win-unpacked/Note Hub.exe).
    app = await _electron.launch({
      executablePath: process.env.NOTEHUB_EXE || require('electron'),
      args: process.env.NOTEHUB_EXE ? [] : [appRoot],
      cwd: appRoot,
      env: { ...process.env, NOTEHUB_TEST_USER_DATA_DIR: userData }
    });
    const page = await app.firstWindow(),
      errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await resizeWindow(app, page, 1600, 900);
    await page.waitForFunction(() => window.NH && window.NH.api && window.NH.store.state.settings);
    const ids = await page.evaluate(async () => {
      const api = window.NH.api,
        today = window.NH.util.dayKey();
      await window.NH.store.saveSettings({
        aiEnabled: true,
        wikiEnabled: true,
        editorModes: 'both',
        tips: { enabled: false, asked: true, seen: {} }
      });
      await api.people.create({ name: 'Ana' });
      const work = await api.lists.create({ name: 'Work', kind: 'list' }),
        task = await api.items.create({ type: 'task', title: 'Calendar task', due: today, listId: work.id }),
        note = await api.items.create({ type: 'note', title: 'Scratch', body: '', listId: work.id }),
        board = await api.items.create({ type: 'whiteboard', title: 'Board', listId: work.id });
      await api.wiki.createWiki('Eng');
      await api.wiki.createPage('Eng', '', 'Guide');
      await api.wiki.write('Eng', 'Guide', '# Guide\n\nIntro\n\n## Install\n\nSteps\n\n## Usage\n\nMore');
      await window.NH.store.refreshMeta();
      return { work: work.id, task: task.id, note: note.id, board: board.id };
    });
    const route = () => page.evaluate(() => window.NH.router.parse());
    const tab = (name) => page.getByRole('button', { name, exact: true }).click();
    const visual = page.locator('.md-visual');
    const openNote = async () => {
      await page.evaluate((i) => window.NH.router.go('list', i.work, i.note), ids);
      await page.locator('.md').waitFor();
    };

    // C1: the calendar's side panel opens the item on its own list page, not in Everything.
    await page.evaluate(() => window.NH.router.go('calendar'));
    await page.locator('.fc-calendar .cal-event.task').first().click();
    await page.getByRole('button', { name: 'Open full page' }).click();
    await page.waitForFunction((id) => window.NH.router.parse().name === 'list', ids.task);
    assert.deepEqual(
      await route().then((r) => [r.name, Number(r.arg), Number(r.sel)]),
      ['list', ids.work, ids.task]
    );
    await page.locator('.tree-title').waitFor();

    // E4: after picking a one-word person the menu closes, in Markdown and in Visual.
    await openNote();
    await tab('Markdown');
    await fillSource(page, '');
    await page.keyboard.type('Hi @An');
    await page.locator('.cmd-row', { hasText: 'Ana' }).waitFor();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.cmd-menu:visible').count(), 0);
    assert.equal(await sourceText(page), 'Hi @Ana');
    await page.keyboard.type(' and');
    assert.equal(await page.locator('.cmd-menu:visible').count(), 0);
    await tab('Visual');
    await visual.click();
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+a' : 'Control+a');
    await page.keyboard.type('@An');
    await page.locator('.cmd-row', { hasText: 'Ana' }).waitFor();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.cmd-menu:visible').count(), 0);

    // M1: no outline round the Markdown box, and the source fills the box (a click near its bottom reaches the text).
    await tab('Markdown');
    await fillSource(page, 'Short');
    await page.locator('.md-src .cm-content').click();
    const box = await page.evaluate(() => {
      const md = document.querySelector('.md'),
        content = document.querySelector('.md-src .cm-content');
      return {
        outline: getComputedStyle(md).outlineStyle,
        shadow: getComputedStyle(content).boxShadow,
        content: content.getBoundingClientRect().height,
        wrap: document.querySelector('.md-source-wrap').getBoundingClientRect().height
      };
    });
    assert.equal(box.outline, 'none');
    assert.equal(box.shadow, 'none');
    assert.ok(box.content >= box.wrap - 1, JSON.stringify(box));
    const wrap = await page.locator('.md-source-wrap').boundingBox();
    await page.evaluate(() => document.activeElement.blur());
    await page.mouse.click(wrap.x + wrap.width / 2, wrap.y + wrap.height - 10);
    await page.keyboard.type('!');
    assert.equal(await sourceText(page), 'Short!');

    // M2 and M3: fold arrows sit on the first line of their row, set in from the edge and close to the text; every line of
    // a list item, wrapped or not, starts where the item's text starts.
    const words = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau '.repeat(4);
    await fillSource(
      page,
      `## Heading\n\n- Bullet ${words}\n  - Nested ${words}\n\n    Second paragraph ${words}\n- [ ] Task ${words}\n  Under the task ${words}\nLazy line ${words}\n\n10. Ten ${words}\n    Under ten ${words}`
    );
    await page.waitForTimeout(300);
    const layout = await page.evaluate(() => {
      const textNodes = (el) => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
          out = [];
        let node;

        while ((node = walker.nextNode())) out.push(node);

        return out;
      };
      const charRect = (nodes, index) => {
        for (const node of nodes) {
          if (index < node.length) {
            const range = document.createRange();
            range.setStart(node, index);
            range.setEnd(node, index + 1);
            return range.getClientRects()[0];
          }

          index -= node.length;
        }
      };
      const lines = [...document.querySelectorAll('.md-src .cm-line')].filter((line) => line.textContent.trim());
      const rows = lines.map((line) => {
        const nodes = textNodes(line),
          text = line.textContent,
          start = /^[ \t]*(?:(?:[-+*]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)?/.exec(text)[0].length,
          range = document.createRange();
        range.setStart(nodes[0], 0);
        range.setEnd(nodes[nodes.length - 1], nodes[nodes.length - 1].length);
        const rects = [...range.getClientRects()].filter((rect) => rect.width > 0),
          tops = [...new Set(rects.map((rect) => Math.round(rect.top)))];
        return {
          text: text.trim().slice(0, 12),
          textStart: charRect(nodes, start).left,
          first: charRect(nodes, start),
          wrapStart: Math.min(...rects.filter((rect) => Math.round(rect.top) === tops[1]).map((rect) => rect.left)),
          wraps: tops.length
        };
      });
      const edge = document.querySelector('.md-source-wrap').getBoundingClientRect().left;
      const arrows = [...document.querySelectorAll('.md-src .cm-foldGutter .cm-gutterElement span')].map((span) => {
        const box = span.getBoundingClientRect(),
          row = rows.find((r) => Math.abs(r.first.top + r.first.height / 2 - (box.top + box.height / 2)) < 3);
        return { row: row && row.text, inset: box.left - edge, gap: row && rows[0].textStart - box.right };
      });
      return { rows: rows.map(({ first, ...row }) => row), arrows };
    });

    for (const row of layout.rows.filter((r) => !r.text.startsWith('#'))) {
      assert.ok(row.wraps > 1, row.text + ' should wrap');
      assert.ok(Math.abs(row.wrapStart - row.textStart) < 1, JSON.stringify(row));
    }

    for (const name of ['## Heading', '- Bullet', '- Nested', '- [ ] Task'])
      assert.ok(layout.arrows.some((arrow) => arrow.row && arrow.row.startsWith(name)), name + ': arrow on its first line');

    for (const arrow of layout.arrows.filter((a) => a.row)) assert.ok(arrow.inset >= 8 && arrow.gap >= 6 && arrow.gap <= 14, JSON.stringify(arrow));

    if (shots) await page.screenshot({ path: path.join(shots, 'plan-fixes-markdown-lists.png') });

    // B1: Markdown headings inside a list open as bold text; the heading buttons are off inside a list item.
    await fillSource(page, '- ## Heading in a list\n\nPara');
    await tab('Visual');
    assert.equal(await visual.locator('li h1, li h2, li h3').count(), 0);
    assert.equal(await visual.locator('li strong').textContent(), 'Heading in a list');
    await visual.locator('li strong').click();
    await page.waitForFunction(() => document.querySelector('[data-tool="H2"]').disabled);
    await page.locator('[data-tool="H2"]').click({ force: true });
    assert.equal(await visual.locator('h2').count(), 0);
    await visual.getByText('Para').click();
    await page.waitForFunction(() => !document.querySelector('[data-tool="H2"]').disabled);

    // E5: a date opens the calendar on itself and the pick replaces it, in Visual (click) and Markdown (Ctrl+click).
    await tab('Markdown');
    await fillSource(page, '[2026-03-04|iso] due');
    await tab('Visual');
    await visual.locator('.nh-date').click();
    await page.locator('.dp').waitFor();
    const dayLabel = (key) => page.evaluate((k) => window.NH.markdown.formatDate(k, 'long'), key);
    assert.equal(await page.locator('.dp-day.on').getAttribute('aria-label'), await dayLabel('2026-03-04'));
    await page.locator('.dp-day:not(.other)').filter({ hasText: /^10$/ }).click();
    await page.waitForFunction(() => !document.querySelector('.dp'));
    assert.equal(await visual.locator('.nh-date').getAttribute('data-date'), '2026-03-10');
    await tab('Markdown');
    assert.equal(await sourceText(page), '[2026-03-10|iso] due');
    const line = await page.locator('.md-src .cm-line').first().boundingBox();
    await page.mouse.move(line.x + 12, line.y + line.height / 2);
    await page.keyboard.down('Control');
    await page.mouse.down();
    await page.mouse.up();
    await page.keyboard.up('Control');
    await page.locator('.dp').waitFor();
    assert.equal(await page.locator('.dp-day.on').getAttribute('aria-label'), await dayLabel('2026-03-10'));
    await page.locator('.dp-formats .chip', { hasText: 'Long' }).click();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.querySelector('.dp'));
    assert.equal(await sourceText(page), '[2026-03-11|long] due');

    // V1: a diagram alone in a list item starts on the bullet's line; its tools float over it on hover.
    await fillSource(page, '- ```mermaid\n  graph LR\n  A-->B\n  ```\n- Text item');
    await tab('Visual');
    await visual.locator('li .source-diagram-content svg').waitFor({ timeout: 30000 });
    const v1 = await page.evaluate(() => {
      const li = document.querySelector('.md-visual li'),
        svg = li.querySelector('.source-diagram-content svg');
      return {
        gap: svg.getBoundingClientRect().top - li.getBoundingClientRect().top,
        tools: getComputedStyle(li.querySelector('.source-diagram-tools')).display
      };
    });
    assert.ok(v1.gap < 4, 'diagram starts ' + v1.gap + 'px below the bullet');
    assert.equal(v1.tools, 'none');
    await visual.locator('li .rich-embed').first().hover();
    await page.getByRole('button', { name: 'Edit source' }).first().waitFor();

    if (shots) await page.screenshot({ path: path.join(shots, 'plan-fixes-diagram-in-list.png') });

    // V2 and V3: numbered and bullet lists start their text at the same place, and the space between a number and its text
    // matches the space after a bullet, at the top level and nested, in Visual and in Preview. Measured on screen pixels,
    // because a list marker is not in the DOM.
    await tab('Markdown');
    await fillSource(page, '- Bullet one\n  - Nested bullet\n\nText\n\n1. Number one\n   1. Nested number\n\nText\n\n9. Nine\n10. Ten');
    const markerGaps = async (root) => {
      const box = await page.locator(root).boundingBox(),
        png = (await page.screenshot({ clip: { x: box.x, y: box.y, width: Math.min(box.width, 400), height: Math.min(box.height, 400) } })).toString('base64');
      return page.evaluate(
        async ({ root, png }) => {
          const img = new Image();
          img.src = 'data:image/png;base64,' + png;
          await img.decode();
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const g = canvas.getContext('2d');
          g.drawImage(img, 0, 0);
          const data = g.getImageData(0, 0, img.width, img.height).data,
            el = document.querySelector(root),
            frame = el.getBoundingClientRect(),
            scale = img.width / Math.min(frame.width, 400),
            out = {};
          for (const li of el.querySelectorAll('li')) {
            const p = li.querySelector(':scope > p') || li,
              walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT),
              node = walker.nextNode(),
              range = document.createRange();
            range.setStart(node, 0);
            range.setEnd(node, 1);
            const r = range.getClientRects()[0],
              textX = (r.left - frame.left) * scale,
              y0 = Math.round((r.top - frame.top) * scale),
              y1 = Math.round((r.bottom - frame.top) * scale);
            let markerEnd = -1;
            for (let x = 0; x < textX - 1; x++)
              for (let y = y0; y < y1; y++) {
                const i = (y * img.width + x) * 4;
                if (data[i] < 110 && data[i + 1] < 110 && data[i + 2] < 110) {
                  markerEnd = x;
                  break;
                }
              }
            out[node.textContent.trim()] = {
              gap: (textX - markerEnd) / scale,
              text: r.left - frame.left
            };
          }
          return out;
        },
        { root, png }
      );
    };
    for (const [mode, root] of [
      ['Visual', '.md-visual.ProseMirror'],
      ['Preview', '.md-prev:not(.md-visual)']
    ]) {
      await tab(mode);
      await page.locator(root + ' ol li').first().waitFor();
      const m = await markerGaps(root);
      const shown = JSON.stringify(m);
      assert.ok(Math.abs(m['Bullet one'].text - m['Number one'].text) < 1, mode + ': bullet and number text start apart ' + shown);
      assert.ok(Math.abs(m['Nested bullet'].text - m['Nested number'].text) < 1, mode + ': nested text starts apart ' + shown);
      for (const [num, bullet] of [
        ['Number one', 'Bullet one'],
        ['Nested number', 'Nested bullet'],
        ['Nine', 'Bullet one'],
        ['Ten', 'Bullet one']
      ])
        assert.ok(Math.abs(m[num].gap - m[bullet].gap) <= 1.5, mode + ': gap after ' + num + ' ' + shown);
    }
    if (shots) await page.screenshot({ path: path.join(shots, 'plan-fixes-list-markers.png') });
    await tab('Visual');

    // I2: menus use the app's text size, like the rest of the window.
    await page.locator('.tree-title .btn').last().click();
    await page.locator('.ctxmenu .mi').first().waitFor();
    const sizes = await page.evaluate(() => [
      getComputedStyle(document.querySelector('.ctxmenu .mi')).fontSize,
      getComputedStyle(document.body).fontSize
    ]);
    assert.equal(sizes[0], sizes[1]);
    // The menu starts listening for Escape on the next tick, so press until it is gone.
    await page.waitForFunction(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return !document.querySelector('.ctxmenu');
    });

    // E3: toolbar tooltips end with the key, the Align menu and the / menu show keys in a column; Visual-only keys are
    // not offered in Markdown.
    const ctrl = process.platform === 'darwin' ? 'Cmd' : 'Ctrl',
      alt = process.platform === 'darwin' ? 'Option' : 'Alt';
    await openNote();
    const toolTitle = (label) => page.locator('.md-tools:visible button[aria-label="' + label + '"]').first().getAttribute('title');
    await tab('Visual');
    assert.match(await toolTitle('Bold'), new RegExp('\\(' + ctrl + '\\+B\\)$'));
    assert.match(await toolTitle('Heading 2'), new RegExp('\\(' + ctrl + '\\+' + alt + '\\+2\\)$'));
    assert.match(await toolTitle('Align text'), new RegExp(ctrl + '\\+Shift\\+L'));
    assert.match(await toolTitle('Text style: font, size, color and background'), new RegExp('Highlight ' + ctrl + '\\+Shift\\+H.*underline ' + ctrl + '\\+U'));
    await page.locator('.md-tools:visible button[aria-label="Align text"]').first().click();
    await page.locator('.ctxmenu .mi.has-key').first().waitFor();
    const alignRows = await page.$$eval('.ctxmenu .mi', (rows) =>
      rows.map((row) => [row.querySelector('.mi-label').textContent, row.querySelector('.mi-key').textContent])
    );
    assert.deepEqual(alignRows, [
      ['Left', ctrl + '+Shift+L'],
      ['Center', ctrl + '+Shift+E'],
      ['Right', ctrl + '+Shift+R'],
      ['Justify', ctrl + '+Shift+J']
    ]);
    const keyBox = await page.evaluate(() => {
      const row = document.querySelector('.ctxmenu .mi.has-key').getBoundingClientRect(),
        key = document.querySelector('.ctxmenu .mi-key').getBoundingClientRect();
      return { gap: row.right - key.right };
    });
    assert.ok(keyBox.gap < 16, 'the key text sits at the row end ' + JSON.stringify(keyBox));
    if (shots) await page.screenshot({ path: path.join(shots, 'plan-fixes-align-keys.png') });
    await page.keyboard.press('Escape');
    await visual.click();
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+a' : 'Control+a');
    await page.keyboard.type('/h');
    await page.locator('.cmd-row', { hasText: '/h1' }).waitFor();
    assert.equal(await page.locator('.cmd-row', { hasText: '/h1' }).locator('.cmd-key').textContent(), ctrl + '+' + alt + '+1');
    if (shots) await page.screenshot({ path: path.join(shots, 'plan-fixes-slash-keys.png') });
    await page.keyboard.press('Escape');
    await tab('Markdown');
    assert.doesNotMatch(await toolTitle('Heading 2'), /\(/);
    assert.match(await toolTitle('Bold'), new RegExp('\\(' + ctrl + '\\+B\\)$'));
    await fillSource(page, '');
    await page.keyboard.type('/h');
    await page.locator('.cmd-row', { hasText: '/h1' }).waitFor();
    assert.equal(await page.locator('.cmd-row', { hasText: '/h1' }).locator('.cmd-key').count(), 0);
    await page.keyboard.press('Escape');

    // I3: Settings > About lists the libraries by name, each with a link to its source code (opened in the system browser,
    // so the test reads the links instead of clicking them).
    await page.evaluate(() => window.NH.router.go('settings', 'about'));
    await page.locator('details.card .lib-links').first().waitFor({ state: 'attached', timeout: 20000 });
    const libraries = await page.$$eval('details.card', (cards) =>
      cards
        .filter((card) => card.querySelector('.lib-links'))
        .map((card) => ({
          name: card.querySelector('summary b').textContent,
          links: [...card.querySelectorAll('.lib-links a')].map((a) => [a.textContent, a.getAttribute('href'), a.target])
        }))
    );
    assert.equal(libraries.length, await page.evaluate(() => window.NH_LICENSES.libs.length));
    const names = libraries.map((l) => l.name);
    assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })));
    for (const library of libraries) {
      const source = library.links.find((link) => link[0] === 'Source code');
      assert.ok(source && /^https:\/\//.test(source[1]) && source[2] === '_blank', library.name + ' ' + JSON.stringify(library.links));
    }
    assert.deepEqual(libraries.find((l) => l.name === 'CodeMirror View').links.map((link) => link[0]), ['Website', 'Source code']);
    assert.deepEqual(libraries.find((l) => l.name === 'Chokidar').links.map((link) => link[0]), ['Source code']);
    if (shots) {
      await page.locator('details.card', { hasText: 'CodeMirror View' }).locator('summary').click();
      await page.locator('details.card', { hasText: 'CodeMirror View' }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(shots, 'plan-fixes-about-libraries.png') });
    }

    // B3: "On this page" rows go to the heading in Visual and put the caret on it in Markdown.
    await page.evaluate(() => window.NH.router.go('wiki', 'Eng', null, { page: 'Guide' }));
    await page.locator('.md-visual h2').first().waitFor();
    const outline = page.locator('.outline-row', { hasText: 'Usage' });

    if (!(await outline.isVisible())) await page.getByText(/On this page/).click();

    await outline.click();
    const mark = await page.locator('.flash-mark').boundingBox(),
      usage = await page.locator('.md-visual h2', { hasText: 'Usage' }).boundingBox();
    assert.ok(Math.abs(mark.y - usage.y) < 2 && Math.abs(mark.x - usage.x) < 2, JSON.stringify({ mark, usage }));
    await tab('Markdown');
    await page.locator('.outline-row', { hasText: 'Install' }).click();
    await page.waitForFunction(() => document.querySelector('.md-src .cm-activeLine')?.textContent === '## Install');

    // I4 to I6: Notehub's whiteboard tools are as tall as Excalidraw's toolbar, with its thin 16 px icons.
    await page.evaluate((i) => window.NH.router.go('list', i.work, i.board), ids);
    await page.locator('.wb-action-block').waitFor({ timeout: 30000 });
    const wb = await page.evaluate(() => {
      const block = document.querySelector('.wb-action-block'),
        toolbar = document.querySelector('.App-toolbar'),
        svg = block.querySelector('svg');
      return {
        block: block.getBoundingClientRect().height,
        toolbar: toolbar.getBoundingClientRect().height,
        icon: svg.getBoundingClientRect().width,
        stroke: getComputedStyle(svg).strokeWidth
      };
    });
    assert.equal(wb.block, wb.toolbar);
    assert.equal(wb.icon, 16);
    assert.equal(wb.stroke, '1px');

    if (shots) {
      const board = await page.locator('.wb-board').boundingBox();
      await page.screenshot({ path: path.join(shots, 'plan-fixes-whiteboard.png'), clip: { ...board, height: 80 } });
    }

    // C6: AI can be switched off in Settings > Features (every AI button goes, the panel shuts, MCP stops), and when it is
    // on without a provider, Refine says so at the button and leads to Settings > AI assistant instead of failing.
    const shown = (selector) => page.locator(selector).first().isVisible();
    const aiOn = (on) => page.evaluate((on) => window.NH.store.saveSettings({ aiEnabled: on }), on);
    assert.equal(await shown('.wb-mermaid-ai'), true);
    await aiOn(false);
    assert.equal(await shown('.wb-mermaid-ai'), false);
    await aiOn(true);
    assert.equal(await shown('.wb-mermaid-ai'), true);
    await page.locator('.wb-mermaid-ai').click();
    await page.locator('.ctxmenu .mi-note', { hasText: 'No AI provider is set up' }).waitFor();
    await page.waitForFunction(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return !document.querySelector('.ctxmenu');
    });
    await openNote();
    await tab('Visual');
    assert.equal(await shown('.ai-toggle'), true);
    assert.equal(await shown('.ai-refine-button'), true);
    await page.locator('.ai-refine-button').first().click();
    await page.locator('.ctxmenu .mi-note', { hasText: 'No AI provider is set up' }).waitFor();
    assert.equal(await page.locator('.ai-refine-modal').count(), 0);
    if (shots) await page.screenshot({ path: path.join(shots, 'plan-fixes-ai-not-set-up.png') });
    await page.locator('.ctxmenu .mi', { hasText: 'Set up AI' }).click();
    await page.locator('h2', { hasText: 'AI assistant' }).waitFor();
    await page.locator('.ai-toggle').click();
    await page.waitForFunction(() => document.querySelector('.ai-open'));
    await page.evaluate(() => window.NH.router.go('settings', 'features'));
    const aiSwitch = page.locator('.set-row').filter({ has: page.locator('.eyebrow', { hasText: /^AI assistant$/ }) }).locator('input[type="checkbox"]');
    await aiSwitch.uncheck();
    await page.waitForFunction(() => document.documentElement.classList.contains('ai-off'));
    assert.equal(await page.evaluate(() => !!document.querySelector('.ai-open')), false, 'the panel shuts');
    assert.equal(await shown('.ai-toggle'), false);
    assert.equal((await page.evaluate(() => window.NH.api.ai.status())).enabled, false);
    await openNote();
    await tab('Visual');
    assert.equal(await shown('.ai-refine-button'), false);
    await page.evaluate(() => window.NH.router.go('settings', 'ai'));
    await page.locator('.ai-off-notice', { hasText: 'AI is off' }).waitFor();
    if (shots) await page.screenshot({ path: path.join(shots, 'plan-fixes-ai-off.png') });
    await page.evaluate(() => window.NH.router.go('settings', 'features'));
    await aiSwitch.check();
    await page.waitForFunction(() => !document.documentElement.classList.contains('ai-off'));
    assert.equal(await shown('.ai-toggle'), true);

    // Ctrl/Cmd+A: nothing outside a field or editor; inside one, only its own text.
    const selectAll = process.platform === 'darwin' ? 'Meta+a' : 'Control+a';
    const selected = () => page.evaluate(() => window.getSelection().toString());
    await page.evaluate(() => window.NH.router.go('dashboard'));
    await page.locator('h1', { hasText: 'Dashboard' }).waitFor();
    await page.locator('h1', { hasText: 'Dashboard' }).click();
    await page.keyboard.press(selectAll);
    assert.equal(await selected(), '');
    assert.equal(await page.locator('.sidebar').evaluate((el) => getComputedStyle(el).userSelect), 'none');
    await page.locator('.topbar input').first().fill('find me');
    await page.keyboard.press(selectAll);
    assert.deepEqual(
      await page.locator('.topbar input').first().evaluate((el) => [el.selectionStart, el.selectionEnd]),
      [0, 7]
    );
    await page.keyboard.press('Escape');
    await openNote();
    await tab('Markdown');
    await fillSource(page, 'Only this note');
    await page.locator('.md-src .cm-content').click();
    await page.keyboard.press(selectAll);
    assert.equal(await selected(), 'Only this note');
    await tab('Preview');
    await page.locator('.md-prev:not(.md-visual)').click();
    await page.keyboard.press(selectAll);
    assert.equal((await selected()).trim(), 'Only this note');

    assert.deepEqual(errors, []);
    console.log('Plan fixes E2E passed: C1, E4, M1 to M3, B1, E5, V1 to V3, E3, I2, I3, B3, I4 to I6, C6 and Ctrl+A.');
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
