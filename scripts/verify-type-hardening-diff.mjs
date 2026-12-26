import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { chdir } from 'node:process'
import ts from 'typescript'

function git(...args) {
  return execFileSync('git', ['--literal-pathspecs', ...args], {
    encoding: 'utf8',
  })
}

function changedRanges(base, file) {
  const patch = git(
    'diff',
    '--no-color',
    '--no-ext-diff',
    '--no-textconv',
    '--no-renames',
    '--unified=0',
    base,
    '--',
    file,
  )
  const ranges = []
  for (const line of patch.split('\n')) {
    if (!line.startsWith('@@ ')) {
      continue
    }
    const [, , newRange] = line.split(' ')
    const [start, count = 1] = newRange.split(',').map(Number)
    if (count > 0) {
      ranges.push({ start, end: start + count - 1 })
    }
  }
  return ranges
}

function findingKind(node) {
  if (ts.isTypePredicateNode(node)) {
    return 'type predicate'
  }

  if (ts.isTypeReferenceNode(node) && node.typeName.getText() === 'Record') {
    const [key, value] = node.typeArguments ?? []
    if (
      key?.kind === ts.SyntaxKind.StringKeyword &&
      value?.kind === ts.SyntaxKind.UnknownKeyword
    ) {
      return 'Record<string, unknown>'
    }
  }
}

function reportFindings(file, ranges) {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  )
  function visit(node) {
    const kind = findingKind(node)
    if (kind) {
      const start =
        source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1
      const end =
        source.getLineAndCharacterOfPosition(node.getEnd() - 1).line + 1
      if (ranges.some((range) => start <= range.end && end >= range.start)) {
        process.stdout.write(`${file}:${start}: Review ${kind}.\n`)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
}

chdir(git('rev-parse', '--show-toplevel').trimEnd())
const baseRef = process.argv[2] ?? 'origin/main'
const base = git('merge-base', '--', baseRef, 'HEAD').trim()
const tracked = git(
  'diff',
  '--name-only',
  '-z',
  '--diff-filter=AM',
  '--no-renames',
  base,
  '--',
).split('\0')
const untracked = new Set(
  git('ls-files', '--others', '--exclude-standard', '-z').split('\0'),
)

for (const file of [...new Set([...tracked, ...untracked])]) {
  if (/\.(?:[cm]?ts|tsx)$/.test(file)) {
    const ranges = untracked.has(file)
      ? [{ start: 1, end: Infinity }]
      : changedRanges(base, file)
    reportFindings(file, ranges)
  }
}
