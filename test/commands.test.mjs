import assert from 'node:assert/strict'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, test } from 'node:test'
import { applyClean, planClean } from '../src/clean.mjs'
import { recent } from '../src/recent.mjs'
import { scan } from '../src/scan.mjs'
import { previousWorkday, standup, standupMarkdown } from '../src/standup.mjs'
import { sync } from '../src/sync.mjs'
import { clone, commit, git, setup } from '../support/fixture.mjs'

let env
afterEach(() => env && rmSync(env.root, { recursive: true, force: true }))

const branchExists = (repo, name) => git(repo, 'branch', '--list', name) !== ''

describe('clean', () => {
  test('deletes merged and squash-merged branches, keeps the rest for review', () => {
    env = setup()
    const { repo, root } = env

    git(repo, 'checkout', '-q', '-b', 'feature/merged')
    commit(repo, 'm.txt', 'merged work')
    git(repo, 'checkout', '-q', 'main')
    git(repo, 'merge', '-q', '--no-ff', '-m', 'merge', 'feature/merged')
    git(repo, 'push', '-q', 'origin', 'main')

    git(repo, 'checkout', '-q', '-b', 'feature/squashed')
    const squashedTip = commit(repo, 's.txt', 'squashed work')
    git(repo, 'checkout', '-q', '-b', 'feature/squashed-then-more')
    const moreTip = commit(repo, 's2.txt', 'more work')
    commit(repo, 's3.txt', 'even more work')

    git(repo, 'checkout', '-q', '-b', 'feature/gone', 'main')
    commit(repo, 'g.txt', 'gone work')
    git(repo, 'push', '-q', '-u', 'origin', 'feature/gone')
    git(repo, 'push', '-q', 'origin', '--delete', 'feature/gone')

    git(repo, 'checkout', '-q', '-b', 'feature/open', 'main')
    commit(repo, 'o.txt', 'open work')
    git(repo, 'checkout', '-q', 'main')

    git(repo, 'branch', 'feature/in-worktree', 'feature/merged')
    git(repo, 'worktree', 'add', '-q', join(root, 'wt'), 'feature/in-worktree')

    const prs = [
      { number: 3, headRefName: 'feature/squashed', headRefOid: squashedTip, state: 'MERGED' },
      { number: 4, headRefName: 'feature/squashed-then-more', headRefOid: moreTip, state: 'MERGED' },
      { number: 5, headRefName: 'feature/open', headRefOid: 'x', state: 'OPEN' },
    ]
    const plan = planClean({ repo, prs })

    assert.deepEqual(plan.remove.map((b) => b.name).sort(), ['feature/merged', 'feature/squashed'])
    assert.equal(plan.remove.find((b) => b.name === 'feature/squashed').reason, 'PR #3 merged')
    assert.deepEqual(plan.review.map((b) => b.name).sort(), ['feature/gone', 'feature/in-worktree', 'feature/squashed-then-more'])
    assert.ok(branchExists(repo, 'feature/merged'), 'planning alone deletes nothing')

    applyClean(plan, { repo })
    assert.equal(branchExists(repo, 'feature/merged'), false)
    assert.equal(branchExists(repo, 'feature/squashed'), false)
    assert.ok(branchExists(repo, 'feature/open'))
    assert.ok(branchExists(repo, 'main'))
  })
})

