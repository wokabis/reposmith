# Store listing copy

## Chrome Web Store / Edge Add-ons

**Single-purpose description:** RepoSmith lets users edit files in GitHub repositories from the browser.

**Short description (132 chars):**
Edit GitHub repositories in your browser with WYSIWYG Markdown, live previews and a BYOK AI copilot. No backend.

**Detailed description:**
RepoSmith is an open-source GitHub studio for your browser. Connect a personal access token, choose a repository, folder and file, then edit with syntax highlighting, rich Markdown and live previews. Stage changes locally and commit them atomically — optionally to a new branch.

The AI copilot is bring-your-own-key: configure any OpenAI-compatible provider, add custom request headers, and let the model read, write and search repository files through controlled tools. Free anonymous tiers are supported where a provider actually offers them; availability is never assumed.

Privacy: credentials and caches stay in your browser profile. RepoSmith has no backend, no analytics and no telemetry.

## Permission justifications

- `storage` — store settings and user-supplied credentials locally.
- `unlimitedStorage` — cache repository trees and files in IndexedDB for fast editing.
- Host access to `api.github.com` — required to read and commit repository content with the user's token.
- Host access to AI providers — required to send prompts to the provider the user selected.
- `optional_host_permissions` — requested only when the user adds a custom AI endpoint.
