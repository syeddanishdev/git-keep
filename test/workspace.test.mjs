import assert from 'node:assert/strict'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { renderWorkspaceHtml } from '../src/render.mjs'
import { collectAll } from '../src/workspace.mjs'
import { clone, commit, git, setup } from '../support/fixture.mjs'

const env = setup()
after(() => rmSync(env.root, { recursive: true, force: true }))

test('reports every repo under a folder, with what is only on this machine', () => {
  const { root, repo, seed } = env
  writeFileSync(join(repo, 'dirty.txt'), 'x')
  git(seed, 'checkout', '-q', '-b', 'feature/unpushed')
  commit(seed, 'u.txt', 'unpushed work')
  const lonely = join(root, 'side', 'lonely')
  mkdirSync(lonely, { recursive: true })
  git(lonely, 'init', '-q')
  clone(root, env.remote, 'tidy')

  const results = collectAll({ dir: root, gh: false, fetch: false })
  const by = Object.fromEntries(results.map((r) => [r.repoName, r]))

  assert.deepEqual(Object.keys(by).sort(), ['repo', 'seed', 'side/lonely', 'tidy'])
  assert.equal(by.repo.summary.uncommitted, 1)
  assert.equal(by.repo.summary.atRisk, true)
  assert.equal(by.seed.summary.unpushed, 1)
  assert.equal(by.seed.summary.notOnBase, 1)
  assert.equal(by['side/lonely'].summary.noRemote, true)
  assert.equal(by['side/lonely'].base, null)
  assert.equal(by.tidy.summary.needsLook, false)

  const html = renderWorkspaceHtml(results, { dir: root })
  assert.match(html, /Repos that need a look <span class="count">3<\/span>/)
  assert.match(html, /All clear <span class="count">1<\/span>/)
  assert.match(html, /href="#repo-side-lonely"/)
  assert.match(html, /Only on this machine:<\/b> 1 unpushed commit on feature\/unpushed/)
})