describe('sync', () => {
  test('fast-forwards behind branches and reports the rest', () => {
    env = setup()
    const { repo, seed } = env

    git(seed, 'checkout', '-q', '-b', 'feature/behind')
    commit(seed, 'b.txt', 'b1')
    git(seed, 'push', '-q', '-u', 'origin', 'feature/behind')
    git(seed, 'checkout', '-q', '-b', 'feature/diverged', 'main')
    commit(seed, 'd.txt', 'd1')
    git(seed, 'push', '-q', '-u', 'origin', 'feature/diverged')

    git(repo, 'fetch', '-q')
    git(repo, 'branch', '-q', '--track', 'feature/behind', 'origin/feature/behind')
    git(repo, 'branch', '-q', '--track', 'feature/diverged', 'origin/feature/diverged')
    git(repo, 'checkout', '-q', 'feature/diverged')
    commit(repo, 'x.txt', 'local only')
    git(repo, 'checkout', '-q', '-b', 'feature/local', 'main')
    git(repo, 'checkout', '-q', 'main')

    git(seed, 'checkout', '-q', 'feature/behind')
    commit(seed, 'b.txt', 'b2')
    git(seed, 'push', '-q')
    git(seed, 'checkout', '-q', 'feature/diverged')
    commit(seed, 'd.txt', 'd2')
    git(seed, 'push', '-q')
    git(seed, 'checkout', '-q', 'main')
    commit(seed, 'a.txt', 'main moves')
    git(seed, 'push', '-q')

    const preview = sync({ repo, dryRun: true })
    assert.equal(preview.find((r) => r.name === 'feature/behind').state, 'would-update')
    assert.notEqual(git(repo, 'rev-parse', 'feature/behind'), git(repo, 'rev-parse', 'origin/feature/behind'))

    const results = Object.fromEntries(sync({ repo, fetch: false }).map((r) => [r.name, r.state]))
    assert.equal(results['feature/behind'], 'updated')
    assert.equal(results.main, 'updated')
    assert.equal(results['feature/diverged'], 'diverged')
    assert.equal(results['feature/local'], 'no-upstream')
    assert.equal(git(repo, 'rev-parse', 'feature/behind'), git(repo, 'rev-parse', 'origin/feature/behind'))
    assert.equal(git(repo, 'rev-parse', 'HEAD'), git(repo, 'rev-parse', 'origin/main'))
  })
})

describe('standup', () => {
  test('groups my recent commits by branch', () => {
    env = setup()
    const { repo } = env
    git(repo, 'checkout', '-q', '-b', 'feature/one')
    commit(repo, '1.txt', 'first thing')
    commit(repo, '2.txt', 'second thing')
    git(repo, 'checkout', '-q', '-b', 'feature/two', 'main')
    commit(repo, '3.txt', 'third thing')

    const data = standup({ repo, since: '1 hour ago' })
    const byName = Object.fromEntries(data.branches.map((b) => [b.name, b.commits.map((c) => c.subject)]))
    assert.deepEqual(byName['feature/one'], ['first thing', 'second thing'])
    assert.deepEqual(byName['feature/two'], ['third thing'])
    assert.match(standupMarkdown(data), /\*\*feature\/one\*\*\n- first thing\n- second thing/)
    assert.equal(standup({ repo, since: '1 hour ago', author: 'nobody-else' }).branches.length, 0)
  })

  test('previous workday skips weekends', () => {
    assert.equal(previousWorkday(new Date(2026, 0, 5, 9)).getDay(), 5)
    assert.equal(previousWorkday(new Date(2026, 0, 6, 9)).getDay(), 1)
  })
})

describe('recent', () => {
  test('lists branches from the checkout history, newest first', () => {
    env = setup()
    const { repo } = env
    for (const name of ['feature/a', 'feature/b', 'feature/c']) git(repo, 'branch', name)
    for (const name of ['feature/a', 'feature/b', 'feature/a', 'feature/c', 'main']) git(repo, 'checkout', '-q', name)
    git(repo, 'branch', '-q', '-D', 'feature/b')
    assert.deepEqual(recent({ repo }).map((b) => b.name), ['feature/c', 'feature/a'])
    assert.deepEqual(recent({ repo, limit: 1 }).map((b) => b.name), ['feature/c'])
  })
})

describe('scan', () => {
  test('finds repos with work that exists only locally', () => {
    env = setup()
    const { root, repo, seed } = env
    writeFileSync(join(repo, 'dirty.txt'), 'x')
    git(seed, 'checkout', '-q', '-b', 'feature/unpushed')
    commit(seed, 'u.txt', 'unpushed')
    const lonely = join(root, 'nested', 'lonely')
    mkdirSync(lonely, { recursive: true })
    git(lonely, 'init', '-q')
    const clean = clone(root, env.remote, 'clean')

    const results = Object.fromEntries(scan({ dir: root }).map((r) => [r.path, r]))
    assert.equal(results[repo].uncommitted, 1)
    assert.equal(results[seed].unpushed, 1)
    assert.deepEqual(results[seed].unpushedBranches.map((b) => b.name), ['feature/unpushed'])
    assert.equal(results[lonely].hasRemote, false)
    assert.equal(results[clean].atRisk, false)
    assert.equal(results[env.remote], undefined)
  })
})
