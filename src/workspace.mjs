import { basename, relative, sep } from 'node:path'
import { collect } from './collect.mjs'
import { findRepos, inspectRepo } from './scan.mjs'

export function summarize(data) {
  const count = (state) => data.branches.filter((b) => b.status === state).length
  const summary = {
    uncommitted: data.risk.uncommitted,
    unpushed: data.risk.unpushed,
    stashes: data.risk.stashes,
    noRemote: !data.risk.hasRemote,
    openPrs: count('ready') + count('draft'),
    toDelete: count('merged'),
    notOnBase: data.branches.length,
    stale: data.branches.filter((b) => b.flags.some((f) => /behind$|old$/.test(f))).length,
  }
  summary.atRisk = data.risk.atRisk
  summary.needsLook = summary.atRisk || summary.notOnBase > 0 || Boolean(data.error)
  return summary
}

export function collectAll({ dir, depth = 3, onProgress, ...opts }) {
  const repos = findRepos(dir, depth)
  return repos.map((repo, index) => {
    const repoName = (relative(dir, repo) || basename(repo)).split(sep).join('/')
    onProgress?.(index + 1, repos.length, repoName)
    let data
    try {
      data = collect({ ...opts, repo, quiet: true })
    } catch (error) {
      const risk = inspectRepo(repo)
      const reason = risk.hasRemote ? String(error.stderr || error.message).trim().split('\n')[0] : null
      data = { repo, base: null, branches: [], stashes: [], worktrees: [], risk, error: reason }
    }
    data.repoName = repoName
    data.summary = summarize(data)
    return data
  })
}
