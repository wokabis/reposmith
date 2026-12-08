import type { Metadata } from "next";
import { EditorMockup } from "@/components/editor-mockup";
import { Section, SectionHeading, Sub, Card, Note } from "@/components/section";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { absoluteUrl, ROUTES, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  alternates: { canonical: absoluteUrl("/") },
};

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "RepoSmith",
  operatingSystem: "Chrome, Edge, Firefox",
  applicationCategory: "DeveloperApplication",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  description:
    "Open-source browser extension to edit GitHub repositories with WYSIWYG Markdown, live previews and a BYOK AI copilot.",
  license: "https://opensource.org/licenses/MIT",
  url: `${SITE_URL}/`,
};

const FEATURES = [
  {
    title: "GitHub studio",
    body: "Clone any public repository or your own into the browser. Create repositories, browse branches, read and edit files, and commit several files atomically.",
  },
  {
    title: "Funnel navigation",
    body: "Searchable cascading selectors narrow repository → folder → file. The sidebar keeps the whole tree and your staged changes one click away.",
  },
  {
    title: "WYSIWYG Markdown",
    body: "Write Markdown in source mode or format it visually. Headings, lists, links and code blocks round-trip through a sanitised rich-text editor.",
  },
  {
    title: "Live artifact preview",
    body: "Markdown, HTML, SVG, images, JSON and CSV render beside the editor. HTML previews run in a sandboxed frame with a strict CSP.",
  },
  {
    title: "BYOK AI copilot",
    body: "Bring your own key for any OpenAI-compatible endpoint, add custom request headers, and use tool calling to read, write and search repository files.",
  },
  {
    title: "Local-first privacy",
    body: "Credentials and caches live in your browser profile. There is no RepoSmith server, no analytics and no hidden proxy.",
  },
];

const PROVIDERS: { name: string; body: React.ReactNode; tag: string }[] = [
  { name: "Pollinations", body: "Chat, tool calls, streaming and image generation", tag: "No key" },
  {
    name: "ApisFreeLLM",
    body: (
      <>
        Chat completions with the <code>free-ai</code> model
      </>
    ),
    tag: "No key",
  },
  { name: "VLM Gateway", body: "Large OpenAI-compatible model catalog", tag: "Optional" },
  {
    name: "OVHcloud AI Endpoints",
    body: (
      <>
        <code>Qwen3.8-27B</code> and other public models
      </>
    ),
    tag: "Optional",
  },
  {
    name: "Kilo Gateway",
    body: (
      <>
        <code>openrouter/free</code>, <code>kilo-auto/free</code>
      </>
    ),
    tag: "Key required",
  },
  { name: "Custom endpoint", body: "Any OpenAI-compatible URL, with extra headers", tag: "BYOK" },
];

