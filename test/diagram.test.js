import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import worker from '../src/index.js';
import { detect } from '../src/detect.js';
import { buildModel } from '../src/model.js';
import { parseReadme } from '../src/parse.js';
import { renderSvg } from '../src/render.js';
import { ICON_SVG } from '../src/icon.js';

const fx = (n) => readFileSync(new URL(`./fixtures/${n}.md`, import.meta.url), 'utf8');

test('parse: title, tagline, sections, shell commands', () => {
  const p = parseReadme(fx('fullstack'));
  assert.equal(p.title, 'Shop');
  assert.match(p.tagline, /online shop/);
  assert.deepEqual(p.sections.map((s) => s.title), ['Quick start', 'Stack']);
  assert.deepEqual(p.commands, ['docker compose up', 'npm install']);
});

test('parse: ignores headings inside code fences and handles CRLF', () => {
  const p = parseReadme('# A\r\n\r\n```bash\r\n# comment\r\nnpm test\r\n```\r\n## B\r\n');
  assert.deepEqual(p.sections.map((s) => s.title), ['B']);
  assert.deepEqual(p.commands, ['npm test']);
});

for (const [description, outer, inner] of [
  ['a shorter marker', '````', '```'],
  ['a different marker', '~~~', '```'],
  ['a marker with trailing text', '```', '```bash'],
]) {
  test(`parse: ${description} does not close a fence`, () => {
    const p = parseReadme([
      '# README', `${outer}text`, inner, '## Example heading',
      ` ${outer}${outer[0]}  `, '## Quick start', '```bash', 'npm test', '```',
    ].join('\n'));
    assert.deepEqual(p.sections.map((s) => s.title), ['Quick start']);
    assert.deepEqual(p.commands, ['npm test']);
  });
}

test('parse: empty and non-string input do not throw', () => {
  for (const v of ['', null, undefined]) assert.equal(parseReadme(v).sections.length, 0);
});

test('detect: finds languages, frameworks, services and files', () => {
  const d = detect(parseReadme(fx('fullstack')));
  assert.ok(d.languages.includes('TypeScript') && d.languages.includes('Python'));
  assert.ok(d.frameworks.includes('React') && d.frameworks.includes('FastAPI'));
  assert.ok(d.services.includes('Postgres') && d.services.includes('Redis') && d.services.includes('Docker'));
  assert.ok(d.files.includes('docker-compose.yml') && d.files.includes('Dockerfile'));
});

test('detect: repo file names add signals', () => {
  const d = detect(parseReadme('# x'), ['Cargo.toml', 'wrangler.toml']);
  assert.ok(d.languages.includes('Rust'));
  assert.ok(d.files.includes('wrangler.toml'));
});

test('model: deterministic', () => {
  assert.deepEqual(buildModel(fx('fullstack')), buildModel(fx('fullstack')));
});

test('render: valid-looking, animated, bounded size', () => {
  const svg = renderSvg(buildModel(fx('fullstack')));
  assert.match(svg, /^<svg [^>]*viewBox="0 0 1080 400"/);
  assert.match(svg, /<\/svg>\s*$/);
  assert.match(svg, /@keyframes m0/);
  assert.equal((svg.match(/<rect class="card"/g) ?? []).length, 3, 'three plain cards plus the hero');
  assert.match(svg, /class="arm"/);
  assert.match(svg, /prefers-color-scheme: dark/);
  assert.ok(svg.length < 60_000, `svg is ${svg.length} bytes`);
  assert.equal((svg.match(/<svg /g) ?? []).length, 1);
});

test('render: minimal README still produces a complete diagram', () => {
  const svg = renderSvg(buildModel(fx('minimal')));
  assert.match(svg, /<\/svg>\s*$/);
  assert.match(svg, /RADAR/);
});

test('render: hostile README text is escaped', () => {
  const svg = renderSvg(buildModel(fx('hostile')));
  assert.ok(!/<script/i.test(svg), 'no script tag');
  assert.ok(!/onerror=/i.test(svg.replace(/&lt;[^&]*&gt;/g, '')) || !/<img/i.test(svg));
  assert.match(svg, /&amp;|&quot;/);
});

test('render: golden snapshot of fullstack', () => {
  const svg = renderSvg(buildModel(fx('fullstack')));
  const golden = new URL('./fixtures/fullstack.svg', import.meta.url);
  if (process.env.UPDATE_GOLDEN) return void import('node:fs').then((f) => f.writeFileSync(golden, svg));
  assert.equal(svg, readFileSync(golden, 'utf8'));
});

