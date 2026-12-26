import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { collect } from '../src/collect.mjs'

const root = mkdtempSync(join(tmpdir(), 'loose-ends-test-'))
const remote = join(root, 'remote.git')
const repo = join(root, 'repo')
const other = join(root, 'other')
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const commit = (cwd, file, message) => {
  writeFileSync(join(cwd, file), message)
  git(cwd, 'add', file)
  git(cwd, 'commit', '-q', '-m', message)
}
const identity = (cwd, name) => {
  git(cwd, 'config', 'user.name', name)
  git(cwd, 'config', 'user.email', `${name.toLowerCase()}@example.com`)
}

before(() => {
  git(root, 'init', '-q', '--bare', '-b', 'main', remote)
  git(root, 'clone', '-q', remote, repo)
  identity(repo, 'Me')
  git(repo, 'checkout', '-q', '-b', 'main')
  commit(repo, 'a.txt', 'initial')
  git(repo, 'push', '-q', '-u', 'origin', 'main')

  git(repo, 'checkout', '-q', '-b', 'feature/pushed')
  commit(repo, 'b.txt', 'pushed work')
  git(repo, 'push', '-q', '-u', 'origin', 'feature/pushed')

  git(repo, 'checkout', '-q', '-b', 'feature/local', 'main')
  commit(repo, 'c.txt', 'local work')

  git(repo, 'checkout', '-q', 'main')
  writeFileSync(join(repo, 'a.txt'), 'changed')
  git(repo, 'stash', 'push', '-q', '-m', 'half done')
  git(repo, 'worktree', 'add', '-q', join(root, 'wt'), '-b', 'feature/wt')
  writeFileSync(join(root, 'wt', 'd.txt'), 'new')

  git(root, 'clone', '-q', remote, other)
  identity(other, 'Someone Else')
  git(other, 'checkout', '-q', '-b', 'feature/theirs')
  commit(other, 'e.txt', 'their work')
  git(other, 'push', '-q', 'origin', 'feature/theirs')
  git(other, 'checkout', '-q', '-b', 'feature/mine-elsewhere', 'main')
  git(other, 'config', 'user.name', 'Me')
  commit(other, 'f.txt', 'my work from another machine')
  git(other, 'push', '-q', 'origin', 'feature/mine-elsewhere')
})

after(() => rmSync(root, { recursive: true, force: true }))

test('groups branches, stashes and worktrees', () => {
  const data = collect({ repo, gh: false })
  assert.equal(data.base, 'origin/main')
  const byName = Object.fromEntries(data.branches.map((b) => [b.name, b]))

  assert.equal(byName['feature/pushed'].status, 'pushed')
  assert.equal(byName['feature/local'].status, 'local')
  assert.deepEqual(byName['feature/local'].flags, ['not pushed'])
  assert.equal(byName['feature/local'].ahead, 1)
  assert.equal(byName['feature/mine-elsewhere'].status, 'remote')
  assert.equal(byName['feature/theirs'], undefined)

  assert.equal(data.stashes.length, 1)
  assert.match(data.stashes[0].message, /half done/)
  assert.equal(data.worktrees.length, 1)
  assert.equal(data.worktrees[0].branch, 'feature/wt')
  assert.equal(data.worktrees[0].changes, 1)
})

test('--all-authors includes other people\'s remote branches', () => {
  const data = collect({ repo, gh: false, fetch: false, allAuthors: true })
  assert.ok(data.branches.some((b) => b.name === 'feature/theirs'))
})

test('flags branches that are far behind the base', () => {
  git(repo, 'checkout', '-q', 'main')
  for (let i = 0; i < 3; i++) commit(repo, 'a.txt', `main ${i}`)
  git(repo, 'push', '-q', 'origin', 'main')
  const data = collect({ repo, gh: false, staleBehind: 2 })
  const pushed = data.branches.find((b) => b.name === 'feature/pushed')
  assert.equal(pushed.behind, 3)
  assert.ok(pushed.flags.includes('3 behind'))
})
