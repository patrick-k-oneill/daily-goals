---
description: "Test the current branch's PR by hand: plan from the issue's acceptance list, run it on device or the Simulator, verdicts on the PR"
argument-hint: "[pr-number | pr-url] (default: the current branch's PR)"
allowed-tools: Bash, Read, Grep, Glob, Write, Agent, ToolSearch
---

You are running the **manual test** for a PR. Input: **$ARGUMENTS** (default: the current branch's PR). The plan format, the verdicts and the build paths are in `docs/agents/manual-testing.md`; read it first. You plan, judge and record; you change no code here.

## 1. Frame

- PR = `gh pr view $ARGUMENTS --json number,url,title,body,headRefName,headRefOid`. Issue number from the title's `[#<num>]` or the body's `Closes #<num>`; `gh issue view <num> --json title,body` for the acceptance list.
- Changed files: `gh pr diff <num> --name-only`; the diff itself: `gh pr diff <num>`. Sort the change per the doc: **device**, **screen** or **neither**. Neither → say so and stop.

## 2. Plan

The plan lives in the PR body, in the doc's format: every acceptance item as one or more concrete steps, then one regression step per screen or feature the diff touched. Pick the data each step enters now, so the runner never has to hunt for it. A body that already carries one → add only the steps it lacks. Otherwise write it and add it to the body (`gh pr edit <num> --body-file <path>`). Link the PR.

## 3. Build

Confirm the build under test is the PR head. Device run: the TestFlight build number and its commit (`npx eas-cli build:list -p ios --limit 3`). Simulator run: `npm run ios` from a checkout of the branch, after `npx expo prebuild --clean` when the change is native. No build yet → give the doc's commands for it and wait.

## 4. Run

- **Screen** change: load the Simulator tools (`ToolSearch` for `Claude_Code_iOS_Simulator`). Present → attach the Simulator panel first, then start Metro in the background (`npx expo start --dev-client`, its output to a log file in the scratchpad), then launch the app. Then one `qa-driver` call per group of steps (Agent tool, `subagent_type: qa-driver`, foreground, sequential — there is one Simulator, never run drivers in parallel): each call gets its steps under their ids with expected results, the exact data to enter, and the Metro log path, and returns PASS / FAIL / BLOCKED with evidence. Absent → the guided checklist, on the Simulator.
- **Device** change: the guided checklist. Link the plan on the PR; Patrick runs it on the devices, ticking as he goes, and replies with a verdict and a line of evidence per step id, all at once or one step per turn as he prefers. Ask for whatever is missing; a verdict is never guessed.
- A BLOCKED group (Simulator panel not attached, app not running) → clear the blocker with the user, then re-run only that group.
- A FAIL is re-run once. Reproduced → capture the smallest repro; the fix is not made here.

## 5. Record

Compose the comment in the doc's format: the build line with build number, commit and the Simulator or devices used, one line per step id, `Verdict:` last. Show it; on approval `gh pr comment <num> --body-file <path>`. Alongside it, tell the user any errors seen outside the tested screens (Metro log, driver reports), so they can decide whether they need an issue.

Verdict PASS → suggest `/p-ready`. FAIL → list the failures; the fix goes through the normal flow and the new build gets a new `/p-test`. BLOCKED → say what unblocks it.
