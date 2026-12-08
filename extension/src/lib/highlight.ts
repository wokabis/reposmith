/**
 * Dependency-free syntax highlighter for the editor overlay.
 *
 * Produces HTML with `tok-*` spans; every token is HTML-escaped first, so the
 * output is safe to assign to `innerHTML` for any input.
 */

const HTML_ESCAPE: Readonly<Record<string, string>> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
};

export function escapeHtml(text: unknown): string {
  return String(text ?? "").replace(/[&<>"]/g, (char) => HTML_ESCAPE[char] ?? char);
}

const JS_KEYWORDS =
  "abstract|as|async|await|break|case|catch|class|const|continue|debugger|default|delete|do|else|enum|export|extends|finally|for|from|function|get|if|implements|import|in|instanceof|interface|let|new|of|package|private|protected|public|return|set|static|super|switch|this|throw|try|type|typeof|var|void|while|with|yield|keyof|readonly";
const PY_KEYWORDS =
  "and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield|match|case";
const SH_KEYWORDS = "if|then|else|elif|fi|for|while|do|done|case|esac|function|in|select|until|time|return|local|export|set|unset|source|alias";
const SQL_KEYWORDS =
  "select|from|where|insert|into|values|update|set|delete|create|table|alter|drop|index|view|join|left|right|inner|outer|on|group|by|order|having|limit|offset|union|all|distinct|as|and|or|not|null|primary|key|references|constraint|default|unique|begin|commit|rollback|grant|with|recursive";

type Rule = readonly [type: string, pattern: RegExp];
type RuleSet = readonly Rule[];

const RULES: Readonly<Record<string, RuleSet>> = {
  javascript: [
    ["comment", /\/\/[^\n]*|\/\*[\s\S]*?\*\//],
    ["string", /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/],
    ["regex", /\/[^\s/\n][^\n]*?\/[gimsuy]*/],
    ["number", /\b0x[\da-fA-F]+\b|\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/],
    ["keyword", new RegExp(`\\b(?:${JS_KEYWORDS})\\b`)],
    ["boolean", /\b(?:true|false|null|undefined|NaN|Infinity)\b/],
    ["fn", /\b[A-Za-z_$][\w$]*(?=\s*\()/],
  ],
  typescript: [
    ["comment", /\/\/[^\n]*|\/\*[\s\S]*?\*\//],
    ["string", /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/],
    ["number", /\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/],
    ["keyword", new RegExp(`\\b(?:${JS_KEYWORDS}|string|number|boolean|any|unknown|never|object|symbol|bigint)\\b`)],
    ["boolean", /\b(?:true|false|null|undefined)\b/],
    ["type", /\b[A-Z][\w$]*\b/],
    ["fn", /\b[A-Za-z_$][\w$]*(?=\s*\()/],
  ],
  json: [
    ["key", /"(?:[^"\\]|\\.)*"(?=\s*:)/],
    ["string", /"(?:[^"\\]|\\.)*"/],
    ["number", /-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/],
    ["boolean", /\b(?:true|false|null)\b/],
  ],
  css: [
    ["comment", /\/\*[\s\S]*?\*\//],
    ["string", /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/],
    ["atrule", /@[\w-]+/],
    ["color", /#[0-9a-fA-F]{3,8}\b/],
    ["number", /\b\d+(?:\.\d+)?(?:px|em|rem|%|vh|vw|s|ms|deg|fr)?\b/],
    ["keyword", /!important\b/],
    ["property", /\b[\w-]+(?=\s*:)/],
  ],
  html: [
    ["comment", /<!--[\s\S]*?-->/],
    ["doctype", /<!DOCTYPE[^>]*>/i],
    ["string", /"[^"]*"|'[^']*'/],
    ["tag", /<\/?[A-Za-z][\w-]*|\/?>/],
    ["attr", /\b[A-Za-z_:][\w:.-]*(?=\s*=)/],
    ["entity", /&[a-zA-Z#0-9]+;/],
  ],
  markdown: [
    ["code", /```[\s\S]*?```|~~~[\s\S]*?~~~/],
    ["heading", /^#{1,6}\s+.*$/m],
    ["blockquote", /^>\s?.*$/m],
    ["keyword", /^\s*(?:[-*+]|\d+\.)\s+/m],
    ["bold", /\*\*[^*\n]+\*\*|__[^_\n]+__/],
    ["italic", /\*[^*\n]+\*|_[^_\n]+_/],
    ["code", /`[^`\n]+`/],
    ["link", /\[[^\]\n]*\]\([^)\n]*\)/],
  ],
  yaml: [
    ["comment", /#[^\n]*/],
    ["key", /^\s*[\w.$/-]+(?=\s*:(?:\s|$))/m],
    ["string", /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/],
    ["number", /\b\d+(?:\.\d+)?\b/],
    ["boolean", /\b(?:true|false|null|yes|no)\b/i],
    ["keyword", /^\s*-\s+/m],
  ],
  python: [
    ["comment", /#[^\n]*/],
    ["string", /'''[\s\S]*?'''|"""[\s\S]*?"""|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/],
    ["number", /\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/],
    ["keyword", new RegExp(`\\b(?:${PY_KEYWORDS})\\b`)],
    ["boolean", /\b(?:True|False|None)\b/],
    ["fn", /@[\w.]+/],
  ],
  shell: [
    ["comment", /#[^\n]*/],
    ["string", /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/],
    ["variable", /\$\{?\w+\}?/],
    ["number", /\b\d+\b/],
    ["keyword", new RegExp(`\\b(?:${SH_KEYWORDS})\\b`)],
  ],
  sql: [
    ["comment", /--[^\n]*|\/\*[\s\S]*?\*\//],
    ["string", /'(?:[^'\\\n]|'')*'/],
    ["number", /\b\d+(?:\.\d+)?\b/],
    ["keyword", new RegExp(`\\b(?:${SQL_KEYWORDS})\\b`, "i")],
  ],
};

interface Matcher {
  regex: RegExp;
  rules: RuleSet;
}

const matcherCache = new Map<string, Matcher | null>();

function matcherFor(language: string): Matcher | null {
  const cached = matcherCache.get(language);
  if (cached !== undefined) return cached;
  const rules = RULES[language] ?? [];
  if (rules.length === 0) {
    matcherCache.set(language, null);
    return null;
  }
  const source = rules.map(([, pattern]) => `(${pattern.source})`).join("|");
  const flags = rules.some(([, pattern]) => pattern.flags.includes("m")) ? "gm" : "g";
  const entry: Matcher = { regex: new RegExp(source, flags), rules };
  matcherCache.set(language, entry);
  return entry;
}

const MAX_HIGHLIGHT_CHARS = 250_000;

export function highlightToHtml(code: unknown, language = "text"): string {
  const text = String(code ?? "");
  if (!text) return "";
  if (text.length > MAX_HIGHLIGHT_CHARS) return escapeHtml(text);
  const matcher = matcherFor(language);
  if (!matcher) return escapeHtml(text);

  const { regex, rules } = matcher;
  let output = "";
  let lastIndex = 0;
  regex.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match[0].length === 0) {
      regex.lastIndex += 1;
      continue;
    }
    if (match.index > lastIndex) output += escapeHtml(text.slice(lastIndex, match.index));
    let type = "text";
    for (let index = 0; index < rules.length; index += 1) {
      if (match[index + 1] !== undefined) {
        type = rules[index]?.[0] ?? "text";
        break;
      }
    }
    output += `<span class="tok-${type}">${escapeHtml(match[0])}</span>`;
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) output += escapeHtml(text.slice(lastIndex));
  return output;
}

export function countLines(text: string): number {
  if (!text) return 1;
  return text.split("\n").length;
}
