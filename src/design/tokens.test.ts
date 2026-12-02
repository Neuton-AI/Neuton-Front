/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LEGACY_PALETTE } from './legacyPalette';
import { RUNTIME_PALETTE } from './palette';

/**
 * jsdom never loads `src/index.css`, and the Vitest config disables CSS
 * handling entirely, so every `import … from '*.css'` yields an empty string.
 * These tests read the source from disk instead: the channel triplets are the
 * single source of truth and every consumer must agree with them.
 */

// Vitest runs with the project root as its working directory, and the jsdom
// environment rewrites import.meta.url to an http URL, so neither
// import.meta.url nor import.meta.dirname is a usable file path here.
const PROJECT_ROOT = process.cwd();

const TOKEN_DECLARATION = /--color-([a-z0-9-]+):\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s*;/g;
const CONFIG_COLOR = /rgb\(var\((--color-[a-z0-9-]+)\) \/ <alpha-value>\)/g;
const CSS_REFERENCE = /var\((--color-[a-z0-9-]+)\)/g;

function channelsToHex(match: RegExpMatchArray): string {
  const hex = match
    .slice(2, 5)
    .map((channel) => Number(channel).toString(16).padStart(2, '0'))
    .join('');
  return `#${hex.toUpperCase()}`;
}

const CSS_COMMENT = /\/\*[\s\S]*?\*\//g;

function collectStylesheets(dir: string, found: Map<string, string>): Map<string, string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      collectStylesheets(path, found);
    } else if (entry.name.endsWith('.css')) {
      found.set(
        relative(PROJECT_ROOT, path).replaceAll('\\', '/'),
        readFileSync(path, 'utf8').replaceAll(CSS_COMMENT, ''),
      );
    }
  }
  return found;
}

const indexCss = readFileSync(join(PROJECT_ROOT, 'src/index.css'), 'utf8');
const tailwindConfig = readFileSync(join(PROJECT_ROOT, 'tailwind.config.js'), 'utf8');
const stylesheets = collectStylesheets(join(PROJECT_ROOT, 'src'), new Map());

const defined = new Map<string, string>();
for (const match of indexCss.matchAll(TOKEN_DECLARATION)) {
  defined.set(`--color-${match[1]}`, channelsToHex(match));
}

describe('design tokens', () => {
  it('defines a channel triplet for every legacy token', () => {
    expect(defined.size).toBe(Object.keys(LEGACY_PALETTE).length);

    for (const [name, hex] of Object.entries(LEGACY_PALETTE)) {
      expect(defined.get(name), name).toBe(hex.toUpperCase());
    }
  });

  it('defines no token outside the legacy palette', () => {
    const known = Object.keys(LEGACY_PALETTE);

    for (const name of defined.keys()) {
      expect(known, name).toContain(name);
    }
  });

  it('wires every token into tailwind.config.js', () => {
    const wired = new Set<string>();
    for (const match of tailwindConfig.matchAll(CONFIG_COLOR)) {
      wired.add(match[1]);
    }

    expect([...wired].sort()).toEqual(Object.keys(LEGACY_PALETTE).sort());
    expect(tailwindConfig).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('keeps the runtime palette on its tokens', () => {
    for (const [key, entry] of Object.entries(RUNTIME_PALETTE)) {
      const legacy = LEGACY_PALETTE[entry.variable];
      expect(legacy, key).toBeDefined();
      expect(defined.get(entry.variable), key).toBe(legacy);
      expect(entry.hex.toUpperCase(), key).toBe(legacy);
    }
  });

  it('resolves every var(--color-*) used in a stylesheet', () => {
    expect(stylesheets.size).toBeGreaterThan(5);

    const missing: string[] = [];
    for (const [file, source] of stylesheets) {
      for (const match of source.matchAll(CSS_REFERENCE)) {
        if (!defined.has(match[1])) {
          missing.push(`${file}: ${match[1]}`);
        }
      }
    }

    expect(missing).toEqual([]);
  });
});
