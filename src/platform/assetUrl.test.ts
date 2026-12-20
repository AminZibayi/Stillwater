import { afterEach, describe, expect, it, vi } from 'vitest';
import { assetCssUrl, assetUrl } from './assetUrl';

describe('src/platform/assetUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('normalizes leading slashes against relative BASE_URL', () => {
    vi.stubEnv('BASE_URL', './');
    expect(assetUrl('/assets/postcards/02_dawn_blush.png')).toBe(
      './assets/postcards/02_dawn_blush.png',
    );
    expect(assetUrl('assets/postcards/02_dawn_blush.png')).toBe(
      './assets/postcards/02_dawn_blush.png',
    );
  });

  it('resolves assetCssUrl against document.baseURI without /assets/assets/ duplication', () => {
    vi.stubEnv('BASE_URL', './');
    vi.stubGlobal('document', { baseURI: 'https://example.test/stillwater/' });
    const css = assetCssUrl('/assets/postcards/02_dawn_blush.png');
    expect(css).toBe('url("https://example.test/stillwater/assets/postcards/02_dawn_blush.png")');
    expect(css).not.toContain('/assets/assets/');
  });
});
