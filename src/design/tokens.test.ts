/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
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
const viteConfig = readFileSync(join(PROJECT_ROOT, 'vite.config.ts'), 'utf8');
const indexHtml = readFileSync(join(PROJECT_ROOT, 'index.html'), 'utf8');
const stylesheets = collectStylesheets(join(PROJECT_ROOT, 'src'), new Map());

const defined = new Map<string, string>();
for (const match of indexCss.matchAll(TOKEN_DECLARATION)) {
  defined.set(`--color-${match[1]}`, channelsToHex(match));
}

describe('design tokens', () => {
  it('wires every token into tailwind.config.js', () => {
    const wired = new Set<string>();
    for (const match of tailwindConfig.matchAll(CONFIG_COLOR)) {
      wired.add(match[1]);
    }

    expect(wired).toEqual(new Set(defined.keys()));
    expect(tailwindConfig).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('keeps the runtime palette on its tokens', () => {
    for (const [key, entry] of Object.entries(RUNTIME_PALETTE)) {
      expect(defined.get(entry.variable), key).toBe(entry.hex.toUpperCase());
    }
  });

  it('uses the canvas token for the static theme color and PWA manifest colors', () => {
    const canvas = defined.get('--color-surface-canvas');
    const html = new DOMParser().parseFromString(indexHtml, 'text/html');
    const themeMeta = html.querySelector('meta[name="theme-color"]');
    const themeColor = viteConfig.match(/^\s*theme_color:\s*['"](#[0-9a-f]{6})['"]/im)?.[1];
    const backgroundColor = viteConfig.match(/^\s*background_color:\s*['"](#[0-9a-f]{6})['"]/im)?.[1];

    expect(canvas).toBeDefined();
    expect(themeMeta?.getAttribute('content')?.toUpperCase(), 'theme-color meta').toBe(canvas);
    expect(themeColor?.toUpperCase(), 'manifest theme_color').toBe(canvas);
    expect(backgroundColor?.toUpperCase(), 'manifest background_color').toBe(canvas);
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
