import { SEP, detectBase, fetchRemote, latestPr, lines, pullRequests, runner, succeeds, worktrees } from './git.mjs'

const PROTECTED = new Set(['main', 'master', 'trunk', 'develop', 'dev', 'release', 'staging', 'production'])

export function planClean({ repo, base, remote = 'origin', fetch = true, gh = true, prs }) {
  const run = runner(repo)
  const git = (...args) => run('git', args)
  if (fetch) fetchRemote(run, remote)
  base ??= detectBase(run, remote)

  const checkedOut = new Map(worktrees(run).filter((w) => w.branch).map((w) => [w.branch, w.path]))
  const merged = new Set(lines(git('for-each-ref', 'refs/heads', '--merged', base, '--format=%(refname:short)')))
  prs ??= gh ? pullRequests(run) : []
  const remove = []
  const review = []

  const branches = lines(git('for-each-ref', 'refs/heads', `--format=%(refname:short)${SEP}%(objectname)${SEP}%(upstream:track)`))
  for (const row of branches) {
    const [name, tip, track] = row.split(SEP)
    if (PROTECTED.has(name) || `${remote}/${name}` === base) continue

    let reason = null
    if (merged.has(name)) {
      reason = `merged into ${base}`
    } else {
      const pr = latestPr(prs, name, 'MERGED')
      const open = latestPr(prs, name, 'OPEN')
      if (pr && !open) {
        const covered = tip === pr.headRefOid || succeeds(run, ['merge-base', '--is-ancestor', tip, pr.headRefOid])
        if (covered) reason = `PR #${pr.number} merged`
        else review.push({ name, tip, why: `PR #${pr.number} merged, but the branch has commits made after it` })
      } else if (track === '[gone]' && !open) {
        review.push({ name, tip, why: 'its remote branch was deleted and no merged PR was found' })
      }
    }
    if (!reason) continue
    if (checkedOut.has(name)) review.push({ name, tip, why: `${reason}, but it is checked out at ${checkedOut.get(name)}` })
    else remove.push({ name, tip, reason })
  }

  const prunable = worktrees(run).filter((w) => w.prunable).map((w) => w.path)
  return { base, remove, review, prunable }
}

export function applyClean(plan, { repo }) {
  const run = runner(repo)
  const deleted = []
  for (const branch of plan.remove) {
    run('git', ['branch', '-D', branch.name])
    deleted.push(branch)
  }
  if (plan.prunable.length) run('git', ['worktree', 'prune'])
  return deleted
}
