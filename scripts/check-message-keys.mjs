#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_MESSAGES_DIR = path.resolve(SCRIPT_DIR, '../messages');
const PLACEHOLDER_RE = /\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g;
const META_KEYS = new Set(['$schema']);

function placeholdersOf(value) {
  const found = [];
  for (const match of value.matchAll(PLACEHOLDER_RE)) {
    found.push(match[1]);
  }
  return found.sort();
}

/** Validates message catalogs against `en.json` and returns a list of human-readable problems. */
export function checkMessages(messagesDir = DEFAULT_MESSAGES_DIR) {
  const problems = [];
  let files;
  try {
    files = fs
      .readdirSync(messagesDir)
      .filter((name) => name.endsWith('.json'))
      .sort();
  } catch (error) {
    return [`Cannot read messages directory ${messagesDir}: ${error.message}`];
  }
  if (!files.includes('en.json')) {
    return [`Missing reference catalog: ${path.join(messagesDir, 'en.json')}`];
  }

  const catalogs = new Map();
  for (const file of files) {
    const fullPath = path.join(messagesDir, file);
    try {
      const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        problems.push(`${file}: expected a flat JSON object`);
        continue;
      }
      catalogs.set(file, parsed);
    } catch (error) {
      problems.push(`${file}: invalid JSON (${error.message})`);
    }
  }

  const reference = catalogs.get('en.json');
  if (!reference) return problems;

  const refKeys = new Map();
  for (const [key, value] of Object.entries(reference)) {
    if (META_KEYS.has(key)) continue;
    if (typeof value !== 'string') {
      problems.push(`en.json: ${key} must be a string`);
      continue;
    }
    refKeys.set(key, placeholdersOf(value));
  }

  for (const [file, catalog] of catalogs) {
    if (file === 'en.json') continue;
    const localeKeys = new Set();
    for (const [key, value] of Object.entries(catalog)) {
      if (META_KEYS.has(key)) continue;
      localeKeys.add(key);
      if (!refKeys.has(key)) {
        problems.push(`${file}: extra key "${key}" not present in en.json`);
        continue;
      }
      if (typeof value !== 'string') {
        problems.push(`${file}: ${key} must be a string`);
        continue;
      }
      const expected = refKeys.get(key);
      const actual = placeholdersOf(value);
      if (expected.join(',') !== actual.join(',')) {
        const fmt = (list) => (list.length ? list.map((p) => `{${p}}`).join(', ') : '(none)');
        problems.push(
          `${file}: placeholder mismatch for "${key}": expected ${fmt(expected)}, got ${fmt(actual)}`,
        );
      }
    }
    for (const key of refKeys.keys()) {
      if (!localeKeys.has(key)) {
        problems.push(`${file}: missing key "${key}" from en.json`);
      }
    }
  }

  return problems;
}

export function main(argv = process.argv.slice(2)) {
  const target = argv[0] ? path.resolve(argv[0]) : DEFAULT_MESSAGES_DIR;
  const problems = checkMessages(target);
  if (problems.length > 0) {
    console.error(`i18n:check failed with ${problems.length} problem(s):`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exitCode = 1;
    return 1;
  }
  const fileCount = fs.readdirSync(target).filter((name) => name.endsWith('.json')).length;
  console.log(`i18n:check passed: ${fileCount} catalog(s) match messages/en.json.`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
