# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.3] - 2026-12-08

### Added

- Full TypeScript rewrite of the extension: strict-mode `.ts` sources under `extension/src` compile with `tsc` (no bundler, no runtime dependencies) to plain ES modules in `build/`, which is staged as a loadable unpacked extension.
- A token-based design system (`extension/src/styles/`) with semantic light/dark/system themes, density settings, forced-colors and reduced-motion support, plus a typed component library (`extension/src/ui/`): buttons, fields, switches, segmented controls, ARIA comboboxes, native dialogs, menus, toasts, tooltips, a keyboard-navigable file tree and a ⌘K command palette.
- Editor power features: command palette (⌘K), quick open (⌘P), shortcuts dialog (?), resizable sidebar and copilot panels (persisted), rich-text Markdown editing mode, auto-close brackets, and a redesigned status bar with API quota.
- Manifest version is now injected from `package.json` at build time, so shipped manifests always match the package version.

### Changed

- Marketing site, documentation, privacy and terms moved from hand-written HTML to a Next.js 16 app with Tailwind CSS and a static export (`site/out`); the Pages workflow builds and publishes it.
- Added a generated 1200×630 social preview image, canonical URLs, sitemap and robots metadata for the site.
- Tests now run against the compiled output in `build/`; `npm run check` validates the compiled artifact instead of the sources.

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
