/**
 * HTML sanitisation for Markdown output, pasted rich text and HTML previews.
 * DOMPurify (vendored, Apache-2.0 OR MPL-2.0) does the heavy lifting; this
 * module locks down the profile and builds a script-free preview document.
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

export function isSanitizerReady() {
  return Boolean(globalThis.DOMPurify?.sanitize);
}

export function sanitizeHtml(html, { allowImages = true } = {}) {
  const purify = globalThis.DOMPurify;
  if (!purify?.sanitize) {
    // Fail closed: without the sanitizer, never inject HTML.
    return `<p>${escapeHtml(html)}</p>`;
  }
  const config = {
    USE_PROFILES: { html: true },
    FORBID_TAGS: allowImages ? FORBIDDEN_TAGS : [...FORBIDDEN_TAGS, "img"],
    FORBID_ATTR: FORBIDDEN_ATTRIBUTES,
    ALLOW_DATA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    SANITIZE_DOM: true,
  };
  return purify.sanitize(String(html || ""), config);
}

/**
 * Build a sandboxed preview document. The inline CSP blocks scripts, remote
 * frames and form submissions; only data: images and inline styles are allowed.
 */
export function buildPreviewDocument(bodyHtml, { dark = true } = {}) {
  const background = dark ? "#0f1318" : "#ffffff";
  const foreground = dark ? "#e7ecf2" : "#111820";
  return [
    "<!doctype html>",
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: https: http:; style-src \'unsafe-inline\'; font-src data:; media-src data:;">',
    `<style>:root{color-scheme:${dark ? "dark" : "light"};}html,body{background:${background};color:${foreground};}body{margin:1.25rem;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.55;}img{max-width:100%;}pre,code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;}</style>`,
    "</head><body>",
    String(bodyHtml || ""),
    "</body></html>",
  ].join("");
}

export function dataUrlFromBase64(base64, mimeType = "image/png") {
  return `data:${mimeType};base64,${String(base64 || "").replace(/\s+/g, "")}`;
}

export function mimeTypeForPath(path) {
  const extension = String(path || "").split(".").pop()?.toLowerCase();
  const types = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
    webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon",
    bmp: "image/bmp", pdf: "application/pdf", mp4: "video/mp4", webm: "video/webm",
  };
  return types[extension] || "application/octet-stream";
}
