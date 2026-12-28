import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../src/index.js';

const get = (path, init = {}) => worker.fetch(new Request('https://diagram.flisk.si' + path, init), {}, { waitUntil() {} });

test('a wrong address answers 404 with a page that leads back to the front page', async () => {
  const res = await get('/no-such-page', { headers: { accept: 'text/html' } });
  assert.equal(res.status, 404);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const html = await res.text();
  assert.match(html, /<title>Page not found · Flisk README Diagram</);
  assert.match(html, /<a href="\/">/);
});

test('HEAD on a wrong address has the same status and no body', async () => {
  const res = await get('/no-such-page', { method: 'HEAD', headers: { accept: 'text/html' } });
  assert.equal(res.status, 404);
  assert.equal(await res.text(), '');
});

test('the title of the front page names Flisk', async () => {
  assert.match(await (await get('/')).text(), /<title>[^<]*Flisk/);
});
