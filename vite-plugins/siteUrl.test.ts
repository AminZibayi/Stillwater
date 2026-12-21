import { describe, expect, it } from 'vitest';
import { resolveSocialImages, siteUrlPlugin } from './siteUrl';

const FIXTURE = `<!doctype html>
<html>
<head>
  <meta property="og:type" content="website" />
  <meta property="og:title" content="Stillwater" />
  <meta property="og:image" content="/og-image.png" />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta
    property="og:image:alt"
    content="A glowing paper lantern."
  />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content="/og-image.png" />
  <meta
    name="twitter:image:alt"
    content="A glowing paper lantern."
  />
</head>
</html>`;

describe('vite-plugins/siteUrl', () => {
  it('rewrites og:image and twitter:image against an absolute http(s) site URL', () => {
    const resolved = resolveSocialImages(FIXTURE, 'https://pond.example.com/play');
    expect(resolved).toContain(
      '<meta property="og:image" content="https://pond.example.com/play/og-image.png" />',
    );
    expect(resolved).toContain(
      '<meta name="twitter:image" content="https://pond.example.com/play/og-image.png" />',
    );
    expect(resolved).toContain('property="og:image:width" content="1200"');
    expect(resolved).toContain('property="og:title" content="Stillwater"');
    expect(resolved).not.toContain('content="/og-image.png"');
  });

  it('normalizes a site URL without trailing slash and trims whitespace', () => {
    const resolved = resolveSocialImages(FIXTURE, '  https://pond.example.com  ');
    expect(resolved).toContain('content="https://pond.example.com/og-image.png"');
    expect(resolved).not.toContain('play/og-image.png');
  });

  it('strips all social image meta tags when VITE_SITE_URL is missing or invalid', () => {
    for (const siteUrl of [
      undefined,
      '',
      'not a url',
      'ftp://pond.example.com',
      'javascript:alert(1)',
    ]) {
      const resolved = resolveSocialImages(FIXTURE, siteUrl);
      expect(resolved).not.toMatch(/og:image/i);
      expect(resolved).not.toMatch(/twitter:image/i);
      expect(resolved).toContain('property="og:title" content="Stillwater"');
      expect(resolved).toContain('name="twitter:card" content="summary_large_image"');
    }
  });

  it('exposes a Vite plugin hook that resolves the configured site URL', () => {
    const plugin = siteUrlPlugin('https://stillwater.example');
    const hook = plugin.transformIndexHtml;
    expect(hook).toBeDefined();
    if (!hook) throw new Error('expected transformIndexHtml hook');
    const transform =
      typeof hook === 'function' ? hook : 'handler' in hook ? hook.handler : hook.transform;
    expect(transform).toBeDefined();
    const result =
      typeof transform === 'function'
        ? transform.call({} as never, FIXTURE, { path: '/index.html' } as never)
        : null;
    expect(String(result)).toContain('https://stillwater.example/og-image.png');
  });
});
