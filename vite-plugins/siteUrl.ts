import type { Plugin } from 'vite';

const META_TAG_RE = /[ \t]*<meta\b[^>]*>[ \t]*(?:\r?\n)?/gi;
const SOCIAL_IMAGE_KEY_RE = /^(?:og:image(?::[a-z-]+)?|twitter:image(?::[a-z-]+)?)$/i;

function readHtmlAttr(tag: string, attr: string): string | null {
  const match = tag.match(new RegExp(`\\b${attr}\\s*=\\s*(["'])(.*?)\\1`, 'i'));
  return match ? match[2] : null;
}

function setContentAttr(tag: string, value: string): string {
  const escaped = value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return tag.replace(/\bcontent\s*=\s*(["']).*?\1/i, `content="${escaped}"`);
}

function absoluteSocialImageUrl(siteUrl: string | undefined): string | null {
  const raw = siteUrl?.trim();
  if (!raw) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  parsed.search = '';
  parsed.hash = '';
  if (!parsed.pathname.endsWith('/')) parsed.pathname += '/';
  return new URL('og-image.png', parsed).href;
}

/**
 * Resolves social preview images against `VITE_SITE_URL`.
 * When no valid absolute http(s) site URL is configured, strips social image meta tags
 * instead of emitting relative paths that scrapers cannot fetch.
 */
export function resolveSocialImages(html: string, siteUrl?: string): string {
  const imageUrl = absoluteSocialImageUrl(siteUrl);
  return html.replace(META_TAG_RE, (tag) => {
    const key = readHtmlAttr(tag, 'property') ?? readHtmlAttr(tag, 'name');
    if (!key || !SOCIAL_IMAGE_KEY_RE.test(key)) return tag;
    if (!imageUrl) return '';
    if (key.toLowerCase() === 'og:image' || key.toLowerCase() === 'twitter:image') {
      return setContentAttr(tag, imageUrl);
    }
    return tag;
  });
}

export function siteUrlPlugin(siteUrl: string | undefined = process.env.VITE_SITE_URL): Plugin {
  return {
    name: 'stillwater-site-url',
    transformIndexHtml(html) {
      return resolveSocialImages(html, siteUrl);
    },
  };
}
