const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/shared/searchQuery');

test('plain words: every word must appear, each as a prefix', () => {
  assert.equal(S.fts('budget plan'), '"budget"* AND "plan"*');
  assert.equal(S.fts('  '), '');
  assert.equal(S.fts('Café-menu'), '"café menu"', 'words joined by punctuation stay together');
});

test('quoted phrases match as written', () => {
  assert.equal(S.fts('"budget review" q1'), '"budget review" AND "q1"*');
  assert.equal(S.fts('"unclosed phrase'), '"unclosed phrase"');
});

test('minus leaves words and phrases out', () => {
  assert.equal(S.fts('recipe -spinach'), '"recipe"* NOT "spinach"*');
  assert.equal(S.fts('recipe -"palak paneer"'), '"recipe"* NOT "palak paneer"');
  assert.equal(S.fts('-spinach'), '', 'only exclusions: nothing to match');
  assert.equal(S.fts('a-b'), '"a b"', 'a hyphen inside a word is not an exclusion');
});

test('OR joins the words either side', () => {
  assert.equal(S.fts('palak OR spinach recipe'), '("palak"* OR "spinach"*) AND "recipe"*');
  assert.equal(S.fts('OR palak'), '"palak"*', 'a leading OR is ignored');
  assert.equal(S.fts('a OR b OR c'), '("a"* OR "b"* OR "c"*)');
});

test('tags, people, type and list are filters, not text', () => {
  const p = S.parse('#Recipes @Ana @"Ana Lee" type:tasks in:"Home stuff" soup');
  assert.deepEqual(p.tags, ['recipes']);
  assert.deepEqual(p.people, ['Ana', 'Ana Lee']);
  assert.equal(p.type, 'task');
  assert.equal(p.list, 'Home stuff');
  assert.equal(S.fts(p), '"soup"*');
  assert.equal(S.hasFilters(p), true);
  assert.equal(S.parse('type:pages').type, 'wiki');
  assert.equal(S.parse('type:docs').type, 'document');
  assert.equal(S.hasFilters(S.parse('soup')), false);
  assert.equal(S.fts('note:thing'), '"note thing"', 'an unknown key is text');
});

test('distance counts a swap as one change', () => {
  assert.equal(S.distance('recipe', 'recipe', 2), 0);
  assert.equal(S.distance('recpie', 'recipe', 2), 1);
  assert.equal(S.distance('recepie', 'recipe', 2), 2);
  assert.equal(S.distance('kitten', 'sitting', 2), 3, 'stops once past the limit');
});

test('suggestions replace misspelt words with the closest known word', () => {
  const dict = new Map([
    ['recipe', 5],
    ['recipes', 3],
    ['spinach', 2],
    ['budget', 4],
    ['bridge', 1]
  ]);
  assert.equal(S.closest('recepie', dict), 'recipe');
  assert.equal(S.closest('spinch', dict), 'spinach');
  assert.equal(S.closest('budget', dict), '', 'a known word is not changed');
  assert.equal(S.closest('xyzzy', dict), '');
  assert.equal(S.closest('abc', dict), '', 'short words are left alone');
  assert.equal(S.suggest('recepie spinch #tag', dict), 'recipe spinach #tag');
  assert.equal(S.suggest('budget', dict), '');
  assert.equal(S.suggest('recepie', dict, (w) => w === 'recepie'), '', 'a word that has matches is kept');
});
