import type { ReactNode } from "react";

/** Page section with the shared max width and vertical rhythm. */
export function Section({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <section id={id} className="border-t border-line py-11 tight:py-14 doc:py-[72px]">
      <div className="mx-auto max-w-[1120px] px-3.5 tight:px-[18px] doc:px-6">{children}</div>
    </section>
  );
}

export function SectionHeading({ children }: { children: ReactNode }) {
  return <h2 className="mb-3 text-[clamp(1.6rem,3vw,2.3rem)] font-bold tracking-[-0.02em]">{children}</h2>;
}

export function Sub({ children }: { children: ReactNode }) {
  return <p className="mb-8 max-w-[620px] text-muted">{children}</p>;
}

export function Card({ num, title, children }: { num: string; title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-panel p-[18px] doc:p-[22px]">
      <div className="font-mono text-xs tracking-[0.1em] text-accent">{num}</div>
      <h3 className="mt-1.5 mb-1.5 text-base font-semibold">{title}</h3>
      <p className="m-0 text-sm text-muted">{children}</p>
    </div>
  );
}

export function Note({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={`rounded-r-[10px] border-l-[3px] border-accent bg-panel px-[18px] py-3.5 text-sm text-muted ${className}`}
    >
      {children}
    </p>
  );
}
