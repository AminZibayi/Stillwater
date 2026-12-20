/** Resolves a public asset path safely against Vite's configured BASE_URL. */
export function assetUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  return `${base}${relativePath.replace(/^\/+/, '')}`;
}

/**
 * Resolves a public asset path to an absolute CSS `url("...")` value anchored to
 * `document.baseURI` so custom properties (`--letter-paper`) consumed inside
 * `dist/assets/*.css` do not double-prefix `/assets/assets/...`.
 */
export function assetCssUrl(relativePath: string): string {
  const resolved = assetUrl(relativePath);
  const baseUri =
    typeof document !== 'undefined' && document.baseURI ? document.baseURI : 'http://localhost/';
  return `url("${new URL(resolved, baseUri).href}")`;
}
