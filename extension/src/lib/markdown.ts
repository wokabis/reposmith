/**
 * Markdown rendering (marked, MIT) and HTML → Markdown conversion for the
 * WYSIWYG editor (Turndown + GFM plugin, MIT). All rendered HTML is sanitised
 * before it reaches the DOM.
 */

import { escapeHtml } from "./highlight.js";
import { sanitizeHtml } from "./sanitize.js";

const MARKDOWN_EXTENSIONS = new Set(["md", "markdown", "mdx"]);

export function isMarkdownPath(path: string): boolean {
  const extension = String(path || "").split(".").pop()?.toLowerCase() ?? "";
  return MARKDOWN_EXTENSIONS.has(extension);
}

export function isHtmlPath(path: string): boolean {
  return /\.(html?|xhtml)$/i.test(String(path || ""));
}

/** Render Markdown to sanitised HTML. */
export function renderMarkdown(text: string): string {
  if (!marked?.parse) {
    return `<pre>${escapeHtml(text)}</pre>`;
  }
  let html: string;
  try {
    html = marked.parse(String(text || ""), { gfm: true, breaks: false, async: false });
  } catch {
    html = `<pre>${escapeHtml(text)}</pre>`;
  }
  return sanitizeHtml(html);
}

/** Convert sanitised HTML (from the rich-text editor) back to Markdown. */
export function htmlToMarkdown(html: string): string {
  const Service = TurndownService;
  if (!Service) {
    throw new Error("The Markdown converter did not load. Reload the editor.");
  }
  const service = new Service({
    headingStyle: "atx",
    hr: "---",
    bulletListMarker: "-",
    codeBlockStyle: "fenced",
    emDelimiter: "*",
  });

  turndownPluginGfm?.gfm(service);

  service.addRule("fencedCodeWithLanguage", {
    filter: (node) => node.nodeName === "PRE" && node.firstChild?.nodeName === "CODE",
    replacement: (_content, node) => {
      const code = node.firstChild;
      const language = (code?.getAttribute("class") || "").match(/language-([\w+#.-]+)/)?.[1] ?? "";
      const text = (code?.textContent ?? "").replace(/\n$/, "");
      return `\n\n\`\`\`${language}\n${text}\n\`\`\`\n\n`;
    },
  });

  service.addRule("preserveLineBreaks", {
    filter: "br",
    replacement: () => "  \n",
  });

  return service.turndown(String(html || "")).replace(/\n{3,}/g, "\n\n").trim();
}

/** Convert Markdown to the HTML used by the rich-text editor. */
export function markdownToEditableHtml(text: string): string {
  return renderMarkdown(text);
}

export function wordCount(text: string): number {
  return String(text || "").trim().split(/\s+/).filter(Boolean).length;
}

export function readingTime(text: string): number {
  return Math.max(1, Math.round(wordCount(text) / 220));
}
