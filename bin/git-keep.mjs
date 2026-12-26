#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { applyClean, planClean } from '../src/clean.mjs'
import { collect } from '../src/collect.mjs'
import { ago, repoRoot } from '../src/git.mjs'
import { parseNotes } from '../src/notes.mjs'
import { recent } from '../src/recent.mjs'
import { renderHtml, renderWorkspaceHtml } from '../src/render.mjs'
import { scan } from '../src/scan.mjs'
import { standup, standupMarkdown } from '../src/standup.mjs'
import { sync } from '../src/sync.mjs'
import { collectAll } from '../src/workspace.mjs'

const HELP = `git-keep: see all your unfinished git work in one place, and never lose any of it.

Commands
  git keep [path]        Open one page with your unfinished work: in one repo, or in every repo under a folder
                         (branches not on base, PRs, stashes, worktrees, uncommitted and unpushed work)
  git keep clean         List branches whose work is merged (squash merges too); --yes deletes them
  git keep sync          Fast-forward every local branch from its remote; list diverged ones
  git keep scan [dir]    Quick offline terminal check for uncommitted, unpushed or stashed work under dir
  git keep standup       Extra: what you committed since the last workday, grouped by branch
  git keep recent        Extra: branches you checked out most recently

  Use git keep -h (or git-keep --help): git itself answers git keep --help.

Common options
  --repo <path>            Git repository (default: current folder)
  --base <ref>             Base branch (default: <remote>/HEAD, then main, master, trunk, develop)
  --remote <name>          Remote name (default: origin)
  --json                   Print data as JSON (every command)
  --no-fetch               Skip git fetch --prune (report, clean, sync)
  --no-gh                  Skip GitHub CLI pull request lookup (report, clean)
  --config <file>          JSON config (default: .git-keep.json in the repo, if present)

report
  --depth <n>              Folder levels to search when path is not a repo (default: 3)
  --notes <file.md>        Markdown file with a note per branch (see README)
  --ticket-url <url>       Link ticket keys, e.g. https://acme.atlassian.net/browse/{key}
  --ticket-pattern <re>    Ticket key regex (default: [A-Z][A-Z0-9]+-\\d+)
  --stale-behind <n>       Flag branches more than n commits behind base (default: 20)
  --stale-days <n>         Flag branches with no commit for more than n days (default: 30)
  --all-authors            Include remote-only branches by anyone, not only you
  --out <file>             Where to write the HTML (default: temp folder)
  --no-open                Write the file without opening it

clean
  -y, --yes                Delete the listed branches and prune missing worktrees

sync
  --dry-run                Show what would change without updating anything

standup
  --since <date>           Start date, e.g. 2026-01-05 or "3 days ago" (default: start of last workday)
  --author <text>          Author to match (default: git config user.email)

recent
  --limit <n>              How many branches (default: 10)

scan
  --depth <n>              Folder levels to search (default: 3)
  --all                    Also list repos with nothing at risk
`

const COMMANDS = ['report', 'clean', 'sync', 'standup', 'recent', 'scan']

const { values: cli, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    repo: { type: 'string' },
    base: { type: 'string' },
    remote: { type: 'string' },
    notes: { type: 'string' },
    'ticket-url': { type: 'string' },
    'ticket-pattern': { type: 'string' },
    'stale-behind': { type: 'string' },
    'stale-days': { type: 'string' },
    'all-authors': { type: 'boolean' },
    out: { type: 'string' },
    config: { type: 'string' },
    json: { type: 'boolean' },
    'no-fetch': { type: 'boolean' },
    'no-gh': { type: 'boolean' },
    'no-open': { type: 'boolean' },
    yes: { type: 'boolean', short: 'y' },
    'dry-run': { type: 'boolean' },
    since: { type: 'string' },
    author: { type: 'string' },
    limit: { type: 'string' },
    depth: { type: 'string' },
    all: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
    version: { type: 'boolean', short: 'v' },
  },
})

const useColor = process.stdout.isTTY && !process.env.NO_COLOR && !cli.json
const paint = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s))
const c = { bold: paint(1), dim: paint(2), red: paint(31), green: paint(32), yellow: paint(33), cyan: paint(36) }

const fail = (message) => {
  console.error(message)
  process.exit(1)
}

if (cli.help) {
  console.log(HELP)
  process.exit(0)
}
if (cli.version) {
  console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version)
  process.exit(0)
}

const first = positionals[0]
const command = COMMANDS.includes(first) ? first : 'report'
const target = COMMANDS.includes(first) ? positionals[1] : first
if (first && !COMMANDS.includes(first) && !existsSync(first.replace(/^~(?=\/)/, homedir()))) {
  fail(`"${first}" is not a command or a folder. Run git keep -h.`)
}

