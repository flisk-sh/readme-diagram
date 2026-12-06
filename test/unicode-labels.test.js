import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../src/index.js';
import { parseReadme } from '../src/parse.js';

test('the render endpoint clips labels at complete Unicode characters', async () => {
  const prefix = 'a'.repeat(38);
  const title = prefix + '𠮷野 project';
  const tagline = prefix + 'e\u0301quipe handbook';
  const response = await worker.fetch(new Request('https://diagram.test/render', {
    method: 'POST',
    headers: { 'content-type': 'text/markdown' },
    body: `# ${title}\n\n${tagline}\n`,
  }));

  assert.equal(response.status, 200);
  const svg = await response.text();
  assert.ok(!svg.includes('\uFFFD'), 'the SVG contains a replacement character');
  assert.match(svg, new RegExp(`<title id="t">${prefix}…</title>`));
  assert.match(svg, new RegExp(`class="head" x="266" y="53">${prefix}…<tspan`));
});

test('the parser clips the source tagline at a complete character', () => {
  const prefix = 'a'.repeat(86);
  assert.equal(parseReadme(`# Title\n\n${prefix}e\u0301quipe handbook\n`).tagline, prefix + '...');
});
