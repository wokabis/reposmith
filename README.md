# RepoSmith

[![CI](https://github.com/wokabis/reposmith/actions/workflows/ci.yml/badge.svg)](https://github.com/wokabis/reposmith/actions/workflows/ci.yml)
[![Release](https://github.com/wokabis/reposmith/actions/workflows/release.yml/badge.svg)](https://github.com/wokabis/reposmith/actions/workflows/release.yml)
[![Pages](https://github.com/wokabis/reposmith/actions/workflows/pages.yml/badge.svg)](https://github.com/wokabis/reposmith/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-f0a63c.svg)](LICENSE)
[![GitHub release](https://img.shields.io/github/v/release/wokabis/reposmith)](https://github.com/wokabis/reposmith/releases)

**A local-first GitHub studio and BYOK AI copilot for your browser.** Clone any public repository (or your own) into a tab, edit with syntax highlighting, WYSIWYG Markdown and live artifact previews, then commit atomically — no backend, no telemetry, no command line.

- **Website & docs:** https://wokabis.github.io/reposmith/
- **Releases:** Chrome, Edge and Firefox packages with SHA-256 checksums
- **License:** MIT · **Manifest:** V3 · **Dependencies:** none at runtime

## Features

- **GitHub studio** — list/search repositories, browse branches, clone the recursive tree into the browser, read and edit files, create repositories, delete files.
- **Funnel navigation** — searchable cascading dropdowns: repository → folder → file, plus a filterable file tree.
- **Atomic commits** — staged changes are committed as one Git Data API transaction (blobs → tree → commit → ref), optionally on a new branch.
- **Editor** — syntax highlighting, line numbers, Tab handling, Ctrl/Cmd+S to stage.
- **WYSIWYG Markdown** — write in source mode or format visually; HTML is sanitised and round-tripped to Markdown.
- **Live artifact preview** — Markdown, sandboxed HTML, SVG, images, JSON and CSV.
- **BYOK AI copilot** — presets for OpenAI-compatible endpoints, per-provider keys, custom request headers, model discovery, streaming, tool calling (list/read/write/delete/search repository files) and image generation.
- **Free tiers where they exist** — Pollinations and others were probed anonymously on 2026-12-07. The UI never assumes availability; a **Test** button checks models and chat live.
- **Privacy-first** — credentials and caches stay in the browser profile; no analytics, no proxy, no server.

## Install

### Chrome / Edge
1. Download `reposmith-chrome-mv3-vX.zip` from [Releases](https://github.com/wokabis/reposmith/releases) and unzip it.
2. Open `chrome://extensions` (or `edge://extensions`), enable **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.
4. Open RepoSmith and add a GitHub token in Settings.

### Firefox
1. Download `reposmith-firefox-mv3-vX.zip` and unzip it.
2. Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → choose `manifest.json`.

See the [documentation](https://wokabis.github.io/reposmith/docs.html) for store publishing, token scopes and troubleshooting.

## GitHub token

Create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens) with **Contents: Read and write** and **Metadata: Read**. Classic tokens need `repo` (or `public_repo` for public repositories only).

The token is stored in `chrome.storage.local`, sent only to `api.github.com`, never logged, and never included in exported settings.

## AI providers

| Provider | Endpoint | Auth | Verified 2026-12-07 |
| --- | --- | --- | --- |
| Pollinations | `https://text.pollinations.ai/openai` | None | Chat, tools, streaming and images worked anonymously |
| ApisFreeLLM | `https://api.apisfreellm.com/v1` | Optional | `free-ai` chat worked anonymously |
| VLM Gateway | `https://gateway.vlm.run/v1/openai` | Optional | Suggested models listed; chat worked anonymously |
| OVHcloud AI Endpoints | `https://oai.endpoints.kepler.ai.cloud.ovh.net/v1` | Optional | `Qwen3.8-27B` listed; chat worked anonymously |
| Kilo Gateway | `https://api.kilo.ai/api/gateway/v1` | Required | Models listed; chat without a key did not return |
| Custom | any OpenAI-compatible URL | Optional | Bring your own endpoint, headers and key |

Free endpoints are shared, rate-limited and can change model names or require keys at any time. RepoSmith documents limitations rather than claiming unsupported providers work.

## Development

Requires Node.js 20+. The extension is written in strict TypeScript and compiles with `tsc` only — **no runtime dependencies** and no bundler; the output is plain ES modules staged in `build/`.

```bash
npm ci            # install the type-checking toolchain
npm test          # 49 unit tests (node --test)
npm run check     # syntax, manifests, vendor files, HTML references
npm run typecheck # strict tsc --noEmit over extension/src
npm run build     # dist/chrome, dist/firefox, dist/edge
npm run package   # dist/release/*.zip + SHA256SUMS.txt
```

The marketing site and docs are a separate Next.js app in `site/` (its own dependencies and lockfile, TypeScript + Tailwind CSS). It is statically exported and never ships inside the extension.

```bash
npm --prefix site ci         # install site dependencies
npm --prefix site run dev    # http://localhost:3000/reposmith/
npm --prefix site run build  # static export to site/out/
```

Project layout:

```
extension/          Manifest V3 extension source (no build step required to load)
  src/lib/          GitHub client, workspace, providers, AI agent, Markdown, sanitiser
  src/editor/       Editor page (tabs, tree, WYSIWYG/preview, AI panel)
  src/options/      Settings page
  src/popup/        Browser action popup
  vendor/           marked, DOMPurify, Turndown (+ GFM) with notices
scripts/            build.mjs, check.mjs
tests/              node --test suites
site/               Next.js marketing site, docs, privacy, terms (static export)
```

### Architecture

- `lib/github.js` — typed REST client, error mapping, atomic `commitChanges` via Git Data API.
- `lib/workspace.js` — IndexedDB-backed clone: tree cache, lazy file cache, staged changes, commit.
- `lib/providers.js` — provider presets, header validation, request building, image URLs.
- `lib/ai.js` — streaming chat, SSE parsing, tool-call accumulation, bounded agent loop.
- `lib/sanitize.js` — DOMPurify profile and sandboxed preview document with strict CSP.
- `lib/highlight.js` — dependency-free tokenizer for the editor overlay.

## Permissions

| Permission | Purpose |
| --- | --- |
| `storage` | Settings and credentials in the local profile |
| `unlimitedStorage` | Cache repository trees/files in IndexedDB |
| `host_permissions` | `api.github.com` and built-in AI providers |
| `optional_host_permissions` | Request access for custom AI endpoints |

No content scripts, no tab tracking, no browsing history, no clipboard monitoring. Read [PRIVACY.md](PRIVACY.md).

## Security

- All rendered HTML is sanitised with DOMPurify.
- HTML previews run in a sandboxed iframe with `script-src` blocked by CSP.
- Header overrides reject CR/LF and reserved headers to prevent request smuggling.
- Tokens are never included in error messages or exported configuration.
- Report vulnerabilities privately: see [SECURITY.md](SECURITY.md).

## Deployment

The Next.js site in `site/` (marketing, documentation, privacy and terms) is statically exported to `site/out` and deployed to GitHub Pages at `https://wokabis.github.io/reposmith/` via `.github/workflows/pages.yml`. Set **Settings → Pages → Source** to **GitHub Actions**. Pushing a `v*` tag builds browser packages and creates a GitHub Release with checksums. Full checklist: [DEPLOYMENT.md](DEPLOYMENT.md).

### Suggested repository settings

- **Description:** `Open-source browser extension: edit GitHub repositories with WYSIWYG Markdown, live previews and a BYOK AI copilot. Chrome, Edge, Firefox. No backend.`
- **Homepage:** `https://wokabis.github.io/reposmith/`
- **Topics:** `browser-extension`, `chrome-extension`, `firefox-addon`, `github`, `markdown-editor`, `wysiwyg`, `byok`, `ai-copilot`, `openai-compatible`, `manifest-v3`, `typescript-free`, `privacy-first`

## License

[MIT](LICENSE) © 2026 wokabis. Vendored libraries are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
