import test from "node:test";
import assert from "node:assert/strict";

import { countLines, escapeHtml, highlightToHtml } from "../extension/src/lib/highlight.js";

test("escapeHtml neutralises markup", () => {
  assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  assert.equal(escapeHtml("a & b"), "a &amp; b");
});

test("highlightToHtml escapes code and emits token spans", () => {
  const html = highlightToHtml('const x = "<script>"; // note', "javascript");
  assert.ok(html.includes("tok-keyword"));
  assert.ok(html.includes("tok-string"));
  assert.ok(html.includes("tok-comment"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
});

test("highlightToHtml handles JSON keys, CSS and Markdown", () => {
  const json = highlightToHtml('{"name": "RepoSmith", "count": 2}', "json");
  assert.ok(json.includes("tok-key"));
  assert.ok(json.includes("tok-number"));

  const css = highlightToHtml(".card { color: #ff0000; }", "css");
  assert.ok(css.includes("tok-color"));

  const markdown = highlightToHtml("# Title\n\n**Bold** and `code`", "markdown");
  assert.ok(markdown.includes("tok-heading"));
  assert.ok(markdown.includes("tok-bold"));
  assert.ok(markdown.includes("tok-code"));
});

test("unknown languages fall back to escaped text", () => {
  assert.equal(highlightToHtml("<b>", "text"), "&lt;b&gt;");
  assert.equal(highlightToHtml("", "javascript"), "");
});

test("countLines matches the editor gutter", () => {
  assert.equal(countLines(""), 1);
  assert.equal(countLines("a"), 1);
  assert.equal(countLines("a\nb\nc"), 3);
});
