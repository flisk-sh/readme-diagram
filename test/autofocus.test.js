// A visitor can type as soon as the page opens. One input a page, or the page would jump.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { page } from '../src/page.js';

const focused = (html) => html.match(/<[^>]*\sautofocus[\s>]/g) ?? [];

test('the repository box has the cursor when the page opens', () => {
  const html = page('https://diagram.flisk.si');
  assert.equal(focused(html).length, 1);
  assert.match(html, /<input type="text" name="repo"[^>]* autofocus>/);
});

test('a box that is filled already is left alone', () => {
  assert.equal(focused(page('https://diagram.flisk.si', { value: 'a/b', error: 'no' })).length, 0);
});
