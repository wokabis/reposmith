# Deployment

RepoSmith has two deployment surfaces, both owned by you.

## 1. GitHub Pages (site, docs, privacy, terms)

1. Create the repository `wokabis/reposmith` and push this project.
2. In **Settings → Pages → Build and deployment → Source**, choose **GitHub Actions**.
3. Push to `main` (or run the **Deploy site to GitHub Pages** workflow manually).
4. The site is served at `https://wokabis.github.io/reposmith/`.

`site/` is a Next.js app with `output: "export"` and `basePath: "/reposmith"`, so the workflow publishes a fully static `site/out` that also works from a subpath. Preview it locally with:

```bash
npm --prefix site ci
npm --prefix site run dev
```

## 2. Releases (browser packages)

1. Bump `version` in `package.json` and `extension/manifest.json` together.
2. Commit and tag: `git tag v1.0.1 && git push origin v1.0.1`.
3. The **Release** workflow verifies the tag matches the package version, runs tests and checks, builds all browsers, and creates a GitHub Release with:
   - `reposmith-chrome-mv3-v1.0.1.zip`
   - `reposmith-firefox-mv3-v1.0.1.zip`
   - `reposmith-edge-mv3-v1.0.1.zip`
   - `SHA256SUMS.txt`

### Store publishing

- **Chrome Web Store:** zip the `dist/chrome` folder, upload at https://chrome.dev/, and complete the privacy and permission justifications. See `docs/STORE_LISTING.md`.
- **Edge Add-ons:** upload the same MV3 package at https://partner.microsoft.com/dashboard/microsoftedge.
- **Firefox Add-ons (AMO):** upload `dist/firefox` as a zip; the `browser_specific_settings.gecko.id` is already set. AMO signs the package and produces the installable `.xpi`.

## Repository settings

- Description: `Open-source browser extension: edit GitHub repositories with WYSIWYG Markdown, live previews and a BYOK AI copilot. Chrome, Edge, Firefox. No backend.`
- Homepage: `https://wokabis.github.io/reposmith/`
- Topics: `browser-extension`, `chrome-extension`, `firefox-addon`, `github`, `markdown-editor`, `wysiwyg`, `byok`, `ai-copilot`, `openai-compatible`, `manifest-v3`, `privacy-first`
- Enable **Issues**, **Discussions**, **Security advisories** and **Dependency graph**.
