function equal(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const left = Object.keys(a),
    right = Object.keys(b)
  return (
    left.length === right.length &&
    left.every(
      (key) => Object.hasOwn(b, key) && equal(read(a, key), read(b, key)),
    )
  )
}
function read(value: object, key: string): unknown {
  return Reflect.get(value, key)
}
const owns = (value: object, key: string) => Object.hasOwn(value, key)
function mergeRows(base: unknown[], local: unknown[], incoming: unknown[]) {
  const identity = (row: unknown): string | undefined => {
    if (!row || typeof row !== 'object') return
    const id = read(row, 'id')
    const key = read(row, 'key')
    return typeof id === 'string'
      ? id
      : typeof key === 'string'
        ? key
        : undefined
  }
  const index = (values: unknown[]) => {
    const byId = new Map<string, object>()
    for (const row of values) {
      const id = identity(row)
      if (!row || typeof row !== 'object' || id === undefined || byId.has(id))
        return
      byId.set(id, row)
    }
    return byId
  }
  const b = index(base),
    l = index(local),
    r = index(incoming)
  if (!b || !l || !r) return
  const data: unknown[] = []
  let conflict = false
  for (const id of new Set([...r.keys(), ...l.keys(), ...b.keys()])) {
    const previous = b.get(id),
      own = l.get(id),
      remote = r.get(id)
    if (equal(own, previous)) {
      if (remote !== undefined) data.push(remote)
      continue
    }
    if (equal(remote, previous) || equal(own, remote)) {
      if (own !== undefined) data.push(own)
      continue
    }
    if (own === undefined || remote === undefined) {
      conflict = true
      if (own !== undefined) data.push(own)
      continue
    }
    const merged = mergeDraft(previous ?? {}, own, remote)
    conflict ||= merged.conflicts.length > 0
    data.push(merged.data)
  }
  return { data, conflict }
}
function setField(target: object, key: string, value: unknown) {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  })
}

export function mergeDraft<T extends object>(
  base: T,
  local: T,
  incoming: T,
): { data: T; conflicts: string[] } {
  const data = { ...incoming }
  const conflicts: string[] = []
  for (const key of new Set([
    ...Object.keys(base),
    ...Object.keys(local),
    ...Object.keys(incoming),
  ])) {
    const b = read(base, key)
    const l = read(local, key)
    const r = read(incoming, key)
    const same = (x: object, y: object, xv: unknown, yv: unknown) =>
      owns(x, key) === owns(y, key) && equal(xv, yv)
    if (same(base, local, b, l)) continue
    if (Array.isArray(b) && Array.isArray(l) && Array.isArray(r)) {
      const merged = mergeRows(b, l, r)
      if (merged) {
        setField(data, key, merged.data)
        if (merged.conflict) conflicts.push(key)
        continue
      }
    }
    if (!same(base, incoming, b, r) && !same(local, incoming, l, r))
      conflicts.push(key)
    if (owns(local, key)) setField(data, key, l)
    else Reflect.deleteProperty(data, key)
  }
  return { data, conflicts }
}
