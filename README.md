# git-keep

See all your unfinished git work in one place, across every repo, and never lose any of it.

```sh
git keep ~/code
```

One command opens a page that answers two questions:

1. **Is there anything I could lose?** Uncommitted files, commits on no remote, stashes, repos without a remote.
2. **What did I leave half-done?** Branches not merged yet, open and draft PRs, PRs merged but never deleted, branches far behind main, forgotten worktrees.

![git-keep report across several repos](docs/screenshot.png)

## Why

Most git tools look at one repo, or only at GitHub. Unfinished work is spread everywhere: a branch you never pushed in one repo, a stash from three months ago in another, a draft PR you forgot, a worktree with uncommitted changes. You find out when you replace your laptop, or when someone asks "whatever happened to that fix?". git-keep puts all of it on one page.

- **Read-only.** The report never changes your repos (apart from `git fetch --prune`, which `--no-fetch` skips).
- **No setup.** Node.js 20+ and `git`. No dependencies. The [GitHub CLI](https://cli.github.com/) is optional and adds PR status.
- **Works offline**, with any git host. PR status needs GitHub.

## Install

```sh
npm install -g github:syeddanishdev/git-keep
```

Because the command is called `git-keep`, git also runs it as `git keep`. For help, use `git keep -h`, since git answers `git keep --help` itself.

For PR status, install the GitHub CLI and run `gh auth login`.

## The report

```sh
git keep ~/code          # every repo under ~/code (3 levels deep, --depth to change)
git keep                 # just the repo you are in
git keep --no-fetch      # skip fetching, faster and offline
git keep ~/code --json   # the same data as JSON, for scripts and AI agents
```

At the top is an overview of every repo that needs a look, followed by a section per repo. Repos with nothing open are listed under "All clear".

Branches in each repo are grouped by state:

| Group | Meaning |
| --- | --- |
| Local only | Never pushed, or its remote branch is gone |
| PR ready for review | Open, non-draft pull request |
| Draft PR | Open draft pull request |
| Pushed, no PR | On the remote, no pull request yet |
| Only on the remote | Your branch with no local copy, for example pushed from another machine |
| PR merged, branch still here | Merged (squash merges included) but never deleted |

Flags: **not pushed**, **N behind** (more than `--stale-behind` commits behind base, default 20), **Nd old** (no commit for more than `--stale-days` days, default 30) and **delete branch?**.

### Notes and ticket links

`--notes <file.md>` adds a **What** and **Next** column from your own notes. A note is picked up when a line names one of your branches:

```md
| PR  | Branch          | What           | Next           |
| --- | --------------- | -------------- | -------------- |
| #12 | `feature/login` | New login page | Address review |

- fix/crash-on-save — waiting for a repro
- docs/readme: add screenshots
```

In a table row, the first other cell is What and the last is Next. In a bullet, the note follows an em dash, a hyphen or a colon. Lines about branches that no longer exist are ignored. This works with a notes file you keep by hand, or with the Markdown memory file an AI coding assistant keeps for your project.

`--ticket-url 'https://acme.atlassian.net/browse/{key}'` turns keys like `ABC-123` in branch names, commits, PR titles and notes into links. `--ticket-pattern` changes what counts as a key.

## Tidy up

### `git keep clean`

```console
$ git keep clean
3 branches can be deleted:
  • feature/search (PR #41 merged, 3f9c2e1)
  • fix/login-typo (merged into origin/main, 8a01d77)
  • feature/old-api (PR #12 merged, c4e5f60)

Check these yourself (not deleted):
  ? feature/export (PR #38 merged, but the branch has commits made after it)
  ? spike/cache (its remote branch was deleted and no merged PR was found)

Run git keep clean --yes to delete them.
```

Plain `git branch -d` refuses squash-merged branches, so they pile up. `clean` deletes a branch when it is merged into the base branch, or when its GitHub PR was merged and the branch has no commits made after that PR. It never deletes a branch that is checked out in a worktree, has an open PR, or is named `main`, `master`, `develop` and similar. Without `--yes` it only lists. With `--yes` it also prunes worktrees whose folder is gone, and prints each deleted branch's commit so you can restore it with `git branch <name> <sha>`.

### `git keep sync`

```console
$ git keep sync
↓ main — fast-forwarded 12 commits
↓ feature/search — fast-forwarded 2 commits
⇅ feature/export — diverged: 1 local commit, 3 remote commits; rebase or merge
↑ fix/header — 2 commits to push
✕ spike/cache — remote branch deleted (see git keep clean)
✓ feature/docs — up to date
```

Fetches once and fast-forwards every local branch that is only behind its remote, without checking anything out. Diverged branches are reported, never rebased or merged. The current branch only moves if your local changes don't conflict. Branches checked out in another worktree are left alone. `--dry-run` shows what would change.

### `git keep scan`

```console
$ git keep scan ~/code
● api          2 uncommitted · 1 unpushed commit on feature/webhooks-v2 · 1 stash
● blog         1 uncommitted · 1 unpushed commit on post/year-in-review
● experiments  no remote · 1 unpushed commit on main

7 repos scanned, 3 with work that exists only on this machine.
```

A quick terminal version of the "could I lose anything?" half of the report. It never fetches, so it takes about a second. Run it before you wipe or hand back a laptop. `--all` also lists the repos that are fine.

## Extras

- `git keep standup`: your commits since the start of the last workday (Friday, if today is Monday), grouped by branch, ready to paste. Takes `--since "3 days ago"` and `--author <text>`.
- `git keep recent`: the branches you checked out most recently, newest first, from the reflog.

## Config file

Put defaults in `.git-keep.json` in the repo, or in the folder you report on, or pass `--config <file>`:

```json
{
  "base": "origin/main",
  "notes": "~/notes/branches.md",
  "ticketUrl": "https://acme.atlassian.net/browse/{key}",
  "staleBehind": 20,
  "staleDays": 30,
  "depth": 3,
  "fetch": true,
  "gh": true,
  "open": true
}
```

Relative paths are resolved from the config file's folder. Command-line options win.

## Alternatives

git-keep's focus is the cross-repo view of unfinished work. For a single job, these well-known tools may suit you better:

| Need | Tool |
| --- | --- |
| Only clean up merged branches | [gh-poi](https://github.com/seachicken/gh-poi) |
| Only a standup summary, also for a whole team | [git-standup](https://github.com/nilbuild/git-standup) |
| Only recent branches, interactively | [git-recent](https://github.com/paulirish/git-recent) |
| Run commands across many repos | [gita](https://github.com/nosarthur/gita) |
| A full branching workflow | [Git Town](https://github.com/git-town/git-town) |
| A terminal dashboard of GitHub PRs and issues | [gh-dash](https://github.com/dlvhdr/gh-dash) |

## How it works

| Data | Source |
| --- | --- |
| Repos | Folders with a `.git` entry, skipping `node_modules`, hidden folders and similar |
| Branches not on base | `git for-each-ref --no-merged <base>` |
| Ahead / behind | `git rev-list --left-right --count` |
| Pull requests | `gh pr list --author @me --state all` (GitHub remotes only) |
| Unpushed work | `git rev-list --branches --not --remotes` |
| Stashes, worktrees, uncommitted | `git stash list`, `git worktree list`, `git status --porcelain` |

The base branch is `origin/HEAD`, else the first of `origin/main`, `master`, `trunk`, `develop` that exists. "Your" remote branches are those whose last commit author matches `git config user.name` (`--all-authors` shows everyone's).

## Development

```sh
git clone https://github.com/syeddanishdev/git-keep && cd git-keep
npm test
```

The tests build throwaway git repositories in your temp folder, so they need `git` but no network.

## License

[MIT](LICENSE)
