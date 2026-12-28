import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const HEX = /#[0-9a-fA-F]{3,8}\b/g
const ALLOWED_FILES = new Set([
  'index.html',
  'vite.config.ts',
  'src/design/palette.ts',
])
const SKIPPED_DIRS = new Set(['coverage', 'dist', 'Temp', 'test', 'tests'])
const DYNAMIC_VALUE =
  /(?:var|calc|min|max|clamp)\(|(?:%|dvh|vh|vw|ch|rem|em|fr)$|^(?:auto|none|inherit|initial|unset)$/

function toPosix(path) {
  return path.split(sep).join('/')
}

function extensions(file) {
  return file.endsWith('.tsx') || file.endsWith('.css')
}

function walk(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) walk(join(dir, entry.name), found)
    } else if (extensions(entry.name) && !/\.test\./.test(entry.name)) {
      found.push(join(dir, entry.name))
    }
  }
  return found
}

function maskRootBlock(source) {
  const start = source.indexOf(':root')
  if (start === -1) return source
  const open = source.indexOf('{', start)
  if (open === -1) return source

  let depth = 0
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1
    else if (source[i] === '}') {
      depth -= 1
      if (depth === 0) {
        const masked =
          source.slice(0, open + 1) +
          source.slice(open + 1, i).replace(/[^\n]/g, ' ') +
          source.slice(i)
        return masked
      }
    }
  }
  return source
}

function position(source, index) {
  const before = source.slice(0, index)
  const line = before.split('\n').length
  const column = index - before.lastIndexOf('\n')
  return { line, column }
}

function isLowerOrDigit(char) {
  return (char >= 'a' && char <= 'z') || (char >= '0' && char <= '9')
}

function isSegmentChar(char) {
  return isLowerOrDigit(char) || char === '.'
}

function isPrefixChar(char) {
  return isSegmentChar(char) || char === '-'
}

function isBoundary(char) {
  return /\s/.test(char) || char === '"' || char === "'" || char === '`'
}

function isArbitraryPrefix(prefix) {
  let index = 0
  if (prefix[index] === '-') index += 1
  if (index >= prefix.length || !isLowerOrDigit(prefix[index])) return false
  index += 1
  while (index < prefix.length && isLowerOrDigit(prefix[index])) index += 1
  while (index < prefix.length) {
    if (prefix[index] !== '-') return false
    index += 1
    const segmentStart = index
    while (index < prefix.length && isSegmentChar(prefix[index])) index += 1
    if (index === segmentStart) return false
  }
  return true
}

function scanArbitrary(source) {
  const found = []
  let cursor = 0
  while (cursor < source.length) {
    const bracket = source.indexOf('-[', cursor)
    if (bracket === -1) break
    const valueStart = bracket + 2
    let valueEnd = valueStart
    while (
      valueEnd < source.length &&
      source[valueEnd] !== ']' &&
      source[valueEnd] !== '\n'
    ) {
      valueEnd += 1
    }
    if (valueEnd === valueStart || source[valueEnd] !== ']') {
      cursor = bracket + 2
      continue
    }
    let prefixStart = bracket
    while (prefixStart > 0 && isPrefixChar(source[prefixStart - 1])) {
      prefixStart -= 1
    }
    const prefix = source.slice(prefixStart, bracket)
    const boundary = prefixStart > 0 ? source[prefixStart - 1] : ''
    const hasBoundary = prefixStart === 0 || isBoundary(boundary)
    if (prefix.length > 0 && hasBoundary && isArbitraryPrefix(prefix)) {
      found.push({
        prefix,
        value: source.slice(valueStart, valueEnd),
        bracketIndex: bracket,
      })
      cursor = valueEnd + 1
    } else {
      cursor = bracket + 2
    }
  }
  return found
}

function isDynamic(value) {
  return value.startsWith(':') || DYNAMIC_VALUE.test(value)
}

const files = [
  ...walk(join(ROOT, 'src')),
  join(ROOT, 'index.html'),
  join(ROOT, 'vite.config.ts'),
]

const violations = []

for (const absolute of files) {
  const file = toPosix(relative(ROOT, absolute))
  if (ALLOWED_FILES.has(file)) continue

  const source = readFileSync(absolute, 'utf8')
  const scanned = file === 'src/index.css' ? maskRootBlock(source) : source

  for (const match of scanned.matchAll(HEX)) {
    const { line, column } = position(scanned, match.index)
    violations.push({ file, line, column, value: match[0], kind: 'colour' })
  }

  for (const match of scanArbitrary(scanned)) {
    if (isDynamic(match.value)) continue
    const { line, column } = position(scanned, match.bracketIndex)
    violations.push({
      file,
      line,
      column,
      value: `${match.prefix}-[${match.value}]`,
      kind: 'value',
    })
  }
}

if (violations.length > 0) {
  const colours = violations.filter(
    (violation) => violation.kind === 'colour',
  ).length
  const values = violations.length - colours
  console.error(
    `Found ${violations.length} design-token violation(s): ${colours} colour(s), ${values} arbitrary value(s).\n`,
  )
  for (const { file, line, column, value } of violations) {
    console.error(`  ${file}:${line}:${column}  ${value}`)
  }
  console.error(
    '\nUse a Tailwind token, `var(--color-…)`, or a component-local variable.',
  )
  console.error('Static sizes belong in the scales in tailwind.config.js.')
  console.error('See docs/design-tokens.md.')
  process.exit(1)
}

process.stdout.write(
  `Design tokens OK: scanned ${files.length} files, no stray hex or arbitrary values.\n`,
)
