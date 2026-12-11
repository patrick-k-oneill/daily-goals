---
description: 'From the current branch → commit (if needed) → bug review against its base → push → open PR (stacked when built on another open PR) → tear down the worktree'
argument-hint: '(none — uses current branch; optional issue URL/#number to link)'
allowed-tools: Bash, Read, Edit, Write, Grep, Glob, Agent
---

You are opening a PR for the **current branch**. Optional arg (issue URL or `#<num>`): $ARGUMENTS

## Steps

1. Current branch = `git branch --show-current` (expected `dg-<num>/<slug>` or `dg/<slug>`); extract the issue number if present (or from the arg) and read its title (`gh issue view <num> --json title`).
2. **Base via `dg-ops`** (Agent tool, `subagent_type: dg-ops`): "Return `{base, stackedOn}` for the current branch." Every `<base>` below is that value, so a branch built on an open PR is reviewed against, and opened against, that PR's branch — never `main` with the parent's commits in the diff.
3. **Quality gate:** `npm run check` must pass. Fix regressions before continuing; report the react-doctor score.
4. **Uncommitted changes?** If `git status --porcelain` is non-empty, show the diff, propose clear concise commit message(s) (imperative, one logical change each), and after confirmation, commit.
5. **Review** — `git fetch origin`; fixed point `origin/<base>`, diff command `git diff origin/<base>...HEAD` (three-dot), commit list `git log --oneline origin/<base>..HEAD`.
   - **Preflight:** run `git rev-parse origin/<base>` and the diff command once. A bad ref or an empty diff ends the step here, before any agent exists.
   - **Spawn** the `bug-reviewer` agent (Agent tool, `subagent_type: bug-reviewer`) with the repo path and stack (Expo SDK 57 React Native + TypeScript, jest), the fixed point and diff command, the commit list, and the issue title as the one-line intent. Only the bug reviewer runs here: tooling enforces the standards and the spec is the issue.
   - **Findings:** show the report, headed by the fixed point (`origin/<base>` at its short sha). The user picks which findings to fix; a finding with a traced failure scenario is fixed, checked with `npm run check`, and committed before the push.
6. **Push:** `git push -u origin <branch>` (first push) or `git push`.
7. **Publish.** Title `[#<num>] <issue title>` (or a clear title when there's no issue). Body: a few sentences of summary (root cause, fix, notable deviation; when `stackedOn` is set, one line `Stacked on #<stackedOn>: merge that PR first.`), the what-changed checklist, the test plan when the change is **device** or **screen** (format and sorting in `docs/agents/manual-testing.md`), and `Closes #<num>` when an issue exists. Show it once if it is the first PR of the session or something is genuinely in question — otherwise the `/p-pr` invocation is the approval. Write the body to a file in the scratchpad, then `gh pr create --base <base> --title "<title>" --body-file <file>`.
8. **Handoff.** Print the PR URL and remind: run `/p-watch` **from a fresh session** to babysit CI and review bots — bot triage inside a large build session runs several times slower — or `/p-ready` once checks are green.
9. **Worktree teardown.** A linked worktree (`git rev-parse --git-dir` differs from `git rev-parse --git-common-dir`) has done its job once the PR exists: delete its `node_modules` symlink (git counts it as an untracked file, so a plain remove refuses otherwise), then from the main checkout — the parent of the common dir — `git worktree remove <path>`, and `git checkout <branch>` there only when it is clean and on `main`, so the diff is reviewable in the IDE. Make the removal the final command when the session started inside the worktree; its directory is gone afterwards. Report where the branch now lives.
