import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../src/index.js';

test('the header names the site and leads home', async () => {
  const res = await worker.fetch(new Request('https://diagram.flisk.si/', { headers: { accept: 'text/html' } }), {}, { waitUntil() {} });
  const header = /<header class="top[\s\S]*?<\/header>/.exec(await res.text())[0];
  assert.match(header, /aria-label="Site"><a href="\/">README Diagram<\/a>/);
  assert.equal(header.match(/<a /g).length, 3);
});
