import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'check-message-keys.mjs');
const tmpDirs = [];

function makeFixture(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stillwater-i18n-'));
  tmpDirs.push(dir);
  for (const [name, contents] of Object.entries(files)) {
    fs.writeFileSync(
      path.join(dir, name),
      typeof contents === 'string' ? contents : JSON.stringify(contents),
      'utf8',
    );
  }
  return dir;
}

afterEach(() => {
  while (tmpDirs.length) fs.rmSync(tmpDirs.pop(), { recursive: true, force: true });
});

describe('scripts/check-message-keys.mjs', () => {
  it('passes for catalogs with matching keys and placeholders', () => {
    const dir = makeFixture({
      'en.json': { $schema: 'x', a: 'Hi {name}', b: 'Plain' },
      'fa.json': { $schema: 'x', a: 'سلام {name}', b: 'ساده' },
    });
    const res = spawnSync(process.execPath, [SCRIPT, dir], { encoding: 'utf8' });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('i18n:check passed');
  });

  it('exits 1 when a locale is missing a key', () => {
    const dir = makeFixture({
      'en.json': { a: 'Hi {name}', b: 'Plain' },
      'fa.json': { a: 'سلام {name}' },
    });
    const res = spawnSync(process.execPath, [SCRIPT, dir], { encoding: 'utf8' });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('missing key "b"');
  });

  it('exits 1 on placeholder and extra-key mismatches', () => {
    const dir = makeFixture({
      'en.json': { a: 'Hi {name}' },
      'fa.json': { a: 'سلام {other}', extra: 'x' },
    });
    const res = spawnSync(process.execPath, [SCRIPT, dir], { encoding: 'utf8' });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('placeholder mismatch for "a"');
    expect(res.stderr).toContain('extra key "extra"');
  });

  it('exits 1 for missing en.json or invalid JSON', () => {
    const missing = makeFixture({ 'fa.json': { a: 'x' } });
    expect(spawnSync(process.execPath, [SCRIPT, missing], { encoding: 'utf8' }).status).toBe(1);
    const invalid = makeFixture({ 'en.json': '{bad', 'fa.json': { a: 'x' } });
    const res = spawnSync(process.execPath, [SCRIPT, invalid], { encoding: 'utf8' });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('invalid JSON');
  });
});