const STEPS = [
  {
    title: "Connect",
    body: "Paste a fine-grained GitHub token with Contents read/write and Metadata read. It is stored only in this browser.",
  },
  {
    title: "Edit",
    body: "Pick a repository, folder and file. Edit with syntax highlighting, rich Markdown or the live preview.",
  },
  {
    title: "Commit",
    body: "Review staged changes, write a message, optionally target a new branch, and commit atomically.",
  },
];

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        // Static, build-time constant: no user input reaches this string.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
      />
      <SiteHeader />

      <main>
        <section className="relative overflow-hidden pt-10 pb-9 tight:pt-14 tight:pb-11 doc:pt-[84px] doc:pb-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[-20%] top-[-40%] h-[120%] bg-[radial-gradient(600px_300px_at_70%_10%,rgba(240,166,60,0.16),transparent_70%)]"
          />
          <div className="relative mx-auto max-w-[1120px] px-3.5 tight:px-[18px] doc:px-6">
            <p className="text-xs font-semibold tracking-[0.16em] text-accent uppercase">
              Open source · MIT · Manifest V3
            </p>
            <h1 className="my-3.5 mb-[18px] max-w-[820px] text-[clamp(2.5rem,6vw,4.4rem)] leading-[1.02] font-bold tracking-[-0.035em]">
              Your GitHub, <em className="text-accent not-italic">in your browser.</em>
            </h1>
            <p className="mb-7 max-w-[640px] text-[1.05rem] text-muted tight:text-[1.15rem]">
              RepoSmith clones a repository into a tab, gives you a fast code editor with WYSIWYG Markdown
              and live previews, and puts a bring-your-own-key AI copilot beside it. No backend. No
              telemetry.
            </p>

            <div className="mb-[18px] flex flex-col items-stretch gap-3 tight:flex-row tight:flex-wrap tight:items-center">
              <a
                className="rounded-[9px] border border-accent bg-accent px-[18px] py-[11px] text-center font-semibold text-[#1a1206] hover:bg-accent-2 hover:no-underline"
                href={ROUTES.install}
              >
                Install for Chrome
              </a>
              <a
                className="rounded-[9px] border border-line px-[18px] py-[11px] text-center font-semibold text-ink hover:border-[#3a4553] hover:no-underline"
                href={ROUTES.docs}
              >
                Read the docs
              </a>
              <a
                className="rounded-[9px] border border-line px-[18px] py-[11px] text-center font-semibold text-ink hover:border-[#3a4553] hover:no-underline"
                href="https://github.com/wokabis/reposmith"
                rel="noreferrer"
                target="_blank"
              >
                View source
              </a>
            </div>

            <p className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted tight:text-[13px]">
              <span>Chrome · Edge · Firefox</span>
              <span>Your token stays on your machine</span>
              <span>MIT licensed</span>
            </p>

            <EditorMockup />
          </div>
        </section>

        <Section id="features">
          <SectionHeading>Everything a quick edit needs</SectionHeading>
          <Sub>
            A focused studio for documentation, configs and code — without cloning anything to disk.
          </Sub>
          <div className="grid grid-cols-1 gap-4 doc:grid-cols-3">
            {FEATURES.map((feature, index) => (
              <Card key={feature.title} num={String(index + 1).padStart(2, "0")} title={feature.title}>
                {feature.body}
              </Card>
            ))}
          </div>
        </Section>

        <Section>
          <SectionHeading>Free tiers where they actually exist</SectionHeading>
          <Sub>
            Endpoints were probed on 7 December 2026. Anonymous access is convenient but never guaranteed
            — add a key whenever a provider requires one.
          </Sub>
          <div className="grid grid-cols-1 gap-3 doc:grid-cols-2">
            {PROVIDERS.map((provider) => (
              <div
                key={provider.name}
                className="flex flex-wrap justify-between gap-3 rounded-[10px] border border-line bg-panel p-3.5 doc:p-4"
              >
                <div>
                  <strong className="block">{provider.name}</strong>
                  <span className="text-[13px] text-muted">{provider.body}</span>
                </div>
                <span className="h-fit rounded-full border border-line px-2 py-0.5 text-[11px] whitespace-nowrap text-ok">
                  {provider.tag}
                </span>
              </div>
            ))}
          </div>
          <Note className="mt-[18px]">
            Model names, quotas and availability change without notice. RepoSmith ships a “Test” button
            and never assumes a provider will keep working.
          </Note>
        </Section>

        <Section>
          <SectionHeading>Three steps to a commit</SectionHeading>
          <Sub>No command line, no local clone, no waiting.</Sub>
          <div className="grid grid-cols-1 gap-4 doc:grid-cols-3">
            {STEPS.map((step, index) => (
              <Card key={step.title} num={`Step ${index + 1}`} title={step.title}>
                {step.body}
              </Card>
            ))}
          </div>
        </Section>

        <Section>
          <SectionHeading>Open source, auditable</SectionHeading>
          <Sub>
            No bundler, no runtime dependencies, no minified application code. Read every line, build every
            package locally.
          </Sub>
          <pre>
            <code>{`git clone https://github.com/wokabis/reposmith.git
cd reposmith
npm ci            # type-checking toolchain (dev only)
npm test          # 49 unit tests
npm run typecheck # JSDoc + tsc --noEmit
npm run build     # dist/chrome, dist/firefox, dist/edge
npm run package   # release zips + SHA256SUMS`}</code>
          </pre>
          <Note className="mt-[18px]">
            Found a problem? Open an issue or a pull request. Security reports follow{" "}
            <a href="https://github.com/wokabis/reposmith/security/policy">the disclosure policy</a>.
          </Note>
        </Section>
      </main>

      <SiteFooter />
    </>
  );
}
