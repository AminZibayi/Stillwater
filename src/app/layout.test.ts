import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC_ROOT = fileURLToPath(new URL('../', import.meta.url));
// TODO(PR 2 Track 2.1): drop audio.ts once the audio engine moves to src/audio/.
const ALLOWED_ROOT_FILES = ['alea.d.ts', 'audio.ts', 'main.ts', 'styles.css', 'vite-env.d.ts'];

describe('src root layout', () => {
  it('keeps only approved root files beside layer directories', () => {
    const entries = readdirSync(SRC_ROOT, { withFileTypes: true });
    const files = entries
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort();

    expect(files).toEqual(ALLOWED_ROOT_FILES);
    for (const entry of entries) {
      expect(entry.isDirectory() || ALLOWED_ROOT_FILES.includes(entry.name)).toBe(true);
    }
  });
});
