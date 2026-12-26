import assert from 'node:assert/strict'
import { test } from 'node:test'
import { esc, renderHtml, ticketLinks } from '../src/render.mjs'

test('escapes HTML', () => {
  assert.equal(esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;')
})

test('links ticket keys only when a ticket URL is set', () => {
  assert.equal(ticketLinks('ABC-1 fix'), '')
  const html = ticketLinks('ABC-1 and ABC-1 and XY2-30', { ticketUrl: 'https://t.example/browse/{key}' })
  assert.equal(html, '<a href="https://t.example/browse/ABC-1">ABC-1</a> <a href="https://t.example/browse/XY2-30">XY2-30</a>')
})

test('honours a custom ticket pattern', () => {
  const html = ticketLinks('fixes #42 and ABC-1', { ticketUrl: 'https://t.example/{key}', ticketPattern: 'GH\\d+' })
  assert.equal(html, '')
})

test('renders groups, escapes branch data and hides note columns without notes', () => {
  const data = {
    repo: '/r', repoName: 'r', base: 'origin/main', generatedAt: new Date().toISOString(), staleBehind: 20, staleDays: 30,
    branches: [{
      name: 'feature/<x>', subject: 'a & b', date: '2026-01-01T00:00:00Z', age: 3, ahead: 2, behind: 25,
      pr: { number: 5, url: 'https://github.com/o/r/pull/5' }, status: 'ready', flags: ['25 behind'], note: { what: '', next: '' },
    }],
    stashes: [], worktrees: [],
  }
  const html = renderHtml(data, {})
  assert.match(html, /PR ready for review <span class="count">1<\/span>/)
  assert.match(html, /feature\/&lt;x&gt;/)
  assert.match(html, /a &amp; b/)
  assert.doesNotMatch(html, /<th>What<\/th>/)
  assert.match(renderHtml(data, { hasNotes: true, notesName: 'n.md' }), /<th>What<\/th>/)
})
