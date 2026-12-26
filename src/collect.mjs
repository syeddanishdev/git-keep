import { existsSync } from 'node:fs'
import { basename } from 'node:path'
import { SEP, daysAgo, detectBase, fetchRemote, latestPr, lines, pullRequests, runner, worktrees } from './git.mjs'
import { inspectRepo } from './scan.mjs'

function status(branch, pr) {
  if (pr?.state === 'MERGED') return 'merged'
  if (pr?.state === 'OPEN') return pr.isDraft ? 'draft' : 'ready'
  if (!branch.pushed) return 'local'
  return branch.local ? 'pushed' : 'remote'
}

export function collect({ repo, base, remote = 'origin', allAuthors = false, fetch = true, gh = true, quiet = false, staleBehind = 20, staleDays = 30 }) {
  const run = runner(repo)
  const git = (...args) => run('git', args)

  if (fetch) fetchRemote(run, remote)
  base ??= detectBase(run, remote)
  const me = run('git', ['config', 'user.name'], { allowFail: true })

  const local = lines(
    git('for-each-ref', 'refs/heads', '--no-merged', base,
      `--format=%(refname:short)${SEP}%(committerdate:iso-strict)${SEP}%(upstream:short)${SEP}%(upstream:track)${SEP}%(subject)`),
  ).map((row) => {
    const [name, date, upstream, track, subject] = row.split(SEP)
    return { name, ref: name, date, upstream, subject, local: true, pushed: Boolean(upstream) && track !== '[gone]' }
  })
  const localNames = new Set(local.map((b) => b.name))
  const remoteOnly = lines(
    git('for-each-ref', `refs/remotes/${remote}`, '--no-merged', base,
      `--format=%(refname:short)${SEP}%(committerdate:iso-strict)${SEP}%(authorname)${SEP}%(subject)${SEP}%(symref)`),
  )
    .map((row) => row.split(SEP))
    .filter(([, , author, , symref]) => !symref && (allAuthors || author === me))
    .map(([ref, date, , subject]) => ({
      name: ref.slice(remote.length + 1), ref, date, upstream: ref, subject, local: false, pushed: true,
    }))
    .filter((b) => !localNames.has(b.name))

  const onGithub = /github/i.test(run('git', ['remote', 'get-url', remote], { allowFail: true }))
  const prs = gh && onGithub ? pullRequests(run, { quiet }) : []

  const branches = [...local, ...remoteOnly].map((b) => {
    const [behind, ahead] = git('rev-list', '--left-right', '--count', `${base}...${b.ref}`).split(/\s+/).map(Number)
    const pr = latestPr(prs, b.name)
    const state = status(b, pr)
    const age = daysAgo(b.date)
    const flags = []
    if (state === 'merged') flags.push('delete branch?')
    if (state === 'local') flags.push('not pushed')
    if (behind > staleBehind) flags.push(`${behind} behind`)
    if (age > staleDays && state !== 'merged') flags.push(`${age}d old`)
    return { ...b, ahead, behind, age, pr, status: state, flags }
  })

  const stashes = lines(git('stash', 'list', `--format=%gd${SEP}%cI${SEP}%gs`)).map((row) => {
    const [ref, date, message] = row.split(SEP)
    return { ref, date, message }
  })

  const trees = worktrees(run)
    .filter((w) => !w.main)
    .map((w) => {
      const exists = existsSync(w.path)
      const changes = exists ? lines(run('git', ['status', '--short'], { dir: w.path, allowFail: true })).length : 0
      return { path: w.path, branch: w.branch ?? '(detached)', exists, changes }
    })

  return {
    repo,
    repoName: basename(repo),
    base,
    me,
    generatedAt: new Date().toISOString(),
    staleBehind,
    staleDays,
    branches,
    stashes,
    worktrees: trees,
    risk: inspectRepo(repo),
  }
}
