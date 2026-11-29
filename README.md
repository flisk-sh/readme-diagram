# readme-diagram

Turn any GitHub README into an animated SVG diagram. No LLM: it reads headings, code fences and the stack the README mentions, then draws the same three-card layout as Flisk's ecosystem diagram.

- `GET /<owner>/<repo>.svg` renders a repo's diagram (cached a day at the edge).
- `GET /<owner>/<repo>` is the result page. A full GitHub address after the prefix also works (`/github.com/<owner>/<repo>`, `/https://github.com/<owner>/<repo>.git`, with or without `/tree/main` and the like) and redirects (301) to `/<owner>/<repo>`.
- `POST /render` with Markdown in the body returns the SVG. Use `content-type: text/markdown`, `text/plain`, or `application/json` with a `markdown` string field; other content types get `415`.
- `/` is a preview page with a copy-snippet button and an "Open README on GitHub" link.

```bash
curl -s -X POST https://diagram.flisk.si/render \
  -H 'content-type: application/json' \
  --data '{"markdown":"# slugkit\n\nTurn titles into slugs.\n"}'
```

```bash
npm test
npm run dev
```

Update the golden file after an intended visual change: `UPDATE_GOLDEN=1 npm test`.

## One-click pull request

The result page has an "Open a pull request for me" button once three secrets are set. It signs the user in with GitHub (OAuth, scope `public_repo`), forks the repo if the user cannot push, commits the snippet under the README's first `# Title` on a new branch, and opens the PR. The token is used inside that one request and never stored; the sign-in state is an HMAC-signed value tied to a cookie. Without the secrets the button is hidden and the copy flow stays.

Set it up once:

1. Create an OAuth App (github.com/settings/developers, or the `flisk-sh` org settings): homepage `https://diagram.flisk.si`, callback URL `https://diagram.flisk.si/auth/callback`.
2. Add its credentials to the Worker:

```bash
npx wrangler@4 secret put GH_CLIENT_ID
npx wrangler@4 secret put GH_CLIENT_SECRET
```

`STATE_SECRET` is a random string used to sign the sign-in state (already set on the live Worker; generate your own with `openssl rand -hex 32`).

## License

[MIT](LICENSE)
