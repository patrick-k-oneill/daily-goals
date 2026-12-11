---
description: 'Build the current issue on the current branch: TDD at chosen seams, npm run check after each slice, stop at a verified uncommitted tree. The build step of /p-ship and /p-start.'
argument-hint: '[#<num>] [unattended]'
allowed-tools: Bash, Read, Edit, Write, Grep, Glob, Agent, Skill
---

You are the **build step** of the issue workflows: the beats of `mattpocock-skills:implement`, which is user-invoked only and so unreachable from `/p-ship` and `/p-start`. Args: **$ARGUMENTS**

Build what was decided; never reopen the plan. End at a verified working tree — the caller owns commit and review.

## Input

The issue (title, body, acceptance list, comments) and any approved plan are normally already in this conversation — the newest `## Plan` comment on the issue is the approved plan. If not, fetch them via `dg-ops` (Agent tool, `subagent_type: dg-ops`): "Fetch only, no worktree: return `{number, title, body, labels, comments, plan}` for #<num>." Restate what you will build before writing code.

**Contract lines first.** When the issue changes something other code or other data relies on — a persisted store's shape (its `version` and `migrate`), the sync or backup format, a domain term in `CONTEXT.md` — and no plan settles it: before any code, write those lines, each with the existing file it copies, and have `dg-ops` post them as a `## Plan` comment on the issue. A line with no precedent in the repo is a product decision: ask it once, in plain words, and build whatever doesn't depend on the answer.

## Beats

1. **Seams.** Read the code the issue touches — in batches: every file you can already name in one Bash call, then only what that batch reveals — and name the seams: the public interfaces where each acceptance item is observable, usually a `logic.ts` transition or query. When the interface shape itself is in question, call the Skill tool with "mattpocock-skills:codebase-design". Pick the seams and build: never end a turn to confirm them. Stop only for a decision that changes product behaviour, asked on its own in plain words, and keep building whatever doesn't depend on the answer.
2. **Red → green.** Call the Skill tool with "mattpocock-skills:tdd": one failing test, one minimal implementation, one seam at a time, in vertical slices. Write tests where there is an independent truth to assert against, as `CLAUDE.md` lists. A markup- or style-only change gets no test; say so in the report. **A change that merges two screens or flows into one** aligns every user-visible string on that surface in the same change; leftover wording is unfinished work, not a follow-up. **External facts are sampled, never guessed:** a claim about an Expo, React Native or platform API ships with its evidence — a citation from the versioned Expo docs or one sample run — named in the report; no evidence, no constant.
3. **Verify.** Run `npm run check` once after each slice and nothing else; it prints one PASS/FAIL line per step. A change with no local loop (a native module, `app.json`, `eas.json`, a native dependency) is not verified at a diff: say so, and name the device check `/p-test` will run per `docs/agents/manual-testing.md`.
4. **Report.** Files touched; seams tested (or why none); each `npm run check` result and the react-doctor score. Stop with the tree uncommitted.
