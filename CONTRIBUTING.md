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

The project intentionally has no runtime dependencies and no bundler. TypeScript is a dev-only tool for JSDoc type checking; keep it that way unless there is a compelling reason, and update `THIRD_PARTY_NOTICES.md` if you vendor anything.

## Guidelines

- Run `npm test` and `npm run check` before opening a pull request.
- Add tests for pure logic in `tests/`.
- Never commit tokens, API keys or real repository data.
- Keep UI changes accessible: labels, keyboard navigation and visible focus.
- Update `site/docs.html` and `README.md` when behaviour changes.
- By contributing you agree that your contributions are licensed under the MIT License.
