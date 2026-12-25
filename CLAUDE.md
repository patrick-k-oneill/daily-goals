@AGENTS.md

# daily-goals

Expo (SDK 57) React Native + TypeScript app — one codebase for web, iOS, and Android. A digital version of Patrick's legal-pad ritual: Daily/Weekly/Annual goals with multi-check goals, and a morning Gratitude Journal written about the previous day.

## Commands

- `npm run web` — dev server in the browser; `npm run ios` / `android` — build the native dev client and launch it on a simulator (Node ≥ 20.19.4; `.nvmrc` pins v22)
- `npm run check` — the commit-point gate: typecheck, eslint + prettier on changed files, jest, `react-doctor --scope changed` (see Commit points)
- `npm run check:all` — typecheck + lint + tests + format check over the whole tree (what CI runs)
- `npm test`, `npm run lint`, `npm run typecheck`, `npm run format`

## Architecture

- `src/app/` — expo-router routes only; keep them thin (compose feature components, no logic).
- `src/features/<feature>/` — `types.ts`; `logic.ts`, the module's core: pure transitions and queries over plain data with `today` and timestamps injected, unit-tested at that interface; `store.ts`, a thin zustand `persist` binding with one action per transition; `components/`.
- `src/components/ui/` — design-system primitives (Screen and its fixed header slot, SectionHeader, PageHeader, Popover, the settings list, ToggleSwitch, the inline form kit: InlineForm, FormInput, FormActions, AddLine, and ListTextInput, the bulleted multiline input whose rules live in `list-text.ts`).
- `src/constants/theme.ts` — all design tokens (paper palette, spacing). Never hardcode colors in components; every color exists in light and dark.
- `src/lib/` — `dates.ts` (period keys and formatting), `clock.ts` (`useToday()`, the only render-time source of "today"), `persisted-store.ts` (persistence config and hydration), cross-platform shims (confirm, haptics).
- Persistence is zustand `persist` over AsyncStorage, configured once in `src/lib/persisted-store.ts`; the root layout gates first render on every store having rehydrated.
- Tests exercise the `logic.ts` interface; `store.test.ts` files are one-test wiring checks. Don't add tests that reach past the interface into private helpers.

## Domain

The domain language lives in `CONTEXT.md` (page, section, period, cadence, template, entry, check, star, reflection date …); use those terms in code and prose. Decisions not to re-litigate are in `docs/adr/`. The purpose, principles and order of play are in `docs/vision.md`; weigh product calls against it.

## Code style

- Write self-explanatory code: clear names and small focused functions over explanatory comments.
- Comment only what the code can't say — intent, non-obvious constraints, deliberate deviations. Keep comments to one or two short lines; no restating what the code does.
- Platform-specific behavior goes in `.web.tsx`/`.web.ts` sibling files (see `pad-file`), or `Platform.select` for small forks.
- React Compiler is enabled — don't add `useMemo`/`useCallback`/`React.memo` for performance.

## Commit points

Before `git commit` or opening a PR, run:

```bash
npm run check
```

It runs typecheck, then eslint and prettier on changed files, the jest suite, and `react-doctor --scope changed`: one PASS/FAIL (or SKIP) line per step, failing output only, plus react-doctor's score and findings. Fix regressions before committing, and report the react-doctor score. Full triage pass, rule explanations, and rule config: see the `react-doctor` skill (`.claude/skills/react-doctor/SKILL.md`).

## Tests

Write tests where there is an independent truth to assert against: transitions and queries in `logic.ts`, period keys and date formatting, row geometry. Markup- or style-only component changes get no test; say so in the build report. Fixtures, examples and doc comments use generic placeholder names, never a real person's or pet's.

## Workflow commands

`/p-ship` (auto: issue → PR), `/p-start` (supervised), `/p-implement` (the build step both call), `/p-pr`, `/p-watch`, `/p-test` (manual test, verdicts on the PR), `/p-ready` (human-gated merge) — see `.claude/commands/`. `/p-ship` and `/p-start` build in a worktree under the session scratchpad, never in this checkout; `/p-pr` and `/p-ship` remove it once the PR exists. The `p-` prefix keeps them from colliding with same-named commands in the user commands folder of whichever Claude Code profile opens this repo, which override project ones. GitHub Issues is the tracker; merging into `main` is always human-gated.

`/p-loop` steers the unattended loop (`npm run loop`), which builds `loop`-labelled issues on its own and merges them into the `loop` branch, never into `main`. How it works and where it stops: `docs/agents/loop.md`. After a change under `scripts/loop/`, run `npm run loop:rehearse`.

## Agent skills

### Issue tracker

GitHub Issues on `patrick-k-oneill/daily-goals`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary — `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Manual testing

A PR that changes a native module, app config, a native dependency or sync is judged on device: `/p-test` records verdicts on the PR, and `/p-ready` refuses to merge without a PASS. See `docs/agents/manual-testing.md`.

### PR review

`bug-reviewer` before the push, Greptile (`greptile-apps[bot]`) after it; config in `.greptile/config.json`. See `docs/agents/pr-review.md`.

### Domain docs

Single-context: `CONTEXT.md` + `docs/adr/` at the repo root, created lazily by `/domain-modeling`. See `docs/agents/domain.md`.
