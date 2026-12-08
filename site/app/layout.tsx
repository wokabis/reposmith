import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { absoluteUrl, SITE_ORIGIN } from "@/lib/site";

const description =
  "Open-source browser extension to edit GitHub repositories with WYSIWYG Markdown, live artifact previews and a bring-your-own-key AI copilot. Chrome, Edge and Firefox. No backend, no telemetry.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: {
    default: "RepoSmith — GitHub Studio & AI Copilot in your browser",
    template: "%s — RepoSmith",
  },
  description,
  applicationName: "RepoSmith",
  keywords: [
    "GitHub editor browser extension",
    "Chrome GitHub client",
    "Firefox GitHub addon",
    "WYSIWYG Markdown editor",
    "BYOK AI copilot",
    "open source browser extension",
  ],
  authors: [{ name: "wokabis", url: "https://github.com/wokabis" }],
  alternates: { canonical: absoluteUrl("/") },
  openGraph: {
    type: "website",
    siteName: "RepoSmith",
    title: "RepoSmith — GitHub Studio & AI Copilot in your browser",
    description:
      "Edit GitHub repositories in your browser. WYSIWYG Markdown, live previews and a BYOK AI copilot. Open source, MIT.",
    url: absoluteUrl("/"),
    images: [
      {
        url: absoluteUrl("/assets/og.png"),
        width: 1200,
        height: 630,
        alt: "RepoSmith — a GitHub studio in your browser",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "RepoSmith — GitHub Studio & AI Copilot",
    description:
      "A local-first GitHub studio for Chrome, Edge and Firefox with WYSIWYG editing and a BYOK AI copilot.",
    images: [absoluteUrl("/assets/og.png")],
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#0b0e12",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
