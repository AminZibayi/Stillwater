import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'verify-paraglide-output.mjs',
);
const tmpDirs = [];

function makeFixture({ catalog, messagesJs, indexJs, messageModules = {} }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stillwater-paraglide-guard-'));
  tmpDirs.push(dir);
  const enPath = path.join(dir, 'en.json');
  fs.writeFileSync(enPath, JSON.stringify(catalog), 'utf8');
  const genDir = path.join(dir, 'generated');
  fs.mkdirSync(path.join(genDir, 'messages'), { recursive: true });
  if (messagesJs !== undefined) {
    fs.writeFileSync(path.join(genDir, 'messages.js'), messagesJs, 'utf8');
  }
  if (indexJs !== undefined) {
    fs.writeFileSync(path.join(genDir, 'messages', '_index.js'), indexJs, 'utf8');
  }
  for (const [name, content] of Object.entries(messageModules)) {
    fs.writeFileSync(path.join(genDir, 'messages', name), content, 'utf8');
  }
  return { genDir, enPath };
}

afterEach(() => {
  while (tmpDirs.length) fs.rmSync(tmpDirs.pop(), { recursive: true, force: true });
});

describe('scripts/verify-paraglide-output.mjs', () => {
  it('passes when all en.json keys are exported inline in messages/_index.js', () => {
    const { genDir, enPath } = makeFixture({
      catalog: { $schema: 'x', meta_page_title: 'Stillwater', hud_close_aria: 'Close' },
      messagesJs: "export * from './messages/_index.js';\n",
      indexJs:
        'export const meta_page_title = () => "Stillwater";\nexport const hud_close_aria = () => "Close";\n',
    });
    const res = spawnSync(process.execPath, [SCRIPT, genDir, enPath], { encoding: 'utf8' });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('2 message export(s) verified');
  });

  it('passes when all en.json keys are re-exported from per-message modules', () => {
    const { genDir, enPath } = makeFixture({
      catalog: { $schema: 'x', meta_page_title: 'Stillwater', hud_close_aria: 'Close' },
      messagesJs: "export * from './messages/_index.js';\n",
      indexJs: "export * from './meta_page_title.js'\nexport * from './hud_close_aria.js'\n",
      messageModules: {
        'meta_page_title.js': 'export const meta_page_title = () => "Stillwater";\n',
        'hud_close_aria.js': 'export const hud_close_aria = () => "Close";\n',
      },
    });
    const res = spawnSync(process.execPath, [SCRIPT, genDir, enPath], { encoding: 'utf8' });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('2 message export(s) verified');
  });

  it('exits 1 when a re-exported per-message module is missing', () => {
    const { genDir, enPath } = makeFixture({
      catalog: { meta_page_title: 'Stillwater' },
      messagesJs: "export * from './messages/_index.js';\n",
      indexJs: "export * from './meta_page_title.js'\n",
    });
    const res = spawnSync(process.execPath, [SCRIPT, genDir, enPath], { encoding: 'utf8' });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('Missing 1 of 1 message export(s)');
    expect(res.stderr).toContain('meta_page_title');
  });

  it('exits 1 when messages/_index.js is an empty stub', () => {
    const { genDir, enPath } = makeFixture({
      catalog: { meta_page_title: 'Stillwater' },
      messagesJs: "export * from './messages/_index.js';\n",
      indexJs: '/* eslint-disable */\n',
    });
    const res = spawnSync(process.execPath, [SCRIPT, genDir, enPath], { encoding: 'utf8' });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('Missing 1 of 1 message export(s)');
    expect(res.stderr).toContain('meta_page_title');
  });

  it('exits 1 when messages/_index.js is missing', () => {
    const { genDir, enPath } = makeFixture({
      catalog: { meta_page_title: 'Stillwater' },
      messagesJs: "export * from './messages/_index.js';\n",
    });
    const res = spawnSync(process.execPath, [SCRIPT, genDir, enPath], { encoding: 'utf8' });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('Missing');
  });

  it('exits 1 when messages.js barrel is missing or empty', () => {
    const { genDir, enPath } = makeFixture({
      catalog: { meta_page_title: 'Stillwater' },
      messagesJs: '',
      indexJs: 'export const meta_page_title = () => "Stillwater";\n',
    });
    const res = spawnSync(process.execPath, [SCRIPT, genDir, enPath], { encoding: 'utf8' });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('Missing or empty');
  });
});
