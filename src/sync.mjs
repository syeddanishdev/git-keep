import { SEP, currentBranch, fetchRemote, lines, runner, worktrees } from './git.mjs'

export function sync({ repo, remote = 'origin', fetch = true, dryRun = false }) {
  const run = runner(repo)
  const git = (...args) => run('git', args)
  if (fetch) fetchRemote(run, remote)

  const current = currentBranch(run)
  const checkedOut = new Map(worktrees(run).filter((w) => w.branch).map((w) => [w.branch, w.path]))
  const results = []

  const rows = lines(git('for-each-ref', 'refs/heads', `--format=%(refname:short)${SEP}%(upstream:short)${SEP}%(upstream:track)${SEP}%(objectname)`))
  for (const row of rows) {
    const [name, upstream, track, tip] = row.split(SEP)
    if (!upstream) {
      results.push({ name, state: 'no-upstream', detail: 'not pushed' })
      continue
    }
    if (track === '[gone]') {
      results.push({ name, state: 'gone', detail: 'remote branch deleted (see loose-ends clean)' })
      continue
    }
    const [ahead, behind] = git('rev-list', '--left-right', '--count', `${name}...${upstream}`).split(/\s+/).map(Number)
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

    if (!ahead && !behind) {
      results.push({ name, state: 'up-to-date', detail: 'up to date' })
    } else if (ahead && behind) {
      results.push({ name, state: 'diverged', detail: `diverged: ${plural(ahead, 'local commit')}, ${plural(behind, 'remote commit')}; rebase or merge` })
    } else if (ahead) {
      results.push({ name, state: 'unpushed', detail: `${plural(ahead, 'commit')} to push` })
    } else if (dryRun) {
      results.push({ name, state: 'would-update', detail: `would fast-forward ${plural(behind, 'commit')}` })
    } else if (name === current) {
      try {
        git('merge', '--ff-only', '--quiet', upstream)
        results.push({ name, state: 'updated', detail: `fast-forwarded ${plural(behind, 'commit')}` })
      } catch {
        results.push({ name, state: 'blocked', detail: 'could not fast-forward: local changes are in the way' })
      }
    } else if (checkedOut.has(name)) {
      results.push({ name, state: 'blocked', detail: `${plural(behind, 'commit')} behind, checked out at ${checkedOut.get(name)}` })
    } else {
      const target = git('rev-parse', upstream)
      git('update-ref', '-m', `loose-ends sync: fast-forward to ${upstream}`, `refs/heads/${name}`, target, tip)
      results.push({ name, state: 'updated', detail: `fast-forwarded ${plural(behind, 'commit')}` })
    }
  }
  return results
}
