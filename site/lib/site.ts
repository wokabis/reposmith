export const BASE_PATH = "/reposmith";

export const SITE_ORIGIN = "https://wokabis.github.io";
export const SITE_URL = `${SITE_ORIGIN}${BASE_PATH}`;

/** Absolute path (with basePath) for an internal link. */
export function href(path = "/"): string {
  return `${BASE_PATH}${path}`;
}

/** Absolute URL for metadata and structured data. */
export function absoluteUrl(path = "/"): string {
  return `${SITE_URL}${path}`;
}

/**
 * Internal routes. The static export writes `<page>.html`, so links point at the
 * `.html` file: GitHub Pages serves it even where a directory of the same name
 * exists, and existing inbound links keep working unchanged.
 */
export const ROUTES = {
  home: href("/"),
  features: href("/#features"),
  docs: href("/docs.html"),
  install: href("/docs.html#install"),
  privacy: href("/privacy.html"),
  terms: href("/terms.html"),
} as const;
