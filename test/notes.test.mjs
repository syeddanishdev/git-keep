import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseNotes } from '../src/notes.mjs'

const branches = ['feature/login', 'fix/crash-on-save', 'docs/readme']

test('reads table rows: first other cell is What, last is Next', () => {
  const text = `
| PR | Branch | What | Status | Next |
|----|--------|------|--------|------|
| #12 | \`feature/login\` | New login page | in review | address comments |
| 7 | origin/fix/crash-on-save | Null check | **draft** | add test |
`
  const notes = parseNotes(text, branches)
  assert.deepEqual(notes.get('feature/login'), { what: 'New login page', next: 'address comments' })
  assert.deepEqual(notes.get('fix/crash-on-save'), { what: 'Null check', next: 'add test' })
})

test('reads bullets with an em dash, hyphen or colon', () => {
  const text = `
- feature/login — waiting on design
* fix/crash-on-save - reproduce first
- docs/readme: add screenshots
`
  const notes = parseNotes(text, branches)
  assert.equal(notes.get('feature/login').what, 'waiting on design')
  assert.equal(notes.get('fix/crash-on-save').what, 'reproduce first')
  assert.equal(notes.get('docs/readme').what, 'add screenshots')
})

test('ignores branches that are not in the repo and strips wiki links', () => {
  const text = `
- feature/gone — old idea
| feature/login | see [[design-notes]] |  |
`
  const notes = parseNotes(text, branches)
  assert.equal(notes.has('feature/gone'), false)
  assert.deepEqual(notes.get('feature/login'), { what: 'see design-notes', next: '' })
})
