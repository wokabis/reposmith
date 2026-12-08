import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { ROUTES } from "@/lib/site";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <>
      <SiteHeader />

      <div className="mx-auto max-w-[1120px] px-6 py-[100px] text-center">
        <h1 className="mb-2 text-5xl font-bold tracking-tight">404</h1>
        <p className="mb-6 text-muted">That page does not exist.</p>
        <p>
          <a
            className="inline-block rounded-[9px] border border-accent bg-accent px-[18px] py-[11px] font-semibold text-[#1a1206] hover:bg-accent-2 hover:no-underline"
            href={ROUTES.home}
          >
            Back to RepoSmith
          </a>
        </p>
      </div>
    </>
  );
}
