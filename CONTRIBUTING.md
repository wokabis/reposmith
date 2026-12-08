# Contributing

Thank you for helping improve RepoSmith.

## Development

```bash
git clone https://github.com/wokabis/reposmith.git
cd reposmith
npm ci
npm test
npm run check
npm run typecheck
```

Site changes (documentation, marketing, legal pages):

```bash
npm --prefix site ci
npm --prefix site run dev
```

The extension intentionally has no runtime dependencies and no bundler. It is written in strict TypeScript under `extension/src` and compiled with `tsc` to plain ES modules; keep it that way unless there is a compelling reason, and update `THIRD_PARTY_NOTICES.md` if you vendor anything.

The site in `site/` is a separate Next.js app with its own `package.json` and lockfile. It is static-exported and does not affect the extension bundle.

## Guidelines

- Run `npm test` and `npm run check` before opening a pull request.
- Add tests for pure logic in `tests/`.
- Never commit tokens, API keys or real repository data.
- Keep UI changes accessible: labels, keyboard navigation and visible focus.
- Update the docs page (`site/app/docs/page.tsx`) and `README.md` when behaviour changes.
- By contributing you agree that your contributions are licensed under the MIT License.
