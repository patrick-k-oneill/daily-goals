---
description: 'Steer the unattended loop: turn guidance into its focus, or start, stop and report on it'
argument-hint: '<guidance in your own words> | start | stop | status'
allowed-tools: Bash, Read, Write
---

You steer the loop described in `docs/agents/loop.md`; read it first. Input: **$ARGUMENTS**

The control issue is the open issue labelled `loop-control`: `gh issue list --label loop-control --state open --json number,body,url`.

- **Guidance** → rewrite only the section it belongs to (`## Focus`, `## Off limits`, `## Order`) and leave the others as they are. Keep the user's own words and intent; add only what a worker needs to act on them, such as the issue numbers or the domain term from `CONTEXT.md`. New guidance replaces the old focus unless the user says "also". Write the body to a file in the scratchpad, `gh issue edit <num> --body-file <file>`, and show the sections you changed.
  - A concrete piece of work with no issue yet → also create one (`## Problem`, `## Change`, `## Acceptance`) labelled `ready-for-agent` and `loop`.
  - No control issue → create one with the three sections and the label.
- **start** → `npm run loop -- doctor` first, and fix or report what fails. Then `npm run loop -- start`, with `--account` when it asks for one. Never choose the account: ask which Claude account it may spend.
- **stop** → `npm run loop -- stop`.
- **status**, or nothing → `npm run loop -- status`, plus the control issue's status comment. Lead with what needs the user: parked tickets with their question, and PRs waiting for a device test.

Never merge the `loop` into `main` PR here; that is `/p-ready`.
