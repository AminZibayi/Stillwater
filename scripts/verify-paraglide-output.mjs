#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_GENERATED_DIR = path.resolve(SCRIPT_DIR, '../generated/paraglide');
const DEFAULT_EN_CATALOG = path.resolve(SCRIPT_DIR, '../messages/en.json');
const META_KEYS = new Set(['$schema']);
const INLINE_EXPORT_RE = /^export\s+(?:const|function|let|var)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\b/gm;
const STAR_REEXPORT_RE = /^export\s+\*\s+from\s+['"]\.\/([a-zA-Z_$][a-zA-Z0-9_$]*)\.js['"]/gm;

/** Verifies that Paraglide generated real message exports for all keys in `en.json`. */
export function verifyParaglideOutput(
  generatedDir = DEFAULT_GENERATED_DIR,
  enCatalogPath = DEFAULT_EN_CATALOG,
) {
  const problems = [];
  let catalog;
  try {
    catalog = JSON.parse(fs.readFileSync(enCatalogPath, 'utf8'));
  } catch (error) {
    return {
      problems: [`Cannot read reference catalog ${enCatalogPath}: ${error.message}`],
      keyCount: 0,
    };
  }

  const expectedKeys = Object.keys(catalog).filter(
    (key) => !META_KEYS.has(key) && typeof catalog[key] === 'string',
  );

  const messagesBarrel = path.join(generatedDir, 'messages.js');
  if (!fs.existsSync(messagesBarrel) || fs.statSync(messagesBarrel).size === 0) {
    problems.push(`Missing or empty ${messagesBarrel}`);
  }

  const messagesDir = path.join(generatedDir, 'messages');
  const messagesIndex = path.join(messagesDir, '_index.js');
  let indexSource = '';
  try {
    indexSource = fs.readFileSync(messagesIndex, 'utf8');
  } catch (error) {
    problems.push(`Missing ${messagesIndex}: ${error.message}`);
    return { problems, keyCount: expectedKeys.length };
  }

  if (indexSource.trim().length === 0) {
    problems.push(`${messagesIndex} is empty`);
    return { problems, keyCount: expectedKeys.length };
  }

  const exportedKeys = new Set();
  for (const match of indexSource.matchAll(INLINE_EXPORT_RE)) {
    exportedKeys.add(match[1]);
  }
  for (const match of indexSource.matchAll(STAR_REEXPORT_RE)) {
    const key = match[1];
    const modulePath = path.join(messagesDir, `${key}.js`);
    if (fs.existsSync(modulePath) && fs.statSync(modulePath).size > 0) {
      exportedKeys.add(key);
    }
  }

  const missingKeys = expectedKeys.filter((key) => !exportedKeys.has(key));
  if (missingKeys.length > 0) {
    const sample = missingKeys.slice(0, 5).join(', ');
    const suffix = missingKeys.length > 5 ? ` (+${missingKeys.length - 5} more)` : '';
    problems.push(
      `Missing ${missingKeys.length} of ${expectedKeys.length} message export(s) in ${messagesIndex}: ${sample}${suffix}`,
    );
  }

  return { problems, keyCount: expectedKeys.length };
}

export function main(argv = process.argv.slice(2)) {
  const generatedDir = argv[0] ? path.resolve(argv[0]) : DEFAULT_GENERATED_DIR;
  const enCatalogPath = argv[1] ? path.resolve(argv[1]) : DEFAULT_EN_CATALOG;
  const { problems, keyCount } = verifyParaglideOutput(generatedDir, enCatalogPath);
  if (problems.length > 0) {
    console.error(
      `i18n:compile guard failed (${problems.length} problem(s)). Paraglide may have silently failed to load a plugin configured in project.inlang/settings.json:`,
    );
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exitCode = 1;
    return 1;
  }
  console.log(`i18n:compile guard passed: ${keyCount} message export(s) verified.`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
