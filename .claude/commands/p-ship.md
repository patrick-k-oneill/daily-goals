---
description: 'Fully automated: GitHub issue (or short description) → implemented branch → bug-reviewed → published PR (small/easy changes)'
argument-hint: <github-issue-url | #number | short description>
allowed-tools: Bash, Read, Edit, Write, Grep, Glob, Agent, Skill
---

You are running the **fully-automated issue→PR workflow** for a small, well-scoped change.
Input: **$ARGUMENTS**

If at any point the change looks larger than "small/easy," stop and recommend `/p-start` (supervised) instead.

One issue per session: if this conversation already built an issue, stop and tell the user to `/clear` and re-run (they can reply "continue here" to override).

## Setup & conventions

- Personal repo `patrick-k-oneill/daily-goals`; base branch `main`.
- Branch: `dg-<num>/<kebab-slug-of-title>` for an issue, `dg/<kebab-slug>` for a plain description.
- The build happens in the worktree `dg-ops` returns, under this session's scratchpad directory — never in `~/Code/daily-goals`, Patrick's IDE checkout. `cd` there once; when the change touches `package.json` or the lockfile, delete the `node_modules` symlink and `npm ci` there.

## Steps

1. **Setup via `dg-ops`** — one Agent call (`subagent_type: dg-ops`, foreground) with this prompt:

   > Set up from: <input>, worktrees under <scratchpad>. If it's an issue URL or `#<num>`, fetch the issue with labels and comments; `git fetch origin`; `git worktree add <scratchpad>/<branch> -b <branch> origin/main`, symlink `node_modules` and exclude it. Return `{number, title, body, labels, comments, plan, branch, worktree}`.

   On `blocked`, relay the reason and stop.

2. **Build** — call the Skill tool with "p-implement", args `#<num> unattended` (just `unattended` for a plain description). It picks its seams, drives TDD, runs `npm run check`, and stops at an uncommitted working tree.
3. **Commit** in clear, concise, imperative messages (one logical change per commit), after `npm run check` passes. Report the react-doctor score.
4. **Review** — `git fetch origin`; fixed point `origin/main`, diff command `git diff origin/main...HEAD` (three-dot), commit list `git log --oneline origin/main..HEAD`.
   - **Preflight:** run `git rev-parse origin/main` and the diff command once. A bad ref or an empty diff ends the step here, before any agent exists.
   - **Spawn** the `bug-reviewer` agent (Agent tool, `subagent_type: bug-reviewer`) with the repo path and stack (Expo SDK 57 React Native + TypeScript, jest), the fixed point and diff command, the commit list, and the issue title as the one-line intent. Only the bug reviewer runs here: tooling enforces the standards and the spec is the issue.
   - **Findings:** unattended — fix every finding with a traced failure scenario, re-run `npm run check`, commit, and name the fixed point (`origin/main` at its short sha) and the findings in the final report.
5. **Push:** `git push -u origin <branch>`.
6. **Publish.** The `/p-ship` invocation is the approval: open the PR without asking, and without showing the title or body first.
   - Title: `[#<num>] <issue title>` (or a clear title when there's no issue).
   - Body: a few sentences of summary (root cause, fix, notable deviation), the what-changed checklist, the test plan when the change is **device** or **screen** (format and sorting in `docs/agents/manual-testing.md`), and `Closes #<num>` when an issue exists.
   - Write the body to a file in the scratchpad, then `gh pr create --base main --title "<title>" --body-file <file>`.
7. Print the PR URL.
8. **Worktree teardown.** The worktree has done its job once the PR exists: delete its `node_modules` symlink, `cd` to the main checkout and `git worktree remove <worktree>`; then `git checkout <branch>` there only when it is clean and on `main`, so the PR is reviewable in the IDE. Say where the branch now lives.
9. **Start the post-push watcher:** run `/p-watch <pr-url>` in this session — a ship session holds exactly one issue, so it is small enough. It polls CI and review bots and hands off to `/p-ready` when green.

Do **not** merge the PR in this command — merging is `/p-ready`'s human-gated call.