test('worker: POST /render returns an svg', async () => {
  const res = await worker.fetch(new Request('https://x/render', { method: 'POST', body: fx('fullstack') }), {});
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /image\/svg\+xml/);
  assert.match(await res.text(), /^<svg /);
});

test('worker: bad repo names are rejected before any fetch', async () => {
  const res = await worker.fetch(new Request('https://x/..%2Fevil/repo.svg'), {});
  assert.ok([400, 404].includes(res.status));
});

test('worker: landing page and /ready', async () => {
  const home = await worker.fetch(new Request('https://x/'), { PUBLIC_ORIGIN: 'https://diagram.flisk.si' });
  assert.match(await home.text(), /diagram\.flisk\.si/);
  assert.equal((await worker.fetch(new Request('https://x/ready'), {})).status, 200);
  assert.equal((await worker.fetch(new Request('https://x/nope'), {})).status, 404);
});

test('render: long tagline is clipped to fit the hero card', () => {
  const svg = renderSvg(buildModel(`# T\n\n${'word '.repeat(40)}\n`));
  const head = svg.match(/class="head" x="266" y="53">([^<]*)</)[1];
  assert.ok(head.length <= 40, head);
});

test('github: falls back to raw.githubusercontent when the API is rate-limited', async () => {
  const { loadRepo } = await import('../src/github.js');
  const calls = [];
  const fetchImpl = async (u) => {
    calls.push(u);
    if (u.startsWith('https://api.github.com')) return new Response('limit', { status: 403 });
    return new Response('# Hi\n', { status: 200 });
  };
  const r = await loadRepo('a', 'b', { fetchImpl });
  assert.equal(r.readme, '# Hi\n');
  assert.ok(calls.some((u) => u.includes('raw.githubusercontent.com/a/b/HEAD/README.md')));
});

test('github: 404 stays not-found', async () => {
  const { loadRepo } = await import('../src/github.js');
  const r = await loadRepo('a', 'b', { fetchImpl: async () => new Response('', { status: 404 }) });
  assert.equal(r.error, 'not-found');
});

test('repo input: accepts owner/repo and every pasted GitHub URL shape', async () => {
  const { parseRepoInput: p } = await import('../src/repo-input.js');
  for (const v of ['flisk-sh/flisk', ' flisk-sh/flisk ', 'github.com/flisk-sh/flisk', 'https://github.com/flisk-sh/flisk/', 'https://www.github.com/flisk-sh/flisk.git', 'https://github.com/flisk-sh/flisk/tree/main/docs?x=1#y', 'git@github.com:flisk-sh/flisk.git']) {
    assert.equal(p(v), 'flisk-sh/flisk', v);
  }
  for (const v of ['', 'flisk', 'https://github.com/', '../x', 'a b/c', null, undefined, 'https://example.com/a/b/c<']) assert.equal(p(v), '', String(v));
});

test('site: landing, check redirect, result page, icon', async () => {
  const env = { PUBLIC_ORIGIN: 'https://diagram.flisk.si' };
  const get = (u) => worker.fetch(new Request(`https://x${u}`), env);
  const home = await (await get('/')).text();
  assert.match(home, /<form class="repo" action="\/check"/);
  const r = await worker.fetch(new Request('https://x/check?repo=' + encodeURIComponent('https://github.com/flisk-sh/flisk/')), env);
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), 'https://diagram.flisk.si/flisk-sh/flisk');
  const bad = await get('/check?repo=nope');
  assert.equal(bad.status, 400);
  assert.match(await bad.text(), /Enter a GitHub repo/);
  const res = await get('/flisk-sh/flisk');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /src="https:\/\/diagram\.flisk\.si\/flisk-sh\/flisk\.svg"/);
  assert.ok(!html.includes('https://diagram.flisk.si/https://'));
  assert.equal((await get('/icon.svg')).headers.get('content-type'), 'image/svg+xml');
});

