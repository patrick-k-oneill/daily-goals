# The loop

`npm run loop` works through the issues on its own, for days, with nobody there. A small driver script does all the git and GitHub work. It starts a fresh Claude worker for each job, and a worker can only read and write code.

## What it does with a ticket

1. Takes the next open issue labelled `loop`. Order: the control issue's **Order** list, then the ranking a worker makes from your focus, then bugs, then age.
2. A build worker writes the change in its own worktree.
3. The driver runs `npm run check`, lint, format, the web build, and a browser check that taps a goal, reloads, and opens Settings. Failures go back to the build worker, three times at most.
4. A test worker tries the change by using the app: it writes steps, and the driver runs them in Chrome against the built web app, with real taps and typing, a clock it can move, and a pad it can fill. What fails goes back to the build worker. What a browser cannot show is listed on the PR as not tested.
5. A third worker reviews the diff against the ticket, with the test results and the screenshots. Test failures and findings go back to be fixed together, three rounds at most.
6. The driver opens a PR against the `loop` branch, waits for CI, and squash-merges it there.
7. Before and after screenshots of what changed go on the PR and on the open issue labelled `loop-screens`.
8. When the queue is empty, a scout reads the code through one lens at a time (architecture, components, bugs, accessibility, performance, tests, product) and files up to four tickets. Ideas, and tickets that need a device, go on the open issue labelled `loop-ideas`.

`main` is never touched. One draft PR, `loop` into `main`, lists everything finished. Merge it with **Rebase and merge** so each ticket stays one commit you can revert.

## Steering it

The open issue labelled `loop-control` is the steering wheel, and it works from a phone. The loop reads it before every ticket.

- `## Focus`: what to work on, in your words. Changing it re-ranks the queue and sends the scouts out again.
- `## Off limits`: what to leave alone.
- `## Order`: issue numbers to take first, like `#130, #127`.

Its one comment is the live status: what is running, what needs you, what is done, how much usage is left.

| To                       | Do this                                                                            |
| ------------------------ | ---------------------------------------------------------------------------------- |
| Add work                 | Label an issue `loop`                                                              |
| Say how a change looks   | Reply on the `loop-screens` issue. A reply becomes a ticket; "looks good" does not |
| Say yes or no to an idea | Tick a box on the `loop-ideas` issue. Yes is built, No closes the ticket           |
| Answer a parked ticket   | Reply on it. The loop picks it up again with your answer                           |
| Hold a PR for a device   | Also label the issue `needs-device-test`                                           |
| Finish a device PR       | Test it, then merge it into `loop`                                                 |
| Pause                    | Label the control issue `loop-paused`; remove the label to go on                   |
| Stop                     | Close the control issue, or `npm run loop -- stop`                                 |

## Where the p- commands stop, and what the loop does there

| They stop for                                                   | The loop                                                                                                                                |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `/p-start`: grilling, plan go-ahead, IDE review                 | A worker settles technical choices. A product choice parks the ticket with one question                                                 |
| `/p-ship`: "larger than small/easy"                             | Splits the ticket into ordered slices and builds them                                                                                   |
| `/p-ship`, `/p-start`: one issue per session                    | A new worker per job, so context never builds up                                                                                        |
| `/p-pr`: commit message, which findings to fix                  | Commits itself; every traced finding is fixed                                                                                           |
| `/p-watch`: gives up after 60 minutes, or when the session ends | The driver polls CI itself                                                                                                              |
| `/p-test`: a device, or your OK for the Simulator               | A test worker uses the change in a browser, and you look over screenshots. Device changes stay open as PRs labelled `needs-device-test` |
| `/p-ready`: merge approval                                      | Merges into `loop`; `main` still waits for you                                                                                          |
| Usage limits: sessions sat idle until told to go on             | Sleeps until the reset, then resumes the same worker                                                                                    |
| Permission checks: comments and pushes denied                   | Workers never need them; the driver does those itself                                                                                   |

## What keeps it safe

- The repo is public, so it reads only issues and comments that you wrote and nobody else edited.
- Workers may run any shell command, because the macOS sandbox is the wall: they write only inside their worktree, read nothing else in your home folder, reach only the npm registry and the docs sites, and have no GitHub, Expo, SSH or keychain access. Without the sandbox they refuse to run.
- The driver runs the checks on their code behind the same kind of wall, except that the checks can reach the network.
- It works in its own clone, `~/Code/daily-goals-loop`, never in your checkout.
- It refuses to change its own scripts, CI, or the agent instructions.
- A ticket gets two attempts, then it is parked. Three failures in a row stop the run.
- It merges only the exact commit that passed the checks and the review. A PR that somebody pushed to or closed is left alone.
- A crash or restart picks up where it was: reviewed work is published, an open PR is finished, a half-built ticket starts over.

## When it stops

It ends for good when:

- seven days have passed
- the week's usage reaches 90% and does not reset before the run ends
- three attempts in a row fail, or the `loop` branch fails its own checks three times
- you stop it, or Claude is signed out

It only waits, and carries on by itself, when:

- a 5-hour window is spent
- GitHub, Claude or the network is down
- the queue is empty and the scouts have found nothing more (two looks per lens, 100 tickets at most). Waiting costs no usage. A reply on a parked ticket, a new `loop` label or a changed focus sets it going again.

The limits, models and paths are in `scripts/loop/config.json`.

## Running it

It needs the Node version in `.nvmrc`, so run `nvm use` first. Try one ticket while you watch, then start it:

```bash
npm run loop -- once --account you@example.com
```

```bash
npm run loop -- start --account you@example.com
```

`--account` names the Claude account it may spend, and it refuses to run under any other. To give it an account of its own without touching your normal sign-in, sign in once to a separate folder:

```bash
CLAUDE_CONFIG_DIR=~/Code/daily-goals-loop/claude claude auth login
```

Then add `--config-dir ~/Code/daily-goals-loop/claude` to `start`.

`start` installs a launchd job that survives crashes and restarts, and removes it when the run ends. After a reboot it waits for you to log in. Keep the Mac plugged in with the lid open: a closed lid sleeps whatever is running.

`npm run loop -- status` says what it is doing, `-- doctor` checks what it needs, `-- once` does a single ticket in the terminal, and `-- reset` forgets the last run. Logs, screenshots and every worker's transcript are under `~/Code/daily-goals-loop`.

`npm run loop:rehearse` runs the driver against a pretend GitHub and a pretend Claude, through every path above, in about 50 seconds. The browser test in it is real and needs Google Chrome.
