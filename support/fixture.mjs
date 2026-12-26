import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const git = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

export function commit(cwd, file, message) {
  writeFileSync(join(cwd, file), message)
  git(cwd, 'add', file)
  git(cwd, 'commit', '-q', '-m', message)
  return git(cwd, 'rev-parse', 'HEAD')
}

export function identity(cwd, name) {
  git(cwd, 'config', 'user.name', name)
  git(cwd, 'config', 'user.email', `${name.toLowerCase().replace(/\s+/g, '.')}@example.com`)
}

export function clone(root, remote, name, user = 'Me') {
  const dir = join(root, name)
  git(root, 'clone', '-q', remote, dir)
  identity(dir, user)
  return dir
}

export function setup() {
  const root = mkdtempSync(join(tmpdir(), 'loose-ends-test-'))
  const remote = join(root, 'remote.git')
  git(root, 'init', '-q', '--bare', '-b', 'main', remote)
  const seed = clone(root, remote, 'seed')
  git(seed, 'checkout', '-q', '-b', 'main')
  commit(seed, 'a.txt', 'initial')
  git(seed, 'push', '-q', '-u', 'origin', 'main')
  const repo = clone(root, remote, 'repo')
  return { root, remote, seed, repo }
}
