import type { Metadata } from "next";
import { SiteFooterCompact } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms",
  description: "Terms of use for the open-source RepoSmith browser extension.",
  alternates: { canonical: absoluteUrl("/terms") },
  openGraph: {
    title: "Terms — RepoSmith",
    description: "Terms of use for the open-source RepoSmith browser extension.",
    url: absoluteUrl("/terms.html"),
  },
};

export default function TermsPage() {
  return (
    <>
      <SiteHeader />

      <div className="legal mx-auto max-w-[760px] px-6 pt-12 pb-20">
        <h1 className="mt-0 text-[2rem] font-bold tracking-tight">Terms of use</h1>
        <p className="text-muted">Last updated: 7 December 2026</p>

        <p>
          RepoSmith is provided as open-source software under the MIT License. By using it you agree that:
        </p>
        <ul>
          <li>
            <strong>No warranty.</strong> The software is provided “as is”, without warranty of any kind.
            You are responsible for the changes you commit.
          </li>
          <li>
            <strong>Your accounts.</strong> You are responsible for your GitHub token, AI provider keys and
            compliance with each provider&apos;s terms, quotas and acceptable-use policies.
          </li>
          <li>
            <strong>Third-party services.</strong> GitHub and AI providers are independent services. Their
            availability, pricing and model names may change without notice.
          </li>
          <li>
            <strong>Acceptable use.</strong> Do not use RepoSmith to violate law, access data without
            authorisation, or disrupt third-party services.
          </li>
          <li>
            <strong>Limitation of liability.</strong> To the maximum extent permitted by law, the authors
            are not liable for damages arising from the use of the software.
          </li>
        </ul>
        <p>
          Contributions accepted into the project are licensed under the MIT License unless stated
          otherwise.
        </p>

        <h2>License</h2>
        <p>
          The full MIT License text is in the repository at <code>LICENSE</code>. Vendored libraries retain
          their own licenses; see <code>THIRD_PARTY_NOTICES.md</code>.
        </p>
      </div>

      <SiteFooterCompact />
    </>
  );
}