const expand = (path, from) => (path?.startsWith('~/') ? join(homedir(), path.slice(2)) : path && resolve(from, path))
const number = (value) => (value === undefined ? undefined : Number(value))
const defined = (object) => Object.fromEntries(Object.entries(object).filter(([, v]) => v !== undefined))
const json = (data) => console.log(JSON.stringify(data, null, 2))

function options() {
  const start = expand(cli.repo ?? (command === 'report' ? target : undefined), process.cwd()) ?? process.cwd()
  let repo
  let dir
  try {
    repo = repoRoot(start)
  } catch {
    if (command === 'report' && !cli.repo && existsSync(start) && statSync(start).isDirectory()) dir = start
    else fail(`Not a git repository: ${start}`)
  }
  const configPath = expand(cli.config, process.cwd()) ?? join(repo ?? dir, '.git-keep.json')
  if (cli.config && !existsSync(configPath)) fail(`Config file not found: ${configPath}`)
  const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {}
  const configDir = dirname(configPath)
  return {
    fetch: true,
    gh: true,
    open: true,
    ...config,
    notes: expand(config.notes, configDir),
    out: expand(config.out, configDir),
    ...defined({
      base: cli.base,
      remote: cli.remote,
      notes: expand(cli.notes, process.cwd()),
      ticketUrl: cli['ticket-url'],
      ticketPattern: cli['ticket-pattern'],
      staleBehind: number(cli['stale-behind']),
      staleDays: number(cli['stale-days']),
      allAuthors: cli['all-authors'],
      out: expand(cli.out, process.cwd()),
      fetch: cli['no-fetch'] ? false : undefined,
      gh: cli['no-gh'] ? false : undefined,
      open: cli['no-open'] ? false : undefined,
      depth: number(cli.depth),
    }),
    repo,
    dir,
  }
}

function openFile(file) {
  const [cmd, args] =
    process.platform === 'darwin' ? ['open', [file]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', file]]
    : ['xdg-open', [file]]
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
}

function attachNotes(opts, branches) {
  const notes = opts.notes ? parseNotes(readFileSync(opts.notes, 'utf8'), branches.map((b) => b.name)) : new Map()
  for (const branch of branches) branch.note = notes.get(branch.name) ?? { what: '', next: '' }
}

const renderOpts = (opts) => ({ ...opts, hasNotes: Boolean(opts.notes), notesName: opts.notes && basename(opts.notes) })

function workspaceReport(opts) {
  const progress = !cli.json && process.stderr.isTTY
  const results = collectAll({
    ...opts,
    onProgress: (i, n, name) => progress && process.stderr.write(`\r\x1b[2K${opts.fetch ? 'Fetching' : 'Reading'} ${i}/${n} ${name}`),
  })
  if (progress) process.stderr.write('\r\x1b[2K')
  if (!results.length) fail(`No git repositories found in ${opts.dir} (searched ${opts.depth ?? 3} levels; try --depth).`)
  for (const r of results) attachNotes(opts, r.branches)
  if (cli.json) return json(results)

  const out = opts.out ?? join(tmpdir(), `git-keep-${basename(opts.dir)}.html`)
  writeFileSync(out, renderWorkspaceHtml(results, { ...renderOpts(opts), dir: opts.dir }))
  const look = results.filter((r) => r.summary.needsLook).length
  const risky = results.filter((r) => r.summary.atRisk).length
  console.log(`${results.length} repos, ${look} need a look, ${risky} with work only on this machine → ${out}`)
  if (opts.open) openFile(out)
}

function report(opts) {
  if (opts.notes && !existsSync(opts.notes)) fail(`Notes file not found: ${opts.notes}`)
  if (opts.dir) return workspaceReport(opts)
  if (opts.fetch && !cli.json) process.stderr.write('Fetching… ')
  const data = collect(opts)
  if (opts.fetch && !cli.json) process.stderr.write('done\n')
  attachNotes(opts, data.branches)
  if (cli.json) return json(data)

  const out = opts.out ?? join(tmpdir(), `git-keep-${data.repoName}.html`)
  writeFileSync(out, renderHtml(data, renderOpts(opts)))
  console.log(`${data.branches.length} branches, ${data.stashes.length} stashes, ${data.worktrees.length} worktrees → ${out}`)
  if (opts.open) openFile(out)
}

function clean(opts) {
  const plan = planClean(opts)
  if (cli.json && !cli.yes) return json(plan)
  const deleted = cli.yes ? applyClean(plan, opts) : []
  if (cli.json) return json({ ...plan, deleted })

  if (!plan.remove.length && !plan.review.length && !plan.prunable.length) {
    return console.log(c.green('Nothing to clean.'))
  }
  if (plan.remove.length) {
    console.log(c.bold(cli.yes ? `Deleted ${deleted.length} branches:` : `${plan.remove.length} branches can be deleted:`))
    for (const b of plan.remove) console.log(`  ${cli.yes ? c.red('✕') : c.yellow('•')} ${b.name} ${c.dim(`(${b.reason}, ${b.tip.slice(0, 7)})`)}`)
  }
  if (plan.prunable.length) {
    console.log(c.bold(`\n${cli.yes ? 'Pruned' : 'Can prune'} ${plan.prunable.length} worktrees whose folder is gone:`))
    for (const path of plan.prunable) console.log(`  ${path}`)
  }
  if (plan.review.length) {
    console.log(c.bold('\nCheck these yourself (not deleted):'))
    for (const b of plan.review) console.log(`  ${c.cyan('?')} ${b.name} ${c.dim(`(${b.why})`)}`)
  }
  if (cli.yes && deleted.length) {
    console.log(c.dim(`\nUndo one with: git branch <name> <sha>, e.g. git branch ${deleted[0].name} ${deleted[0].tip.slice(0, 7)}`))
  } else if (!cli.yes && (plan.remove.length || plan.prunable.length)) {
    console.log(c.dim('\nRun git keep clean --yes to delete them.'))
  }
}

function syncCommand(opts) {
  const results = sync({ ...opts, dryRun: cli['dry-run'] })
  if (cli.json) return json(results)
  const icon = {
    updated: c.green('↓'), 'would-update': c.green('↓'), 'up-to-date': c.dim('✓'), unpushed: c.yellow('↑'),
    diverged: c.red('⇅'), blocked: c.red('!'), gone: c.dim('✕'), 'no-upstream': c.dim('·'),
  }
  const order = ['updated', 'would-update', 'diverged', 'blocked', 'unpushed', 'gone', 'no-upstream', 'up-to-date']
  for (const r of results.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state))) {
    const detail = r.state === 'up-to-date' || r.state === 'no-upstream' ? c.dim(r.detail) : r.detail
    console.log(`${icon[r.state]} ${r.name} ${c.dim('—')} ${detail}`)
  }
}

