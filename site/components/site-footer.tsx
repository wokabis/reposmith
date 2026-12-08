import { ROUTES } from "@/lib/site";

const COLUMNS = [
  [
    { href: ROUTES.docs, label: "Documentation" },
    { href: ROUTES.privacy, label: "Privacy" },
    { href: ROUTES.terms, label: "Terms" },
  ],
  [
    { href: "https://github.com/wokabis/reposmith", label: "Source", external: true },
    { href: "https://github.com/wokabis/reposmith/releases", label: "Releases", external: true },
    { href: "https://github.com/wokabis/reposmith/issues", label: "Issues", external: true },
  ],
] as const;

export function SiteFooter() {
  return (
    <footer className="border-t border-line py-9 pb-12 text-[13px] text-muted">
      <div className="mx-auto flex max-w-[1120px] flex-col justify-between gap-[22px] px-6 doc:flex-row doc:gap-8">
        <div>
          <strong className="text-ink">RepoSmith</strong>
          <p className="mt-1.5">
            A local-first GitHub studio.
            <br />
            MIT licensed, community maintained.
          </p>
        </div>

        {COLUMNS.map((column, index) => (
          <div key={index}>
            {column.map((link) =>
              "external" in link ? (
                <a
                  key={link.href}
                  className="mb-1.5 block text-muted hover:text-ink hover:no-underline"
                  href={link.href}
                  rel="noreferrer"
                  target="_blank"
                >
                  {link.label}
                </a>
              ) : (
                <a
                  key={link.href}
                  className="mb-1.5 block text-muted hover:text-ink hover:no-underline"
                  href={link.href}
                >
                  {link.label}
                </a>
              ),
            )}
          </div>
        ))}
      </div>
    </footer>
  );
}

/** Compact footer used by the docs and legal pages. */
export function SiteFooterCompact() {
  return (
    <footer className="border-t border-line py-9 pb-12 text-[13px] text-muted">
      <div className="mx-auto max-w-[1120px] px-6">
        <p>
          © 2026 wokabis ·{" "}
          <a className="text-muted hover:text-ink hover:no-underline" href={ROUTES.privacy}>
            Privacy
          </a>{" "}
          ·{" "}
          <a className="text-muted hover:text-ink hover:no-underline" href={ROUTES.terms}>
            Terms
          </a>{" "}
          ·{" "}
          <a
            className="text-muted hover:text-ink hover:no-underline"
            href="https://github.com/wokabis/reposmith"
            rel="noreferrer"
            target="_blank"
          >
            Source
          </a>
        </p>
      </div>
    </footer>
  );
}
