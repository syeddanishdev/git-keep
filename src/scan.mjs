import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { SEP, lines, runner } from './git.mjs'

const SKIP = new Set(['node_modules', 'vendor', 'dist', 'build', 'target', 'Library', 'Applications'])

export function findRepos(dir, depth = 3) {
  if (existsSync(join(dir, '.git'))) return [dir]
  if (depth === 0) return []
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((e) => findRepos(join(dir, e.name), depth - 1))
}

export function inspectRepo(path) {
  const run = runner(path)
  const git = (...args) => run('git', args, { allowFail: true })
  const hasRemote = Boolean(git('remote'))
  const uncommitted = lines(git('status', '--porcelain')).length
  const stashes = lines(git('stash', 'list')).length
  const unpushedBranches = lines(git('for-each-ref', 'refs/heads', `--format=%(refname:short)`))
    .map((name) => ({ name, commits: Number(git('rev-list', '--count', name, '--not', '--remotes') || 0) }))
    .filter((b) => b.commits > 0)
  const unpushed = Number(git('rev-list', '--count', '--branches', '--not', '--remotes') || 0)
  const atRisk = uncommitted > 0 || stashes > 0 || unpushed > 0 || !hasRemote
  return { path, hasRemote, uncommitted, stashes, unpushed, unpushedBranches, atRisk }
}

export function scan({ dir, depth = 3 }) {
  return findRepos(dir, depth).map(inspectRepo)
}
