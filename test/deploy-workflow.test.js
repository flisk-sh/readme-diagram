// .github/workflows/deploy.yml ships through the shared deploy-worker workflow, which runs the tests before the deploy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const yml = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');

test('the deploy goes through the shared deploy-worker workflow at main, so its fixes arrive with nothing to re-pin', () => {
  assert.match(yml, /uses: flisk-sh\/\.github\/\.github\/workflows\/deploy-worker\.yml@main$/m);
});

test('the tests run before the deploy, and nothing touches a database', () => {
  assert.match(yml, /test: npm test/);
  assert.match(yml, /database: false/);
});
