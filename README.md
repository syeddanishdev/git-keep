# loose-ends

Find and tidy the loose ends in your git repos: forgotten branches, squash-merged branches that never got deleted, branches behind their remote, old stashes, and work that exists only on your laptop.

```sh
npm install -g github:syeddanishdev/loose-ends
```

Needs Node.js 20+ and `git`. The [GitHub CLI](https://cli.github.com/) (`gh auth login`) is optional and adds pull request status. No other dependencies.

## Commands

| Command | Problem it solves |
| --- | --- |
| [`loose-ends`](#loose-ends-report) | "What did I leave half-done?" One page with every branch, PR, stash and worktree not on your main branch |
| [`loose-ends clean`](#loose-ends-clean) | `git branch -d` won't delete squash-merged branches, so they pile up |
| [`loose-ends sync`](#loose-ends-sync) | Updating every local branch means checking each one out and pulling |
| [`loose-ends standup`](#loose-ends-standup) | "What did I do yesterday?" across many branches |
| [`loose-ends recent`](#loose-ends-recent) | "Which branch was I on before lunch?" |
| [`loose-ends scan`](#loose-ends-scan) | "Is anything unpushed before I wipe or switch laptops?" across all your repos |

Every command accepts `--repo <path>` (default: the current folder) and `--json` for scripts and AI agents. Nothing is deleted or rewritten unless you ask: `clean` only lists until you add `--yes`, and `sync` only ever fast-forwards.

### `loose-ends` (report)

Writes an HTML page and opens it in your browser. Branches are grouped by state:

| Group | Meaning |
| --- | --- |
| Local only | No upstream, or its upstream is gone |
| PR ready for review | Open, non-draft pull request |
| Draft PR | Open draft pull request |
| Pushed, no PR | On the remote, no pull request yet |
| Only on the remote | Your branch on the remote with no local copy, for example pushed from another machine |
| PR merged, branch still here | Merged (squash merges included) but never deleted |

Each branch shows its PR, commits ahead of and behind the base branch, its last commit date and these flags: **not pushed**, **N behind** (over `--stale-behind`, default 20), **Nd old** (over `--stale-days`, default 30) and **delete branch?**. Your worktrees, with their uncommitted changes, and your stashes are listed below the branches.

```sh
loose-ends                                     # current repo
loose-ends --repo ~/code/app --no-fetch        # another repo, no network
loose-ends --base origin/develop               # different base branch
loose-ends --ticket-url 'https://acme.atlassian.net/browse/{key}'   # link keys like ABC-123
```

Add a **What** and **Next** column from your own notes with `--notes <file.md>` (see [Notes per branch](#notes-per-branch)).

### `loose-ends clean`

```console
$ loose-ends clean
3 branches can be deleted:
  • feature/search (PR #41 merged, 3f9c2e1)
  • fix/login-typo (merged into origin/main, 8a01d77)
  • feature/old-api (PR #12 merged, c4e5f60)

Check these yourself (not deleted):
  ? feature/export (PR #38 merged, but the branch has commits made after it)
  ? spike/cache (its remote branch was deleted and no merged PR was found)

Run loose-ends clean --yes to delete them.
```

A branch can be deleted when it is merged into the base branch, or when its GitHub PR was merged and the branch has no commits made after that PR. That second check is what catches squash and rebase merges. Branches that are checked out in a worktree, have an open PR, or are named `main`, `master`, `develop` and similar are never deleted. `--yes` also prunes worktrees whose folder is gone, and prints the commit of each deleted branch so you can restore it with `git branch <name> <sha>`.

### `loose-ends sync`

```console
$ loose-ends sync
↓ main — fast-forwarded 12 commits
↓ feature/search — fast-forwarded 2 commits
⇅ feature/export — diverged: 1 local commit, 3 remote commits; rebase or merge
↑ fix/header — 2 commits to push
✕ spike/cache — remote branch deleted (see loose-ends clean)
✓ feature/docs — up to date
```

Fetches once, then fast-forwards every local branch that is only behind its remote, without checking anything out. Diverged branches are reported, never rebased or merged. The current branch is only updated if your local changes don't conflict, and branches checked out in another worktree are left alone. `--dry-run` shows what would change.

### `loose-ends standup`

```console
$ loose-ends standup
Commits by you@example.com since 2026-01-09:

**feature/search**
- Add fuzzy matching to search
- Debounce search input

**fix/login-typo**
- Fix typo on login page
```

Your commits since the start of the last workday (Friday, if today is Monday), grouped by branch, local and remote. Paste it into Slack or your standup notes. `--since "3 days ago"` or `--since 2026-01-05` picks another start; `--author` matches someone else.

### `loose-ends recent`

```console
$ loose-ends recent
 1  feature/search    2h ago   Debounce search input
 2  fix/login-typo    1d ago   Fix typo on login page
 3  main              3d ago   Release 2.4.0

Switch with: git switch feature/search
```

Branches you checked out, newest first, from your reflog. Deleted branches are skipped. `--limit <n>` changes how many (default 10).

### `loose-ends scan`

```console
$ loose-ends scan ~/code
● api          3 unpushed commits on feature/rate-limit · 2 stashes
● blog         5 uncommitted
● experiments  no remote

24 repos scanned, 3 with work that exists only on this machine.
```

Searches a folder (3 levels deep by default, `--depth <n>`) for git repos with uncommitted changes, commits not on any remote, stashes, or no remote at all. It doesn't fetch, so it's fast and works offline. `--all` also lists the repos that are fine.

## Notes per branch

`--notes <file.md>` adds a **What** and **Next** column to the report. A note is picked up when a line names one of your branches:

```md
| PR  | Branch          | What           | Next           |
|-----|-----------------|----------------|----------------|
| #12 | `feature/login` | New login page | Address review |

- fix/crash-on-save — waiting for a repro
- docs/readme: add screenshots
```

- **Table row:** the first other cell is What, the last cell is Next. PR numbers like `#12` are skipped.
- **Bullet:** `- <branch> — note`, with an em dash, a hyphen or a colon.

Branch names may be in backticks or start with `origin/`. Lines about branches you no longer have are ignored. This works with a notes file you keep by hand, or with the Markdown memory file an AI coding assistant keeps for your project.

## Config file

Put defaults in `.loose-ends.json` in the repo root (add it to `.git/info/exclude` if you don't want to commit it), or pass `--config <file>`:

```json
{
  "base": "origin/main",
  "notes": "~/notes/branches.md",
  "ticketUrl": "https://acme.atlassian.net/browse/{key}",
  "ticketPattern": "(ABC|OPS)-\\d+",
  "staleBehind": 20,
  "staleDays": 30,
  "allAuthors": false,
  "out": "~/loose-ends.html",
  "fetch": true,
  "gh": true,
  "open": true
}
```

Relative paths are resolved from the config file's folder. Command-line options win.

## How it works

| Data | Source |
| --- | --- |
| Branches not on base | `git for-each-ref --no-merged <base>` |
| Ahead / behind | `git rev-list --left-right --count` |
| Pull requests | `gh pr list --author @me --state all` |
| Stashes, worktrees | `git stash list`, `git worktree list` |
| Recent branches | `git log -g` (the HEAD reflog) |
| Unpushed work | `git rev-list --branches --not --remotes` |

The base branch is `origin/HEAD`, else the first of `origin/main`, `master`, `trunk`, `develop` that exists. "Your" remote branches are those whose last commit author matches `git config user.name` (`--all-authors` shows everyone's).

## Development

```sh
git clone https://github.com/syeddanishdev/loose-ends && cd loose-ends
npm test
```

The tests build throwaway git repositories in your temp folder, so they need `git` but no network.

## License

[MIT](LICENSE)
