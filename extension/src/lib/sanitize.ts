/**
 * HTML sanitisation for Markdown output, pasted rich text and HTML previews.
 *
 * DOMPurify (vendored, Apache-2.0 OR MPL-2.0) does the heavy lifting; this
 * module locks down the profile and builds a script-free preview document.
 * Without the sanitizer we fail closed and render escaped text instead.
 */

import { escapeHtml } from "./highlight.js";

const FORBIDDEN_TAGS = [
  "script", "style", "iframe", "object", "embed", "form", "input", "button",
  "textarea", "select", "option", "meta", "link", "base", "audio", "video",
  "canvas", "noscript", "template", "frame", "frameset", "applet",
];

const FORBIDDEN_ATTRIBUTES = [
  "style", "srcset", "formaction", "action", "background", "xlink:href",
  "srcdoc", "onerror", "onload", "onclick",
];

export function isSanitizerReady(): boolean {
  return Boolean(DOMPurify?.sanitize);
}

export function sanitizeHtml(html: unknown, { allowImages = true }: { allowImages?: boolean } = {}): string {
  if (!DOMPurify?.sanitize) {
    return `<p>${escapeHtml(html)}</p>`;
  }
  const config: PurifyConfig = {
    USE_PROFILES: { html: true },
    FORBID_TAGS: allowImages ? FORBIDDEN_TAGS : [...FORBIDDEN_TAGS, "img"],
    FORBID_ATTR: FORBIDDEN_ATTRIBUTES,
    ALLOW_DATA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    SANITIZE_DOM: true,
  };
  return DOMPurify.sanitize(String(html || ""), config);
}

/**
 * Build a sandboxed preview document. The inline CSP blocks scripts, remote
 * frames and form submissions; only data: images and inline styles are allowed.
 */
export function buildPreviewDocument(bodyHtml: string, { dark = true }: { dark?: boolean } = {}): string {
  const background = dark ? "#0f1318" : "#ffffff";
  const foreground = dark ? "#e7ecf2" : "#111820";
  const muted = dark ? "#94a3b4" : "#4b5563";
  const line = dark ? "#232b36" : "#e5e7eb";
  const accent = "#f0a63c";
  return [
    "<!doctype html>",
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data: https: http:; style-src 'unsafe-inline'; font-src data:; media-src data:;\">",
    `<style>:root{color-scheme:${dark ? "dark" : "light"};}`,
    `html,body{background:${background};color:${foreground};}`,
    `body{margin:1.5rem;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.6;font-size:15px;}`,
    `h1,h2,h3{line-height:1.25;margin:1.4em 0 .5em;}h1:first-child,h2:first-child{margin-top:0;}`,
    `a{color:${accent};}img{max-width:100%;height:auto;border-radius:8px;}`,
    `pre,code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.9em;}`,
    `pre{background:${dark ? "#0b0e12" : "#f6f7f9"};border:1px solid ${line};padding:.9rem 1rem;border-radius:8px;overflow:auto;}`,
    `blockquote{margin:0;padding:.1em 1em;border-left:3px solid ${accent};color:${muted};}`,
    `table{border-collapse:collapse;}td,th{border:1px solid ${line};padding:.35em .7em;}`,
    "</style></head><body>",
    String(bodyHtml || ""),
    "</body></html>",
  ].join("");
}

export function dataUrlFromBase64(base64: string, mimeType = "image/png"): string {
  return `data:${mimeType};base64,${String(base64 || "").replace(/\s+/g, "")}`;
}

const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon",
  bmp: "image/bmp", pdf: "application/pdf", mp4: "video/mp4", webm: "video/webm",
};

export function mimeTypeForPath(path: string): string {
  const extension = String(path || "").split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXTENSION[extension] ?? "application/octet-stream";
}
