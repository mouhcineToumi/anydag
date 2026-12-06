# QA findings — app workflows on `develop` (cd328046)

> **Progress (2026-12-06):** done. 11 findings (F-01…F-11), each with a test, each filed as its own
> issue (#815–#825). The screenshots the findings name, and the visual report built from them, are on
> the branch `qa/app-workflow-testing` (`qa/report/`); `qa/browser/` makes them again (README).

Built from a fresh `origin/develop` (`cd328046`, *feat(tasks): a list drawn as a board (#813)*):
`npm ci`, `npm run checks` green (324 files, 6,224 tests). Journeys are in [`workflows.md`](workflows.md),
the models in [`state-machines.md`](state-machines.md), how to run everything in [`README.md`](README.md).

**Severity:** *high* — data lost or corrupted in normal use; *medium* — wrong state, data hidden
or lost in a plausible case, or a failure the app reports as success; *low* — an edge case, or
bytes changed without changing meaning; *cosmetic* — words or looks only.

**Class** is one of: data loss or file corruption · wrong state or illegal transition allowed ·
async result on the wrong document or a swallowed failure · input coerced instead of refused ·
grammar edge case · layout or accessibility · cosmetic.

Every finding's test is an `it.fails` (`finding(…)` in `qa/finding.ts`): it passes while the bug is
there and turns red the day it is fixed. `QA_SHOW=1 npm run qa -- -t F-` runs them as plain tests
and prints what each got. When they were found no GitHub issue existed for any of them (searched
open and closed issues by the words of each; the related ones are named); each is now filed, and its
test names its issue.

## Summary table

| ID | Journey | Finding | Class | Severity | Issue |
|---|---|---|---|---|---|
| F-03 | J-CONVERT | *Turn into* a note whose frontmatter YAML does not read says "Turned into a task" and leaves a note | swallowed failure | medium | #815, fixed (#845) |
| F-05 | J-NOTES | A note whose properties Obsidian emptied (`---\n---`) hides its text up to the first `---` rule | data hidden (file corruption on read) | medium | #816 (#394, #460 are the BOM half) |
| F-07 | J-TABLES | Deleting a table's last column deletes every row; the confirm says only "and 2 values" | data loss | medium | #817, fixed (#844) |
| F-08 | J-EVENTS | An `until:` before the series starts is accepted, and the event then is on no day at all | input coerced instead of refused | medium | #818, fixed (#864) (#313 is the feature) |
| F-09 | J-SYNC | After renames on two devices, a document's id can be on no file: its `dag:` links dangle | data loss (references) | medium | #819 (#18 closed, a flake) |
| F-04 | J-TASKS | Two parent / blocked-by writes at once can make a loop the app refuses one at a time | illegal transition allowed | low | #820, fixed (#869) |
| F-11 | J-BOARDS | A stray backtick in a diagram swallows the next line; later errors land a line early | grammar edge case | low | #821, fixed (#870) (#437, #442 are other cascades) |
| F-02 | J-CONVERT | *Turn into a note* that empties the frontmatter turns a comment into a heading, or a body rule pair into frontmatter | file corruption | low | #822, fixed (#871) |
| F-06 | J-TABLES | A cell typed with `<br>` or `\|` reads back changed | input coerced | low | #823, fixed (#872) |
| F-01 | J-CONVERT | Turned into a note and back is not byte for byte for app-made projects, and for tasks written in another order | file bytes changed on save | low | #824 |
| F-10 | J-SHELL | On a phone, "All tasks · 3 open" counts tabs, and reads as three open tasks (there are four) | cosmetic | cosmetic | #825, fixed (#865) |

## Findings

### F-03 — *Turn into* on a note whose frontmatter does not read says it worked, and did not

- **Journey:** J-CONVERT (SM-KIND, note → task).
- **Steps:** a note `Budget Q1.md` holding `---\ntitle: Budget: Q1\n---\nNumbers for the first quarter.\n`
  (a colon in a title: YAML cannot read it; Obsidian writes such titles). Open it, ⋯ → *Turn into a task*.
- **Expected:** a task (the kind and state lines in readable frontmatter), or a refusal that says the
  properties cannot be read.
- **Actual:** the server writes `kind: task` and `state: inbox` into the unreadable block, answers
  200, and the page says *Turned into a task: Budget Q1 · Undo*. The file is still read as a note: no
  number is given, it is in no task list. The same for *an event* and *a project*.
- **Class / severity:** swallowed failure / medium — the app reports success for a change that did
  not happen, on a kind of file Obsidian users have.
- **Test:** `qa/server/turn.test.ts` › *F-03*, through the route (it was `qa/props/turn.test.ts`); browser: `qa/browser/journeys.mjs` (screenshots
  `j-f03-menu.png`, `j-f03-after.png`). Smallest: `turnInto("---\ntitle: Budget: Q1\n---\n", "task", ctx)` reads as `note`.
- **Where:** `server/routes/turn.ts` `turn()` writes whatever `turnInto` gives and never checks
  `kindNow(out) === to`; the page also does not say the frontmatter is unreadable.
- **Issue:** #815, fixed by #845; its test is now a plain one.

### F-05 — An emptied Obsidian properties block hides the text under it

- **Journey:** J-NOTES (SM-DOC, open).
- **Steps:** a note `---\n---\n# Meeting\nAgenda: budget\n\n---\n\nMore text after the rule.\n`
  (Obsidian leaves `---\n---` when every property is removed). Open it.
- **Expected:** an empty frontmatter block; the heading, the line and the rule shown.
- **Actual:** the editor shows only *More text after the rule.* `# Meeting` and `Agenda: budget`
  are read as frontmatter (`{Agenda: "budget"}`) and are not on screen; the note's properties say
  `Agenda: budget`. The bytes are still in the file, but a person cannot see or edit them, and a
  properties writer edits that block.
- **Class / severity:** data hidden (corruption on read) / medium.
- **Test:** `qa/props/front.test.ts` › *F-05*; screenshot `note-obsidian-1280.png`.
- **Where:** `BLOCK` in `src/note/front.ts` needs a line between the two `---` lines, so `---\n---`
  never matches as an empty block and the lazy match runs on to the next `---` line.
- **Issue:** #816.

### F-07 — Deleting a table's last column deletes every row

- **Journey:** J-TABLES (SM-DOC, table ops).
- **Steps:** a table with columns *Name*, *Stage* and two rows. Column menu → *Delete column…* →
  *Delete it and 2 values* on *Name*, then the same on *Stage*.
- **Expected:** the last column refused, or the rows kept (their ids are what links and agents name).
- **Actual:** *2 rows* becomes *0 rows* and *This tab has no columns yet.*; the confirm said only
  "Delete it and 2 values". Adding a column back gives an empty table. Through MCP or the CLI the
  same op list (`removeColumn` × 2) is accepted with `ok: true`.
- **Class / severity:** data loss / medium (whether the page's undo brings the rows back was not checked).
- **Test:** `qa/props/table-model.test.ts` › *F-07*; screenshots `j-f07-before.png`,
  `j-f07-confirm-last.png`, `j-f07-after.png`.
- **Where:** `removeColumn` in `src/table/write.ts` rewrites the grid with no columns, which writes no rows.
- **Issue:** #817, fixed by #844; its test is now a plain one.

### F-08 — An `until` before the start is accepted and the series vanishes

- **Journey:** J-EVENTS (SM-EVENT).
- **Steps:** a weekly event starting Mon 7 Dec 2026 09:00. `POST /__board/event {name, until: "2026-11-01"}`
  (what MCP `event_set` sends).
- **Expected:** 400, as an end before the start is; or at least the first occurrence kept.
- **Actual:** 200, `until: 2026-11-01` written, and the calendar shows the event on no day — not
  even Mon 7, its own start. The week said *09:00 Standup · Weekly* before and *Nothing yet* after.
- **Class / severity:** input coerced instead of refused / medium.
- **Test:** `qa/server/events.test.ts` › *F-08*; screenshots `j-f08-before.png`, `j-f08-after.png`.
- **Where:** `eventCheck` in `server/routes/docs.ts` checks end before start but not `until` before start.
- **Issue:** #818, fixed by #864; its test is now a plain one.

### F-09 — Sync: renames on two devices can leave a document's id on no file

- **Journey:** J-SYNC (SM-SYNC).
- **Steps:** the existing convergence harness on fresh seeds:
  `ANYDAG_API_SEEDS=1000 ANYDAG_API_SEED_FROM=20000 npx vitest run api/test/converge.test.ts -t "holds on"`.
  4 of 1,000 fail; each replays alone, deterministically: `ANYDAG_API_SEED=20633 npx vitest run api/test/converge.test.ts`
  (also 20170, 20259, 20590). Seeds 5000–5149 all passed.
- **Expected:** the harness's third rule: no `dag:` link to an id nothing carries unless a step deleted it.
- **Actual:** e.g. seed 20633: `notes/draft.md links dag:ctkekypksp, which no file carries`. Every
  failing seed has a rename of the file that carries the id — two devices renaming the same file
  while unwatched (20633: `log.md → notes/draft.md` on C, `log.md → plan.md` on A), or a case-only
  rename (20590: `notes/ideas.md → notes/Ideas.md`), or a rename, a trash and a re-create (20170,
  20259). The bytes converge and no token is lost; the link's target is.
- **Class / severity:** data loss (references) / medium — rare (0.4% of random schedules) but silent,
  and links break in every vault.
- **Test:** `qa/phase2/sync.test.ts` › *F-09*, the convergence harness on the four seeds above (the
  steps are printed on failure). Phase 2: out of the gate unless `QA_PHASE2=1` (README).
- **Issue:** #819 (#18, closed, was a flake of the same harness).

### F-04 — Two relation writes at once can close a loop

- **Journey:** J-TASKS (SM-TASK).
- **Steps:** tasks #1 and #2. At the same moment: `POST /__board/task/blocked-by {name: #1's, by: 2}`
  and `{name: #2's, by: 1}` (the same with `/task/parent`).
- **Expected:** one 200, one 400 `cycle` — what each gets when sent one after the other.
- **Actual:** both 200: #1 waits on #2 and #2 on #1 (or each is the other's parent).
- **Class / severity:** illegal transition allowed / low — reproduced every time in-process (the
  server's own routes, `app.request`); over HTTP against `npm run dev`, 0 of 20 tries, so it needs
  two writers inside one request's await (an agent and the page, two agents).
- **Test:** `qa/server/tasks-model.test.ts` › *F-04* (also with `ANYDAG_TEST_WATCH=1`).
- **Where:** `relate` in `server/routes/relations.ts` checks the loop against the listing read
  before its `recompute`, so the other write is not seen.
- **Issue:** #820, fixed by #869 (a vault's relation writes run one after the other, and the walk
  reads each task on the chain from its file); its test is now a plain one.

### F-11 — A stray backtick swallows the next line of a diagram

- **Journey:** J-BOARDS.
- **Steps:** a `flow` fence `step a "A"` / `` ` `` / `step b "B"` / `a --> b`.
- **Expected:** an error on line 2; `b` declared; the edge drawn.
- **Actual:** `step b` is never declared, and the edge's `E_UNKNOWN_ID` is reported on line 3
  though the edge is on line 4; every later line number is one early. In `erd`, the entity under the
  backtick vanishes with only *unexpected text* on line 1.
- **Class / severity:** grammar edge case / low — agents write backticks.
- **Test:** `qa/props/grammar.test.ts` › *F-11*.
- **Where:** `src/dsl/tokenizer.ts` (the backtick run): it stops at `\n`, then `i++` steps over the
  newline without counting the line or emitting the statement's end.
- **Issue:** #821, fixed by #870 (an unclosed backtick ends at its line and reports `E_UNTERMINATED_STRING`); its test is now a plain one. #437 and #442 are other cascades.

### F-02 — *Turn into a note* that empties the block changes what the rest means

- **Journey:** J-CONVERT.
- **Steps:** (a) a task `---\nkind: task\n# from my template\n---\nBody\n` → *Turn into a note*;
  (b) a task `---\nkind: task\n---\n---\nkey: value\n---\nText\n` → *Turn into a note*.
- **Expected:** only the kind line goes.
- **Actual:** (a) the result `---\n# from my template\n---\nBody` is no longer frontmatter (YAML reads a
  lone comment as nothing), so the comment becomes a heading in the note; (b) the emptied block is
  removed and the body's own `---` pair becomes the frontmatter: `key: value` disappears from view.
- **Class / severity:** file corruption / low (needs a comment or a rule in that place).
- **Test:** `qa/props/turn.test.ts` › *F-02*, *F-02b* (found by P1/P4 on generated files).
- **Where:** `toNote` in `src/note/turn.ts` took the kind line out whatever the rest then read as.
- **Issue:** #822, fixed by #871: where taking the line out would change the body, it is rewritten
  `kind: note` and the block stays one. Its tests are now plain ones; F-02b holds that `key` is not
  read and the body is the same bytes, since the block now reads `{kind: "note"}`.

### F-06 — A cell typed with `<br>` or `\|` reads back changed

- **Journey:** J-TABLES.
- **Steps:** set a cell to `Use <br> for a break`, or to `C:\path \| not a pipe`.
- **Expected:** the text as typed.
- **Actual:** `Use ⏎ for a break` (a line break) and `C:\path | not a pipe` (the backslash gone).
- **Class / severity:** input coerced / low.
- **Test:** `qa/props/table-model.test.ts` › *F-06* (found by T1); T1's values now include `<br>`, `\|` and a backslash before a break.
- **Where:** `cellSource` / `cellText` in `src/table/parse.ts` escape `|` and line breaks but not a
  literal `<br>` or backslash.
- **Issue:** #823, fixed by #872; its test is now a plain one. A literal `<br>` is written `\<br>`, and `spec/table.md` (*Cells*) holds the rule. The `\|` half was the test's own second `cellText` over `Row.cells`; the writer already round-tripped it.

### F-01 — Turned into a note and back is not always the same bytes

- **Journey:** J-CONVERT. The doc promises *a task turned into a note and back is the same file, byte for byte*.
- **Steps:** a project made by the app (`projectText`: `title`, `kind: project`, `state`, `target`) →
  *Turn into a note* → *Turn into a project*. Or a task written `kind`, `state`, `number` in that order.
  Or `kind: Task`.
- **Expected:** the same file.
- **Actual:** the kind line comes back at the end of the block (projects, and tasks whose `kind:` was
  not right above `number:`), and `Task` comes back `task`. Events are fine: they keep a `kind: note` line in place. Meaning
  is kept; a sync or `git diff` sees a change. Tasks the app made round-trip exactly (held by P2).
- **Class / severity:** file bytes changed on save / low.
- **Test:** `qa/props/turn.test.ts` › *F-01*, *F-01b*.
- **Where:** `withKind` in `src/note/turn.ts` puts a returning kind line above `number:` or at the end.
- **Issue:** #824.

### F-10 — "3 open" on a phone counts tabs, beside "All tasks"

- **Journey:** J-SHELL, at 390 px.
- **Steps:** open All tasks on a phone-width window with three tabs open.
- **Expected:** a count that says what it counts.
- **Actual:** the header reads **All tasks 3 open**; the list under it has four open tasks. The
  number is the window's folded tabs (`WindowRow`, `{count} open`).
- **Class / severity:** cosmetic.
- **Test:** `qa/ui/window-row.test.ts` › *F-10*; screenshot `tasks-all-390.png` (from
  `qa/browser/survey.mjs`).
- **Issue:** #825, fixed by #865; its test is now a plain one.

## Also seen (not new, or not a bug)

- **#452 may be stale:** axe found **no** critical or serious violation on any of 19 pages at 1280 px,
  Calendar and Tasks included (`qa/report/survey.json`). Worth re-checking before working it.
- **#564** (the logs question cuts off "Never your files or names") is still visible (`j-f07-after.png`).
- A hand-written task whose `week:` and `day:` disagree is listed in two weeks (seeded by me, not a
  state the app writes: the plan route takes the day off when the week does not hold it).
- Over HTTP the server serialised the F-04 race in 20 of 20 tries; the in-process race is real but
  narrow.

## Summary

**Covered.** 16 of 21 journeys: file formats for notes, tasks, events, projects and tables (the
`turnInto` writers, the note editor's span map and `merge3`, table ops, the frontmatter reader);
the task state machine, relations, numbers, planning and trash through the real routes; repeats
and occurrences against an independent walk, across DST; event inputs; the grammars of 12 diagram
types; sync convergence on 1,150 new seeds; 19 pages at two widths in a real browser with axe and
console checks; four findings driven in the UI with before and after screenshots.

**Not covered.** Kept views (J-VIEWS), other calendars (J-CALENDARS), tags (J-TAGS), quizzes
(J-QUIZZES), the Assistant and models (J-ASSIST, needs a model login); the board canvas's gestures,
layout and export; the desktop shell; reminders firing; multi-vault; the e2e suite in Docker (CI
runs it on every merge).

**Which method found the most per hour.**

| Method | Time (about) | Findings | Per hour |
|---|---|---|---|
| Running the existing sync harness on new seeds | 0.25 h | 1 (F-09) | 4 |
| Grammar fuzzing (G1–G3) | 0.3 h | 1 (F-11) | 3 |
| Property tests on file formats and pure writers (turn, front, table ops, note body, series) | 2 h | 6 (F-01, F-02, F-03, F-05, F-06, F-07) | 3 |
| Route-level tests and model-based sequences | 1.25 h | 2 (F-04, F-08) | 1.6 |
| The app in a browser (survey + journeys) | 1.25 h | 1 new (F-10); confirmed F-03, F-05, F-07, F-08 visibly | 0.8 new |

Property tests on the pure writers paid most for the work, with the existing harnesses run on new
seeds close behind for almost no work. The browser found little that was new but turned four
findings into something a person can see.

**What to add next.** (1) Run the convergence harness on 10,000 seeds nightly and shrink F-09 to
its smallest schedule. (2) Point the table model at quizzes (`applyQuizOps`) and at kept views and
tags, the journeys with no test. (3) A generated-file round trip through the store (`/__board/put`
and back) for every kind, with BOM and CRLF, to hold *what the store writes is LF with no BOM* and
*opening writes nothing*. (4) Concurrency as a property: two random route calls at once against the
in-process server, checking the same invariants (it found F-04 in minutes). (5) A refusal sweep: every
route given each field's wrong type and out-of-range value (it found F-08; #425 and #556 are the same family).

## Route properties (#837)

Found by PR14, PR18 and PR19 over every write route in `docs/api/local.openapi.json`
(`qa/server/stale.test.ts`, `refuse.test.ts`, `mcp.test.ts`) on `develop` at `70e8fb5e`. Numbered from
F-40 because other branches were taking numbers from F-12 up at the same time. PR19 (MCP does what
the page does) found F-48.

| ID | Property | Finding | Class | Severity | Issue |
|---|---|---|---|---|---|
| F-40 | PR14 | Two writes to an event at once under one base both land | wrong state allowed | medium | #907 |
| F-41 | PR14 | Two renames of a project at once leave its tasks naming a title it no longer has | data hidden | medium | #908 |
| F-42 | PR14 | A copy made while its folder moves or goes answers 404, and is made | a failure reported for a success | low | #909 |
| F-43 | PR18 | A body field of the wrong type is read as text and written with (`name: false` makes `false.md`) | input coerced instead of refused | medium | #910 |
| F-44 | PR18 | A name left out of a body is a 404 for `` or `[object Object]`, not a 400 | input coerced instead of refused | low | #911 |
| F-45 | PR18 | Five routes answer a 400 their OpenAPI row does not list | wrong contract | low | #912 |
| F-46 | PR18 | A vault path too long for the disk is a 500 | swallowed failure | low | #913 |
| F-47 | PR18 | A folder made where a file is, or a name through a file, is a 500 | swallowed failure | low | #914 |
| F-48 | PR19 | A task set to a project no note has: the route writes it, `task_set` refuses it | wrong state allowed | low | #918 |

### F-40 — Two writes to an event at once under one base both land

- **Steps:** `Events/e.md`, a series; at once, `POST /__board/event {name, where: "Room 9", base}` and `{name, remind: "30m", base}`, one `base`.
- **Expected:** 200 and 409, the 409 with the first's text. **Actual:** 200 and 200. The same with any other based write to the file at once.
- **Where:** `server/routes/docs.ts`, `/__board/event`: `base` is checked once, then the write goes through `recompute`, which redoes it on the text there by then.
- **Test:** `qa/server/stale.test.ts` › *F-40*; the PR14 run keeps the pair out (`eventRace`). **Issue:** #907.

### F-41 — Two renames of a project at once leave its tasks out of it

- **Steps:** `Projects/Launch.md` and a task with `project: Launch`; at once, two retitles of the project (or `project/rename`).
- **Expected:** the task names the title the project ends with. **Actual:** the task names the first title; the project has the second.
- **Where:** each rename rejoins the tasks from the title it read; the second finds none under `Launch`.
- **Test:** `qa/server/stale.test.ts` › *F-41*; kept out of the PR14 run (`projectRace`). **Issue:** #908.

### F-42 — A copy made while its folder moves says it failed, and is made

- **Steps:** `Tasks/t.md`; at once, `rmdir Tasks` (recursive) or `mvdir Tasks → Done`, and `duplicate Tasks/t → Tasks/t-copy`.
- **Expected:** 200, or a refusal and no copy. **Actual:** 404 "no note `Tasks/t-copy`"; the copy is in the trash, or at `Done/t-copy.md`.
- **Where:** `/__board/duplicate` reads the copy back after writing it; the folder moved in between.
- **Test:** `qa/server/stale.test.ts` › *F-42*; kept out of the PR14 run (`copyRace`). **Issue:** #909.

### F-43 — A body field of the wrong type is read as text and written with

- **Steps:** `create {name: false}` makes `false.md`; `rename {to: []}` renames to `Untitled`; `rename {name: ["Notes/a"]}` renames `Notes/a`; `mkdir {name: false}`. Other fields are dropped (`follow: 0`, `forget: []`, `x: []`, `kind: null`).
- **Expected:** a 400 naming the field, nothing written. **Actual:** 200, and the file written as the coerced value says.
- **Where:** `server/schema/fields.ts` declares these fields `kept`, so `bodyAs` does not check them; handlers read them with `str()`/`String()`.
- **Test:** `qa/server/refuse.test.ts` › *F-43*; the PR18 run lets a wrong-typed field be taken, but never with a 5xx, and a refusal must write nothing. **Issue:** #910.

### F-44 — A name left out of a body is a 404 for ``, not a 400

- **Steps:** `delete {kind: "board"}` → 404 "no board ``"; `task/log {name: {}}` → 404 "no note `[object Object]`"; on about twenty routes.
- **Expected:** a 400 naming the field. **Actual:** a 404 naming a document. Nothing written.
- **Where:** as F-43.
- **Test:** `qa/server/refuse.test.ts` › *F-44*; the PR18 run lets a left-out name be a 404 (`NAMING`). **Issue:** #911.

### F-45 — Five routes answer a 400 their OpenAPI row does not list

- **Steps:** a body of `{` (or `[]`, `null`, `42`) to `trash/restore`, `trash/delete`, `components/delete`, `calendars/read`, `calendars/remove`.
- **Expected:** the 400 in each row. **Actual:** a 400 the document does not list; `answers.setup.ts` throws on it.
- **Test:** `qa/server/refuse.test.ts` › *F-45*; the PR18 run puts the 400 back for these five (`UNLISTED_400`). **Issue:** #912.

### F-46 — A vault path too long for the disk is a 500

- **Steps:** `vaults/open {path: <300 characters>}`, or `vaults/create {parent: <300 characters>}`.
- **Expected:** a 400 in words. **Actual:** 500 "Internal Server Error" (`ENAMETOOLONG`).
- **Where:** `server/routes/vaults.ts` stats the path without catching it.
- **Test:** `qa/server/refuse.test.ts` › *F-46*; kept out of the PR18 run (`tooLong`). **Issue:** #913.

### F-47 — A folder made where a file is, or a name through a file, is a 500

- **Steps:** `mkdir {name: "f.pdf"}` where `f.pdf` is a file; `mkdir`, `mvdir`, `create`, `rename` to `f.pdf/x`.
- **Expected:** a 409 in words, as `mvdir {to: "f.pdf"}` already gives. **Actual:** 500 (`EEXIST`, `ENOTDIR`).
- **Where:** `server/routes/folders.ts` and the store's writes do not catch either.
- **Test:** `qa/server/refuse.test.ts` › *F-47*; kept out of the PR18 run (`throughAFile`). **Issue:** #914.

### F-48 — A task set to a project no note has: the route writes it, `task_set` refuses it

- **Steps:** rename `Projects/Launch` to `Liftoff`; then `POST /__board/task {name: "Tasks/u", project: "Launch"}`, and `task_set` with the same.
- **Expected:** the two answer alike. **Actual:** the route writes `project: Launch`, a project no note has; the tool refuses "no project `Launch`". A page whose picker is stale writes it.
- **Where:** `server/routes/docs.ts`, `/__board/task`, writes `project` as given; `server/mcp/tools.ts`, `projectLine`, resolves it first.
- **Test:** `qa/server/mcp.test.ts` › *F-48*; the PR19 run keeps the sequence out (`projectGone`). **Issue:** #918.
