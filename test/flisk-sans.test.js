import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import worker from '../src/index.js';
import { donePage, page, resultPage } from '../src/page.js';

const LINK = '<link rel="stylesheet" href="https://flisk.si/assets/fonts/flisk-sans.css?v=1">';
const OLD_FONTS = /Mona Sans|Inter\b|Geist|googleapis|gstatic/;

test('every HTML page kind links the Flisk Sans stylesheet before its own styles', () => {
  const pages = {
    home: page('https://diagram.flisk.si'),
    result: resultPage('https://diagram.flisk.si', 'flisk-sh/flisk', 'https://github.com/x', {}),
    done: donePage('https://diagram.flisk.si', { error: 'x' }),
    privacy: readFileSync(new URL('../public/privacy/index.html', import.meta.url), 'utf8'),
  };
  for (const [kind, html] of Object.entries(pages)) {
    const at = html.indexOf(LINK);
    assert.ok(at > -1, `${kind} links flisk-sans.css`);
    assert.ok(at < html.indexOf('<style>'), `${kind} links it before the inline styles`);
    assert.match(html, /font:[^;]*"Flisk Sans"/, `${kind} body uses Flisk Sans`);
    assert.doesNotMatch(html, OLD_FONTS, `${kind} has no old text font`);
  }
});

test('the CSP lets the stylesheet and the font files load, from nowhere else', async () => {
  const res = await worker.fetch(new Request('https://diagram.flisk.si/'), {}, { waitUntil() {} });
  const csp = res.headers.get('content-security-policy');
  assert.match(csp, /style-src [^;]*https:\/\/flisk\.si(;|\s)/);
  assert.match(csp, /font-src https:\/\/raw\.githubusercontent\.com;/);
  assert.doesNotMatch(csp, /fonts\.(googleapis|gstatic)\.com/);
});

test('the privacy notice says GitHub receives the IP address for the font', () => {
  for (const f of ['../PRIVACY.md', '../public/privacy/index.html']) {
    const text = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.match(text, /Flisk Sans/);
    assert.match(text, /raw\.githubusercontent\.com/);
  }
});
