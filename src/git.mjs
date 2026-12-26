import { execFileSync } from 'node:child_process'

export const SEP = '\x1f'
export const lines = (text) => (text ? text.split('\n').filter(Boolean) : [])
export const daysAgo = (date, now = Date.now()) => Math.floor((now - new Date(date).getTime()) / 86_400_000)

export function ago(date, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - new Date(date).getTime()) / 60_000))
  if (minutes < 60) return `${minutes}m ago`
  if (minutes < 60 * 48) return `${Math.round(minutes / 60)}h ago`
  return `${Math.round(minutes / 1440)}d ago`
}

export function runner(cwd) {
  return (cmd, args, { allowFail = false, dir = cwd } = {}) => {
    try {
      return execFileSync(cmd, args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    } catch (error) {
      if (allowFail) return ''
      throw error
    }
  }
}

export function succeeds(run, args) {
  try {
    run('git', args)
    return true
  } catch {
    return false
  }
}

export function repoRoot(path) {
  return runner(path)('git', ['rev-parse', '--show-toplevel'])
}

export function detectBase(run, remote) {
  const head = run('git', ['symbolic-ref', '--quiet', '--short', `refs/remotes/${remote}/HEAD`], { allowFail: true })
  if (head) return head
  for (const name of ['main', 'master', 'trunk', 'develop']) {
    if (run('git', ['rev-parse', '--verify', '--quiet', `refs/remotes/${remote}/${name}`], { allowFail: true })) {
      return `${remote}/${name}`
    }
  }
  throw new Error(`Could not find the base branch on "${remote}". Pass --base, e.g. --base ${remote}/main`)
}

export function pullRequests(run, { quiet = false } = {}) {
  try {
    return JSON.parse(
      run('gh', ['pr', 'list', '--author', '@me', '--state', 'all', '--limit', '300',
        '--json', 'number,headRefName,headRefOid,state,isDraft,title,url']),
    )
  } catch {
    if (!quiet) console.warn('gh pr list failed, so pull requests are not checked. Check `gh auth status`, or pass --no-gh.')
    return []
  }
}

export function latestPr(prs, branch, state) {
  return (
    prs
      .filter((p) => p.headRefName === branch && (!state || p.state === state))
      .sort((a, b) => (a.state === 'OPEN') - (b.state === 'OPEN') || a.number - b.number)
      .at(-1) ?? null
  )
}

export function worktrees(run) {
  return run('git', ['worktree', 'list', '--porcelain'])
    .split('\n\n')
    .map((block, index) => ({
      path: block.match(/^worktree (.+)$/m)?.[1],
      branch: block.match(/^branch refs\/heads\/(.+)$/m)?.[1] ?? null,
      prunable: /^prunable/m.test(block),
      main: index === 0,
    }))
    .filter((w) => w.path)
}

export const currentBranch = (run) => run('git', ['branch', '--show-current'], { allowFail: true })

export function fetchRemote(run, remote) {
  run('git', ['fetch', '--prune', '--quiet', remote], { allowFail: true })
}
