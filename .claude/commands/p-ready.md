---
description: 'After CI is green and review comments are addressed → final verify, then human-gated merge'
argument-hint: "[pr-number | pr-url] (default: the current branch's PR)"
allowed-tools: Bash, Read, Edit, Write, Grep, Glob
---

You are finalizing a PR for merge. Input: **$ARGUMENTS** (default: the current branch's PR).

## Setup

- **Resolve the PR from live output only.** The git status in your system prompt is a session-start snapshot and is often stale — never take a branch, commit or PR number from it.
  - With an argument: `gh pr view <arg> --json number,url,title,headRefName,headRefOid,mergeable,statusCheckRollup,comments`.
  - Without: `BR=$(git branch --show-current)`, then `gh pr view "$BR" --json …` with the same fields. If `headRefName` ≠ `$BR`, stop and report the mismatch.

## Steps

1. **Verify CI:** every check in `statusCheckRollup` succeeded, completed after the most recent pushed commit. If anything is red or pending, report and stop (or hand back to `/p-watch`).
2. **Manual test verdict.** Sort the PR's changed files per `docs/agents/manual-testing.md`. A **device** change needs a `## Manual test` comment (the newest counts) whose last line is `Verdict: PASS` and whose build commit is not behind a later push touching a device path. Missing, not PASS, or stale → report and stop; `/p-test` is the way through.
3. **Address review bots if present.** Every `greptile-apps[bot]` or `cursor[bot]` review comment is fully verified against the code. Valid → 👍 + fix + commit + push (then CI must re-green). Wrong → resolve the review thread, never a reply: a reply re-engages the bot. Never change code to satisfy a wrong claim. The unresolved threads and the mutation:

   ```bash
   gh api graphql -F owner='{owner}' -F repo='{repo}' -F pr=<num> -f query='query($owner:String!,$repo:String!,$pr:Int!){repository(owner:$owner,name:$repo){pullRequest(number:$pr){reviewThreads(first:100){nodes{id isResolved path comments(first:1){nodes{databaseId author{login}}}}}}}}'
   gh api graphql -f id=<thread-id> -f query='mutation($id:ID!){resolveReviewThread(input:{threadId:$id}){thread{isResolved}}}'
   ```

4. **Final local gate:** `npm run check` on the branch. Report the react-doctor score.
5. **Human-gated merge.** Show a one-paragraph summary of what the PR does and ask whether to merge. On an explicit yes: `gh pr merge <num> --squash --delete-branch`. Never merge without the explicit confirmation in this session.
6. Report: merge result, and `git checkout main && git pull --ff-only` to leave the working copy clean.
7. End the report with exactly this line: `Next issue: start a fresh session (/clear) and run /p-start #<num>.`

Merging is this command's single outward action, and it stays human-gated.
