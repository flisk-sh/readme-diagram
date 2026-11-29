// "owner/repo", "github.com/owner/repo", "https://github.com/owner/repo/", ".../tree/main", "...git" -> "owner/repo" or ''.
// Self-contained: page.js ships this function to the browser through toString().
export function parseRepoInput(raw) {
  let s = String(raw || '').trim().replace(/^git@github\.com:/i, '').replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '');
  s = s.split(/[?#]/)[0].replace(/\/+$/, '').replace(/\.git$/i, '');
  const parts = s.split('/');
  if (parts.length < 2) return '';
  const ok = /^[A-Za-z0-9._-]{1,100}$/;
  const [owner, repo] = parts;
  return ok.test(owner) && ok.test(repo) && !/^\.+$/.test(owner) && !/^\.+$/.test(repo) ? `${owner}/${repo}` : '';
}

// "/github.com/o/r", "/https://www.github.com/o/r.git/tree/main", ".../r.svg" -> "/o/r" (or "/o/r.svg"), else ''.
// Only paths that start with a GitHub host or an http(s) scheme qualify, so "/owner/repo" routes are untouched.
export function githubUrlPath(pathname) {
  const m = String(pathname || '').match(/^\/+(?:https?:\/*)?((?:www\.)?github\.com)\/+(.*)$/i);
  if (!m) return '';
  const [owner, rawRepo = '', ...rest] = m[2].split('/');
  const ext = rest.every((p) => !p) ? /\.(svg|json)$/i.exec(rawRepo) : null;
  const repo = parseRepoInput(`${owner}/${ext ? rawRepo.slice(0, ext.index) : rawRepo}`);
  return repo ? `/${repo}${ext ? ext[0].toLowerCase() : ''}` : '';
}
