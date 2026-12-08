import type { Metadata } from "next";
import { SiteFooterCompact } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { absoluteUrl, ROUTES } from "@/lib/site";

export const metadata: Metadata = {
  title: "Documentation",
  description:
    "Install RepoSmith in Chrome, Edge or Firefox, connect a GitHub token, edit repositories, commit changes and configure BYOK AI providers.",
  alternates: { canonical: absoluteUrl("/docs") },
  openGraph: {
    title: "RepoSmith documentation",
    description:
      "Installation, permissions, AI providers, privacy and troubleshooting for RepoSmith.",
    url: absoluteUrl("/docs.html"),
  },
};

const TOC = [
  { id: "install", label: "Installation" },
  { id: "quick-start", label: "Quick start" },
  { id: "token", label: "GitHub token" },
  { id: "editing", label: "Editing & committing" },
  { id: "ai", label: "AI copilot" },
  { id: "providers", label: "Provider notes" },
  { id: "permissions", label: "Permissions" },
  { id: "privacy", label: "Privacy" },
  { id: "security", label: "Security" },
  { id: "troubleshooting", label: "Troubleshooting" },
  { id: "development", label: "Development" },
  { id: "deploy", label: "Deployment" },
  { id: "faq", label: "FAQ" },
];

export default function DocsPage() {
  return (
    <>
      <SiteHeader />

      <div className="mx-auto grid max-w-[1120px] grid-cols-1 gap-1 px-3.5 pt-12 pb-20 tight:px-[18px] doc:grid-cols-[230px_minmax(0,1fr)] doc:gap-11 doc:px-6">
        <nav
          aria-label="On this page"
          className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] doc:sticky doc:top-[86px] doc:mb-0 doc:block doc:self-start doc:text-sm"
        >
          {TOC.map((item) => (
            <a
              key={item.id}
              className="block py-1 text-muted hover:text-accent hover:no-underline doc:py-1"
              href={`#${item.id}`}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <article className="doc min-w-0">
          <h1>Documentation</h1>
          <p className="mt-0 text-muted">Everything you need to install, use, audit and rebuild RepoSmith.</p>

          <h2 id="install">Installation</h2>
          <h3>Chrome / Edge (unpacked)</h3>
          <ol>
            <li>
              Download <code>reposmith-chrome-mv3-vX.zip</code> from{" "}
              <a href="https://github.com/wokabis/reposmith/releases" rel="noreferrer" target="_blank">
                Releases
              </a>{" "}
              and unzip it.
            </li>
            <li>
              Open <code>chrome://extensions</code> (or <code>edge://extensions</code>).
            </li>
            <li>
              Enable <strong>Developer mode</strong>, click <strong>Load unpacked</strong>, and select the
              unzipped folder.
            </li>
            <li>Pin RepoSmith and open it. Add a GitHub token in Settings.</li>
          </ol>
          <h3>Firefox</h3>
          <ol>
            <li>
              Download <code>reposmith-firefox-mv3-vX.zip</code> and unzip it.
            </li>
            <li>
              Open <code>about:debugging#/runtime/this-firefox</code>.
            </li>
            <li>
              Click <strong>Load Temporary Add-on…</strong> and choose the folder&apos;s{" "}
              <code>manifest.json</code>.
            </li>
          </ol>
          <p>
            Temporary add-ons are removed when Firefox closes. For a permanent install, use a signed build
            from{" "}
            <a href="https://addons.mozilla.org/" rel="noreferrer" target="_blank">
              addons.mozilla.org
            </a>{" "}
            once published, or use{" "}
            <a
              href="https://extensionworkshop.com/documentation/develop/web-ext/"
              rel="noreferrer"
              target="_blank"
            >
              web-ext
            </a>
            .
          </p>

          <h2 id="quick-start">Quick start</h2>
          <ol>
            <li>Open the extension. The connect screen asks for a token.</li>
            <li>Choose a repository from the searchable dropdown, then a folder and a file.</li>
            <li>
              Edit. Press <strong>Ctrl/Cmd+S</strong> to stage the file locally.
            </li>
            <li>
              Write a commit message in the left panel and click <strong>Commit to GitHub</strong>.
            </li>
          </ol>
          <p>
            Staged changes are stored in IndexedDB and survive reloads. Nothing is written to GitHub until
            you commit.
          </p>

          <h2 id="token">GitHub token &amp; permissions</h2>
          <p>
            Create a{" "}
            <a href="https://github.com/settings/personal-access-tokens" rel="noreferrer" target="_blank">
              fine-grained personal access token
            </a>{" "}
            with:
          </p>
          <table>
            <thead>
              <tr>
                <th>Permission</th>
                <th>Access</th>
                <th>Why</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Contents</td>
                <td>Read and write</td>
                <td>Read trees and files; create blobs, trees and commits</td>
              </tr>
              <tr>
                <td>Metadata</td>
                <td>Read</td>
                <td>Repository names, branches and default branch</td>
              </tr>
            </tbody>
          </table>
          <p>
            Classic tokens need the <code>repo</code> scope. Public-only repositories can use a token with{" "}
            <code>public_repo</code>. Repository creation also needs the token to act as you.
          </p>

          <h2 id="editing">Editing &amp; committing</h2>
          <ul>
            <li>
              <strong>Cascading selectors:</strong> Repository → Folder → File. Each input is searchable;
              arrow keys and Enter work.
            </li>
            <li>
              <strong>Editor:</strong> syntax highlighting, line numbers, Tab insertion and Ctrl/Cmd+S to
              stage.
            </li>
            <li>
              <strong>Markdown:</strong> preview renders sanitised HTML. Use the source editor for full
              control.
            </li>
            <li>
              <strong>Commit:</strong> all staged files are sent as one Git Data API transaction (blobs →
              tree → commit → ref), so a commit either fully applies or fails.
            </li>
            <li>
              <strong>New branch:</strong> type a branch name before committing to publish changes on a new
              branch.
            </li>
            <li>
              <strong>Discard:</strong> remove staged changes without touching GitHub.
            </li>
          </ul>

          <h2 id="ai">AI copilot</h2>
          <p>
            Open the AI panel with <strong>✦ AI</strong>. Choose a provider, optionally enter an API key,
            pick a model and send a prompt. When tools are enabled, the model can list, read, write, delete
            and search files in the open repository. Writes are <strong>staged only</strong>; you review and
            commit them.
          </p>
          <p>
            Custom request headers accept a JSON object, for example{" "}
            <code>{`{"Authorization":"Bearer …","X-Title":"RepoSmith"}`}</code>. Header names such as{" "}
            <code>Host</code>, <code>Content-Length</code> and <code>Cookie</code> are rejected, and line
            breaks are blocked to prevent header injection.
          </p>
          <p>
            Image generation uses the Pollinations image endpoint with <code>width</code>,{" "}
            <code>height</code>, <code>seed</code>, <code>model</code>, <code>safe</code> and{" "}
            <code>nologo</code> parameters. Generated images can be staged into the repository.
          </p>

          <h2 id="providers">Provider notes (verified 7 December 2026)</h2>
          <table>
            <thead>
              <tr>
                <th>Provider</th>
                <th>Base URL</th>
                <th>Auth</th>
                <th>Observed</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Pollinations</td>
                <td>
                  <code>https://text.pollinations.ai/openai</code>
                </td>
                <td>None</td>
                <td>Chat, tools, streaming and images worked anonymously</td>
              </tr>
              <tr>
                <td>ApisFreeLLM</td>
                <td>
                  <code>https://api.apisfreellm.com/v1</code>
                </td>
                <td>Optional</td>
                <td>
                  <code>free-ai</code> chat worked anonymously
                </td>
              </tr>
              <tr>
                <td>VLM Gateway</td>
                <td>
                  <code>https://gateway.vlm.run/v1/openai</code>
                </td>
                <td>Optional</td>
                <td>Suggested models listed; chat worked anonymously</td>
              </tr>
              <tr>
                <td>OVHcloud</td>
                <td>
                  <code>https://oai.endpoints.kepler.ai.cloud.ovh.net/v1</code>
                </td>
                <td>Optional</td>
                <td>
                  <code>Qwen3.8-27B</code> listed; chat worked anonymously
                </td>
              </tr>
              <tr>
                <td>Kilo Gateway</td>
                <td>
                  <code>https://api.kilo.ai/api/gateway/v1</code>
                </td>
                <td>Required</td>
                <td>Models listed, but chat without a key did not return</td>
              </tr>
            </tbody>
          </table>
          <p>
            <strong>Limitations:</strong> free endpoints are shared, rate-limited and may change model names
            or start requiring keys at any time. Tool calling and streaming are only reliable where the
            provider advertises them. RepoSmith never claims otherwise — use the <strong>Test</strong>{" "}
            button and check the provider&apos;s status page.
          </p>

          <h2 id="permissions">Permissions</h2>
          <ul>
            <li>
              <code>storage</code> — settings and credentials in the local browser profile.
            </li>
            <li>
              <code>unlimitedStorage</code> — cache repository trees and files in IndexedDB.
            </li>
            <li>
              <code>host_permissions</code> — <code>api.github.com</code> and the built-in AI providers.
            </li>
            <li>
              <code>optional_host_permissions</code> — request access when you add a custom AI endpoint.
            </li>
          </ul>
          <p>No content scripts, no tab tracking, no browsing history, no clipboard monitoring.</p>

          <h2 id="privacy">Privacy</h2>
          <p>
            See the <a href={ROUTES.privacy}>privacy policy</a>. Short version: credentials stay in{" "}
            <code>chrome.storage.local</code>, repository data stays in IndexedDB, and network requests go
            only to GitHub and the AI providers you choose.
          </p>

          <h2 id="security">Security</h2>
          <ul>
            <li>HTML and Markdown output is sanitised with DOMPurify before insertion.</li>
            <li>HTML previews run in a sandboxed iframe with a CSP that blocks scripts.</li>
            <li>Tokens are never logged, included in error messages or written to exported settings.</li>
            <li>Commits use atomic Git Data operations; a failed commit cannot partially apply.</li>
            <li>
              Report vulnerabilities privately per{" "}
              <a
                href="https://github.com/wokabis/reposmith/security/policy"
                rel="noreferrer"
                target="_blank"
              >
                SECURITY.md
              </a>
              .
            </li>
          </ul>

          <h2 id="troubleshooting">Troubleshooting</h2>
          <ul>
            <li>
              <strong>Bad credentials:</strong> regenerate the token and check expiry.
            </li>
            <li>
              <strong>403 on commit:</strong> the token lacks Contents write access or the branch is
              protected. Try a new branch.
            </li>
            <li>
              <strong>404:</strong> the repository is private and the token cannot see it, or the branch
              name is wrong.
            </li>
            <li>
              <strong>Rate limit:</strong> authenticated requests allow 5,000/hour; wait for the reset time
              shown in the status bar.
            </li>
            <li>
              <strong>Custom AI endpoint blocked:</strong> allow the origin in the extension&apos;s site
              access settings, or add it as an optional host permission.
            </li>
            <li>
              <strong>Provider returns HTML:</strong> the base URL is wrong; it should point at the
              OpenAI-compatible root.
            </li>
          </ul>

          <h2 id="development">Development</h2>
          <pre>
            <code>{`git clone https://github.com/wokabis/reposmith.git
cd reposmith
npm ci            # type-checking toolchain (dev only)
npm test          # node --test, no runtime dependencies
npm run check     # syntax + manifests + HTML references
npm run typecheck # JSDoc + tsc --noEmit
npm run build     # dist/chrome, dist/firefox, dist/edge
npm run package   # dist/release/*.zip + SHA256SUMS.txt`}</code>
          </pre>
          <p>
            The extension has no bundler and no runtime npm dependencies. Vendored libraries (marked,
            DOMPurify, Turndown, Turndown GFM) are committed under <code>extension/vendor</code> with
            notices in <code>THIRD_PARTY_NOTICES.md</code>.
          </p>

          <h2 id="deploy">Deployment</h2>
          <p>
            GitHub Pages deploys this site automatically on pushes to <code>main</code> (workflow{" "}
            <code>pages.yml</code>), which builds the Next.js static export in <code>site/</code> and
            publishes <code>site/out</code>. Set <strong>Settings → Pages → Source</strong> to{" "}
            <strong>GitHub Actions</strong>. Releases build and attach browser zips when a <code>v*</code>{" "}
            tag is pushed. See <code>DEPLOYMENT.md</code> for the full checklist, including store listings
            and repository metadata.
          </p>

          <h2 id="faq">FAQ</h2>
          <h3>Does RepoSmith store my token?</h3>
          <p>
            Only in the extension&apos;s local storage inside your browser profile. It is never synced,
            transmitted anywhere except GitHub, or included in exports.
          </p>
          <h3>Can it edit private repositories?</h3>
          <p>
            Yes, if the token has access. Fine-grained tokens must be scoped to the repositories you want to
            edit.
          </p>
          <h3>Does the AI see my whole repository?</h3>
          <p>
            Only what you send: the prompt, optionally the open file, and the results of tools the model
            calls. You can disable tools and file context in the panel.
          </p>
          <h3>Is there a backend?</h3>
          <p>No. The extension talks directly to GitHub and to the AI provider you configured.</p>
        </article>
      </div>

      <SiteFooterCompact />
    </>
  );
}
