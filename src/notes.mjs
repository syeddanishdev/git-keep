const clean = (s) =>
  s
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\*\*|`/g, '')
    .trim()

const branchIn = (cell, names) => {
  const candidate = clean(cell).replace(/^origin\//, '').split(/\s+/)[0]
  return names.has(candidate) ? candidate : null
}

export function parseNotes(text, branchNames) {
  const names = new Set(branchNames)
  const notes = new Map()
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (line.startsWith('|')) {
      const cells = line.replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
      const index = cells.findIndex((c) => branchIn(c, names))
      if (index < 0) continue
      const rest = cells.filter((c, i) => i !== index && c && !/^#?\d+$/.test(c)).map(clean)
      notes.set(branchIn(cells[index], names), { what: rest[0] ?? '', next: rest.length > 1 ? rest.at(-1) : '' })
      continue
    }
    const bullet = line.match(/^[-*]\s+(\S+)\s+(?:—|–|-|:)\s+(.+)$/) ?? line.match(/^[-*]\s+(\S+?):\s+(.+)$/)
    if (!bullet) continue
    const name = branchIn(bullet[1], names)
    if (name) notes.set(name, { what: clean(bullet[2]), next: '' })
  }
  return notes
}
