// Switching AI on and setting it up: off by default, the steps in Settings > AI assistant, only set-up providers in
// "Assistant in use", the first one chosen for you, and a clear prompt when several are set up but none is chosen.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-ai-setup-'));
  const root = path.join(temp, 'root'), userData = path.join(temp, 'user-data'), appRoot = path.resolve(__dirname, '..');
  const shots = process.env.NOTEHUB_SHOTS;
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(root, 'workspaces', 'default'), { recursive: true });
  fs.writeFileSync(path.join(userData, 'location.json'), JSON.stringify({ baseDir: root }));
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ lastWorkspace: 'default', workspaceNamed: true }));
  fs.writeFileSync(path.join(root, 'workspaces', 'default', 'workspace.json'), JSON.stringify({ name: 'Default' }));
  let app;
  try {
    const executable = process.env.NOTEHUB_EXE || process.env.NOTEHUB_TEST_EXECUTABLE;
    app = await _electron.launch({
      executablePath: executable || require('electron'), args: executable ? [] : [appRoot], cwd: appRoot,
      env: { ...process.env, NOTEHUB_TEST_USER_DATA_DIR: userData }
    });
    const page = await app.firstWindow(), errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.waitForFunction(() => window.NH?.api && window.NH.store.state.settings);
    await page.evaluate(() => window.NH.store.saveSettings({ tips: { enabled: false, asked: true, seen: {} } }));
    const shown = (selector) => page.locator(selector).first().isVisible();
    const status = () => page.evaluate(() => window.NH.api.ai.status());
    const options = () => page.locator('.ai-steps ~ .set-row select, .set-row select').first().evaluate((s) =>
      [...s.options].map((o) => o.textContent));
    const settingsAi = async () => {
      await page.evaluate(() => window.NH.router.go('dashboard'));
      await page.evaluate(() => window.NH.router.go('settings', 'ai'));
      await page.locator('h2', { hasText: 'AI assistant' }).waitFor();
    };
    const card = (name) => page.locator('.card').filter({ has: page.locator('b', { hasText: name }) });

    // 1. Off by default: no AI button anywhere, and Settings > AI assistant shows only the switch.
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('ai-off')), true);
    assert.equal(await shown('.ai-toggle'), false);
    assert.equal((await status()).enabled, false);
    await settingsAi();
    await page.locator('.ai-off-notice').waitFor();
    assert.equal(await page.locator('.ai-steps').count(), 0);
    if (shots) await page.screenshot({ path: path.join(shots, 'ai-setup-off.png') });
    await page.locator('.ai-off-notice button', { hasText: 'Switch AI on' }).click();
    await page.locator('.ai-steps').waitFor();
    assert.equal(await shown('.ai-toggle'), true, 'the AI button appears');
    assert.equal((await status()).enabled, true);

    // 2. Nothing set up: step 1 is next, the chooser cannot be used, each card says what it needs.
    assert.match(await page.locator('.ai-steps li.next').innerText(), /Set up a provider/);
    const chooser = page.locator('.set-row', { has: page.locator('.eyebrow', { hasText: 'Assistant in use' }) }).locator('select');
    assert.equal(await chooser.isDisabled(), true);
    assert.deepEqual(await chooser.evaluate((s) => [...s.options].map((o) => o.textContent)), ['Set up a provider below first']);
    assert.match(await card('OpenAI-compatible').innerText(), /Needs a model/);
    assert.match(await card('Anthropic').innerText(), /Needs a key/);
    if (shots) await page.screenshot({ path: path.join(shots, 'ai-setup-steps.png') });

    // 3. A local model needs only a model name: it is set up, and as the only one it is chosen for you.
    await card('OpenAI-compatible').locator('input[list]').fill('llama3');
    await card('OpenAI-compatible').locator('input[list]').press('Tab');
    await page.waitForFunction(() => document.querySelectorAll('.ai-steps li.done').length === 3);
    assert.equal((await status()).active, 'compatible');
    assert.match(await card('OpenAI-compatible').innerText(), /In use/);
    assert.equal(await chooser.isDisabled(), false);
    assert.deepEqual(await chooser.evaluate((s) => [...s.options].map((o) => o.textContent)),
      ['OpenAI-compatible (Ollama, LM Studio, others) · llama3']);

    // 4. A second provider set up: listed too, but the one in use stays; providers not set up are never listed.
    await card('OpenAI').filter({ hasNotText: 'compatible' }).locator('input[type="password"]').fill('sk-test-not-real');
    await card('OpenAI').filter({ hasNotText: 'compatible' }).locator('button', { hasText: 'Save key' }).click();
    await page.waitForFunction(() => /Needs a model/.test([...document.querySelectorAll('.card')].find((c) => c.querySelector('b')?.textContent === 'OpenAI')?.innerText || ''));
    const openaiModel = card('OpenAI').filter({ hasNotText: 'compatible' }).locator('input[list]');
    await openaiModel.fill('gpt-test');
    await openaiModel.press('Tab');
    await page.waitForFunction(() => document.querySelectorAll('.set-row select option').length >= 2);
    assert.deepEqual((await chooser.evaluate((s) => [...s.options].map((o) => o.textContent))).sort(),
      ['OpenAI · gpt-test', 'OpenAI-compatible (Ollama, LM Studio, others) · llama3']);
    assert.equal((await status()).active, 'compatible');

    // 5. Two set up and none chosen: a warning in Settings, and the AI buttons say to choose rather than to set up.
    await page.evaluate(() => window.NH.api.ai.configure({ active: null }));
    await settingsAi();
    await page.locator('.ai-choose[role="alert"]').waitFor();
    assert.equal(await chooser.inputValue(), '');
    assert.equal((await chooser.evaluate((s) => s.options[0].textContent)), 'Choose a provider');
    assert.match(await page.locator('.ai-steps li.next').innerText(), /Choose the one to use/);
    if (shots) await page.screenshot({ path: path.join(shots, 'ai-setup-choose.png') });
    await page.locator('.ai-toggle').click();
    await page.locator('.ai-notice', { hasText: 'set up but not chosen' }).waitFor();
    await page.locator('.ai-notice button', { hasText: 'Choose a provider' }).click();
    await page.locator('.ai-choose').waitFor();
    await chooser.selectOption('openai');
    await page.waitForFunction(() => !document.querySelector('.ai-choose'));
    assert.equal((await status()).active, 'openai');

    // 6. Removing the key of the one in use lets it go; the only one left set up takes over.
    await card('OpenAI').filter({ hasNotText: 'compatible' }).locator('button', { hasText: 'Remove' }).click();
    await page.locator('.btn.primary', { hasText: /^Remove$/ }).last().click();
    await page.waitForFunction(async () => (await window.NH.api.ai.status()).active === 'compatible');

    assert.deepEqual(errors, []);
    console.log('ai-setup: ok');
  } finally {
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