test('site: favicon, apple-touch icon and header use the canonical README Diagram mark', async () => {
  const env = { PUBLIC_ORIGIN: 'https://diagram.flisk.si' };
  const get = (u) => worker.fetch(new Request(`https://x${u}`), env);
  const svg = await (await get('/icon.svg')).text();
  assert.equal(svg, ICON_SVG);
  assert.match(svg, /aria-label="README Diagram"/);
  const ico = await get('/favicon.ico');
  assert.equal(ico.headers.get('content-type'), 'image/x-icon');
  const icoBytes = new Uint8Array(await ico.arrayBuffer());
  assert.deepEqual([...icoBytes.slice(0, 4)], [0, 0, 1, 0]);
  assert.ok(icoBytes[4] >= 2, 'the icon file holds at least a 16 and a 32 pixel image');
  const png = await get('/apple-touch-icon.png');
  assert.equal(png.headers.get('content-type'), 'image/png');
  const pngBytes = new Uint8Array(await png.arrayBuffer());
  assert.deepEqual([...pngBytes.slice(1, 4)], [0x50, 0x4e, 0x47]);
  assert.equal(new DataView(pngBytes.buffer).getUint32(16), 180);
  const home = await (await get('/')).text();
  assert.match(home, /<link rel="icon" href="\/favicon\.ico" sizes="32x32">/);
  assert.match(home, /<link rel="icon" href="\/icon\.svg" type="image\/svg\+xml">/);
  assert.match(home, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png">/);
  assert.match(home, /<script src="https:\/\/flisk\.si\/assets\/bar\.js" data-product="README Diagram" data-icon="readme-diagram" data-accent="#1f9d6b"/);
});

test('site: hostile repo path cannot inject into the result page', async () => {
  const res = await worker.fetch(new Request('https://x/a%22%3E%3Cscript%3E/b'), {});
  assert.ok(res.status === 400 || !(await res.text()).includes('<script>alert'));
});

test('quality: thin repos are flagged, rich ones pass', async () => {
  const { quality } = await import('../src/model.js');
  assert.equal(quality(buildModel(fx('minimal'))).ok, false);
  assert.ok(quality(buildModel(fx('minimal'))).reasons.length >= 2);
  const rich = `# Rich\n\nA rich project with plenty of detail for the tagline.\n\n## Setup\n\n- React Vue Svelte Angular Astro Vite\n- Express Hono Fastify NestJS FastAPI Django\n- Postgres MySQL Redis Kafka Docker Qdrant\n\nTypeScript Python Go Rust Ruby PHP.\n`;
  assert.equal(quality(buildModel(rich)).ok, true);
});

test('render: few rows are centred, stat strip and INSIDE card appear', () => {
  const svg = renderSvg(buildModel(fx('minimal')));
  assert.match(svg, /building blocks/);
  assert.match(svg, /RUN/);
});

test('model: long README titles are cut at the colon', async () => {
  const { shortTitle } = await import('../src/model.js');
  assert.equal(shortTitle('README Score: your README, scored out of 100'), 'README Score');
  assert.equal(shortTitle('Tool - does things'), 'Tool');
  assert.equal(shortTitle('flisk-sh'), 'flisk-sh');
  assert.equal(shortTitle(''), '');
});

test('render: radar labels stay inside the radar card', () => {
  const svg = renderSvg(buildModel(fx('fullstack')));
  for (const m of svg.matchAll(/class="tag"[^>]* x="([\d.]+)"/g)) assert.ok(+m[1] >= 940 && +m[1] <= 1046, m[1]);
});

test('edit link: uses the real branch and README file, falls back to HEAD', async () => {
  const { readmeEditUrl } = await import('../src/github.js');
  const { resultPage } = await import('../src/page.js');
  const ok = async () => Response.json({ html_url: 'https://github.com/o/r/blob/trunk/docs/readme.md' });
  assert.equal(await readmeEditUrl('o', 'r', { fetchImpl: ok }), 'https://github.com/o/r/edit/trunk/docs/readme.md');
  const limited = async (u) => (String(u).startsWith('https://api.github.com') ? new Response('', { status: 403 }) : new Response('x "defaultBranch":"trunk" y'));
  assert.equal(await readmeEditUrl('o', 'r', { fetchImpl: limited }), 'https://github.com/o/r/edit/trunk/README.md');
  assert.equal(await readmeEditUrl('o', 'r', { fetchImpl: async () => new Response('', { status: 403 }) }), null);
  assert.equal(await readmeEditUrl('o', 'r', { fetchImpl: async () => { throw new Error('x'); } }), null);
  assert.match(resultPage('https://d', 'o/r', 'https://github.com/o/r/edit/trunk/docs/readme.md'), /href="https:\/\/github\.com\/o\/r\/edit\/trunk\/docs\/readme\.md"/);
  assert.match(resultPage('https://d', 'o/r', null), /edit\/HEAD\/README\.md/);
});

test('github: raw fallback tries readme.md when README.md is missing', async () => {
  const { loadRepo } = await import('../src/github.js');
  const fetchImpl = async (u) => {
    if (u.startsWith('https://api.github.com')) return new Response('', { status: 403 });
    return u.endsWith('/readme.md') ? new Response('# low\n') : new Response('', { status: 404 });
  };
  assert.equal((await loadRepo('a', 'b', { fetchImpl })).readme, '# low\n');
});

test('commands: only real runnable commands, never invented filler', () => {
  const svg = renderSvg(buildModel('# T\n\nA project long enough to have a tagline here.\n\n## Docs\n\nNothing to run.\n', [], 'o/t'));
  for (const fake of ['cat README.md', 'git log', 'open README.md', 'git clone t']) assert.ok(!svg.includes(fake), fake);
  assert.match(svg, /gh repo clone o\/t/);
  const p = parseReadme('```bash\necho hi\n./deploy.sh\nnpm run dev\nOutput: ok\n```\n');
  assert.deepEqual(p.commands, ['npm run dev']);
});

test('detect: a long README must mention a thing twice; "claude" alone is not Anthropic', () => {
  const long = `# X\n\n${'filler text. '.repeat(400)}\nOnce: Rust. Ask claude for help.\n`;
  const d = detect(parseReadme(long));
  assert.ok(!d.languages.includes('Rust') && !d.services.includes('Anthropic'));
});

test('model: sponsor and generic headings do not become sections', () => {
  const m = buildModel('# X\n\nA tagline that is long enough to count.\n\n## Gold Sponsors\n## Community\n## Real Feature\n');
  assert.deepEqual(m.inside, ['Real Feature']);
});

test('commands: shown whole or not at all, and never twice', () => {
  const md = '# T\n\nA project long enough to have a tagline here.\n\n```bash\nnpm install\nuv add "fastapi[standard]" --extra-index-url https://example.com/simple\nnpm run dev\n```\n';
  const svg = renderSvg(buildModel(md, [], 'o/t'));
  assert.ok(!svg.includes('…') || !/\$<\/tspan> uv add/.test(svg), 'no half command');
  assert.ok(!svg.includes('extra-index-url'));
  const shown = [...svg.matchAll(/<tspan>\$<\/tspan> ([^<]+)/g)].map((m) => m[1]);
  assert.equal(new Set(shown).size, shown.length, `repeated: ${shown}`);
});

test('manifest commands: package.json scripts and the right package manager', async () => {
  const { manifestCommands } = await import('../src/model.js');
  assert.deepEqual(manifestCommands(['package.json', 'pnpm-lock.yaml'], { scripts: { dev: 'x', build: 'y', test: 'z', other: 'q' } }), ['pnpm dev', 'pnpm build', 'pnpm test']);
  assert.deepEqual(manifestCommands(['package.json'], { scripts: { dev: 'x', test: 'z' } }), ['npm run dev', 'npm test']);
  assert.deepEqual(manifestCommands(['package.json', 'bun.lock'], { scripts: { start: 'x' } }), ['bun start']);
  assert.deepEqual(manifestCommands(['package.json'], { scripts: 'oops' }), []);
  assert.deepEqual(manifestCommands(['Cargo.toml', 'go.mod']), ['cargo build', 'cargo test', 'go build ./...', 'go test ./...']);
  assert.deepEqual(manifestCommands([], null), []);
});

test('manifest commands: a README with no commands still gets the repo\'s own, labelled as such', () => {
  const m = buildModel('# T\n\nA project long enough to have a tagline here.\n', ['package.json', 'pnpm-lock.yaml'], 'o/t', { scripts: { dev: 'x', build: 'y', test: 'z', lint: 'w' } });
  assert.deepEqual(m.commands, ['pnpm dev', 'pnpm build', 'pnpm test', 'pnpm lint']);
  const svg = renderSvg(m);
  assert.match(svg, /→ from the repo/);
  assert.match(svg, /pnpm dev/);
});

test('github: reads package.json when the repo has one, ignores a broken one', async () => {
  const { loadRepo } = await import('../src/github.js');
  const mk = (pkgBody) => async (u) => {
    if (u.endsWith('/readme')) return new Response('# x\n');
    if (u.endsWith('/contents')) return Response.json([{ name: 'package.json' }]);
    return new Response(pkgBody);
  };
  assert.deepEqual((await loadRepo('a', 'b', { fetchImpl: mk('{"scripts":{"dev":"x"}}') })).pkg, { scripts: { dev: 'x' } });
  assert.equal((await loadRepo('a', 'b', { fetchImpl: mk('{not json') })).pkg, null);
});

test('github: follows a symlinked README that raw returns as a bare path', async () => {
  const { loadRepo } = await import('../src/github.js');
  const fetchImpl = async (u) => {
    if (u.startsWith('https://api.github.com')) return new Response('', { status: 403 });
    if (u.endsWith('/HEAD/README.md')) return new Response('', { status: 404 });
    if (u.endsWith('/HEAD/readme.md')) return new Response('packages/next/README.md');
    if (u.endsWith('/HEAD/packages/next/README.md')) return new Response('# Real\n\nThe real readme.\n');
    return new Response('', { status: 404 });
  };
  assert.match((await loadRepo('a', 'b', { fetchImpl })).readme, /# Real/);
});

test('github: without the API, manifest files are probed on raw', async () => {
  const { loadRepo } = await import('../src/github.js');
  const fetchImpl = async (u, o = {}) => {
    if (u.startsWith('https://api.github.com')) return new Response('', { status: 403 });
    if (u.endsWith('/HEAD/README.md')) return new Response('# x\n');
    if (u.endsWith('/HEAD/package.json')) return new Response(o.method === 'HEAD' ? '' : '{"scripts":{"dev":"x"}}');
    if (u.endsWith('/HEAD/pnpm-lock.yaml')) return new Response('');
    return new Response('', { status: 404 });
  };
  const r = await loadRepo('a', 'b', { fetchImpl });
  assert.deepEqual(r.files.sort(), ['package.json', 'pnpm-lock.yaml']);
  assert.deepEqual(r.pkg, { scripts: { dev: 'x' } });
});

test('result page: the edit button copies the snippet and the steps say where to paste', async () => {
  const { resultPage } = await import('../src/page.js');
  const html = resultPage('https://diagram.flisk.si', 'flisk-sh/helpdock', 'https://github.com/flisk-sh/helpdock/edit/main/README.md');
  assert.match(html, /id="edit"[^>]*href="https:\/\/github\.com\/flisk-sh\/helpdock\/edit\/main\/README\.md"/);
  assert.match(html, /getElementById\('edit'\)\.addEventListener\('click'/);
  assert.match(html, /Ctrl\+V/);
});

test('site: share card is a 1200x630 PNG at an absolute og:image and twitter:image URL', async () => {
  const env = { PUBLIC_ORIGIN: 'https://diagram.flisk.si' };
  const home = await (await worker.fetch(new Request('https://x/'), env)).text();
  assert.match(home, /<meta property="og:image" content="https:\/\/diagram\.flisk\.si\/og\.png">/);
  assert.match(home, /<meta name="twitter:image" content="https:\/\/diagram\.flisk\.si\/og\.png">/);
  assert.match(home, /<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">/);
  const res = await worker.fetch(new Request('https://x/og.png'), env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
  const png = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual([...png.slice(1, 4)], [0x50, 0x4e, 0x47]);
  const dv = new DataView(png.buffer);
  assert.equal(dv.getUint32(16), 1200);
  assert.equal(dv.getUint32(20), 630);
  const head = await worker.fetch(new Request('https://x/og.png', { method: 'HEAD' }), env);
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-type'), 'image/png');
});

test('robots.txt points search engines at the sitemap, which lists the home page', async () => {
  const robots = await worker.fetch(new Request('https://x/robots.txt'), {});
  assert.equal(robots.status, 200);
  assert.match(await robots.text(), /^Sitemap: https:\/\/diagram\.flisk\.si\/sitemap\.xml$/m);
  const sitemap = await worker.fetch(new Request('https://x/sitemap.xml'), {});
  assert.equal(sitemap.status, 200);
  assert.match(sitemap.headers.get('content-type'), /application\/xml/);
  assert.match(await sitemap.text(), /<loc>https:\/\/diagram\.flisk\.si\/<\/loc>/);
});

test('the page loads Flisk Analytics in <head>', async () => {
  const html = await (await worker.fetch(new Request('https://diagram.test/'), {})).text();
  const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
  assert.ok(head.includes('<script defer data-domain="diagram.flisk.si" src="https://flisk.sh/a.js"></script>'));
});
