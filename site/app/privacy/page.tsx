import type { Metadata } from "next";
import { SiteFooterCompact } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How the RepoSmith browser extension handles GitHub tokens, AI provider keys and cached repository data.",
  alternates: { canonical: absoluteUrl("/privacy") },
  openGraph: {
    title: "Privacy Policy — RepoSmith",
    description:
      "How the RepoSmith browser extension handles GitHub tokens, AI provider keys and cached repository data.",
    url: absoluteUrl("/privacy.html"),
  },
};

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />

      <div className="legal mx-auto max-w-[760px] px-6 pt-12 pb-20">
        <h1 className="mt-0 text-[2rem] font-bold tracking-tight">Privacy policy</h1>
        <p className="text-muted">Last updated: 7 December 2026</p>

        <p>
          RepoSmith is a browser extension with <strong>no application backend</strong>. The extension runs
          entirely on your device and makes network requests only to services you explicitly use.
        </p>

        <h2>Information stored locally</h2>
        <ul>
          <li>
            <strong>GitHub token</strong> — saved in the extension&apos;s local storage (
            <code>chrome.storage.local</code>) so you do not have to re-enter it.
          </li>
          <li>
            <strong>AI provider keys</strong> — saved in the same local storage, per provider.
          </li>
          <li>
            <strong>Repository cache</strong> — trees and file contents you open are cached in IndexedDB to
            make editing fast. Staged changes live there until you commit or discard them.
          </li>
          <li>
            <strong>Settings</strong> — editor preferences, provider configuration and custom headers.
          </li>
        </ul>
        <p>
          This data stays in your browser profile. It is not synced by RepoSmith and is not included when
          you export settings. Anyone with access to your browser profile may be able to read it — use a
          browser profile you trust and the OS features that protect it.
        </p>

        <h2>Information sent to third parties</h2>
        <ul>
          <li>
            <strong>GitHub</strong> (<code>api.github.com</code>) receives your token and the API requests
            needed to list, read and commit repository content.
          </li>
          <li>
            <strong>AI providers you select</strong> receive your prompts, the model name, any API key you
            supplied, and the results of tools you allow (for example file contents the model asks to read).
          </li>
        </ul>
        <p>
          RepoSmith does not include analytics, advertising, error-reporting SDKs or a telemetry endpoint.
          Custom request headers are sent only to the provider you configured them for.
        </p>

        <h2>Deleting data</h2>
        <p>
          Open the extension&apos;s Settings → Data and use <em>Clear repository cache</em> or{" "}
          <em>Clear all extension data</em>. You can also remove the extension, which deletes its local
          storage and IndexedDB databases.
        </p>

        <h2>Changes</h2>
        <p>
          Material changes will be published on this page with a new date. The project is open source; you
          can inspect every network call in the source code.
        </p>

        <h2>Contact</h2>
        <p>
          Questions: open a discussion or issue at{" "}
          <a href="https://github.com/wokabis/reposmith" rel="noreferrer" target="_blank">
            github.com/wokabis/reposmith
          </a>
          . Security reports: see SECURITY.md.
        </p>
      </div>

      <SiteFooterCompact />
    </>
  );
}