function standupCommand(opts) {
  const data = standup({ repo: opts.repo, since: cli.since, author: cli.author })
  if (cli.json) return json(data)
  console.log(c.dim(`Commits by ${data.author} since ${data.since.slice(0, 10)}:\n`))
  console.log(standupMarkdown(data))
}

function recentCommand(opts) {
  const data = recent({ repo: opts.repo, limit: number(cli.limit) ?? 10 })
  if (cli.json) return json(data)
  if (!data.length) return console.log('No other branches in your checkout history.')
  const width = Math.max(...data.map((b) => b.name.length))
  data.forEach((b, i) => {
    console.log(`${c.dim(String(i + 1).padStart(2))}  ${c.bold(b.name.padEnd(width))}  ${c.dim((b.date ? ago(b.date) : '').padEnd(8))} ${b.subject}`)
  })
  console.log(c.dim(`\nSwitch with: git switch ${data[0].name}`))
}

function scanCommand() {
  const dir = expand(target ?? '.', process.cwd())
  if (!existsSync(dir)) fail(`Folder not found: ${dir}`)
  const repos = scan({ dir, depth: number(cli.depth) ?? 3 })
  if (cli.json) return json(repos)
  const atRisk = repos.filter((r) => r.atRisk)
  const shown = cli.all ? repos : atRisk
  for (const r of shown) {
    const name = relative(dir, r.path) || basename(r.path)
    const parts = []
    if (!r.hasRemote) parts.push(c.red('no remote'))
    if (r.uncommitted) parts.push(c.yellow(`${r.uncommitted} uncommitted`))
    if (r.unpushed) parts.push(c.red(`${r.unpushed} unpushed commit${r.unpushed === 1 ? '' : 's'}`) + c.dim(` on ${r.unpushedBranches.map((b) => b.name).join(', ')}`))
    if (r.stashes) parts.push(c.yellow(`${r.stashes} stash${r.stashes === 1 ? '' : 'es'}`))
    console.log(`${r.atRisk ? c.red('●') : c.green('●')} ${c.bold(name)}  ${parts.join(c.dim(' · ')) || c.dim('all pushed')}`)
  }
  console.log(c.dim(`\n${repos.length} repos scanned, ${atRisk.length} with work that exists only on this machine.`))
}

try {
  if (command === 'scan') scanCommand()
  else {
    const opts = options()
    ;({ report, clean, sync: syncCommand, standup: standupCommand, recent: recentCommand })[command](opts)
  }
} catch (error) {
  fail(error.stderr?.toString().trim() || error.message)
}
