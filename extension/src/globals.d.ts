/**
 * Ambient types for the vendored libraries loaded by the extension pages.
 *
 * The vendor files are shipped as-is (no bundler), so they attach themselves to
 * the global object. These declarations describe only the surface RepoSmith
 * uses and keep the call sites type-safe.
 */

interface MarkedLike {
  parse(source: string, options?: Record<string, unknown>): string;
}

interface PurifyConfig {
  USE_PROFILES?: { html?: boolean };
  FORBID_TAGS?: string[];
  FORBID_ATTR?: string[];
  ALLOW_DATA_ATTR?: boolean;
  ALLOW_UNKNOWN_PROTOCOLS?: boolean;
  SANITIZE_DOM?: boolean;
}

interface PurifyLike {
  sanitize(source: string, config?: PurifyConfig): string;
}

interface TurndownNode {
  nodeName: string;
  firstChild?: TurndownNode | null;
  textContent: string;
  getAttribute(name: string): string | null;
}

interface TurndownRule {
  filter: string | string[] | ((node: TurndownNode) => boolean);
  replacement: (content: string, node: TurndownNode) => string;
}

interface TurndownServiceLike {
  addRule(name: string, rule: TurndownRule): void;
  turndown(html: string): string;
}

interface TurndownConstructor {
  new (options?: Record<string, unknown>): TurndownServiceLike;
}

interface TurndownGfmPlugin {
  gfm(service: TurndownServiceLike): void;
}

declare var marked: MarkedLike | undefined;
declare var DOMPurify: PurifyLike | undefined;
declare var TurndownService: TurndownConstructor | undefined;
declare var turndownPluginGfm: TurndownGfmPlugin | undefined;
