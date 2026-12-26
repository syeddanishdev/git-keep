import { SEP, lines, runner } from './git.mjs'

export function previousWorkday(now = new Date()) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  do day.setDate(day.getDate() - 1)
  while (day.getDay() === 0 || day.getDay() === 6)
  return day
}

const branchName = (source) => source.replace(/^refs\/heads\//, '').replace(/^refs\/remotes\/[^/]+\//, '')

export function standup({ repo, since, author }) {
  const run = runner(repo)
  author ??= run('git', ['config', 'user.email'], { allowFail: true }) || run('git', ['config', 'user.name'], { allowFail: true })
  const from = since ?? previousWorkday().toISOString()

  const rows = lines(
    run('git', ['log', '--branches', '--remotes', '--no-merges', '--source', '--fixed-strings', `--author=${author}`,
      `--since=${from}`, `--format=%h${SEP}%S${SEP}%aI${SEP}%s`]),
  )
  const groups = new Map()
  for (const row of rows) {
    const [hash, source, date, subject] = row.split(SEP)
    const name = branchName(source)
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push({ hash, date, subject })
  }
  const branches = [...groups].map(([name, commits]) => ({ name, commits: commits.reverse() }))
  return { since: from, author, branches }
}

export function standupMarkdown({ since, branches }) {
  if (!branches.length) return `No commits since ${since.slice(0, 10)}.`
  return branches
    .map((b) => `**${b.name}**\n${b.commits.map((c) => `- ${c.subject}`).join('\n')}`)
    .join('\n\n')
}
