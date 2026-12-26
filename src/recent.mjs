import { SEP, currentBranch, lines, runner } from './git.mjs'

export function recent({ repo, limit = 10 }) {
  const run = runner(repo)
  const current = currentBranch(run)
  const branches = new Map(
    lines(run('git', ['for-each-ref', 'refs/heads', `--format=%(refname:short)${SEP}%(subject)`])).map((row) => row.split(SEP)),
  )
  const visits = new Map()
  const reflog = lines(run('git', ['log', '-g', '--date=iso-strict', `--format=%gs${SEP}%gd`, 'HEAD'], { allowFail: true }))
  for (const row of reflog) {
    const [message, selector] = row.split(SEP)
    const target = message.match(/^checkout: moving from .+ to (.+)$/)?.[1]
    if (!target || visits.has(target) || target === current || !branches.has(target)) continue
    visits.set(target, selector.match(/\{(.+)\}/)?.[1])
  }
  return [...visits].slice(0, limit).map(([name, date]) => ({ name, date, subject: branches.get(name) }))
}
