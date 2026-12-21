const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const AI = require('../src/shared/ai');
const createAi = require('../src/main/services/ai');

const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from('enc:' + s),
  decryptString: (b) => Buffer.from(b).toString().slice(4)
};

function fixture(t, ai = {}) {
  const root = path.resolve('.ai-setup-test-' + crypto.randomBytes(8).toString('hex'));
  fs.mkdirSync(root);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const config = {
    baseDir: root,
    workspace: { name: 'Test' },
    data: { aiEnabled: true, ai },
    save(patch) {
      this.data = { ...this.data, ...patch };
    }
  };
  const agent = createAi({
    config, app: { getPath: () => root, getVersion: () => '1' }, safeStorage,
    repos: { files: { schedule: () => {} } }, templates: {}, send: () => {}
  });
  return { ai: agent, config };
}
const ready = (s) => s.providers.filter((p) => p.configured).map((p) => p.id);

test('a provider is set up with a model and a key, or a model alone when no key is needed', () => {
  assert.equal(AI.configured({ hasKey: true, model: 'm' }), true);
  assert.equal(AI.configured({ hasKey: true, model: '  ' }), false);
  assert.equal(AI.configured({ hasKey: false, model: 'm' }), false);
  assert.equal(AI.configured({ keyOptional: true, model: 'llama3' }), true);
  assert.equal(AI.configured({ keyOptional: true, model: '' }), false);
  assert.equal(AI.configured(null), false);
});

test('status marks set-up providers; the first one set up is chosen for you', async (t) => {
  const { ai, config } = fixture(t);
  assert.deepEqual(ready(ai.status()), []);
  assert.equal(ai.status().active, null);

  ai.setKey('openai', 'sk-1');
  assert.deepEqual(ready(ai.status()), [], 'a key without a model is not set up');
  assert.equal(ai.status().active, null);

  await ai.configure({ providers: { openai: { model: 'gpt-x' } } });
  assert.deepEqual(ready(ai.status()), ['openai']);
  assert.equal(ai.status().active, 'openai', 'the only set-up provider is chosen');
  assert.equal(config.data.ai.active, 'openai');
});

test('with two set up nothing is switched for you, and choosing needs a set-up provider', async (t) => {
  const { ai } = fixture(t, { active: null, providers: { openai: { model: 'gpt-x' }, compatible: { model: 'llama3' } } });
  ai.setKey('openai', 'sk-1');
  assert.deepEqual(ready(ai.status()).sort(), ['compatible', 'openai']);
  assert.equal(ai.status().active, null, 'two set up: the user chooses');

  await assert.rejects(ai.configure({ active: 'anthropic' }), /Save a key for Anthropic/);
  ai.setKey('gemini', 'g-1');
  await assert.rejects(ai.configure({ active: 'gemini' }), /Choose a model for Google \(Gemini\)/);
  assert.equal((await ai.configure({ active: 'compatible' })).active, 'compatible');
});

test('the provider in use is let go when it stops being set up', async (t) => {
  const { ai } = fixture(t, { active: 'openai', providers: { openai: { model: 'gpt-x' }, anthropic: { model: 'claude' } } });
  ai.setKey('openai', 'sk-1');
  ai.setKey('anthropic', 'a-1');
  assert.equal(ai.status().active, 'openai');

  await ai.configure({ providers: { openai: { model: '' } } });
  assert.equal(ai.status().active, 'anthropic', 'only Anthropic is left set up, so it takes over');

  ai.removeKey('anthropic');
  assert.equal(ai.status().active, null);
});

test('AI is off by default, and a saved choice is kept', (t) => {
  const { Config } = require('../src/main/config');
  const make = (app) => {
    const dir = path.resolve('.ai-config-test-' + crypto.randomBytes(8).toString('hex'));
    fs.mkdirSync(path.join(dir, 'root'), { recursive: true });
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    if (app) fs.writeFileSync(path.join(dir, 'root', 'app.json'), JSON.stringify(app));
    return new Config({ userDataDir: path.join(dir, 'user'), defaultRoot: path.join(dir, 'root') });
  };
  assert.equal(make(null).data.aiEnabled, false);
  assert.equal(make({ ai: { active: 'openai' } }).data.aiEnabled, false, 'a provider alone does not turn AI on');
  assert.equal(make({ aiEnabled: true }).data.aiEnabled, true, 'a saved choice wins');
});
