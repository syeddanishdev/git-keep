export const ORDER = ['local', 'ready', 'draft', 'pushed', 'remote', 'merged']
export const LABEL = {
  local: 'Local only (not pushed)',
  ready: 'PR ready for review',
  draft: 'Draft PR',
  pushed: 'Pushed, no PR',
  remote: 'Only on the remote (no local branch)',
  merged: 'PR merged, branch still here',
}

export const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

export function ticketLinks(text, { ticketUrl, ticketPattern = '[A-Z][A-Z0-9]+-\\d+' } = {}) {
  if (!ticketUrl) return ''
  const keys = [...new Set(text.match(new RegExp(`\\b(?:${ticketPattern})\\b`, 'g')) ?? [])]
  return keys.map((key) => `<a href="${esc(ticketUrl.replace('{key}', encodeURIComponent(key)))}">${esc(key)}</a>`).join(' ')
}

const day = (iso) => esc(String(iso).slice(0, 10))

function row(b, opts) {
  const pr = b.pr ? `<a href="${esc(b.pr.url)}">#${b.pr.number}</a>` : '—'
  const flags = b.flags.map((f) => `<span class="flag">${esc(f)}</span>`).join(' ')
  const tickets = ticketLinks(`${b.name} ${b.subject} ${b.note.what} ${b.note.next} ${b.pr?.title ?? ''}`, opts)
  const cells = [
    `<td><code>${esc(b.name)}</code><div class="sub">${esc(b.subject)}</div></td>`,
    `<td>${pr}</td>`,
    opts.ticketUrl ? `<td>${tickets || '—'}</td>` : '',
    `<td class="num">${b.ahead}</td>`,
    `<td class="num ${b.flags.some((f) => f.endsWith('behind')) ? 'warn' : ''}">${b.behind}</td>`,
    `<td>${day(b.date)}<div class="sub">${b.age}d ago</div></td>`,
    opts.hasNotes ? `<td>${esc(b.note.what)}</td><td>${esc(b.note.next)}</td>` : '',
    `<td>${flags}</td>`,
  ]
  return `<tr>${cells.join('')}</tr>`
}

function header(opts) {
  const columns = ['Branch / last commit', 'PR', opts.ticketUrl && 'Tickets', 'Ahead', 'Behind', 'Last commit',
    opts.hasNotes && 'What', opts.hasNotes && 'Next', 'Flags']
  return `<thead><tr>${columns.filter(Boolean).map((c) => `<th>${c}</th>`).join('')}</tr></thead>`
}

export function renderHtml(data, opts = {}) {
  const sections = ORDER.map((state) => {
    const items = data.branches.filter((b) => b.status === state).sort((a, b) => a.date.localeCompare(b.date))
    if (!items.length) return ''
    return `<h2 class="${state}">${LABEL[state]} <span class="count">${items.length}</span></h2>
<table>${header(opts)}<tbody>${items.map((b) => row(b, opts)).join('')}</tbody></table>`
  }).join('\n')

  const cards = ORDER.map((state) => {
    const n = data.branches.filter((b) => b.status === state).length
    return n ? `<div class="card ${state}"><b>${n}</b>${LABEL[state]}</div>` : ''
  }).join('')

  const worktrees = data.worktrees
    .map((w) => {
      const where = w.path.startsWith(data.repo) ? `.${w.path.slice(data.repo.length)}` : w.path
      const state = w.exists ? `${w.changes} uncommitted change${w.changes === 1 ? '' : 's'}` : 'folder missing (git worktree prune?)'
      return `<li><code>${esc(w.branch)}</code> at <code>${esc(where)}</code>: ${state}</li>`
    })
    .join('')
  const stashes = data.stashes.map((s) => `<li><code>${esc(s.ref)}</code> ${day(s.date)} · ${esc(s.message)}</li>`).join('')
  const notesMeta = opts.hasNotes ? ` · notes from <code>${esc(opts.notesName)}</code>` : ''

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(data.repoName)}: work not on ${esc(data.base)}</title>
<style>
  :root { color-scheme: light dark; --bg:#fff; --fg:#1d1d1f; --muted:#6e6e73; --line:#e5e5ea; --card:#f5f5f7; --link:#0066cc; }
  @media (prefers-color-scheme: dark) { :root { --bg:#1c1c1e; --fg:#f2f2f7; --muted:#98989d; --line:#38383a; --card:#2c2c2e; --link:#4da3ff; } }
  body { font: 14px/1.45 -apple-system, system-ui, "Segoe UI", sans-serif; background: var(--bg); color: var(--fg); margin: 24px 32px; }
  h1 { font-size: 22px; margin: 0 0 4px; } .meta { color: var(--muted); margin-bottom: 18px; }
  .cards { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 8px; }
  .card { background: var(--card); border-radius: 10px; padding: 10px 14px; border-left: 4px solid; min-width: 150px; }
  .card b { display: block; font-size: 22px; }
  h2 { font-size: 16px; margin: 28px 0 8px; padding-left: 10px; border-left: 4px solid; }
  .count { color: var(--muted); font-weight: normal; }
  .local { border-color: #d70015; } .ready { border-color: #248a3d; } .draft { border-color: #0071e3; }
  .pushed { border-color: #c93400; } .remote { border-color: #8944ab; } .merged, .other { border-color: #8e8e93; }
  table { border-collapse: collapse; width: 100%; }
  th, td { text-align: left; vertical-align: top; padding: 7px 8px; border-bottom: 1px solid var(--line); }
  th { font-size: 12px; color: var(--muted); font-weight: 600; } .num { text-align: right; }
  .warn { color: #c93400; font-weight: 600; } .sub { color: var(--muted); font-size: 12px; } code { font-size: 12.5px; }
  .flag { display: inline-block; background: #ff9f0a33; border-radius: 6px; padding: 1px 6px; margin: 1px 0; font-size: 12px; white-space: nowrap; }
  a { color: var(--link); } ul { padding-left: 18px; }
</style></head><body>
<h1>${esc(data.repoName)}: work not on <code>${esc(data.base)}</code></h1>
<div class="meta">Generated ${esc(new Date(data.generatedAt).toLocaleString())}${notesMeta} · stale = over ${data.staleBehind} commits behind or ${data.staleDays} days old</div>
<div class="cards">${cards || '<div class="card other"><b>0</b>Nothing outside the base branch</div>'}</div>
${sections}
<h2 class="other">Worktrees <span class="count">${data.worktrees.length}</span></h2>
<ul>${worktrees || '<li>none</li>'}</ul>
<h2 class="other">Stashes <span class="count">${data.stashes.length}</span></h2>
<ul>${stashes || '<li>none</li>'}</ul>
</body></html>
`
}
