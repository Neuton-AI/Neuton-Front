#!/usr/bin/env node
/**
 * Guards the colour single-source rule.
 *
 * Every colour must come from a token in `src/index.css`, a component-local
 * variable, or one of the three files that the browser/build needs before CSS
 * exists. This scans components and stylesheets for hex literals and fails
 * when one appears outside the allowlist. It has no dependencies so it can run
 * in CI before anything is installed beyond Node itself.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const HEX = /#[0-9a-fA-F]{3,8}\b/g;

/** Files that may hold a literal colour, in full. */
const ALLOWED_FILES = new Set([
  'index.html',
  'vite.config.ts',
  'src/design/palette.ts',
  'src/design/legacyPalette.ts',
]);

/** Folders and test files that never ship a colour. */
const SKIPPED_DIRS = new Set(['coverage', 'dist', 'Temp', 'test', 'tests']);

function toPosix(path) {
  return path.split(sep).join('/');
}

function extensions(file) {
  return file.endsWith('.tsx') || file.endsWith('.css');
}

function walk(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) walk(join(dir, entry.name), found);
    } else if (extensions(entry.name) && !/\.test\./.test(entry.name)) {
      found.push(join(dir, entry.name));
    }
  }
  return found;
}

/**
 * Blanks the first `:root { … }` block. The channel triplets there are the
 * definitions themselves, so they are allowed to keep their hex comments.
 */
function maskRootBlock(source) {
  const start = source.indexOf(':root');
  if (start === -1) return source;
  const open = source.indexOf('{', start);
  if (open === -1) return source;

  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        const masked = source.slice(0, open + 1) + source.slice(open + 1, i).replace(/[^\n]/g, ' ') + source.slice(i);
        return masked;
      }
    }
  }
  return source;
}

function position(source, index) {
  const before = source.slice(0, index);
  const line = before.split('\n').length;
  const column = index - before.lastIndexOf('\n');
  return { line, column };
}

const files = [
  ...walk(join(ROOT, 'src')),
  join(ROOT, 'index.html'),
  join(ROOT, 'vite.config.ts'),
];

const violations = [];

for (const absolute of files) {
  const file = toPosix(relative(ROOT, absolute));
  if (ALLOWED_FILES.has(file)) continue;

  const source = readFileSync(absolute, 'utf8');
  const scanned = file === 'src/index.css' ? maskRootBlock(source) : source;

  for (const match of scanned.matchAll(HEX)) {
    const { line, column } = position(scanned, match.index);
    violations.push({ file, line, column, value: match[0] });
  }
}

if (violations.length > 0) {
  console.error(`Found ${violations.length} raw colour literal(s) outside the token allowlist:\n`);
  for (const { file, line, column, value } of violations) {
    console.error(`  ${file}:${line}:${column}  ${value}`);
  }
  console.error('\nUse a Tailwind token, `var(--color-…)`, or a component-local variable.');
  console.error('See docs/design-tokens.md.');
  process.exit(1);
}

console.log(`Design tokens OK: scanned ${files.length} files, no stray hex.`);
