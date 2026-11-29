import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../src/index.js';
import { githubUrlPath } from '../src/repo-input.js';

const origin = 'https://diagram.flisk.si';
const forms = [
  'github.com/owner/repo',
  'https://github.com/owner/repo',
  'http://github.com/owner/repo',
  'www.github.com/owner/repo',
  'https://www.github.com/owner/repo',
  'github.com/owner/repo.git',
  'github.com/owner/repo/',
  'github.com/owner/repo/tree/main',
  'github.com/owner/repo/blob/main/README.md',
  'GitHub.com/owner/repo',
];

for (const form of forms) {
  test(`/${form} redirects to /owner/repo`, async () => {
    const res = await worker.fetch(new Request(`${origin}/${form}`));
    assert.equal(res.status, 301);
    assert.equal(res.headers.get('location'), `${origin}/owner/repo`);
  });
}

test('a github address before .svg and .json keeps the extension', async () => {
  for (const ext of ['svg', 'json']) {
    const res = await worker.fetch(new Request(`${origin}/https://github.com/owner/repo.${ext}`));
    assert.equal(res.status, 301);
    assert.equal(res.headers.get('location'), `${origin}/owner/repo.${ext}`);
  }
});

test('a collapsed scheme slash from a browser or proxy still works', () => {
  assert.equal(githubUrlPath('/https:/github.com/owner/repo'), '/owner/repo');
});

test('non-GitHub hosts and incomplete addresses are not redirected and do not crash', async () => {
  for (const p of ['/gitlab.com/owner/repo', '/https://gitlab.com/owner/repo', '/github.com', '/github.com//repo', '/github.com/ow%ner/repo']) {
    assert.equal(githubUrlPath(p), '', p);
    const res = await worker.fetch(new Request(`${origin}${p}`));
    assert.notEqual(res.status, 301, p);
    assert.ok(res.status === 404 || res.status === 400, `${p} -> ${res.status}`);
  }
});

test('an owner-only address is not rewritten', () => {
  assert.equal(githubUrlPath('/github.com/owner'), '');
});

test('plain /owner/repo routes are untouched', () => {
  assert.equal(githubUrlPath('/owner/repo'), '');
  assert.equal(githubUrlPath('/owner/repo.svg'), '');
  assert.equal(githubUrlPath('/'), '');
});
