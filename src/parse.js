// README markdown -> plain facts. No network, no LLM: headings, badges, code fences, lists.

import { takeWholeCharacters } from './text.js';

// A line only counts as a command when it starts with a program people actually run.
const RUNNABLE = /^(npm|npx|pnpm|yarn|bun|bunx|deno|node|pip3?|pipx|uv|uvx|poetry|python3?|cargo|rustup|go|docker|docker-compose|make|git|gh|brew|curl|wget|sudo|apt|apt-get|dotnet|mvn|gradle|bundle|gem|composer|flisk|tilt|kubectl|helm|terraform|\.\/[\w.-]+|bash|sh)\s/;

const SHELL = new Set(['bash', 'sh', 'shell', 'zsh', 'console', 'terminal']);

export function parseReadme(md) {
  const text = String(md ?? '').replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  const sections = [];
  const commands = [];
  const fenceLangs = new Set();
  let title = '';
  let tagline = '';
  let fenceMarker = '';
  let fenceLang = '';
  let current = null;

  for (const raw of lines) {
    const fence = raw.match(/^\s*(```+|~~~+)/);
    if (fence) {
      const marker = fence[1];
      const info = raw.slice(fence[0].length).trim();
      if (!fenceMarker) {
        fenceMarker = marker;
        fenceLang = (info.match(/^[\w+-]+/)?.[0] || '').toLowerCase();
        if (fenceLang && !SHELL.has(fenceLang)) fenceLangs.add(fenceLang);
        continue;
      }
      if (marker[0] === fenceMarker[0] && marker.length >= fenceMarker.length && !info) {
        fenceMarker = '';
        continue;
      }
    }
    if (fenceMarker) {
      const line = raw.trim().replace(/^\$\s+/, '');
      if ((SHELL.has(fenceLang) || fenceLang === '') && RUNNABLE.test(line) && !commands.includes(line) && commands.length < 40) {
        commands.push(line);
      }
      continue;
    }
    const h = raw.match(/^(#{1,3})\s+(.+?)\s*#*\s*$/);
    if (h) {
      const name = cleanInline(h[2]);
      if (h[1].length === 1 && !title) {
        title = name;
        continue;
      }
      if (h[1].length >= 2 && name) {
        current = { title: name, items: [] };
        sections.push(current);
      }
      continue;
    }
    if (!tagline && title) {
      const plain = cleanInline(raw);
      if (plain.length > 20 && !/^[-*>|<!\[]/.test(raw.trim())) tagline = plain;
    }
    const li = raw.match(/^\s*[-*+]\s+(.+)$/);
    if (li && current) current.items.push(cleanInline(li[1]));
  }

  const badges = [...text.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)].map((m) => m[1]);
  return {
    title,
    tagline: tagline.length > 90 ? `${takeWholeCharacters(tagline, 87).trimEnd()}...` : tagline,
    sections: sections.filter((s) => !/^(table of contents|contents|toc)$/i.test(s.title)),
    commands,
    fenceLangs: [...fenceLangs],
    badges,
    text,
  };
}

export function cleanInline(s) {
  return String(s)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .split("<").map((part, i) => (!i ? part : /^[\s\d=-]/.test(part) ? "<" + part : part.slice(part.indexOf(">") + 1))).join("")
    .replace(/[*_`~]/g, '')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}
