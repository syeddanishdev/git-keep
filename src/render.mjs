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
  const note = b.note ?? { what: '', next: '' }
  const pr = b.pr ? `<a href="${esc(b.pr.url)}">#${b.pr.number}</a>` : '—'
  const flags = b.flags.map((f) => `<span class="flag">${esc(f)}</span>`).join(' ')
  const tickets = ticketLinks(`${b.name} ${b.subject} ${note.what} ${note.next} ${b.pr?.title ?? ''}`, opts)
  const cells = [
    `<td><code>${esc(b.name)}</code><div class="sub">${esc(b.subject)}</div></td>`,
    `<td>${pr}</td>`,
    opts.ticketUrl ? `<td>${tickets || '—'}</td>` : '',
    `<td class="num">${b.ahead}</td>`,
    `<td class="num ${b.flags.some((f) => f.endsWith('behind')) ? 'warn' : ''}">${b.behind}</td>`,
    `<td>${day(b.date)}<div class="sub">${b.age}d ago</div></td>`,
    opts.hasNotes ? `<td>${esc(note.what)}</td><td>${esc(note.next)}</td>` : '',
    `<td>${flags}</td>`,
  ]
  return `<tr>${cells.join('')}</tr>`
}

function header(opts) {
  const columns = ['Branch / last commit', 'PR', opts.ticketUrl && 'Tickets', 'Ahead', 'Behind', 'Last commit',
    opts.hasNotes && 'What', opts.hasNotes && 'Next', 'Flags']
  const numeric = new Set(['Ahead', 'Behind'])
  return `<thead><tr>${columns.filter(Boolean).map((c) => `<th${numeric.has(c) ? ' class="num"' : ''}>${c}</th>`).join('')}</tr></thead>`
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

function branchSections(data, opts, tag) {
  return ORDER.map((state) => {
    const items = data.branches.filter((b) => b.status === state).sort((a, b) => a.date.localeCompare(b.date))
    if (!items.length) return ''
    return `<${tag} class="${state}">${LABEL[state]} <span class="count">${items.length}</span></${tag}>
<table class="branches">${header(opts)}<tbody>${items.map((b) => row(b, opts)).join('')}</tbody></table>`
  }).join('\n')
}

function riskParts(risk) {
  const parts = []
  if (!risk.hasRemote) parts.push('no remote')
  if (risk.uncommitted) parts.push(plural(risk.uncommitted, 'uncommitted file'))
  if (risk.unpushed) parts.push(`${plural(risk.unpushed, 'unpushed commit')} on ${risk.unpushedBranches.map((b) => b.name).join(', ')}`)
  if (risk.stashes) parts.push(`${risk.stashes} stash${risk.stashes === 1 ? '' : 'es'}`)
  return parts
}

function riskBanner(risk) {
  if (!risk) return ''
  const parts = riskParts(risk)
  return parts.length ? `<div class="risk"><b>Only on this machine:</b> ${esc(parts.join(' · '))}</div>` : ''
}

function extras(data, tag, compact) {
  const worktrees = data.worktrees
    .map((w) => {
      const where = w.path.startsWith(data.repo) ? `.${w.path.slice(data.repo.length)}` : w.path
      const state = w.exists ? plural(w.changes, 'uncommitted change') : 'folder missing (git keep clean --yes prunes it)'
      return `<li><code>${esc(w.branch)}</code> at <code>${esc(where)}</code>: ${state}</li>`
    })
    .join('')
  const stashes = data.stashes.map((s) => `<li><code>${esc(s.ref)}</code> ${day(s.date)} · ${esc(s.message)}</li>`).join('')
  const block = (title, items, count) =>
    compact && !count ? '' : `<${tag} class="other">${title} <span class="count">${count}</span></${tag}>\n<ul>${items || '<li>none</li>'}</ul>`
  return [block('Worktrees', worktrees, data.worktrees.length), block('Stashes', stashes, data.stashes.length)].join('\n')
}

function card(n, label, className = 'other') {
  return `<div class="card ${className}"><b>${n}</b>${label}</div>`
}

function page({ title, heading, meta, body }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  :root { color-scheme: light dark; --bg:#fff; --fg:#1d1d1f; --muted:#6e6e73; --line:#e5e5ea; --card:#f5f5f7; --link:#0066cc; --risk:#fff4e5; }
  @media (prefers-color-scheme: dark) { :root { --bg:#1c1c1e; --fg:#f2f2f7; --muted:#98989d; --line:#38383a; --card:#2c2c2e; --link:#4da3ff; --risk:#3a2a12; } }
  body { font: 14px/1.45 -apple-system, system-ui, "Segoe UI", sans-serif; background: var(--bg); color: var(--fg); margin: 24px 32px; }
  h1 { font-size: 22px; margin: 0 0 4px; } .meta { color: var(--muted); margin-bottom: 18px; }
  .cards { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 8px; }
  .card { background: var(--card); border-radius: 10px; padding: 10px 14px; border-left: 4px solid; min-width: 110px; flex: 1 1 0; }
  .card b { display: block; font-size: 22px; }
  h2, h3 { margin: 28px 0 8px; padding-left: 10px; border-left: 4px solid; } h2 { font-size: 16px; } h3 { font-size: 14px; margin-top: 18px; }
  h2.repo { border-left: none; padding: 18px 0 0; margin-top: 36px; border-top: 1px solid var(--line); font-size: 18px; }
  h2.repo .sub { font-weight: normal; }
  .count { color: var(--muted); font-weight: normal; }
  .local, .risky { border-color: #d70015; } .ready, .ok { border-color: #248a3d; } .draft { border-color: #0071e3; }
  .pushed { border-color: #c93400; } .remote { border-color: #8944ab; } .merged, .other { border-color: #8e8e93; }
  .risk { background: var(--risk); border-radius: 8px; padding: 8px 12px; margin: 10px 0; }
  table { border-collapse: collapse; width: 100%; table-layout: fixed; } td { overflow-wrap: anywhere; }
  table.branches th:first-child { width: 26%; } table.branches th.num { width: 64px; } table.branches th:nth-child(2) { width: 64px; }
  table.overview th:first-child { width: 15%; } table.overview th:nth-child(2) { width: 13%; } table.overview th:last-child { width: 16%; }
  td code { overflow-wrap: normal; word-break: normal; }
  th, td { text-align: left; vertical-align: top; padding: 7px 8px; border-bottom: 1px solid var(--line); }
  th { font-size: 12px; color: var(--muted); font-weight: 600; } .num { text-align: right; }
  .warn { color: #c93400; font-weight: 600; } .bad { color: #d70015; font-weight: 600; } .sub { color: var(--muted); font-size: 12px; } code { font-size: 12.5px; }
  .flag { display: inline-block; background: #ff9f0a33; border-radius: 6px; padding: 1px 6px; margin: 1px 0; font-size: 12px; white-space: nowrap; }
  a { color: var(--link); } ul { padding-left: 18px; }
</style></head><body>
<h1>${heading}</h1>
<div class="meta">${meta}</div>
${body}
</body></html>
`
}

const metaLine = (data, opts) => {
  const notes = opts.hasNotes ? ` · notes from <code>${esc(opts.notesName)}</code>` : ''
  return `Generated ${esc(new Date(data.generatedAt ?? Date.now()).toLocaleString())}${notes} · stale = over ${data.staleBehind} commits behind or ${data.staleDays} days old`
}

export function renderHtml(data, opts = {}) {
  const cards = ORDER.map((state) => {
    const n = data.branches.filter((b) => b.status === state).length
    return n ? card(n, LABEL[state], state) : ''
  }).join('')
  return page({
    title: `${data.repoName}: work not on ${data.base}`,
    heading: `${esc(data.repoName)}: work not on <code>${esc(data.base)}</code>`,
    meta: metaLine(data, opts),
    body: `${riskBanner(data.risk)}
<div class="cards">${cards || card(0, 'Nothing outside the base branch')}</div>
${branchSections(data, opts, 'h2')}
${extras(data, 'h2', false)}`,
  })
}

const anchor = (name) => `repo-${name.replace(/[^a-zA-Z0-9_-]+/g, '-')}`

export function renderWorkspaceHtml(results, { dir, ...opts } = {}) {
  const look = results.filter((r) => r.summary.needsLook)
  const clear = results.filter((r) => !r.summary.needsLook)
  const total = (key) => results.reduce((sum, r) => sum + Number(r.summary[key]), 0)
  const atRisk = results.filter((r) => r.summary.atRisk).length

  const cards = [
    card(results.length, 'Repos scanned'),
    card(atRisk, 'Repos with work only here', atRisk ? 'risky' : 'ok'),
    card(total('unpushed'), 'Unpushed commits', total('unpushed') ? 'risky' : 'ok'),
    card(total('uncommitted'), 'Uncommitted files', total('uncommitted') ? 'pushed' : 'ok'),
    card(total('stashes'), 'Stashes'),
    card(total('openPrs'), 'Open PRs', 'ready'),
    card(total('toDelete'), 'Branches to delete', 'merged'),
  ].join('')

  const num = (n, cls = 'warn') => `<td class="num ${n ? cls : ''}">${n || '—'}</td>`
  const overview = look.length
    ? `<table class="overview"><thead><tr><th>Repo</th><th>Base</th><th class="num">Uncommitted</th><th class="num">Unpushed</th><th class="num">Stashes</th><th class="num">Open PRs</th>
<th class="num">Not on base</th><th class="num">Stale</th><th class="num">To delete</th><th>Notes</th></tr></thead><tbody>${look
        .map((r) => {
          const s = r.summary
          const note = [s.noRemote && '<span class="flag">no remote</span>', r.error && `<span class="sub">${esc(r.error)}</span>`].filter(Boolean).join(' ')
          return `<tr><td><a href="#${anchor(r.repoName)}"><code>${esc(r.repoName)}</code></a></td><td><code>${esc(r.base ?? '—')}</code></td>
${num(s.uncommitted)}${num(s.unpushed, 'bad')}${num(s.stashes)}${num(s.openPrs, '')}${num(s.notOnBase, '')}${num(s.stale)}${num(s.toDelete, '')}<td>${note}</td></tr>`
        })
        .join('')}</tbody></table>`
    : '<p>Everything is committed, pushed and merged.</p>'

  const sections = look
    .map((r) => {
      const base = r.base ? ` <span class="sub">vs <code>${esc(r.base)}</code></span>` : ''
      const error = r.error ? `<p class="sub">Branches not checked: ${esc(r.error)}</p>` : ''
      return `<h2 class="repo" id="${anchor(r.repoName)}">${esc(r.repoName)}${base}</h2>
${riskBanner(r.risk)}${error}
${branchSections(r, opts, 'h3')}
${extras(r, 'h3', true)}`
    })
    .join('\n')

  const clearList = clear.length
    ? `<h2 class="ok">All clear <span class="count">${clear.length}</span></h2><p class="sub">${clear.map((r) => `<code>${esc(r.repoName)}</code>`).join(' · ')}</p>`
    : ''

  const first = results[0] ?? { staleBehind: 20, staleDays: 30 }
  return page({
    title: `git-keep: ${dir}`,
    heading: `Unfinished work in <code>${esc(dir)}</code>`,
    meta: metaLine({ ...first, staleBehind: opts.staleBehind ?? 20, staleDays: opts.staleDays ?? 30 }, opts),
    body: `<div class="cards">${cards}</div>
<h2 class="other">Repos that need a look <span class="count">${look.length}</span></h2>
${overview}
${sections}
${clearList}`,
  })
}
