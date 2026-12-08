# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- The extension sources are type-checked with TypeScript over JSDoc (`allowJs`/`checkJs`, `noEmit`); `npm run typecheck` now runs in CI and the release workflow. The shipped extension is still plain ES modules with no bundler.
- Marketing site, documentation, privacy and terms moved from hand-written HTML to a Next.js 16 app with Tailwind CSS and a static export (`site/out`); the Pages workflow builds and publishes it.
- Added a generated 1200×630 social preview image, canonical URLs, sitemap and robots metadata for the site.

## [1.0.2] - 2026-12-08

### Changed

- Mobile-responsive UI across the extension and site.
- Editor topbar reflows on narrow screens; the repository sidebar and AI copilot become slide-in drawers with a scrim.
- Editor and preview stack vertically on small viewports; the line-number gutter is hidden on phones.
- Settings, documentation, marketing and legal pages adapt to small viewports; docs tables scroll horizontally.

## [1.0.0] - 2026-12-07

### Added

- Manifest V3 extension for Chrome, Edge and Firefox with per-browser build targets.
- GitHub client with repository listing/search/creation, branch browsing, recursive tree caching, file CRUD and atomic multi-file commits.
- In-browser workspace backed by IndexedDB: cached trees, lazy file cache, staged changes, discard and commit.
- Editor with syntax highlighting, line numbers, tabs, keyboard shortcuts and staged-change indicators.
- Searchable cascading repository → folder → file selectors and a filterable file tree.
- WYSIWYG Markdown editing with sanitised preview and HTML → Markdown round-trip.
- Live artifact previews for Markdown, HTML (sandboxed), SVG, images, JSON and CSV.
- BYOK AI copilot with provider presets, per-provider keys, custom request headers, model discovery, streaming, tool calling and image generation.
- Verified provider notes and a live connection test.
- Settings page with credential management, custom providers, import/export and cache controls.
- GitHub Pages site with marketing page, documentation, privacy policy and terms.
- CI, release and Pages workflows, issue templates, security policy and contributing guide.
