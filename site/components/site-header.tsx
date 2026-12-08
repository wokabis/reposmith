import { href, ROUTES } from "@/lib/site";

const LINKS = [
  { href: ROUTES.features, label: "Features" },
  { href: ROUTES.docs, label: "Docs" },
  { href: ROUTES.privacy, label: "Privacy" },
  { href: ROUTES.terms, label: "Terms" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 border-b border-line bg-bg/86 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-[22px] gap-y-2 px-6 py-3 doc:h-[62px] doc:py-0">
        <a className="flex items-center gap-2.5 font-bold tracking-tight text-ink hover:no-underline" href={href("/")}>
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent font-extrabold text-[#1a1206]">R</span>
          <span>RepoSmith</span>
        </a>

        <nav aria-label="Main" className="order-3 basis-full text-sm doc:order-2 doc:ml-auto doc:basis-auto">
          <div className="flex flex-wrap items-center gap-x-[18px] gap-y-1">
            {LINKS.map((link) => (
              <a key={link.href} className="text-muted hover:text-ink hover:no-underline" href={link.href}>
                {link.label}
              </a>
            ))}
            <a
              className="text-muted hover:text-ink hover:no-underline"
              href="https://github.com/wokabis/reposmith"
              rel="noreferrer"
              target="_blank"
            >
              GitHub
            </a>
          </div>
        </nav>

        <a
          className="order-2 ml-auto rounded-lg bg-accent px-3.5 py-2 font-[650] text-[#1a1206] hover:bg-accent-2 hover:no-underline doc:order-3 doc:ml-0"
          href={ROUTES.install}
        >
          Install
        </a>
      </div>
    </header>
  );
}
