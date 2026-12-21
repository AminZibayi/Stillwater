// @vitest-environment happy-dom
import { getLocale } from '@generated/paraglide/runtime.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyDocumentLocale, isRtlLocale } from './i18n';

vi.mock('@generated/paraglide/runtime.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@generated/paraglide/runtime.js')>();
  return { ...actual, getLocale: vi.fn(() => 'en') };
});

const setLocale = (locale: string) => {
  vi.mocked(getLocale).mockImplementation((() => locale) as unknown as typeof getLocale);
};

describe('document locale synchronization', () => {
  beforeEach(() => {
    setLocale('en');
    document.documentElement.removeAttribute('lang');
    document.documentElement.removeAttribute('dir');
  });

  it('classifies RTL base locales and keeps LTR locales left-to-right', () => {
    for (const locale of ['fa', 'ar', 'he', 'ur', 'fa-IR', 'AR-eg']) {
      expect(isRtlLocale(locale)).toBe(true);
    }
    for (const locale of ['en', 'fr', 'ja', 'en-US']) {
      expect(isRtlLocale(locale)).toBe(false);
    }
  });

  it('synchronizes lang and ltr direction for English', () => {
    setLocale('en');
    applyDocumentLocale();
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('synchronizes lang and rtl direction for Persian', () => {
    setLocale('fa');
    applyDocumentLocale();
    expect(document.documentElement.lang).toBe('fa');
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('synchronizes lang and rtl direction for Arabic', () => {
    setLocale('ar');
    applyDocumentLocale();
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
  });
});
