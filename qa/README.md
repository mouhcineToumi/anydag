# `qa/` — testing AnyDag the way a person uses it

The QA baseline (#814): property and sequence tests over the product's promises, the findings they
made, and how a new one is handled. The findings are in [`findings.md`](findings.md), the journeys in
[`workflows.md`](workflows.md), the models in [`state-machines.md`](state-machines.md).

## The suite

Vitest, with the unit suite's config: its aliases, workers and setup files, so every answer of the
local server a `qa/server/` test asks for is held to its OpenAPI document too. **It is part of the unit
suite**: `vitest.config.ts` includes `qa/**/*.test.ts`, so `npm test` and `npm run checks` run it, in
the same workers, which have already imported what it imports — the server, the grammars, BlockNote.
`npm run qa` runs it alone (`qa/vitest.config.ts`).

| File | What it holds | Journey |
|---|---|---|
| `props/turn.test.ts` | *Turn into*, P1–P4 over generated files (BOM, CRLF, key order, comments, block lists, unicode, `---` in the body); F-01, F-02 | J-CONVERT |
| `server/turn.test.ts` | *Turn into* through the route; F-03, fixed | J-CONVERT |
| `props/front.test.ts` | where frontmatter ends; F-05 | J-NOTES |
| `props/note-body.test.ts` | the note editor through headless BlockNote: N1 untouched = same bytes, N2 one paragraph retyped, N3 `merge3` | J-NOTES |
| `props/table-model.test.ts` | table op sequences against a model, T1–T4; F-06, F-07 (fixed) | J-TABLES |
| `props/save-model.test.ts` | SM-SAVE: the note, quiz and table save loops and the event row against one model, P1–P4, on a fake server whose answers fast-check's scheduler orders; #583, #584, #588, #450, F-12–F-16 | J-NOTES, J-TABLES, J-QUIZZES, J-EVENTS |
| `props/series.test.ts` | repeats against an independent walk, O1–O3, DST | J-EVENTS |
| `props/grammar.test.ts` | 12 grammars on generated sources, G1–G3; F-11 | J-BOARDS |
| `server/tasks-model.test.ts` | random task actions through the real routes, invariants I1–I5; F-04 | J-TASKS, J-PLAN |
| `server/events.test.ts` | event inputs and *this one* through the routes; F-08, fixed | J-EVENTS |
| `ui/window-row.test.ts` | the window row folded on a phone; F-10, fixed | J-SHELL |
| `phase2/sync.test.ts` | the convergence harness on the seeds that broke it; F-09. **Not in the gate** — see *Phase 2* | J-SYNC |

```sh
npm run qa                                    # the suite alone, at the gate's count and seed
npm run qa -- qa/props/turn.test.ts           # one file
QA_SHOW=1 npm run qa -- -t F-                 # the findings as plain tests, to read what each one got
ANYDAG_TEST_WATCH=1 npm run qa -- qa/server   # the server tests on a watched vault, as `anydag serve` runs
```

## Run counts and seeds

Decisions QP1 and QP2 of #814. Two environment variables, read once by the vitest config
(`qa/env.ts`) and printed at the top of every run:

| | `QA_RUNS` | `QA_SEED` | Where |
|---|---|---|---|
| **The gate** | 100 | 827, fixed | `npm run checks` (the commit hook and CI's `unit` job), `npm test`, `npm run qa` |
| **Deep** | 10,000 | `random`: drawn per run, printed | `npm run qa:deep`; the nightly and a release (`checks.yml`'s `qa` job, with the seed in the run summary) |

- **The gate's seed is fixed** so that a pull request never fails on a case its change did not reach:
  the same 100 cases run on every branch, and a case that fails there fails on `develop` too, until a
  change fixes it or breaks it.
- **The deep run's seed is random** so that every night looks at cases no pull request has run.
- **Each property runs its share of `QA_RUNS`** (`runs(share)` in `qa/runs.ts`). Most take all of it.
  Two whose one case is slow take less, so the fast tier stays around half a minute, and each says
  why beside its `numRuns`:

  | Property | Share | In the gate | Deep | One case |
  |---|---|---|---|---|
  | `series` O3b, a daily series with an offset over a year, in two zones | 0.1 | 10 | 1,000 | about 60 ms |
  | `tasks-model` I1–I5, up to 25 actions through the routes | 0.2 | 20 | 2,000 | about 50 ms |

- **A property's time limit** grows with the count (`LIMIT` in `qa/runs.ts`): a minute at 100, 200 ms
  a case past it. At 10,000 the job's own limit, half an hour, is the one that counts; a full run
  takes about a minute and a half.
- **To run the same cases again**, pass the two numbers a run printed: `QA_RUNS=10000 QA_SEED=1234567
  npm run qa`. A seed draws the same cases in the same order whatever the count; the count says how
  far into them a property goes, so a case found at the 3,184th needs at least that many. The version
  of fast-check is part of it too, which is why it is pinned exactly in `package.json`.

## A counterexample

Decision QP3 of #814. When a property fails — in the nightly, in a release, or on your machine with a
deeper count — fast-check prints the seed, the path and the **shrunk** case: the smallest input it
found that still breaks the property, e.g.

```
Property failed after 3184 tests
{ seed: 1234567, path: "3183:2:0:1", endOnFailure: true }
Counterexample: [["---\r\nkind: task\r\n---\r\n",{…}],"note"]
Shrunk 14 time(s)
```

1. **Reproduce it.** `QA_RUNS=<count> QA_SEED=<seed> npm run qa -- <file>` fails the same way. Read
   the shrunk case until you can say what is wrong in one sentence: that sentence is the finding.
2. **File the issue**, as #815–#825 are: `type: bug`, `qa: baseline`, a severity, an `area:`, an
   `agent:` tier and `status: triage`, in the milestone *QA baseline*. Give it the seed, the run count,
   the shrunk case and the property it broke, and add it to [`findings.md`](findings.md) with the
   next `F-nn`.
3. **Commit the case as a fixed test**, beside the property, in that file's `findings` block:
   `finding("F-nn", <issue>, "<what must hold>", () => { … })` (`qa/finding.ts`). It is an `it.fails`:
   it passes while the bug is there, so the gate stays green, and it names its issue. Write the
   shrunk input out literally — the test must not depend on the seed — and check that it fails for the
   reason you filed, not on a typo: `QA_SHOW=1 npm run qa -- -t F-nn` runs it as a plain test.
4. **Keep the property running past it.** If the property would keep failing on the same case, add
   an `fc.pre(…)` or narrow its generator, with a comment naming the finding (`/* F-11: … held below */`),
   so the property goes on looking for other bugs. Remove it when the finding is fixed.
5. **The fix turns `finding(…)` into a plain `it(…)`**, in the pull request that fixes the issue,
   and drops the property's `fc.pre` — the `it.fails` going red is what tells it to.

A fixed seed is never moved to make a gate green. If the gate's own 100 cases find a bug, the pull
request that found it files it and commits it as above.

## The findings

| Finding | Issue | Test | State |
|---|---|---|---|
| F-01 | #824 | `props/turn.test.ts` | `it.fails` |
| F-02 | #822 | `props/turn.test.ts` | `it.fails` |
| F-03 | #815 | `server/turn.test.ts` | fixed (#845): a plain test |
| F-04 | #820 | `server/tasks-model.test.ts` | `it.fails` |
| F-05 | #816 | `props/front.test.ts` | `it.fails` |
| F-06 | #823 | `props/table-model.test.ts` | `it.fails` |
| F-07 | #817 | `props/table-model.test.ts` | fixed (#844): a plain test, and T1–T4 expect the refusal |
| F-08 | #818 | `server/events.test.ts` | fixed (#864): a plain test |
| F-09 | #819 | `phase2/sync.test.ts` | `it.fails`, phase 2, out of the gate |
| F-10 | #825 | `ui/window-row.test.ts` | fixed (#865): a plain test |
| F-11 | #821 | `props/grammar.test.ts` | `it.fails` |
| F-12 | #884 | `props/save-model.test.ts` | `it.fails` |
| F-13 | #885 | `props/save-model.test.ts` | `it.fails` |
| F-14 | #886 | `props/save-model.test.ts` | `it.fails` |
| F-15 | #887 | `props/save-model.test.ts` | `it.fails` |
| F-16 | #888 | `props/save-model.test.ts` | `it.fails`, three (quiz, table, note) |
| F-17 | #889 | `props/save-model.test.ts` | the note's loop and the event row run as pinned copies (`PINS`) |
| SM-SAVE | #583, #584, #588, #450 | `props/save-model.test.ts` | `it.fails`, filed before the model found them |

## SM-SAVE — the save loop (#834)

`qa/state-machines.md` will hold it once #826 writes the agreed machines in; until then, the states as
`props/save-model.test.ts` has them. One machine for the note, the quiz and the table (decision Q7):

| State | Quiz and table (`DocFileController`) | Note (`NoteView`) | Left by |
|---|---|---|---|
| `loading` | `loading` | `loading` | the first read's answer |
| `saved` | `ready`, not saving, not failed | `ready`, the editor equal to `held` | an edit, an outside write |
| `saving` | `ready`, `saving` | `ready` with a timer or a write out (nothing says so) | the write's answer |
| `failed` | `ready`, `failed` | `failed` (`retrying` or not) | a retry or the next edit that lands |
| `conflict` | `conflict` | `conflict` | *Keep mine*, *Use theirs* |
| `problem` | `problem` (missing, unreadable, unreachable) | `problem` | *Try again* |
| `deleted` | — (a delete is `problem: missing`) | `deleted` | — |

**The model** is what the file holds (`FakeServer`), what the editor shows (and the conflict view), and
what was typed: every token the person typed and has not given up with *Use theirs*. **The events** are
a person typing (the way that kind's form builds an edit), *Keep mine*, *Use theirs*, time passing,
another writer changing or deleting the file, and the change feed; each request is answered 200, 400,
404, 409 (the merge succeeding or failing), 413, 5xx, dropped, or landed with its answer lost.
**The properties:** P1 what was typed is never lost (after every step); P2 every stop that is not
"saved" is one of the forms (`failed`, `conflict`, `problem`, `deleted`); P3 at a stop, a screen that
differs from the file is one of those forms; P4 with the server healthy again, answering the question
and typing once more ends saved, or on the card of a file that is gone. The event row (#809, which
replaced #611's card) saves once through `/__board/create`, not through this loop, and is held to
P1, P2 and P4 on the same server: #611 does not reproduce there.

A case that breaks a property the way a held finding does is skipped (`HELD`, with `fc.pre`), so the
property runs past it; `QA_SAVE_FIND=<finding>` holds every one but that one, to see it shrunk. The
gate's 100 cases reach #583, #450 and F-12–F-15; #584, #588 and F-16 need the deep run's count.

## Phase 2

Sync and the server features are tested after this baseline (#840). Until then:

- `qa/phase2/` is out of every run unless `QA_PHASE2=1`: `QA_PHASE2=1 npm run qa -- qa/phase2`. It holds
  F-09's four seeds of the convergence harness, as `it.fails`.
- `api/test/converge.test.ts` keeps its own counts (10 seeds in `npm test`, 100 under
  `npm run api:converge` in the nightly), and the 10,000-seed run waits for phase 2.

```sh
ANYDAG_API_SEEDS=1000 ANYDAG_API_SEED_FROM=20000 npx vitest run api/test/converge.test.ts -t "holds on"
ANYDAG_API_SEED=20633 npx vitest run api/test/converge.test.ts      # one failing seed, with its steps
```

## The app in a browser

Outside the gate, run by hand. Against `npm run dev` on a seeded scratch vault (never `boards/local/`),
on ports of its own:

```sh
node qa/browser/seed.mjs /tmp/qa-vault                       # an empty folder
ANYDAG_API_PORT=3691 ANYDAG_PORT=3591 ANYDAG_HOME=/tmp/qa-home ANYDAG_VAULT=/tmp/qa-vault \
  bash scripts/dev.sh --strictPort
BASE=http://127.0.0.1:3591 node qa/browser/survey.mjs      # read-only: 19 pages × 2 widths, axe, console
BASE=http://127.0.0.1:3591 node qa/browser/journeys.mjs    # WRITES: drives F-03, F-07, F-08, F-04
```

They write `qa/report/shots/*.png`, `qa/report/survey.json` and `qa/report/journeys.json`, which git
ignores. Nothing compares the screenshots with a baseline — that is `npm run e2e:docker`'s job.
