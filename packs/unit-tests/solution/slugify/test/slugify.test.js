import test from 'node:test';
import assert from 'node:assert/strict';
import { slugify } from '../src/slugify.js';

test('lowercases and joins words with a hyphen', () => {
  assert.strictEqual(slugify('Hello World'), 'hello-world');
});

test('trims edges and collapses whitespace runs', () => {
  assert.strictEqual(slugify('  Hello   World  '), 'hello-world');
});

test('turns punctuation and ampersands into a single hyphen', () => {
  assert.strictEqual(slugify('A/B & C'), 'a-b-c');
});

test('strips leading and trailing hyphens', () => {
  assert.strictEqual(slugify('--hello--'), 'hello');
});

test('treats non-ASCII letters as separators', () => {
  assert.strictEqual(slugify('Café au lait'), 'caf-au-lait');
});

test('returns an empty string for empty input', () => {
  assert.strictEqual(slugify(''), '');
});
