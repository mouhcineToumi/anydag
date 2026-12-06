# Tasks, projects and the calendar

> A note with `kind: task`, a note with `kind: project` and the `project:` lines that join it, a `tags:` on any document, a note with `kind: event` — a start, an end and a place — and the calendar that draws them; the time-zone rules.

## Tasks

A **task** is a note whose frontmatter says `kind: task` (#716). Beside the kind it has a `number:`,
the vault's count for it (`#31`), a `state:` — one of seven — and may have a `priority:` (`urgent`,
`high`, `medium` or `low`), a `due:` and a `start:` date (`YYYY-MM-DD`), and a `who:`, the agent it
is handed to. Nothing else marks one, and **a `status:` line means nothing any more**. Three design
points: a task is a note with a kind rather than a third kind of file, its card on a board changes
the task's file, and a sidebar row dropped on the canvas places it.

    ---
    title: Ship the pricing page
    kind: task
    number: 31
    state: in-progress
    priority: high
    due: 2026-10-03
    who: claude-code
    ---
    The copy is in [Pricing draft](dag:7q2m9xk4tb).

### A listing that could not be read (#851)

**All tasks, its Inbox and the Calendar are drawn from the listing**, `/__board/list`, and a first
read that fails with no kept copy to draw is said in **the one state form** (`ListNotRead` in
`src/ui/ListProblem.tsx`: *Can't read your tasks* or *Can't read your calendar*, one sentence saying
the server isn't answering and nothing saved is lost, and **Try again**, in the alert role at the top of the reading
column) — never *Reading the tasks…* for good, and never days that say *Nothing yet* as though the vault
were empty. `useBoardList` holds the answer for the window (`failed`, `retry`); `App` provides it through
`ListProblemProvider`, so a page reads it with `useListProblem()` without the flag being passed through
every page between. A kept list that is on screen is not replaced: only the sidebar says a later failure,
over the dimmed rows (*The list is drawn from what this browser kept* in [`sidebar.md`](sidebar.md)). The
Calendar asks nothing of `GET /__board/calendar` — that route is the API's and the MCP tool's; the page
works the same answer out over the listing — so its first read is the listing's.
`e2e/first-read.spec.ts` presses *Try again* on each; `e2e/failure-states.spec.ts` holds the cells.

### The places under Tasks (#724, decision T4.1)

Tasks is one row in the sidebar, and the places inside it are pages of their own: **Inbox**, **This
week**, **All tasks** and **Projects**, then whatever the person pinned under it. The row opens the
module and its twisty folds the places; closed, it is one row. The order and the address of each
place are `src/ui/taskPlaces.ts`'s: `tasks=week` is This week, where the module opens (#726), and
`tasks=1` is All tasks, `tasks=inbox` is Inbox (#725) and `tasks=projects` is Projects (#728). **The
list is typed so a place that has no page is not drawn**, and all four have theirs. The counts beside Inbox and This week are read off the listing the column already holds
(`taskPlaceCount`), so a task caught or made updates them without a reload. A project is pinned from
its row's menu and stored by its note's id, so a rename keeps it; the pinned row opens the project
and unpins itself from its `⋯`. Whether the places are unfolded is `dag:tasks-open`, and the pins
are `dag:tasks-pins`, both in `PREF_KEYS` and never in a vault file. A kept view is a place of the
module too, `tasks=kept-<id>`, pinned or not (*Kept views* below).

**The place is the page, and the header says which.** Each place is a tab of its own and draws the
page header: Inbox says *Inbox* with *2 to decide*, This week says *This week* with the week's count
and span, and All tasks says *All tasks* with *13 tasks, 2 overdue*. There is no *Week*, *Open*, *Done*, *All* switch: #724
removed it, because the places are in the sidebar now.

### The kind, the number, the seven states and who (#716)

- **The kind is its own line** (`src/note/kind.ts`), read before anything else: `task` makes a task,
  `event` an event (#735, *The calendar* below), `project` a project (*Projects*, #719), and any
  other value is the author's. A note becomes a task by gaining
  the line and a note again by losing it, **and nothing else changes**: *Turn into a note* takes the
  kind line alone out, so the state, the number and the rest stay in the file, unread, and *Turn into
  a task* brings the task back as it was, byte for byte (T3.4, *Turn into* below). A note made a task
  with no state of its own lands in Inbox, written (`taskChangeFor`).
- **Seven states, fixed** (T2.2): *Inbox* (captured, not yet decided), *Backlog* (worth doing, not
  now), *Todo* (next), *In progress*, *In review* (the work is back and waits for the person),
  *Done*, *Cancelled*. Done and cancelled are **finished** (`finished` in `src/note/task.ts`): the
  *Done* group in All tasks, never overdue, and on the page a quiet name and a filled mark with no line through it (#664). A missing state, or one that names none of the seven,
  reads as Inbox and its line is left as it is, as an unknown priority is. The order on the page is
  in progress, in review, todo, inbox, backlog, then done and cancelled (`compareTasks`); the board's
  columns are the seven in `STATES`' order, the order the marks fill (#732).
- **A number is given, never chosen** (T2.1, `server/tasknumber.ts`). One count for the vault, kept
  in `.anydag/tasks.json` as `{"last": 31}` so it travels with the folder and syncs (merged by the
  larger `last`, `server/sync/merge.ts`). Every mint reads the file, adds one — above the highest
  number any task in the listing carries, too, so a lost or older count never hands out one in use —
  and writes it back with `writeRawIf` under the sha1 it read, in one synchronous run: two requests
  in this process cannot interleave, and a writer in another process makes the write fail and the
  mint start again. The page and an agent reach the same server, so they never get the same number.
  Minted by `POST /__board/create` for a task text (whatever `number:` it came with), by
  `/__board/duplicate` for a copy, by `/__board/from-template`, by `POST /__board/task` when the task
  it changes has none, and by `POST /__board/task/number` for the task's own page, which writes its
  frontmatter itself. **Never by opening, listing, reading or indexing**: a task written by hand with
  no `number:` has none until someone changes it. Trashing a task, or a folder with tasks in it, keeps
  the count at or above its number first (`keepCounted`), so a number is never given again — not
  after the trash expires either. A new `number:` goes right under the `kind:` line.
- **`#31` names a task** (`TASK_REF` in `src/refs/wikilinks.ts`): `#` and one to nine digits, not
  inside a word, code, a link's text or a wikilink. It is a reference like a wikilink — `refsInMarkdown`
  reports `{id: "", task: 31}` and the index resolves it to the task carrying that number
  (`WikiIndex.task`, the shortest name of two that both do), so the task's *Backlinks* line lists the note.
  The editor holds it as a `ref` with a `task:` href and writes it back as typed. Unresolved, it is
  drawn as the text it is. Typed alone into the find-and-run card (`#31`), the card offers that task
  and Enter opens it.
- **Who** is an agent's name, or none: the person's own. It is written as every YAML reads it back
  (`scalarOf`, the tags writer's rule). `assistant` is the app's own Assistant (#733, *A task handed
  to an agent* below).
- **Where a new task goes.** **A task lands where it was made** (T4.0, `landingOf` in
  `src/note/task.ts`): made from anywhere, in Inbox; made in This week, in Todo and in that week
  (`week:`); made in a project, in that project's Backlog. A task made in no project goes in the
  vault's tasks folder, `Tasks` unless Settings → Files names another (`dag:tasks-folder`, a vault
  preference the server reads for `task_create`). The folder is made by the first task in it, never
  by opening the vault. A task's folder means nothing: moving the file changes nothing about the
  task.
- **A task written before #716** — a `status:` and no kind — is a plain note, or an event when its
  `start:` is a moment, until a person converts the vault (*Converting the old lines*, #722). The app
  never rewrites it.

Names claimed, grepped first: `.anydag/tasks.json`, `dag:tasks-folder`, `data-dag-setting-tasks-folder`,
`data-dag-search-task`, `data-dag-search-task-none`, `data-dag-search-numbered`, `data-dag-task-ref`,
`dag-ref--task`, `data-dag-taskbar-number`, `data-dag-taskbar-who`, `data-dag-taskline-number`, and the
`task:` URL a `#31` link carries.

### Turn into (#721)

**A note, a task, an event and a project turn into each other in one step**, from any kind to any
other (T1.0, T3.0): *Turn into a note*, *a task*, *an event*, *a project* — the three a file is not —
in the page's More menu (`⋯`), in the sidebar row's menu and the Tasks page row's menu, and so in
find and run, which lists the page's `⋯` rows. The rules are `src/note/turn.ts`, format code the
server, the page and the CLI share; the spec is *Turning into another kind* in
[`spec/note.md`](../../spec/note.md).

- **Only the kind changes** (T3.4). The `kind:` line is rewritten where it is, or taken out for a
  note, and every other line stays, unread while it means nothing. **A task turned into a note and
  back is the same file, byte for byte, with the same number**: a kind line that comes back goes
  right above `number:` (where every writer here puts it, since a new `number:` goes under `kind:`).
  Removing the old kind's lines was rejected at T3.4: converting back would be a fresh start.
- **`kind: note`** — where taking the line out would leave a `start:` moment, which a note with no
  kind reads as an event (every event written before #735 is one), the line says `note` instead, and
  `eventOf` reads no event in it. A task with a `start:` date and every event turned into a note keep
  their lines this way, and turn back exactly. Whether that reading of a `start:` with no kind stays is
  the maintainer's (#722, the spec's open question 14); if it goes, `kind: note` is never needed for it.
- **`kind: note`, too, where taking the line out would change the body** (#822): a block left holding
  only a YAML comment is no frontmatter (`front.ts`), so the comment would be a heading in the note;
  and an emptied block is taken out, so a body that opens with its own `---` pair around a mapping
  would have that pair read as the frontmatter, its lines hidden. `toNote` compares the body behind
  the block before and after and keeps the kind line, saying `note`, whenever they differ — so it holds
  whichever way an empty `---` pair is read (#816).
- **What each conversion fills in, only when the file lacks it**: a task gains the vault's next
  number if it never had one (minted once, outside the retries, as `/__board/task` does) and a state
  if it has no `state:` line — Inbox, or Todo from an event (the drawing's rule: an event made a task
  has a day); an event made a task takes the day it starts, in the vault's zone, as `day:` and that
  day's `week:` (`planChangeFor`); a task made an event starts on its day, else its due date, else
  today, at the next whole hour, for an hour — unless it has a `start:` on that day already, an event
  turned into a task and back, which is kept with its end; a note or a project made an event keeps a
  start it has, else starts today at the next whole hour; a note made a project with no state is
  Active, as *Make it a project* made one. A project's own state is kept made a task (a task reads
  `active` as Inbox), and a task's made a project.
- **A task that grew becomes a project**: every listed task whose `parent:` is its number becomes
  the project's task — its `parent:` line goes and its `project:` names the project (`adoptedBy`;
  a milestone of another project goes with it) — and no file moves. A sub-task's own sub-tasks stay
  under it. A project made a task again leaves its tasks naming it, said under their *Project* row.
- **`POST /__board/turn {name, to, base?, week?}`** (`server/routes/turn.ts`; `week` is a note
  dropped on *This week*, *The keys and the drags*) and the MCP tool
  `turn_into {name, to}`. The note's first read is held to `base` when one is sent — a stale one is a
  409 with the text that won — and a conflict after it is recomputed, `/__board/task`'s way; each
  sub-task is written under its own sha1, and one that kept changing is answered in `missed`, the
  tag rename's rule. A project's name another project has is refused (`project-name-taken`). **A
  conversion that would not take is refused before a byte is written** (#815): the route holds what
  `turnInto` returns to the kind asked for, and a note whose frontmatter YAML cannot read
  (`title: Budget: Q1`, a colon in a value, which Obsidian writes) is a 400,
  `properties-unreadable`, whose sentence names the line YAML stops at and, when quoting the value
  is the fix, the line quoted — so the page's notice (*Not turned into a task: …*), the sidebar's, a
  row's and `turn_into` all say it, instead of *Turned into a task* over a file that is still a note.
  The check is the route's, not `src/note/turn.ts`'s; the spec's case `turn-unreadable` holds it. No log
  line is written: a kind changing is none of the log's (#717), and a line would make the round trip
  a different file.
- **Undo is a version of each file** (*Undo* in [`editing.md`](editing.md)). The answer lists every
  file written with the text it held before (`was`) and the sha1 it holds now (`base`); the notice
  *Turned into a task: Plan the launch* (`TurnNotice`, `Shell`'s, fed by the `dag:turned` event so
  every place shares it) has an **Undo** that puts each back with `/__board/put` under that sha1, the
  last first — the note and all its sub-tasks in one step. A file somebody changed since is not
  undone over their change: the notice says it changed since. The note's page sends what it is
  waiting to save first, and adopts the new kind as it adopts any outside write.

Names claimed, grepped first: `POST /__board/turn`, the MCP tool `turn_into`, the event `dag:turned`,
`data-dag-turn-notice`, `data-dag-turn-undo`, `data-dag-task-menu-turn`, the `⋯` rows
`turn-note`, `turn-task`, `turn-event`, `turn-project` (`data-dag-page-more-item`, and
`data-dag-sidebar-menu-item` on a row), and the frontmatter value `kind: note`. The `⋯` rows keep the
hooks of the rows they replaced: `data-dag-note-make-task`, `data-dag-note-make-event`,
`data-dag-taskbar-untask`, `data-dag-eventbar-unevent`, `data-dag-projectbar-unproject`.

### A week, a day, and due is a deadline (#720)

Three lines, each with one job (T3.0–T3.2): **`week: 2026-W49`**, the week a task is planned for;
**`day: 2026-12-04`**, a pick for today inside that week; **`due:`**, a deadline something outside
the person sets — rare, and past it an unfinished task says *Overdue, Tue 1 Dec* in words. A task
has a day, not an hour: a thing with an hour is an event.

- **The week is the calendar's, and a label is an ISO week.** Weeks start on *Weeks start on*
  (`dag:week-start`, the person's). `2026-W49` means **the week that holds ISO week 49's Monday**:
  Monday weeks are ISO's own, Sunday weeks run from the Sunday before that Monday, Saturday weeks
  from the Saturday two days before. Every week of any start holds exactly one Monday, so the label
  never changes when the setting does — only which seven days it holds, and no task loses its week.
  The rule is `src/note/week.ts` once — `weekDays` one way, `weekHolding` the other — held by
  `test/week.test.ts` for all three starts and by `spec/conformance/note/weeks.json`.
- **A day is inside its week** (`planChangeFor` in `src/note/plan.ts`, the page's and the server's):
  a day picks its week too, a week moved away from the day takes the day off, and no week is no day.
  A `day:` written by hand with no `week:` is read as planned for the week that holds it.
- **Carried over is worked out, never stored** (`planOf`). A task planned for a week before this
  one, not finished and not in Backlog, reads as carried, with how many weeks (*Carried from last week*, *Carried 3
  weeks*), until the person keeps it in this week, sends it to Backlog or cancels it — and nothing is
  written to its file until they do. A pick from an earlier day of this week that is not finished
  reads as *Left this week* the next morning, with no write; a pick from a week that ended is carried
  instead. "Today" is the vault's zone's (*The time zone*): `today()` in `src/note/task.ts` reads the
  chosen zone's wall clock now, not the machine's getters, so overdue and the plan agree; the server
  reads `zoneOf(s)` and the person's week start out of the app's preferences (`planNow` in
  `server/routes/week.ts`).
- **Writing it**: `POST /__board/task/plan {name, week?, day?, state?}` (`null` takes a week or day
  line out; a `state` sent with them is written in the same write, #726), recomputed
  over the text that beat it as `/__board/task` is; on the task's own page the panel's *Week* (*This
  week*, *Next week*, *No week*) and *Day* (*Today*, *No day*) rows write through the note's own save,
  the same `planChangeFor` first. `withTask` writes the two lines after the task's others, `week`
  first. Over MCP, `task_plan` takes `week` (a label, `this`, `next`, `none`), `day` (a date,
  `today`, `none`) and `state`.
- **Reading it**: the listing, the feed and the index carry `week` and `day` on the task, as they
  carry `due`. `GET /__board/week?week=` lists a week — this week by default, with every task carried
  into it or finished during it (*This week* below), carried first, then the picks by day — each with
  its `plan` (`carried`, `left`, `today`, `overdue`); `task_week` over MCP, and `task_list` says each
  task's `week` and `day`.
- **Where it shows today**: the Tasks page's row and board card say the plan in words
  (`PlanMark`, `data-dag-task-plan`) beside the title, and a row's overdue date says *Overdue, Tue 1 Dec* (`DueLabel`'s
  `said`, #664); the task's page has
  *Week* and *Day*; and *This week* in Tasks reads the plan in four bands (*This week* below, #726).
  `T` and `W` everywhere else are #729's; `W` on Inbox's row is #725's. Home's Today is #675.
- **The calendar draws a task on its day and a deadline on its due date** — two entries
  (`as: "day" | "deadline"` on the item, `itemKey` for a list's key). The day's entry does not move by
  a drag; the deadline is the task's start-to-due span as before, and moves as before.

Names claimed, grepped first: `dag-task-plan`, `data-dag-task-plan`, `data-dag-taskbar-plan`,
`data-carried`, `data-dag-taskbar-week`, `data-dag-taskbar-day`, `data-dag-task-menu-week`,
`data-dag-task-menu-day`, `data-dag-cal-as`.

### Colour on the task screens (#734)

The task screens were agreed in grey (T1 to T6) and take the theme's roles in T7; the table, surface
by surface, is *The task screens* in `DESIGN.md`, and `npm run check:design` holds it.

- **Only what is overdue has a hue** beside the accent (T7.1). The seven state marks, the priority's
  bars, the week's bar and the check items' are `slate`, told by shape, count and length, so Done is
  not green and Urgent is not red, and the page reads the same in the two Neutrals. *Overdue* is
  `dangerText` and heavy wherever a task's date says it: a row, a card, an embed, the property line
  (`data-dag-fileline-due`), Details. *Waiting for you* and *Blocked by* are ink and heavy; a
  finished row is slate words with its mark filled, and so is a finished card's title.
- **A project is its name and has no colour** (T7.2). In a row and on a card it is a slate word with
  no chip. No reader takes a project's `hue:`: a file that still has one reads as any other, the line
  is kept byte for byte by every write, and only the conversion command takes it out (*Converting the
  old lines*). A tag keeps its own colour, which says nothing of a state or a project.
- **The accent is for what acts**: *New task*, a focus ring, a selected row or card and a menu's tick, a
  column a task is dragged onto (`accentSoft` and the outline), a link. A field in use in the Filter
  card and the fading mark on a task just made are `paper200`, since neither is a selection. A
  board's card is `card` on its column's `paper100`.
- `e2e/task-colours.spec.ts` reads these from the computed styles in all four themes, tells the
  states apart with the colour taken out, and measures the text of the task screens against 4.5:1.

### Inbox (#725)

**Inbox is a place of its own** (T4.0, T5.0), not a band inside the Tasks page: the tasks in state
`inbox`, each waiting for one decision. The row in hand offers four answers — *This week*, *Todo*,
*Backlog*, *Cancel* — and an empty Inbox says so in the one form for an empty state.

- **The address is `tasks=inbox`** (`tasksPlaceOf`, `src/ui/taskPlaces.ts`), and `tasks=1` stays All
  tasks. It is a page of the Tasks module in the window's tabs (`kindOf`, `tabLabel` and `identity` in `src/ui/tabs/model.ts`: kind `tasks`,
  label *Inbox*, identity `tasks:inbox`), drawn by `InboxView` (`src/ui/Inbox.tsx`) with the page
  header's title *Inbox*, its count (*2 to decide*) and *New task*, and no views switch, Filter or
  Display. **Its sidebar row is the first inside the Tasks folder** (#724, T4.1,
  `data-dag-sidebar-task-place="inbox"`), with the live count of the tasks in state `inbox`
  (`data-dag-sidebar-task-count="inbox"`), marked current when the place is open and folded away with
  the other places.
- **The row in hand.** Under the pointer or the keyboard (`.dag-tasks__row:hover`,
  `:focus-within`) the project and priority slots give way to the four answers, each a quiet 24px
  `Button` (`dag-tasks__answer`, `data-dag-task-answer`), and the date gives way when they show.
  Under 720px of page they show always — a finger has no hover — on a second line and 44px tall. A
  locked row has no answers and keeps its date. Each is a real button, so the pointer and the
  keyboard reach the same four, the focus ring is the control's, and no state is told by hue.
- **What each writes.** *This week* sets `state: todo` and `week:` to the week that holds today;
  *Todo*, *Backlog* and *Cancel* set the state and take a week (and a day) off, because a captured
  task is not planned. **One answer is one write**: `POST /__board/task/plan {name, state, week}`
  (`#787`), recomputed over the text that beat it, and the log says one line for it (`taskLogWords`'
  `inboxAnswer`). A state from the `S` menu that is not one of the four — *In progress*, *In
  review*, *Done* — goes through `POST /__board/task` and keeps the week. **The row stays where it
  was until the toast goes**, and the toast's *Undo* puts the state and the week back in one plan
  write too. A refused write puts the row back by itself.
- **The keys are the row's, not the place's** (T6.0): `W` is *This week*, and `S` is the state menu,
  whose `2`, `3` and `7` are *Backlog*, *Todo* and *Cancelled*; several selected answered at once
  are one Undo (#729). Inbox adds no page key of its own;
  `J`, `K`, `Enter`, `Ctrl/Cmd+Enter`, `N`, `C` and the rest are the page's, as everywhere.
  Picking any state that is not Inbox from that menu leaves the same way, with the same Undo.
- **Empty**, it is the one form for an empty state (#665): *Inbox is empty*, one sentence — *A task
  caught from anywhere waits here until you decide what it is.* — and one action, *New task*
  (`StateForm`, `data-dag-inbox-empty`). It is not the vault's *No tasks yet*: the place is meant to
  be empty, and says that without pretending nothing exists.
- **All tasks keeps its Inbox band.** T4.0 says All tasks is every task grouped by state, and #723
  put Inbox between Todo and Backlog; the place and the band are two views of the same tasks, and
  nothing is moved out of either until the person decides. Nothing writes a line just for being in
  Inbox.

Names claimed, grepped first: `dag-tasks__answers`, `dag-tasks__answer`, `data-dag-task-answers`,
`data-dag-task-answer`, `data-dag-inbox-empty`, `data-dag-inbox-new`, `data-dag-tasks="inbox"`, and
the query key `inbox`.

### A task from anywhere (#730)

**`Ctrl/⌘+K`, the task's title, `Ctrl/⌘+Enter`** (decision T6.1): the task is made, in Inbox, and
find and run closes — from a note, a board, the calendar and every other page the field opens on.
*New task: …* is also a row in the field's list, drawn once something is typed, and choosing it does
the same. There is no field and no dialog of its own, and no project, week or priority is said while
catching: those are decided in Inbox. In a place, `N` still makes a row to type in.

- **Two jobs, told apart by the key that ends it.** `Enter` opens what is listed and never makes
  anything: *New task* is not among what it takes (`firstOf` in `FindRun.tsx`). The chord is
  `APP_CHORDS.newTask` (`ui/appKeys.ts`), heard by the field alone, in the capture phase, so neither
  the input nor a focused row takes it as an Enter; the window's handler never hears it, since on a
  page `Ctrl/⌘+Enter` finishes a task's row. With nothing typed it does nothing, a key held down
  makes one task, and locked it makes none: the row says *Read only* and the lock's notice answers.
- **Where it lands is `landingOf({})`**: Inbox, from wherever the person is, in the vault's tasks
  folder — never the folder of the file that is open, which is the sidebar's *New task*'s rule.
- **One write, the route every new task goes through**: `Shell`'s `useCapture` (`ui/capture.tsx`)
  sends one `POST /__board/create` with the sidebar's blank task text titled with the words
  (`blankTaskText`), and the server mints the number in it. A create is a new file, so there is no
  `base` to send. `createTask` (`board/useBoard.ts`) reads the number off the text it answers with.
- **The count beside Inbox moves at once**: the file is guessed onto the list with its state
  (`guess`'s `add` takes a `task`), and taken off if the server refuses.
- **Nothing is opened and the focus goes back** to where the chord was pressed (`openFind` in
  `useAppKeys.ts`). A toast says *Task #12 in Inbox: …* with *Open* for eight seconds; one that was
  refused says why and keeps the title, with *Try again*, until it is dismissed.

Names claimed, grepped first: `data-dag-find-new-task`, `data-dag-caught`, `data-dag-caught-open`,
`data-dag-caught-refused`, `data-dag-caught-retry`.

| Where | What it does with one |
|---|---|
| the sidebar | **Tasks** opens the module on *This week* (#726), and its twisty unfolds the places under it (#724): *Inbox* (with how many wait), *This week*, *All tasks*, then Projects as its page lands, then the projects pinned under it; the row of the place that is open is the current one; **New task** makes `untitled` in the tasks folder with `kind: task` and `state: inbox` and names it in its title; a task's row wears its state; a row's menu marks it done or reopens it, *Turn into* a note, an event or a project, or pins a project under Tasks |
| Home | **Due soon** lists the tasks that are not finished and due by the end of the coming week, off the same `/__board/list` answer; a row opens its note |
| find and run | `#31` typed alone offers task 31, and Enter opens it; *no task is #31 in this vault* when none carries it. Words typed also offer *New event* (*Making an event*) and *New task*, and `Ctrl/⌘+Enter` makes it: a task in Inbox, nothing opened (*A task from anywhere*) |
| *This week*, `?tasks=week` | where the module opens: the week in four bands, its count on the header, a carried row's three answers and Todo pulled beside it (*This week* below) |
| the All tasks page, `?tasks=1` | one page header (#668): *All tasks*, then the count (*13 tasks, 2 overdue*), **Filter**, **Display**, **New task** and More — there is no *Week*, *Open*, *Done*, *All* switch since #724 — over a list grouped by the seven states, what needs the person first (In review, In progress, Todo with the overdue task first, Inbox, Backlog), and Done and Cancelled folded to a heading that says how many it holds (#723), each by due date then priority, or a board of seven columns a card is dragged between (*A list drawn as a board*, below); **Filter** opens a card with the words field, a chip for each filter in use, *Add a filter*, *Clear all* and the tag; **Display** is a menu of *List* or *Board*, the order (a row that opens the Order menu) and, on the list, the grouping and the columns; the list's keys and a bar for the selected tasks (below); a row is the state mark (the checkbox), the number, the title, a parent's count of its sub-tasks and *Blocked by #29* (#718), its check items ticked of all, a page mark when it has a body and its tags, then three slots that keep their place — project, priority (a menu of the four and none), date: ink on the day, heavy red and *Overdue, Tue 1 Dec* in words once late, *Waiting for you* heavy for a task In review, plain when finished (#723); a **New task** row as the list's first line (`N` puts the caret in it) with pills for priority, project and due date — Enter makes the task and keeps the row open with the pills as they were, shift+Enter makes it and opens it, Tab walks the pills, Escape clears and leaves, a refusal says why and keeps the title, and the lock's notice answers while read only — and a `+` on each group heading that opens it with that group's status; a **New task dialog** (`C`, or the header's *New task*) with a title, a description, the four pills and *Keep this open for the next one*; **where it is made is where it lands** — Inbox from anywhere, a project's Backlog with a project filter on (T4.0); on the board a column's `+`, or `N`, opens the New task box in that column |
| Inbox, `?tasks=inbox` | the place of its own (T4.0, T5.0): the page header says *Inbox* with how many there are (*2 to decide*) and *New task*, and draws no tabs, Filter or Display; the list is the tasks in state Inbox, the one changed last first; the row in hand offers *This week*, *Todo*, *Backlog* and *Cancel* — one click each, or `W` and `S` with `2`/`3`/`7` — each one `POST /__board/task/plan` of the state and the week, leaving the row where it was until the toast's *Undo* (one plan write too); empty, it is the one form for an empty state — *Inbox is empty*, one sentence, *New task* |
| the task's own page | its state mark beside the title (the row's checkbox); its properties in a panel at the right — *Number* (`#31`), *Status* (the seven states), *Priority* and *Project* as the row's menus, *Who*, *Starts* and *Due* (with *7 days left* or *2 days late* said under the line, `dag-propline__said`, so the date and its × stay on one 32px line, #856), then *Check items* ticked of all and when it *Changed*, then the file's *Tags* and *Backlinks* — all of it its **Details** in the side panel, one property line each (#670, *Details* below), opened and folded by the window row's *Details*; and under the title, whether Details is open or not, **the property line** (#679, *The property line* below): its state mark and status, priority, project and due date, then its tags, as words that open the same menus; *2 of 13* and the arrows beside it step through the Tasks page's order; the top bar's `⋯` has *Turn into a note*, *an event* and *a project*, and a plain note's *Turn into a task* |
| a board, or a note, embedding one | a card — state as a button, title, priority, due date — that writes the task's file; on a board, the one fixed-size card every placed document is, with a button that opens the task; read-only under `?view=1` and a snapshot |
| `?view=1`, a snapshot, the PDF | the number, state, priority and date on a line above the text |

Twelve things are load-bearing:

- **Everything a note is, a task is**, because it is one: the file is `.note.md`, the kind is `note`,
  and the editor, the references in its description, backlinks, search, export
  and the `anydag note` commands needed no case. A note becomes a task by gaining the `kind:` line
  and stops being one by losing it, and nothing else in the file is touched to do either.
- **One parser reads a task.** The server imports the page's own `taskOf` and `withTask` from
  `src/note/task.ts` (`server/vault.ts` for the listing, `server/routes/docs.ts` for the write), so
  the list route, the page, the index and the CLI cannot disagree. `test/fixtures/tasks.json` is an
  ordinary unit test with one reader, and `spec/conformance/note/` the format's cases. Lenient in
  spelling only — case, and a space or an underscore for the hyphen, `to-do` and `canceled` — never in
  meaning: `doing` or `blocked` is no state, and a task saying one is in Inbox. A `due:` alone is no
  task, and neither is a `status:`.
- **A write touches one line of the frontmatter**, `withTitle`'s rule (`server/frontmatter.ts`): replaced where it is, added
  after the block's last line, or taken out — and a block a removal leaves empty goes altogether,
  because `---` twice with nothing between is not a frontmatter to any reader here and draws as two
  rules.
- **There are two ways to write one, and which is which matters.** On the task's own page the bar
  rewrites the frontmatter `NoteView` already holds and saves through the note's `put`, so the page
  is never an outside writer to itself and a state change and a paragraph being typed are one
  write; a task with no number asks `POST /__board/task/number` for one first and writes it in the
  same save. Everywhere else — the Tasks page, a card, a row's menu, MCP — it is
  `POST /__board/task {name, kind?, state?, due?, start?, priority?, who?}`, which recomputes from
  the text that beat it on a conflict, as `/retitle` does. A `state` sent for a plain note makes it a
  task; `kind: null` takes the kind line alone out; any other field on a plain note is a 400.
- **The list, the feed and the index carry it**, as they carry a title: `/__board/list`'s `tasks`
  and `ids`, `task` on a note's `dag:note` event so a row is redrawn in place, and `task` on
  `/__board/index`'s docs, which is what a card reads. The vault keeps
  it in the stat-keyed cache the titles were already in.
- **The state mark is the task's checkbox** (#311). One click marks a task that is not finished
  done, and a finished one — done or cancelled — back to Todo (`toggledState`) — on the Tasks page, a
  card, an embed — and it is a `role="checkbox"`, *mixed* while in progress or in review. Each state
  has its own mark (`TaskGlyph`). Every other state is one step further away: the row's menu (a right-click,
  its `⋯`, or `shift+F10`), the task's own page. On the Tasks page **the row stays where it was**,
  done (its mark filled, its name quiet, no line through it), until the toast that says so goes (five seconds, held while the pointer or the
  focus is on it), so its Undo is where the click happened; a refused write puts it back by itself.
  A click that meant three things in turn was a click nobody could make without looking.
- **Priority is four words and no line** (#311). `priorityOf` reads `urgent`, `high`, `medium` and
  `low`, lenient in case and space only; no `priority:` is none, the default, so there is no fifth
  word for it in the file. **Any other value is read as none and left as it is**: a note saying
  `priority: P1` is not refused or rewritten, only drawn with none until someone picks a level, and
  picking one replaces that line where it is. It is drawn as four bars, as many filled as it matters
  (four for urgent, one for low), all in slate: how many says the level, and no level has a hue
  (#734); a row
  with none shows a blank cell, and the empty bars under the pointer or the focus, which is where
  to press. A menu row's key picks it while the menu is open — `1`–`4`, and `0` for none.
  `POST /__board/task` takes `priority` (`null` takes it out), `task_create` and `task_set` take it
  (`"none"` takes it out), and `task_list` says it. *Turn into a note* leaves it in the file, unread.
- **A new task is one create with every line in it** (#311, T4.0). The New task row and the dialog
  both build the text with `newTaskText` (`src/ui/NewTask.tsx`) — the title, `kind:`, `state:`,
  `priority:` and `due:` through `withTask`, the description as the body — and send one
  `POST /__board/create`, which adds the number in the same write, so a task is never made and then
  written again. **Its state is the place's** (`landingOf`): Inbox from anywhere, Todo and
  `week: 2026-W49` in This week, a project's Backlog in a project — a group's `+` and the dialog's
  status pill are explicit answers that win. A project is a line, not a place (#719): the project
  pill writes `project:` into the same text, and with a project filter on the pill starts on it; the
  file goes in the vault's tasks folder either way. The sidebar's **New task** and `task_create`
  take the same landing: Inbox, or Backlog when a project is named. With
  a tag filter on, the task is made carrying that tag (`withTags` on the same text), so it stays in
  view. A pill is dashed while unset and solid once it says a value; its menu is the row's, with the same
  icons and keys. The task just made is tinted where it lands, for a moment, and scrolled into view.
  `N` and `C` are bare keys on the page, answered only when nothing is being typed into, no menu or
  dialog has the key, and the key does not follow the leader (space).
- **A task's project on its page is its `project:` line** (#719; it was a move, #311). Choosing
  another project in the panel writes the line through the note's own save (`withJoin`, `NoteView`'s
  `changeJoin`) and takes out a `milestone:` the old project had; *No project* takes both lines out.
  The file stays where it is. A line that names no project, or a milestone its project lacks, is
  said under the *Project* row in words (`joinProblem`, `data-dag-taskbar-project-problem`). Details or the line is drawn,
  never both (`ResizeObserver` on the page, 900px), so each control is on the page once; folded is
  `dag:task-panel`, this browser's — a task's Details is open until it is folded. The steps (*2 of 13*) are the order the Tasks page last drew,
  kept in `taskModel.ts` for this place, or — opened from anywhere else — the open tasks in the page's
  default order.
- **The listing carries four facts that are never a line in the file**: `doneOn`, the day a done
  task was finished (*This week* below); `items`, the check items
  the body ticks of all it has (`- [ ]`, `1. [x]`, as remark's GFM reads one, and none inside a code
  fence); `body`, whether there is any text under the frontmatter; and `changed`, the file's own
  modified time, which Order still sorts by. `taskFactsOf` counts the first two in `src/note/task.ts`, `indexedTask` puts them
  beside `taskOf`'s answer, and the server adds `changed` from the stat it already made — in the
  listing, the feed and `/__board/task`'s answer. `withTask` never writes any of them. A `changed` under
  a minute on is no redraw (`sameTask` in `useBoard.ts`): a task typed in every quarter-second would
  otherwise redraw the list each time for an answer that says nothing new.
- **A card shows its own write at once** and takes what the server wrote when it answers: the index
  is a wait behind the change feed, and a button that sat on the old state for most of a second
  would read as a press that did not land. The Tasks page does the same with `pending`, let go of
  when the list agrees.
- **The drop is an event, `dag:place-file`**, for `dag:chrome`'s reason — the sidebar is above both
  pages and knows neither. The board page answers with the library's own `place` and `noteCard`, so
  a row lands exactly as the library's *Your notes* entry would; the open board cannot be dropped on
  itself. **A card that only embeds a document opens no panel**: `place` opens the editor for an `md`
  because its body is prose, and a card's body is one line of `dag:` syntax.

Which place of the module is shown is the address's (`tasks=week` or `tasks=1`, `tasksPlaceOf` in
`src/ui/taskPlaces.ts`). Which layout, Order, Display and Filter a place shows is what that place
remembers (*Kept views* below); the board's own folded columns are `dag:tasks-boards` (*A list drawn
as a board*, below). The list reads what needs the person first and the board's columns run in the
marks' order, so the seven states come in two orders. The board shows every state, and on the list
Done and Cancelled fold to their heading.
Under 720px of page a row keeps its mark, number, title and date (and its tags, folded to their
*+n*), and the project and priority slots go (a container query on `.dag-tasks`, so a docked sidebar
narrows it too). A filter that matches nothing says what it searched and offers *Clear the filter*.
`src/ui/taskModel.ts` holds the rules with no drawing in them (`test/task-model.test.ts`), and
`TasksMenu` is the page's one menu — the calendar's item menu written once.

**Order, Display, Filter, selection and the keys** (#311). The rules are `src/note/taskview.ts`
(`src/ui/taskView.ts` passes them on to the page; the server reads a kept view with the same ones),
with no drawing in them (`test/task-view.test.ts`); the menus and the bar are `TasksBar.tsx`. **They live
in the page header** (#668, decisions 3.2 and 4.0): there is no filter line under it. `TasksView` is
handed a `PageHeader` and calls it with its count, Filter (`FilterPopover`, a card: the
field, the chips, the tag), Display (`TasksMenu`: *List* or *Board* as two radio rows, a pick shutting the menu, then *Order:
…*, a row that opens the Order menu in its place as a filter field opens its values, then on the list
the groups and the columns) and *New task*, which shortens to *New* when the header is short of room.
Filter says how many filters are on as a number after its word, since its chips are inside it. *Show
tasks as* (the List/Board switch at the header's end) and the Order button are gone into Display.

- **Order** is a key — priority, due date, start date, project, last changed, title — a direction in
  that key's words (*Highest first*, *Soonest first*, *A to Z*, *Newest first*) and a *Then by* for
  ties; the title and then the name end every comparison so it is total. A task with no value for the
  key goes last **either way**: *Lowest first* is low before urgent, not nothing before everything.
  *Done* has an order of its own, most recently finished first, so choosing one for *Open* does not
  reorder what was finished. The board's columns take *Open*'s order; its Display menu has the layout
  and the order and no grouping, since its columns are its grouping.
- **Display** groups by state (stored as `status`, the preference's word since #311), priority, due date (*Overdue*, *Today*, *Next 7 days*, *Later*,
  *No date*, and *Earlier* for a done task whose date has passed, which is never overdue), project,
  or nothing, and switches the project and priority slots and the check items off — a slot goes from
  every row, so the dates still line up; the date is always drawn. *Last changed* was a column until
  the row became three slots (#723); a stored display that hid it is read without it. The state grouping always has its seven groups and a priority its five, empty or
  not, so a `+` is there to make the first one — a `+` makes a task with its group's value (a state, a priority, a
  project, today); a due date and a project show only the groups something is in. Order and Display
  are each place's own (*Kept views* below); a stored one is read leniently by `displayOf`.
- **Filter** offers state, priority, project and due date, each a menu of values with boxes and how
  many tasks each would leave **with the other fields on and its own off**. A field in use is a chip
  that opens its values and has its own clear; *Clear all* comes with two. Values in one field are
  *or*, fields are *and*. The words field still reads titles, folders and projects. The filter is
  the place's, remembered (*Kept views* below); on All tasks one project (or *No project* alone) is
  also the URL's `project=`, so the Projects page's *Open tasks* lands on it and a link to a
  project's tasks still works; a project with no id leaves the URL alone rather than minting one. The *Tag* select (#327,
  `tag=`) sits beside **Filter** and is not one of its fields: it narrows every task before the
  fields and the words, so the counts are the tagged tasks', and a task made while it is on
  carries the tag.
- **Selection**: `X`, Shift with the arrows or `J`/`K`, Ctrl/Cmd-click or Shift-click (a run from
  the last); on every list, Inbox too. While anything is selected a bar floats over the foot of the list — *Status*,
  *Priority*, *Due date*, *Project*, *Move to trash* — and every change in it is one write per task,
  each with its own `base`; *Project* writes each task's `project:` line, and *Move to trash* answers with an Undo that
  restores each entry.
- **The keys, while a row has the focus**: `J`/`K` or the arrows walk the open groups, `Enter` (the
  title's own) opens, `Ctrl+Enter` checks off (or back), `S`, `P`, `D`, `M` open the state,
  priority, date and project menus for the selection or the row — whose own keys pick, `1`–`7` and
  `1`–`4` with `0` for none — `W`, `T` and `L` move it and log it (*The keys and the drags*), `X`
  selects, and `Escape` lets go of the selection and then of the filter. `J` from nowhere goes to the first row. Space is the leader's: nothing here hears it or
  the key after it.
- **A row is the one list row** (#664, `ListRow` in `src/ui/ListRow.tsx`, and *A list row* and *A
  task's row* in `DESIGN.md`), its slots set out by #723 (decisions T5.0 and T5.1): the state mark and
  the number are its mark; the title, then what the other tasks say of it right after it — a
  parent's count of its sub-tasks (*1 of 2*) and *Blocked by #29* (#718) — then its check items
  (`dag-tasks__sub`), the page mark and the tags, its name; **three slots at the right that keep their place,
  filled or empty** — project and priority as its facts, the date as its end, then the row's `⋯` in
  a place of its own — each a fixed width, so every date starts at the same x down the list and an
  empty slot keeps its room. *A run of words* and *two lines* were rejected at T5.1: dates do not
  line up, or a third fewer tasks are in view. The row draws the states, each by its own means and
  none by hue alone: selected is a fill, an outline and a tick in the row's 20px gutter; the
  keyboard's focus on the title is the one ring, around the whole row; done is the mark filled and
  the name quiet, and so is cancelled, whose mark is struck. **Heavy means needs you, and nothing
  else in the list is heavy**: a task past its date says *Overdue, Tue 1 Dec*, and a task In review
  says *Waiting for you* where its date goes (the work came back to the person, T6.2) — those words
  heavy, the title regular (`needs` weighs the row's end, not its name), and a date that is today a
  plain slate fact. *Blocked by #29* is ink and heavy too (#734): it needs the person. `TaskRow` keeps every hook and handler it had on the row's root (`data-dag-task-row`,
  the Ctrl/Shift-click capture, the context menu), and the priority keeps `data-dag-task-priority`
  on its slot's button, so the keys, the selection and the virtual list's measured height are
  unchanged.
- **The seven marks are told apart by shape** (#723, T5.0): `TaskGlyph` draws one inline SVG in
  `currentColor` — a ring dotted (Inbox), dashed (Backlog) or whole, with a core filled none (Todo),
  half (In progress), three quarters (In review) or all (Done), or struck through (Cancelled). The
  fill grows with the work, so they also read in order. It is the one mark wherever a state is drawn
  (a row, a card, an embed, the sidebar, a menu, the task's page), and `test/task-marks.test.ts`
  holds each shape and that nothing in it is a colour; `e2e/tasks.spec.ts` screenshots the seven in
  one ink with the colour taken out and finds seven different pictures.
- **All tasks is every task, grouped by state** (#723, and the place #724): grouped by state in
  `STATE_ORDER`'s order, what needs the person first — In review, In progress, Todo, Inbox, Backlog —
  with the overdue task first in its state whatever the Order (`groupRows`), then Done and Cancelled
  (`FOLDED_STATES`) **folded to a quiet heading that says how many it holds**, opened and folded by
  its twisty from the pointer or the keyboard (`data-dag-tasks-folded`). Inbox, which the drawing
  leaves to a place of its own (#725), sits between Todo and Backlog, where it was. Filter and Display
  (with Order inside it) keep their rules in the page header (#668); the *Week*, *Open* and *Done*
  views went with the places in the sidebar (#724). With another grouping, or none, finished tasks
  are drawn among the others: All tasks is every task, and only the state grouping folds them.
- **A long list draws only the rows in view** (#267). A group, or the whole list when it is not
  grouped, of more than 100 rows draws the rows in view of the page's scroller and a margin
  (`TaskRows`, with the sidebar's `virtual.ts`). Every row is one height, measured off a drawn one,
  and placed by its offset. Two thousand tasks were 73,000 elements and 0.93 s before the first
  row showed; they are 2,100 and 0.34 s. Nothing above depends on a row being in the DOM. The keys
  walk the rows by name, and `focusRow` (`useRowFocus`, `src/ui/taskList.tsx`) scrolls to a row that is not drawn and focuses it once it
  is. The focused row and the one just made stay drawn wherever the list is scrolled, so a menu has
  its row and *scrolled into view* has its target. Up to 100 rows, every row is drawn, as before.

**A list drawn as a board** (#732, decisions T4.3, T4.4 and T5.0; *A list drawn as a board* in
`DESIGN.md`). It is the tasks' own, in `src/ui/TaskBoard.tsx`, and knows nothing of the diagram
canvas: no `.board.md`, no `src/edit/`. The rules with no drawing in them are
`src/ui/taskColumns.ts` (`test/task-board.test.ts`); what a row and a card both say of a task is
`src/ui/taskFacts.tsx`. All tasks and a project's page share the rest, `useTaskBoard`
(`src/ui/useTaskBoard.ts`): the columns, the selection and the keys across whichever layout is
drawn, the focus that follows a card, and the one given back when the layout changes.

- **A place remembers its layout.** All tasks and a kept view keep *List* or *Board* in their view
  (`layout`, `src/ui/viewMemory.ts`, *Kept views*), so a kept view can be kept as a board and a
  link to a project's or a tag's tasks is drawn as the place was left. A project's page is no
  filter of All tasks and keeps its own, and every place keeps the columns folded by hand
  (`ListPlace` in `src/ui/taskLayout.ts`): JSON in `dag:tasks-boards`, per browser and per vault
  (`PER_VAULT`), written with `writeLocal` and read with `readPref`, so a snapshot reads none and
  draws the list. Inbox and This week are only lists: one is a single state, the other's bands are
  days. Every holder of that JSON hears a choice, so a page kept behind another tab does not write
  an old one back over it.
- **Columns** are `boardColumns`: the groups by state, put in `STATES`' order, each in Display's
  Order with the overdue task first. `isFolded` folds an empty one, and Inbox and
  Cancelled (`FOLDED_FIRST`) whatever they hold; only a choice that differs from that is kept
  (`withFold`), so a column opened and shut again follows its count once more. A column draws
  `COLUMN_CAP` (50) cards and *N more*, which draws the next fifty; a card past the cap that has the
  focus, is asked for or was just made stays drawn. That cap, with each column scrolling on its own,
  is why two hundred cards scroll as fifty do.
- **A card moves by one write, the row's.** A drop, and `S` and a number on one card, both go
  through the page's `onCheck` and `change`, so `POST /__board/task`, which re-reads and retries on
  the server (`recompute`), with its one log line. A refusal comes back with the server's words
  (`setTask`'s `refused`), which the page says at the foot (`setNotice`) while the card goes back to
  its column. A drag (a pointer
  press through `startDrag`; a finger holds first, as in the sidebar) moves the one card, and its
  toast's *Undo* writes the old state back. The card in the hand is a copy on `document.body` with
  its `data-dag-*` taken off, so a selector for a task still finds one card.
- **The keys are the row's**, plus Left and Right to the card beside, and `N` for a New task box in
  the focused card's column (with none, where a new task lands: Inbox, or a project's Backlog). `S`, `P`, `D` or `M` and a pick leaves the focus on the
  card wherever it went (`TaskBoardHandle.focus`): its column is opened if folded, drawn far enough,
  and scrolled to. A folded column opened for the focus folds again when the focus leaves it. A card
  that changes column is a new element, and the focus lost with the old one is put back — a list
  read late can send a card to its old column and on again.
- **Changing layout** keeps the Filter, which is the page's and not the layout's, and gives the focus
  back to the task that had it last: on the list it opens the folded group first when that is what
  hides it.
- **Under 720px of page** the columns stay side by side with scroll snapping, one 82% of the width;
  a drag near an edge scrolls them.

**A template is not a task.** A note in the vault's templates folder (*Note templates*, [`notes.md`](notes.md))
that carries `kind: task`, `kind: project`, a `project:` or a `start:` is a note to copy, not work to do, and is left out of
`tasks`, `projects`, `joins` and `events` in `/__board/list`, the feed and the index — so the Tasks page, the
sidebar's count, Due soon, the Calendar and `task_list`/`event_list` never show it. The calendar's *note*
dots are left out by `itemsOf`, off `templates` in the list. The note made from the template is a task
as soon as it exists, with a number of its own.

Names claimed, grepped first: `dag-task-*`, `dag-tasks*`, `dag-taskbar*`, `dag-embed--task`,
`dag-embed__task*`, `dag-toolbar__make-task`, `dag-sidebar__badge`, `data-dag-task*`,
`data-dag-tasks*`, `data-dag-taskbar*`, `data-dag-taskline`, `data-dag-task-add`,
`data-dag-task-add-row`, `data-dag-task-add-problem`, `data-dag-embed-task`,
`data-dag-sidebar-task`, `data-dag-sidebar-tasks`, `data-dag-sidebar-tasks-open`,
`data-dag-sidebar-new-task`, `data-dag-note-make-task`, `data-dag-drop-file`, `dag-tasks-menu*`,
`dag-tasks-kbd`, `data-dag-task-menu*`,
`data-dag-task-toast`, `data-dag-task-undo`, `data-dag-task-items`, `data-dag-task-page`,
`data-dag-task-changed`, `data-dag-task-more`, `dag-tasks-new*`, `dag-tasks-pill*`, `dag-task-dialog*`,
`dag-tasks__new`, `dag-tasks__head-add`, `dag-tasks__columns`, `dag-tasks__column`, `dag-tasks__fold*`,
`dag-tasks__strip*`, `dag-tasks__over-tick`, `dag-tasks__cards`, `dag-tasks__card*`, `dag-tasks__more-cards`,
`data-dag-tasks-column*`, `data-dag-tasks-fold`, `data-dag-tasks-over`, `data-dag-tasks-carrying`,
`data-dag-task-card`, `data-dag-task-lifted`, `data-dag-task-held`, `data-dag-task-dragging`, `data-dag-task-new*`, `data-dag-task-dialog*`, `data-dag-tasks-new`,
`data-dag-tasks-group-add`, `data-fresh` on a row, the keyframes `dag-tasks-fresh`, `dag-taskpanel*`,
`dag-taskline-pills`, `dag-taskstep*`, `dag-linked-from*`, `dag-note-view__mark`, `data-task-panel`,
`data-dag-taskstep*`, `data-dag-taskpanel-toggle`, `data-dag-linked-from*`, the storage key `dag:task-panel`, `data-dag-task-priority`, `data-dag-taskbar-priority`,
`data-dag-taskbar-priority-menu`, `data-dag-taskline-priority`, `data-dag-embed-priority`, `data-priority`
on `.dag-task-priority`, `data-dag-tasks-none`, `data-dag-tasks-clear-filter`,
`data-today` on a due date, the storage keys `dag:tasks-view` and `dag:tasks-boards`,
the preference `dag:tasks-display`, `data-dag-tasks-grouped`, `data-hide-*` on `.dag-tasks`, `data-selected` on a row, `data-dag-tasks-chip*`, `data-dag-tasks-clear-all`, `data-dag-tasks-filter-button`, `data-dag-tasks-filter-field`, `data-dag-tasks-filter-value`, `data-dag-tasks-order*`, `data-dag-tasks-then*`, `data-dag-tasks-display-button`, `data-dag-tasks-group-by`, `data-dag-tasks-column-toggle`, `data-dag-tasks-twisty`, `data-dag-tasks-folded`, `data-dag-task-slot`, `data-dag-task-number`, `data-dag-task-waiting`, `data-dag-task-glyph-*`, `dag-tasks__num`, `dag-tasks__sub`, `dag-tasks__slot*`, `dag-tasks__waiting` (#723), `data-dag-tasks-bulk*`, `data-dag-tasks-notice*`, `dag-tasks__chip*`, `dag-tasks__line-button`, `dag-tasks__card-due`, `dag-tasks__bulk*`, the event `dag:place-file` (in `test/prefs.test.ts`'s list), and the query key
`tasks`. The places under Tasks (#724) claim `dag:tasks-open`, `dag:tasks-pins`,
`data-dag-tasks-place`, `data-dag-sidebar-task-place`, `data-dag-sidebar-task-count`,
`data-dag-sidebar-task-pin*`, `data-dag-sidebar-task-unpin`, `data-dag-sidebar-tasks-twisty`,
`dag-sidebar__taskplaces`, `dag-sidebar__act--sub` and `dag-sidebar__twisty`.

**Out, and why:** assignees beyond `who:` (one agent a task is handed to, #716 — a person's own
task has none) and reminders (each is a decision about who does what); priority was out on that ground too, and is in since #311: the
maintainer decided that a task list a person runs alone still has to say what comes first, and four
fixed words are what both the menu and the parser can be held to, as the seven states are; labels
of a task's own (a task carries tags as every document does, *Tags* below, and a tag says what it is
about, never who does it or how urgent it is); a state set of a person's own (seven fixed words are what the
columns are and what both parsers can be held to); any relation beside a parent and a blocker
(*related* is a link in the text, *duplicates* and *blocks* are not kept, #718); and a manual order
within a column (nothing stores one). Tasks are reached over MCP too: `task_list`, `task_create`,
`task_set`, `task_log`, `task_parent`, `task_blocked_by`, and the kept views' five (*Kept views*).

### This week (#726)

**Where the Tasks module opens** (decisions T3.x, T5.0, T5.4 and T6.3; the drawings are in
[`../design-refresh/tasks/`](../design-refresh/tasks/)): `?tasks=week`, a page and a tab of its own
beside All tasks (`?tasks=1`, which a project's or a tag's link still lands on). The sidebar's
**Tasks** and find-and-run's row open it. `DESIGN.md`, *This week*, holds how it is drawn.

| Band | What is in it |
|---|---|
| **Carried over**, only when there is any | planned for a week that has ended, not finished and not in Backlog; the longest carried first |
| **Today** | picked for today, not finished |
| **Left this week** | the rest of the week that is not finished — a pick from earlier in it among them; the overdue first. Its last row is *Pull from Todo*, with how many wait |
| **Done this week** | done, the latest finished first, each saying the day it was finished |

- **The week and its count are `weekPlan`'s** (`src/calendar/range.ts`), the one answer the calendar
  reads (*What a range holds*): *5 of 9 done* is the done of the tasks the week holds, a cancelled one
  counted in neither. `src/ui/weekModel.ts` cuts the bands with no drawing in it
  (`test/this-week.test.ts`).
- **A carried task finished during this week stays in this week** (`weekTasks`, so the page, the
  calendar's side, `GET /__board/week` and `task_week` agree), counted as done; the week after, it is
  gone from it. A carried task cancelled leaves at once. Nothing is written for either: the `week:`
  line still says the week it was planned for.
- **The day a task was finished is read off its log** (`doneDayOf`, `src/note/task.ts`): the day of
  the last change of state, when that was to *Done*. The listing, the feed and the index carry it as
  `doneOn` on a done task; it is never a line of the frontmatter. A task whose log does not say — a
  `state: done` typed by hand — says no day, and is not counted into a week it was only carried into.
- **A carried row's answers** are each **one write and one line in the log** (#717): *Keep* plans it
  for this week (`/__board/task/plan`); *Backlog* sends the state and `week: null` together to the
  same route; *Cancel* sets the state. *Backlog* and *Cancel* leave an Undo, one write too: the state,
  the week and the day it had. *Backlog* picked from a carried row's status menu does what the button
  does.
- **A task in Backlog is never carried** (`planOf`), whoever wrote it: *Backlog* chosen on All tasks,
  by `task_set` or in an editor leaves the `week:` line, and it is not asked about again. Moved out of
  Backlog, a task whose week has ended is carried as any other.
- **Planning is in place, with no mode** (T6.3). *Pull from Todo* opens Todo — in Todo and planned
  for no week (`waitingInTodo`) — beside the week, each column scrolling alone; under 720px of page it
  stands in the week's place. A row's menu holds *Pick for today* or *Put back*, and *Bring into this
  week* on a row of Todo or *Out of this week* on one of the week that is not carried, above the
  states. Escape lets go of a selection first, then shuts Todo.
- **A task made here** — the New task row, `N`, the dialog, `C` — is written in Todo with this week's
  `week:` line. Given another state first, it keeps the week unless that state is Inbox or Backlog,
  which are planned for no week.
- **The page is a list and nothing else**: no board, no filter, no grouping. Display holds the order
  and the columns, remembered for This week alone (*Kept views* below). The list's keys and the selection's bar are All
  tasks' (`src/ui/taskList.tsx`, which both places use for their writes, selection, keys and menus);
  `T`, `W` and drags between bands are #729, but `W` on Inbox's row is #725's.
- **The places are in the sidebar (#724)**, so the header has no *Week*, *Open*, *Done*, *All*
  switch: Inbox, This week and All tasks are rows under Tasks, each a page and a window tab of its
  own.

Names claimed, grepped first: `dag-week*`, `data-dag-week*`, and the value `week` of the query key
`tasks`.

### Kept views (#731)

**Every place remembers its own Filter, Order and Display, and *Keep view* gives the current one a
name, in the vault** (decision T4.3). The two are stored apart, and only the second writes a file.

**What a place remembers** is `src/ui/viewMemory.ts`'s: the preference `dag:tasks-places`, a JSON
object keyed by place (`all`, `week`, `kept-<id>`), written with `writeLocal` and scoped to the
vault. It is in neither `PREF_KEYS` nor the vault's settings: how a place was left is this device's,
and **remembering writes nothing to the vault**. A place with nothing there opens as `dag:tasks-view`
and `dag:tasks-display` said, the one view every place shared before; nothing writes those now.

- **A project is remembered by its note's id**, so a rename keeps the filter; on the page it is the
  note's name, and in a kept view the project's title.
- **A kept view's memory is what was changed over it.** It is stored beside the view it was made
  over and passed over once that view reads differently — kept again here, or on another device.
  Putting the page back as it was kept forgets it.
- **All tasks' address still says one project and one tag** (`project=`, `tag=`). An address that
  says other than what the place remembers is a link: the page is drawn narrowed by it alone, in the
  place's order and layout, and remembered once the person changes something.

**A kept view** is an entry of `<vault>/.anydag/views.json`, a JSON object keyed by the view's id
([`../../spec/vault.md`](../../spec/vault.md), *Kept views*). `src/note/keptview.ts` is the format —
read leniently, written canonically, with the keys it does not know kept — and also what a view
shows: `drawnGroups` is the page's own grouping and order, so the route and the page cannot disagree.

- **The file follows the tag list's pattern** (`server/views.ts`): absent until something is kept,
  written whole under the sha1 `base` of what was read, a stale one a 409, one watcher event
  (`dag:views`), synced and merged view by view.
- **The routes** (`server/routes/views.ts`, rows in `server/schema/views.ts`): `GET /__board/views`,
  `GET /__board/views/tasks?view=<id or name>`, and `POST /__board/views/keep`, `rename` and
  `remove`. Two views cannot be kept under one name (409 `view-name-taken`). MCP is `view_list`,
  `view_read`, `view_keep`, `view_rename` and `view_remove`.
- **A body is read strictly** — a state or a column nobody knows is a 400 — since a value read as
  nothing would widen what the view shows.
- **Projects are kept by title** (`""` for the tasks in none), as a task's `project:` line says
  them. Retitling a project rewrites the views that name it, and renaming or merging a tag in every
  document rewrites a view's `tag`. A title no note has is kept, said as *(no such project)* in the
  filter, and matches nothing. Deleting a tag leaves views alone: the view then shows no task, and
  says which tag.

**On the page** (`src/ui/PlaceTasks.tsx`, which is All tasks and every kept view; `DESIGN.md`, *Kept
views*): *Keep view…* in the Filter card and the `⋯`; a kept view's page adds *Keep changes* and
*Reset* once changed, *Rename view…*, *Pin under Tasks* and *Remove view*, and a view that is not
there says so with a way to All tasks. The page's list is `useKeptList` (`src/ui/keptStore.ts`):
one list a window, reread on `dag:views`; a change refused as stale is sent once more only when the
view it changes reads as it did. Remove acts at once with *Undo*, which keeps the view again under
its id (`restore`). Find and run lists kept views with the places, and a pinned one is a row under
Tasks (`PinnedViewRow`). The lock takes every write; remembering and pinning are preferences and
stay.

Names claimed, grepped first: `dag-keptview*`, `dag-tasks__place*`, `dag-tasks__changed`,
`data-dag-kept-*` (`data-dag-keep` is the dock's), `data-dag-find-view`,
`data-dag-sidebar-view-*`, the storage key `dag:tasks-places`, the event `dag:views`, and the
value `kept-<id>` of the query key `tasks`.

### The log (#717)

A task remembers what happened to it in its own file (T2.3): the **last section is `## Log`**, one
line for each entry, a local date and time with no zone in the vault's time zone (*The time zone*:
`zoneOf` on the server), two spaces, then the words.

    ## Log
    - 2026-11-30 09:12  Inbox to Todo
    - 2026-12-02 10:05  Todo to In progress
    - 2026-12-03 16:30  Two calls done. Both stopped at the CSV step.

- **One reader and one writer, `src/note/log.ts`**, format code the server and the CLI bundle.
  `logOf` reads the entries when the last level-one-or-two heading outside a fence is `## Log`;
  `withLogEntry` **adds one line at the end of the file and changes no byte before it** — the result
  starts with the text it was given, the new line takes the line break the file's last one has, and a
  last line with no break is ended first. A task with no entry has no section; the first entry makes
  it, behind a blank line. What the store then writes is the canonical form, as for every write (#649).
  The log is not the task's body: `taskFactsOf` stops at it, so a task whose only text is its log has
  no page mark, and a box in the log is no check item.
- **The app writes a line when the state, the week, the project or the owner changes**
  (`src/note/tasklog.ts`): `Todo to In progress`, `Moved to Launch` and `Moved out of Launch`,
  `Handed to claude-code` and `Back from claude-code`. Nothing for a note becoming a task or a task a
  note, and nothing for a priority or a date. **A change of week** (#720) is `Planned for the week of
  7 Dec 2026`, `Moved to the week of 14 Dec 2026` or `Taken out of the week of 7 Dec 2026`, written
  between the state's line and the owner's. **A write that sends a task to Backlog out of its week, or
  brings it back into one** (#726), is the state's line alone: *Backlog* and its Undo are one line each. A week is said by the ISO Monday that names it, which is
  in that week whatever day weeks start on, so the line stays true when the person changes *Weeks
  start on*. A day picked inside the week it was already in is no change of week, and carried over
  is worked out, so it writes nothing.
- **Where each line is written.** `POST /__board/task` appends the state's, the owner's and the
  project's lines in the same write as the change, inside `recompute`, so the Tasks page, a card, a
  row's menu and `task_set` all log; `POST /__board/task/plan` does the same for the week's and for a state
  sent with it, so `task_plan` logs. A move is a change of the `project:` line (#719), read against the
  listing's projects by `placeOf`: `Moved to …` when the line names another project, `Moved out of …`
  when it goes. Moving the file is no move, and **a project renamed is no move either**: a project is
  its note, and `/__board/project/rename` rewriting its tasks' lines writes no log line. **The task's
  own page** writes its frontmatter itself (above), so once that save has landed it asks
  `POST /__board/task/log` for the line, and adopts the server's append like any outside write — the
  line is never in the editor's way.
- **`POST /__board/task/log {name, text}`** is a person's or an agent's line, stamped by the server;
  `task_log` is the MCP tool, and its line is the file's last exactly as a typed one is. A blank text,
  or a note that is not a task, is a 400. On a task's page the person types a line in the log's
  *Add a line* field, which is this route (*A task beside the list, and its page* below).
- **Two lines added at the same moment both land.** Every one is an append at the end. A route that
  meets a moved file recomputes from the text that beat it (`recompute`), so its line goes under the
  other; the note's own save that meets an append merges two appends — theirs, then ours — instead of
  asking (`bothAppended` in `src/note/merge.ts`), where a line merge would see both changing the end.
- **An old entry is changed or taken out by editing the file's text** (an agent, another editor), and
  nothing else does it: the task's page draws the log as rows, outside the note's editor (#727).

Names claimed, grepped first: `POST /__board/task/log`, the MCP tool `task_log`, and the `## Log` heading.

### Sub-tasks and blocked by (#718)

A sub-task is a task with a **`parent:` line**, so it has its own number, state and dates; a task
waits on another with a **`blocked-by:` line**. **Both name the other task by its number**
(`parent: 31`, `blocked-by: 29`), because a number never changes and a name does on every move. Check
items stay for steps too small to track; *related* stays a link in the text (T2.4).

    ---
    title: Write up what was heard
    kind: task
    number: 38
    state: todo
    parent: 31
    blocked-by: 37
    ---

- **One module reads and writes them**, `src/note/relations.ts`, beside `task.ts` and read by it:
  `relationsOf` for the two lines (each as `numberOf` reads a `number:`), `withRelations` for the
  write (`withKeys`, one line each), so `Task` carries `parent` and `blockedBy` through the listing,
  the feed and the index with no other change. On a note that is not a task neither line is read.
- **What they mean together is worked out, never written** (`relationFacts`, the Tasks page and
  `task_list` both): a parent's count is its `done` sub-tasks of those that are **not cancelled** — a
  cancelled sub-task counts in neither, so *2 of 3* ignores it, and a parent whose sub-tasks are all
  cancelled has no count; a row says *Blocked by #29* while #29 is listed and not finished, and stops
  when #29 is done, cancelled or trashed, **with no write to the blocked file**. A number resolves as
  a `#31` in text does: the shortest name of two that carry it, then the lesser (`tasksByNumber`).
- **A loop is refused, in words.** `POST /__board/task/parent {name, parent}` and
  `POST /__board/task/blocked-by {name, by}` (`server/routes/relations.ts`; `null` takes the line
  out) walk the chain from the other task (`cycleThrough`, one pure function, over each task's file) and
  refuse, `{code: "cycle"}`, when it comes back to the task — itself, two steps, or any length — with
  a sentence naming it: *#31 cannot be a sub-task of #33: #33 is a sub-task of #32, which is a
  sub-task of #31.* A number no task carries is `{code: "no-task"}`. A task with no number is given
  one in the same write, since only a numbered task can be named back. A loop already written by hand
  is read as written and refuses only a write that passes through it.
- **Two relation writes at once cannot close a loop between them** (#820). #1 under #2 and #2 under
  #1 are each no loop alone, so the walk and the write are one step: a vault's relation writes run
  one after the other (`inTurn`, a promise chain per vault — nothing is held that a failed request
  could leave behind), and the walk reads each task on the chain from its file, not the listing a
  watched vault brings up to date only once the watcher hears the write before. The page, an agent
  through MCP and a second tab all come through these two routes, so all are held; a `parent:` line
  written into the file by hand is not, and is read as written.
- **A parent or blocker that is trashed leaves the line where it is.** The sub-task stays a task,
  and its page says so in a sentence in the *Parent* property (*Its parent, #31, is gone: it was
  moved to the trash or is not in this vault*) — not an error; the blocked row just stops saying
  *Blocked by*.
- **Where a person sees them, today:** on the Tasks page, a parent's row says its count (*2 of 3*,
  `data-dag-task-subtasks`) and a blocked row *Blocked by #29* (`data-dag-task-blocked`), beside its
  tags; one row's menu (right-click, its `⋯`, `shift+F10`) has *Make a sub-task of…* and *Blocked
  by…* under the seven states, each opening the task picker (`TaskPicker`, the board browser's shape
  as the template picker is): a field that finds a task by its number (`31`, `#31`) or the words of
  its title, the list in the page's order, a *No parent* / *Not blocked* row once one is set, and the
  server's refusal under the list. The task's own page names its parent in the panel and the line
  (`data-dag-taskbar-parent`), and draws its sub-tasks as rows under its description, with a field
  to add one (#727, below); the drag that makes one is #729's.
- **Over MCP:** `task_parent {name, parent}` and `task_blocked_by {name, by}`, a number or `"none"`;
  `task_list` says `parent`, `blocked_by`, `subtasks` (`{done, total}` or null) and `blocked`.

Names claimed, grepped first: `dag-tasks__subtasks`, `dag-tasks__blocked`, `dag-taskpick*`,
`data-dag-taskpick*`, `data-dag-task-menu-relation`, `data-dag-task-subtasks`,
`data-dag-task-blocked`, `data-dag-taskbar-parent`.

### A task beside the list, and its page (#727)

**A task opens beside the list, and the page splits** (decisions T4.2, T5.0 and T5.2; the drawings
are `places.html` and `screens.html` under [`../design-refresh/tasks/`](../design-refresh/tasks/)). The
split is inside the page, never the side panel, so the side panel stays Details or the Assistant.

- **Where.** Every page that lists tasks — Tasks (`TasksView`), This week (`ThisWeekView`) and
  Inbox (`InboxView`, whose four answers go with the narrowed row's facts) — draws its list inside `TaskSplit` (`src/ui/TaskBeside.tsx`), open or not, so opening it never
  remounts the list and the row with the focus keeps it. `useTaskSplit` (`src/App.tsx`, under
  `TasksApp`) holds which task is beside the list: in the page's state, not the address, so a
  reload opens the list whole. A board of tasks (Display's *Board*) opens a task as its page, as
  before: its columns are the page.
- **When.** A press on a row's title, or Enter on it, opens the task beside the list while the page
  is at least `TASK_BESIDE_MIN` wide (760px, measured on the page with a `ResizeObserver`, not the
  window: at a 1024px window the docked sidebar leaves the page 768px). Under it the task opens as
  its page, and a split already open hides until the page is wide again. Ctrl or a middle press
  opens it in a tab, as anywhere (`newTabWanted`).
- **The keys are the list's own** (`useListKeys`, #681's one key system — nothing new is
  registered): J and K move the focus from row to row, and the split hears the focus land on a row
  (`onFocus`) and shows that task, the focus staying in the list. With a task beside the list,
  Enter on a row opens it as its page in a tab of its own (`open("note", name, {tab: "front"})`),
  and Escape — after a selection, in `escapeFor`'s order — closes it, the focus back on the row, and
  before the filter: the list's `letGo` leaves a filter alone while a task is beside it, so closing a
  task never changes a kept view (#731). The
  task's corner has the same two as buttons (`data-dag-taskbeside-page`, `data-dag-taskbeside-close`).
- **The narrow list** is CSS on `[data-dag-tasks-split]`: a row keeps its mark, its number and its
  title, and the task open is its `current` row. Details opens on the task beside the list, folded
  until the person opens it.
- **The task is its page** (`NoteView`, the same component as `?note=`), so the column is one, beside
  the list and as a page: the title with its number after it (`data-dag-note-number`), the property
  line (#679) — status, priority, project, milestone (when the project has milestones), week, day
  (once there is a week), due, who (*Hand to*, *A task handed to an agent* below), tags — then the description in the
  note's editor, the sub-tasks (`SubtaskSection`, `src/ui/TaskSections.tsx`) and the log
  (`TaskLogSection`).

**The log is never the editor's.** `NoteView` cuts a task's file in three with `logParts`
(`src/note/log.ts`, pure): the frontmatter, the description, and the log — the last `## Log`
section, with the blank lines above its heading. The editor is handed the description alone; a save
joins the three back with `joinLog`, which writes the log's bytes as they were (a blank line is put
above the heading only when the person typed at the very end of a description that had none). So
typing in the description can rewrite neither the frontmatter nor the log, and the sha1 `base`, the
409 and `merge3` are the note's as before. `test/task-log-split.test.ts` holds the cut on CRLF, a
BOM, an empty log, a file with no heading and a `## Log` inside a fence.

- **A line is added by the route**: the log's field (`data-dag-tasklog-add`) flushes the editor's
  save, then sends `POST /__board/task/log`, the server's one append; the line lands as the file's
  last and the page adopts it as any outside write, typing in the description not lost. What the
  server refused is said under the field and the words stay.
- **A line the app wrote is quiet** (`slate`), one a person or an agent wrote in `ink`: `byApp`
  (`src/note/tasklog.ts`) knows the words `taskLogWords` and the move lines write. The day is
  *30 Nov*, with the year when it is not this one; the stamp's minute is the `<time>`'s title.
- **A sub-task is a list row** (`ListRow`): its mark finishes or reopens that file through
  `POST /__board/task`, its title opens it (beside the list, in this one's place; as a page from a
  page), and *Blocked by #37* while it waits. The field under them (`data-dag-subtask-add`) makes a
  task in the vault's tasks folder, with `parent:` naming this one (giving this one its number
  first, when it had none) and this one's project; it lands as any task made does (`landingOf`,
  T4.0): in that project's Backlog, or in Inbox when there is none.
- **Read only** (`?view=1`, a snapshot, the lock) draws the same sections without their fields, and
  none at all where there is nothing to show.

Names claimed, grepped first: `dag-tasks-split*`, `data-dag-tasks-split`, `data-dag-taskbeside*`,
`dag-note-view__titled`, `dag-note-view__number`, `data-dag-note-number`, `dag-note-view__sections`,
`dag-note-view__more`, `data-dag-task-sections`, `dag-tasksec*`, `data-dag-tasksec-refused`,
`dag-tasklog*`, `data-dag-tasklog*`, `data-dag-subtask*`, `data-by` on a log line.

### A task handed to an agent (#733)

**A task is handed to an agent by writing its `who:`, and the file is the whole record** (decisions
T1.2 and T6.2). There is no queue, no screen of agents and no state of the app's own: a task an agent
works is **In progress with a `who:`** (`worked`, `src/note/handoff.ts`), and a task back is **In
review with no `who:`**, after a line saying what was done. Every page draws that from the file — the
mark turns, *Waiting for you* is heavy — so a hand-over made by the Assistant, by an agent outside
the app or by hand in an editor reads the same.

- **Two writes, one module.** `handedTo` puts the task In progress, writes `who:`, and logs the
  hander's line (a line sending it back), then `Todo to In progress` and `Handed to <who>`;
  `handedBack` takes `who:` out, puts it In review, and logs what was done, then `In progress to In
  review` and `Back from <who>`. A task finished meanwhile stays finished; only the `who:` goes.
  Both are format code (`src/note/`), bundled into the server, the CLI and the conformance suite
  (`spec/note.md`, *Handing a task over*). `server/handoff.ts` is where they meet the vault: one write
  each, a number minted when the task has none, with the sha1 `base` the page read (a stale one is a
  409 and nothing is written) or recomputed over whatever beat it (an agent, the Assistant's end).
- **Refused, never forced**: a task another agent holds is a 409 `held` (*#28 is with codex: it hands
  it back first, or the person takes it back*); handing back a task nobody holds is a 409
  `not-handed`; a note that is no task is a 400.
- **An agent outside the app** takes a task with `POST /__board/task/take {name, who, text?, base?}`
  (`task_take`), reports with `POST /__board/task/log` (`task_log`) and hands it back with
  `POST /__board/task/back {name, text?, base?}` (`task_hand_back`, whose `text` is what it did).
  `who: assistant` is the app's own and refused there (400 `assistant`). `task_list` filters by `who`
  (`none` is the person's own), so an agent finds its own work.
- **The app's Assistant** is handed a task with `POST /__board/task/hand {name, text?, base?,
  provider?, model?, effort?}`: it checks a model is set up **before it writes a byte** (409
  `no-model`, saying what is missing), takes the task as `assistant`, and starts a turn in the chat
  tied to the task, whose message is the task's number, title and description. The turn's end hands
  it back. How a chat is tied to a task, and how a turn that never ends is handed back, is in
  `assistant.md` (*A chat tied to a task*).
- **However the work ends, the task comes back the same way**: done (its report in the log), stopped,
  failed (*Stopped before it finished: …*), taken back by the person (`/task/back`, which also stops
  the Assistant's turn), or the app closed under it (handed back as the server shuts, and, after a
  crash, when the vault next opens). The person is never left with a task that says an agent has it
  when none does.
- **On the page** (`src/ui/TaskHand.tsx`): *Hand to* is the property line's *who* word and a row in
  a task's menu, *Send back…* a dialog with the line that goes first in the log, *Take back* and *Open
  the chat* while the Assistant holds it. The page writes none of it: it flushes the task's own save
  first, then sends the route with the `base` it holds. What the person sees is in `DESIGN.md`
  (*A task handed to an agent*).

Names claimed, grepped first: `POST /__board/task/take`, `/task/back`, `/task/hand`, the MCP tools
`task_take` and `task_hand_back`, `who: assistant`, `data-dag-task-glyph-turning`,
`data-dag-fileline-who`, `data-dag-hand-menu`, `data-dag-hand-missing`, `data-dag-hand-notice`,
`data-dag-task-menu-hand`, `dag-sendback*`, `data-dag-sendback*`, `--motion-turn`, and the home key
`chat-task-hands`.

### The keys and the drags (#729)

Decision T6.0 of the design refresh. DESIGN.md's *The keys and the drags* says what the person sees;
this is where it lives.

- **One table of keys**, `TASK_KEYS` (`src/ui/taskKeys.ts`), read by the shortcuts sheet, the
  tooltips, find and run's rows and `check:design`. The handler is the list's own, `useListKeys`
  (`taskList.tsx`): a row or a card in hand, never anything typed into, never after the leader.
  `W` (into this week, or out), `T` (picked for today, or put back) and `L` (a line for the log,
  `TaskLogLine.tsx`) are the new ones. Inbox's own `W` handler went: the list's does the same, and
  one Inbox row brought in is still Inbox's answer, which keeps the row until its toast goes.
- **What a key and a drag mean is one pure file**, `taskMoves.ts`: the tasks in hand and, for a
  drag, the target, in; the writes and the words, or why it is refused, out. A move into a week or a
  day puts a task of Inbox or Backlog in Todo in the same write; a finished task is refused; a
  sub-task that would close a loop is refused in the words the server uses.
- **`taskMove.ts` makes the writes and their one Undo.** Each write is a route's —
  `/__board/task/plan`, `/__board/task` (a `project:` line), `/__board/task/parent`,
  `/__board/turn` — under the sha1 the server reads. The Undo is the same kind of write, made only
  for a task that still says what the move wrote; one changed since is left, and counted. A plan is
  put back by `planBack`, which sends `day: null` where the move gave a day.
- **`POST /__board/turn` takes `week`** with `to: task`: the note is a task planned for that week, in
  Todo, in one write, so a note dropped on *This week* has one thing to undo. The MCP twin stays
  `turn_into` then `task_plan`.
- **Find and run**: `taskCommands.ts` publishes the keys as commands for the selection, else the task
  that last had the focus, else the one beside the list — the field takes the focus when it opens, so
  *the task in hand* is remembered, not read off the document.
- **A drag of a row or a card** (`useTaskDrag.ts`) is pointer events heard on the document by the task
  page in front (`startDrag`), a mouse or a pen only. Its targets are found by the attributes already
  there (`taskDropDom.ts`): the sidebar's places and pins, the Projects page's rows, a project's file
  in the tree, another task's row, and This week's bands. On This week a row over another band is a
  move between bands; over a row of its own band, a sub-task. A card of the board of columns is only
  heard off its board: a column is the board's own drag.
- **A note dragged from the files** is the sidebar's own drag: while it is over a place of Tasks or a
  pin, `taskAim` (`TaskFileDrop.tsx`, mounted by the shell, which holds the listing) says what a drop
  would do and does it. A project's file in the tree stays a folder's row there.
- **A calendar day is a target** (#747): `Target` has `day` and `noday` kinds, and `dropOf` answers a
  task's row dragged onto a day of the calendar, the same writes `T` and `W` make. What the
  *calendar's* own drags mean is `calendarMoves.ts` (*The calendar's keys and drags*), which reuses
  `weekToggle`, `dayToggle` and `taskMove.ts`.

Names claimed, grepped first: `dag-taskghost*`, `data-dag-taskghost`, `data-dag-taskhint`,
`data-dag-taskdrop`, `data-dag-taskheld`, `dag-logline`, `data-dag-tasklog-dialog`,
`data-dag-tasklog-field`, `data-dag-tasklog-problem`, `data-dag-filedrop-notice`,
`data-dag-filedrop-undo`, the command ids `task:*`, and `22-task-moves.css`.

## Projects

A **project** is a note whose frontmatter says `kind: project` (#719, decision T3.3): its goal is the
body, its `state:` one of five — planned, active, paused, done, cancelled — and it may have a
`target:` date and `milestones:`, a list of `Name, YYYY-MM-DD`. **A note is in a project when its
`project:` line names it**, and at a milestone when its `milestone:` names one. Either file can be
anywhere: a folder means nothing, and moving a file changes no project. The spec is *Project* and
*In a project* in [`spec/note.md`](../../spec/note.md).

    Launch.md                         ---                        Tasks/book-the-room.md    ---
                                      title: Pricing relaunch                              title: Book the room
                                      kind: project                                        kind: task
                                      state: active                                        state: todo
                                      target: 2026-12-01                                   project: Pricing relaunch
                                      milestones:                                          milestone: Beta
                                        - Beta, 2026-10-01                                 ---
                                      ---
                                      Ship the new prices before the year ends.

| Where | What it does with one |
|---|---|
| the sidebar | a project note wears a briefcase; a note's menu has *Turn into a project* (`kind: project`, and `state: active` when it has no state), a project's *Turn into a note*, *a task* or *an event* (*Turn into*) |
| Projects (`?tasks=projects`) | every project as a list row — state mark, name, state, target date, progress in words and a bar (`data-dag-project-row`) — and *New project* (*Projects and a project's page*, below) |
| the project's own page | the property line under the title (#679): its state with its mark, pressed to a menu of the five (`data-dag-fileline-project-state`), its target date, pressed to the due date's menu (`data-dag-fileline-target`), how far along it is (*3 of 5 done* and a bar, `data-dag-fileline-progress`), pressed to a menu — *Open in All tasks*, *Open calendar*, *Add a milestone…* — then its tags. Under the goal, its tasks (below). Its Details (#670) holds the rest as property lines (`ProjectDetails`): *State* (`data-dag-projectbar-state-pick`), *Target*, *Milestones* (`data-dag-projectbar-milestone`), *Tasks* with how many are in each state, each problem in words (`data-dag-projectbar-problem`), *Open tasks* and *Open calendar*, then the file's *Tags* and *Backlinks* |
| a task's own page | the *Project* row writes its `project:` line; a line naming no project, or a milestone its project lacks, is said under it |
| the Tasks page | the Filter button's *Project* — any number of projects, or none — and one project, or none alone, carried as `project=<id>` or `project=none`; a row names its project with a chip; a task typed in while filtered carries the project's line |
| the Calendar | the Tasks page's project filter; an event made while it is on carries the line, beside the project's note |
| a board, a note's `@` | the placed card says *Project · Active*; the reference picker labels a project as one |
| `?view=1`, a snapshot, the PDF | the state and target on a line above the text |

What is load-bearing:

- **One parser reads a project and one a membership** — `projectOf` and `joinOf` in
  `src/note/project.ts`, which the server, the page and the MCP tools import, held to
  `test/fixtures/projects.json` and the spec's cases. A missing or unknown state reads as planned;
  the old line, `project: active` with a `hue:`, is no project now but a note in a project called
  *active*, and the app never rewrites it (*Converting the old lines*).
- **A project is called by its name**: its title, or its file's name when it has none — the
  listing's `titles`. Names compare trimmed and without case (`nameKey`). **Two projects cannot
  share one**: `POST /__board/project/create`, `/project/rename`, making a note a project, and a
  `/retitle` or `/rename` that changes a project's name are refused in words, with the code
  `project-name-taken` (`refuseClash`, `server/projects.ts`). Two written by hand are each told so on
  their bar, and a member resolves to the first by file name (`projectNames`, `memberOf`).
- **Membership is a line, on any note but a project.** The listing, the feed and the index carry
  `joins` — `{project, milestone?}` per note — beside `projects`; a task, an event and a plain note
  may each join, so the calendar's project filter shows a project's events, but only tasks count
  toward progress. Membership is computed wherever it is needed from what the listing already has,
  and nothing stores it.
- **Progress is the tasks' states**: how many are in each, and of those not cancelled, how many are
  done (`progressOf`). A cancelled task is not counted. `GET /__board/project` and `project_read`
  answer it with the tasks and their milestones; `project_list` says it for each.
- **A milestone problem is told twice, in words**: on the task (`joinProblem`) and on the project
  (`projectProblems`, with how many tasks name it). Nothing refuses a task's line: it is the
  person's, and the project may gain the milestone later.
- **A rename rewrites the line in each of its tasks**, the tag rename's way: `rejoin` writes each
  note under its own sha1 through `recompute`, so a task changed meanwhile is read again and keeps
  its change, and one that kept changing is answered in `missed` — nothing is rolled back, and it names the
  old name until its line is set (`/__board/task`, `task_set`); a rename is not sent again, since the
  old name is nobody's by then. Templates naming the project are rewritten too. The page's own
  retitle and a file rename that change a project's name do the same (`keepingMembers`), and answer
  `rejoined`.
- **A write touches its own lines**: `withProject` sets `kind:`, `state:`, `target:` and a
  `milestones:` block list; `withJoin` sets `project:` and `milestone:` (leaving a project takes the
  milestone too). Every other byte, a CRLF ending and a byte-order mark included, is kept by the
  writer, and the store writes the canonical form (#649). The project's page writes through the
  note's own save; the sidebar and the CLI through `POST /__board/project {name, kind?, state?,
  target?, milestones?}`, recomputed on a conflict; a task's line through `POST /__board/task
  {name, project?, milestone?}`.
- **A task and a project are different kinds**: `kind:` is one or the other, and *Turn into* changes
  which (#721): a project's page offers *Turn into a task*, and a task that grew made a project takes
  its sub-tasks as its tasks.

### Projects and a project's page

**Projects** (#728, decision T4.0) is a place of the Tasks module, `?tasks=projects`
(`TasksPlace`, `src/ui/taskPlaces.ts`), with a row inside *Tasks* in the sidebar
(`data-dag-sidebar-task-place`) and a tab of its own.
`src/ui/Projects.tsx` draws it from the listing alone: `listedProjects` (`src/ui/projectModel.ts`)
orders them — Active, Planned, Paused, Done, Cancelled, then by target date and title — and counts
each one's progress off `tasks` and `joins`. *New project* (`C`) is a dialog of a name, a state and a
target date, made through `POST /__board/project/create`, so the file lands in the vault's tasks
folder and its name is refused if another project has it; the page then opens it.

**A project's page is its note's page** (T5.3), not a second page: the title, the property line and
the goal are `NoteView`'s, and `NoteView`'s `below` draws `ProjectTasks` (`src/ui/ProjectTasks.tsx`)
under the editor once the editor is up. What is load-bearing:

- **The rows are not the file.** They are drawn from the tasks that name the project, so editing the
  goal never touches them and no byte of them is in the note. A snapshot and `?view=1` draw none.
- **The goal is the note's editor**, which takes its own height here rather than the window's
  (`dag-note-view__page--project`); the page is the one scroller (`data-dag-tasks-scroller` on the
  note's `main`), which the long-list drawing and J and K read.
- **Rows are `TaskRow`** with no project slot, grouped by `milestoneGroups`: the project's milestones
  in the file's order, then the tasks that name none of them (one naming a milestone the project
  lacks is among them, and the project says so in words). Within a group the order is the list's:
  what needs the person first. A milestone whose every task is finished is **folded**, and its
  heading says how many it holds; Display's *Fold finished milestones* is `dag:project-fold`
  (`"0"` is off), in `PREF_KEYS` in the person's half. A group opened or folded by hand stays so for
  the visit. It folds by where a row is placed, so after the check's toast with *Undo* has gone.
- **A task typed under the rows lands in the project's Backlog**: `state: backlog` and the project's
  line, in the vault's tasks folder (`blankDraft(name)`, whose state is `landingOf`'s, `newTaskText`).
- **Every change is a write that was there already.** State, target date and `milestones:` are lines
  of the project's note, through the note's own save with its sha1 `base` (`NoteHandle.project`). A
  task's milestone is `POST /__board/task {name, milestone}`, from the row's status menu. A milestone
  renamed or removed rewrites the `milestone:` line of each of this project's tasks that named it, one
  write each, with *Undo* for a removal; a refused one is said at the foot. There is no new route and
  no new MCP tool: `project_set` and `task_set` already do all of it.
- A hidden tab's page answers no key (`off` on `usePageKeys`).

- **Display offers *List* or *Board*** (#732; *A list drawn as a board*, above). The board takes the
  place of the milestone groups, the *New task* row and *Add milestone* — `N` types into a column,
  and a card with no project in hand goes to Backlog — and stands in the reading column, scrolling
  sideways, as tall as its tallest column up to most of the window
  (`.dag-projectpage > .dag-tasks__columns`). *Fold finished milestones* is offered on the list only.

Out of this: a timeline, Overview and Tasks tabs, and the goal in Details.

Names claimed, grepped first: `dag-projectpage*`, `dag-projects*`, `dag-project-bar`,
`dag-projectbar__milestones`, `dag-milestone-dialog*`, `dag-note-view__page--project`,
`data-dag-projectpage*`, `data-dag-projects*`, `data-dag-project-row`,
`data-dag-project-state`, `data-dag-project-target`, `data-dag-project-progress`,
`data-dag-project-bar`, `data-dag-project-dialog*`, `data-dag-project-display`,
`data-dag-project-fold`, `data-dag-milestone*`,
`data-dag-task-menu-milestone`, `data-dag-projectbar-progress-row`,
`data-dag-projectbar-add-milestone`, the preference `dag:project-fold`, and `tasks=projects`.

**Details holds a document's properties (#670).** A note's page draws its Details through
`NoteDetails` in `NoteView.tsx`: the kind's section first — `TaskPanel`, `ProjectDetails` or
`EventDetails` — then the file's, under its title: *Tags* and *Backlinks* (`BacklinksLine`). Each is
a `PropLine`, and each writes through the page's writers — `changeTask`, `changeJoin`,
`changeProject`, `changeEvent`, `changeTags`, all the note's one save on `/__board/put` with the
file's `base`, a 409 merged by `merge3` — so there is no second way to write. A task's Details is
open until folded (`dag:task-panel`); a project's, an event's and a plain note's open from the window
row's *Details* and are shut on a new page. Details needs the room it always did (900px of page
beside it); on a narrow window the property line is the page's way to its properties.

**The property line (#679, decisions 4.2, 5.3, T5.3 and C4.0).** Under a note's title, whether
Details is open or not, `UnderTitle` in `NoteView.tsx` draws one `FileLine` (`src/ui/FileLine.tsx`):
the kind's words — `TaskWords` (`TaskPanel.tsx`: the state mark and status, priority, project, due
date), `ProjectWords` (`ProjectBar.tsx`: state, target date, progress) and `EventWords`
(`EventBar.tsx`: when, where, how it repeats) — then the file's tags (`TagWords`,
`src/ui/tags/TagWords.tsx`). Each word is a `<button>` that opens the menu Details opens for it
(`useMenus` in `TaskPanel.tsx`, `projectStateRows` and `dueRows` for a project) or, for what is typed, a
`LineCard` holding Details' own controls (`WhenLines` and `WhereField` from `useEventControls`, the
`TagEditor`). So the line is a second place to press, never a second writer: each change is one of
the handlers above, which rewrites the frontmatter line of that property through its one-span writer
(`withTask`, `withJoin`, `withProject`, `withEvent`, `withTags`) and saves with the `base`.
`test/file-line.test.ts` holds that each change on the line leaves every other byte of the file as
it was, LF, CRLF and behind a byte-order mark; the store then writes the canonical form (#649). What
the line leaves to Details: a task's plan (week and day), start, who, number and parent, its check
items; a project's counts per state and problems; an event's all-day switch and end are in the
*when* card. A property not set is its name, quiet, and can be set from the line; *Overdue* and
*Waiting for you* are heavy. The line's hooks are `data-dag-fileline` (the kind) and
`data-dag-fileline-<property>` on each word, apart from Details' `data-dag-taskbar-*`,
`data-dag-projectbar-*` and `data-dag-eventbar-*`, since both are on the page at once; the menus a
word opens are Details' (`data-dag-taskbar-menu`, `data-dag-projectbar-menu`), and a card is
`data-dag-fileline-card`. The bars and the line of pills the page drew under its title before
(`ProjectBar`, `EventBar`, `TaskPropsLine`, the tag bar) are gone. Names grepped first:
`dag-fileline*` and `data-dag-fileline*` were nobody's.

Names claimed, grepped first: `dag-project*`, `dag-projectbar*`, `dag-sidebar__project`,
`dag-tasks__project`, `dag-taskpanel__said`, `data-dag-project*`, `data-dag-projectbar*` (`-state`, `-target`,
`-progress`, `-counts`, `-problem`), `data-dag-projectline`, `data-dag-taskbar-project-problem`,
`data-dag-tasks-project`, and the query key `project`.

**Out, and why:** tagging as membership (a reference links and does not enrol, and a tag — *Tags*
below — groups documents without making any of them a project's); a folder as membership (#719
dropped it: a file's place is the person's); a project's colour (T7.2); any reading of the old line
by the app (a person converts it, *Converting the old lines*). Projects are reached over MCP too:
`project_list`, `project_read`, `project_create`, `project_set`, `project_rename`.

## Converting the old lines

A vault written before #716 and #719 marks a task by a `status:`, and a project by a folder holding a
note with `project: active`, `paused` or `done` and a `hue:`. Nothing in the app reads either.
**`anydag tasks convert` brings such a vault across, and only when a person runs it** (#722,
decisions T1.0, T3.3 and T7.2): opening a vault converts nothing, there is no offer to, and no route
or MCP tool converts. `--dry-run` prints every file and every line that would go and come, with the
vault's task count, and sends nothing but reads.

| Old | New |
|---|---|
| `status: todo`, `in-progress`, `done` | `kind: task`, the vault's next `number:` and the `state:` of the same word, where the status was |
| a project note: `project: active`, `paused`, `done`, `hue:` | `kind: project` and the `state:` of the same word; the colour goes |
| a task under that note's folder | a `project:` line with the project's name; the file stays where it is |
| an event: a `start:` moment and no kind | `kind: event` above the `start:` |

The rules for one note are `src/note/convert.ts` (**the only reader of the old lines, imported by the
command alone**, `test/convert.test.ts`) and the spec's *Converting the lines written before v0.2*
with its `note/write/upgrade-*` cases. The rules that take a vault are `cli/convert.ts`:

- **No line of the author's is overwritten.** A `kind:`, `state:` or `number:` in the way, a
  frontmatter a line writer cannot change without changing something else, or a `status:` that is none
  of the three leaves the file as it is, named with the reason. `project: active` where a
  `kind: project` is called *Active* is a membership, and left.
- **Membership was a path, so the innermost old project folder gives its name** to each task under
  it — one already `kind: task` too, once, while the folder's note is still old. Only tasks: the other
  notes and events in the folder are counted in the report, not joined. A project note at the top
  level, or a second one in a folder, becomes a project with no tasks, and a nested project is in no
  other.
- **Two projects cannot share a name** (#719). The first by file name is converted and the others
  left; their tasks gain the line on a run after one is renamed.
- **Numbers go to the oldest task first** (the listing's `created`), minted one at a time through
  `POST /__board/task/number`; the dry run reads what they will be from `GET /__board/task/number`.
- **Every write is `POST /__board/put` under the sha1 the note was read at.** A 409 (or a note gone)
  is reported and the file left to the other writer, and nothing is sent again; the command exits 3.
  **Project notes are written last, and one whose folder had a task skipped waits**, so the next run
  still finds an old project folder and finishes both. A number minted for a skipped write is spent.
- **A second run changes nothing**, and a file converted whole is one write, so none is half converted.
- **Templates are converted** — the notes made from them are then what they were — with no number, in
  no project. A file in the trash is not listed, so one restored later is converted by another run.
- The store writes what it always writes, LF with no byte-order mark (#649): a CRLF file's every line
  ending changes, which the dry run says under the file.
- There is no undo and no snapshot: the dry run is the check, and a copy of the folder the way back.

## Tags

A **tag** is a word in a document's frontmatter `tags:` — a note, a task, an event, a board, a quiz
or a table — with a colour, one of the ten hues. Tags group documents across folders, beside
projects and independent of them (#327). Four design points: the frontmatter of every kind rather
than a sidecar, one vault-wide tag list that holds the colours and syncs, a rename that rewrites
every file through the ordinary write path, and creation where the tag is used.

    ---
    title: Q4 planning
    tags: [meeting, pricing]
    ---

| Where | What it does with one |
|---|---|
| a note's, a task's or an event's own page | each tag a word on the property line under the title (#679), and *Add tag* while there is none: any of them opens a card under it with the editor that suggests tags and creates one inline (`TagWords`, `data-dag-fileline-tag`, `data-dag-fileline-card="tags"`). In Details the tags are the *Tags* line of the file's section, under the kind's own (#670): chips and the same editor |
| a board, a quiz, a table | *Tags…* in the top bar's `⋯`, which opens the editor in a popover |
| the sidebar | *Tags…* in every document row's menu, the same popover |
| Settings → This vault → Tags | the tag manager: every tag with its colour and count, *Unused* last; recolour, rename (a rename onto an existing tag merges), delete |
| the Tasks page | a *Tag* filter beside **Filter**, `tag=<name>` or `tag=none`; a row shows up to two chips and an accessible *+n* |
| the Calendar | the same filter, in its Display, over tasks, events and notes; no chips on items |
| search | `tag=` keeps only hits in documents carrying the tag, and with no words lists them all; the card shows the filter as a chip |
| `?view=1`, a snapshot, the PDF | the chips, read only, on the line above the text |

Ten things are load-bearing:

- **A tag is in the file, and only there.** Every kind already starts with a frontmatter block (a
  board's `flow:` and `pages:`, a quiz's `shuffle:`), `parseBoard` ignores a key it does not know, and
  the quiz and table parsers keep `front` byte for byte and never write it, so one key covers all
  six. No SQLite table holds tags: a second copy would have to be reconciled with the files. A
  sidecar per document (`.anydag/meta/<id>.json`) was turned down — tagging would mint an id first,
  which is a write into the file anyway; a rename made outside the app would lose the link; sync
  would carry two files; and `cat` would not show the tags. Attachments carry none.
- **One parser reads tags and one writer changes them**, `tagsOf` and `withTags` in
  `src/note/tags.ts` — no browser, no `@/` — which the page, the server, the CLI and the MCP tools
  import, held to `test/fixtures/tags.json`. **Lenient, as Obsidian is:** a list in flow form
  (`[a, b]`) or block form (`- a`, indented or at column 0), or a string split on commas and blanks
  (`tags: a, b`, `tags: a b`); a leading `#` is dropped; a tag is letters, digits, `_`, `-` and `/`
  with at least one that is not a digit (Obsidian's rule), and an entry that is not one is ignored.
  **Case is ignored** — `Pricing` is `pricing` — and a `/` is a character, not a level: nested tags
  are out. **The singular `tag:` is not read**: Obsidian dropped it, and reading it would be a second
  key every write had to choose between. **An inline `#tag` in a note's text does not count**: a
  rename would have to rewrite prose under the editor's one-block rule, and `#` is a heading, an
  anchor, a hex colour and an issue number.
- **A write touches the `tags:` line and the lines under it**, `withKeys`' rule, and every other
  byte stays. A block list stays a block list at its indent; a flow list or a string is written as a
  flow list, one line, which `merge3` can merge; a new key is a flow list; an entry YAML would read
  as something other than a string (`yes`, `null`, `1e3`) is quoted; an entry that is not a valid tag
  is kept byte for byte; nothing a write was not asked to remove is dropped. Taking the last tag off
  removes the line, and a block that leaves empty goes. A board that gains a frontmatter keeps the
  blank line after it (`withTitle`'s board rule).
- **A colour is one of the ten theme hues** (`HUE_ORDER`), drawn as
  `var(--dag-color-hues-<hue>)`, so a theme restyles tags and no literal is added. **A tag nobody
  registered gets a default derived from its name** — a stable hash over `HUE_ORDER`
  (`defaultHue`), the same on every device, in the CLI and over MCP — and nothing is written for it.
- **`.anydag/tags.json` is the tag list**, `{"meeting": {"hue": "coral"}}`, keyed by the tag's
  name as it was registered and read ignoring case. A tag **exists** when a document carries it or
  the list registers it. It is **registered** when somebody creates it — typed as a new name in any
  document's Tags, or a name the vault has never seen given to MCP `tag_apply` — or recolours it, and
  it stays listed after the last document drops it, as *Unused*, sorted last. **The file is written
  only then, so opening a vault writes nothing.** It syncs (`ALLOWED_IN_ANYDAG`) and merges by key
  with `mergeKeys`, `.anydag/settings.json`'s rule, so two devices recolouring two tags keep both and
  the same tag recoloured on both is the remote's. Every write to it is one function
  (`server/tags.ts`) that reads the file, changes one key and writes back only while the file still
  has the sha1 it read (`writeRawIf`), trying again on a mismatch, so a pull or a hand edit in
  between is never overwritten. The watcher raises **`dag:tags`** when it changes, from anywhere, and
  every page reads the list again. Turned down: `dag:tag-colors` in `.anydag/settings.json` (the page
  writes that bundle whole with no base, so an open Settings tab could wipe a colour an agent had just
  set, and a map under one key merges as one value), and the app home (colours would differ between
  machines).
- **The listing carries tags, as it carries `task`.** `frontOf` reads them for every text kind,
  kept against the file's stamp; `Tree.tags` maps a name to its tags; the kept listing (#280) holds
  them, so a warm listing costs only what changed. `/__board/list` answers `tags`, every document
  event on the change feed carries them so a row redraws in place, and `/__board/index`'s docs carry
  them — that answer is cached in `parse.sqlite` under the build that cut it, so an older build's
  rows are dropped and parsed again, and nothing migrates. **`GET /__board/tags`** is the list:
  `[{name, hue, registered, count, kinds}]`, every tag a document carries and every registered one
  (`count: 0` is *Unused*); `name` is the registered spelling, else the most common one, and
  `registered: false` means the hue is the default.
- **A template's tags are the notes' it makes**, so a template is left out of counts and filters, as
  it is left out of `tasks` — and a rename or delete still rewrites it, so a new note does not bring
  the old tag back.
- **A rename or a delete rewrites every file, and rolls nothing back.** `POST /__board/tags/rename
  {from, to}` and `/delete {tag}` take the documents carrying the tag from the listing and rewrite
  each with `recompute()`, `server/relink.ts`'s pattern: an ordinary write under the text's sha1, a
  409 recomputed from the text that beat it, four tries. A file that keeps changing is answered in
  `{files, missed}` — a rollback would be more writes that could meet a 409, undoing work that landed —
  and until it is finished the vault honestly holds both tags. **Both are idempotent**: a file that
  already has `to`, or no longer has `from`, needs nothing, so *Try again* sends the same request.
  **Renaming onto a tag that exists merges them**, one entry per document, after the manager asks.
  **The colour moves at the start**: `to` is registered with `from`'s hue unless it has its own,
  which wins, so a partial rename does not repaint 41 documents in a default; `from`'s entry is
  dropped once `missed` is empty, and so is a deleted tag's. **Deleting a tag no document carries**
  rewrites nothing, drops the entry and offers *Undo*, which puts it back with its hue. The lock
  refuses all of them; called from the Assistant they run inside the request, so the chat's undo
  covers them (`chat/record.ts`), as it covers a relink.
- **A tag is made where it is used.** The editor is an ARIA 1.2 combobox (`aria-expanded`,
  `aria-controls`, `aria-activedescendant`): typing suggests tags with their dots, *Unused* ones last;
  Enter takes the highlighted row, so an existing spelling wins; Backspace in an empty field removes
  the last chip. A name that matches nothing ends the list with **Create tag "…"** — an `option`
  named with its colour, *Create tag roadmap, colour Spruce, default* — over a `radiogroup` of the ten
  swatches with the default selected: Enter creates it with the selected one, a click on a swatch
  with that one, and either way the tag is added and registered at once, the field empties and keeps
  the focus. **Names are prevented from going wrong rather than refused**: a typed space is written
  as `-`, a pasted list is a tag per item, a leading `#` is dropped, and the one refusal left, a name
  of digits only, offers the fix (*A tag needs a letter. Use q-2026?*). **A typo does not stick**: a
  tag created and removed again in one editing session, and carried by no other document, is
  unregistered. **A chip's dot recolours the tag**, through the same swatches and *Use the default
  colour*. The suggestion list and every picker are on the popover layer, anchored to their field.
- **Every swatch is one component**, `Palette` (`src/ui/Palette.tsx`), a 16px dot in a 24px hit box, 44px under 720px where a strip
  wraps to two rows of five. Only a tag is given a colour: a project has none (#734). A chip's 8px dot has a 24px hit area, and under 720px a tap anywhere on an editable
  chip but its × opens the picker. *+n* on a Tasks row is a focusable chip named *2 more tags:
  meeting, design* whose names are in the drawn `Tooltip`, never a `title`; under 720px it is a 44px
  target that opens a popover listing them.

A chip is a pill: `--dag-color-paper100` ground, `--dag-color-outlineSoft` border, `ink` text at
`--chrome-text-sm` and the hue only in its dot, so its contrast passes in every theme without
measuring ten hues. The manager has no *New tag* button — its hint says to create a tag where it is
used — and each row is the dot (the picker), the name, the count or *Unused* in `slate`, and a quiet
`⋯` with *Rename* (in place; onto an existing tag it asks *Merge into "pricing"?*) and *Delete…*,
whose dialog says *Remove "meeting" from 12 documents? Each of the 12 documents keeps everything
else; only "meeting" is taken off.* A partial result is the notice *Renamed in 41 of 42 documents.
"Q4 plan" kept changing.* with **Try again**.

Tags are reached over MCP: `tag_list` (`GET /__board/tags`, and with `tag` the documents carrying
it), `tag_apply` (add and remove on one document of any kind; a name the vault has never seen is
registered, with `hue` or its default), `tag_rename`, `tag_delete` (both answer `{files, missed}`) and
`tag_color` (`null` resets to the default and keeps the tag registered; only `tag_delete` unregisters
one). The `*_list` and `*_read` tools, `task_list` and `event_list` report `tags`; `task_list`,
`event_list` and `search` take a `tag`; `note_create`, `task_create` and `event_create` take `tags`.
There is no `anydag` command: a tag is finer than a whole file (*The command line*), and the CLI reads
them back through `anydag ls --json` and `<kind> cat`.

Names claimed, grepped first: `dag-tag*`, `dag-tags*`, `dag-tagedit*`, `dag-palette*`
(`dag-swatch` is the board panel's),
`data-dag-tag*`, `data-dag-tags*`, `data-dag-palette*`, `data-dag-setting-tags*`, the Settings tab
`tags`, the query key `tag`, and the event `dag:tags`. The icon is the existing `tags`.

**Out, and why:** any change to projects (a tag never enrols a document in one, and #82 decides
whether tags replace them); nested tags; an inline `#tag`; tags on attachments, on a quiz question or
on a table row; choosing several tags in one filter (one, every or none, as the project filter);
saved views and a tag filter on the Quizzes page; a colour per document; and tag dots on calendar
items, which are too small for them.

## The calendar

Tasks, events and notes on one timeline, at `?calendar=day`, `week` or `month` — `1` for the range
this browser used last — with `date=` beside it. **Not `view=`**, which is the read-only page's key.

**The frame: three ranges, the range in the header, the plan at the side** (#741, decisions C3.0,
C4.0 and C4.3; DESIGN.md's *The Calendar's frame*). `CalendarView` is handed a `PageHeader` and
calls it with, in order:

- `where`, the part that stands in the page name's place: **the range's words** (*Fri 4 Dec*, *30 Nov
  to 6 Dec*, *December 2026*, `rangeWords` in `model.ts`, the year only when it is not this one),
  its two arrows and *Today* (`RangePlace` in `src/ui/CalendarFrame.tsx`). The words are a button
  that opens **a month to jump to** (`JumpMonth`): its own arrows move it alone, the range's days are
  marked and today ringed, the arrow keys walk the days, and a day takes the page to it with `date=`
  following. It is the month view's grid, so *Weeks start on* reaches it.
- the views, **Day, Week and Month** as one switch, and nothing else: `VIEWS` in `model.ts`.
- `others`: **how the week is going**, *5 of 9 done* and a bar (`WeekGoing`), in a day or a week.
  The count is the `week` of `calendarRange` — `weekPlan`, the one function *This week* in Tasks
  calls — over the whole vault, not the project or tag Display narrows to, so the two never disagree.
- **Display** (each range's layout, *List* or *Hours* for a week and for a day; the three kinds;
  each other calendar by name and when it was last read; the project; the tag; *Add a calendar…*,
  which opens Settings → Other calendars; with how many are held back as a number after its word —
  a layout is not held back).
- **New event**, which opens the row an event is typed into on the day in hand (*Making an event*,
  below).

**The plan's side** (`PlanSide`, `dag-calside`) is a 240px column at the left of a day or a week,
drawn from the same `calendarRange` answer: this week's tasks with a `week:` and no `day:` (those
Display shows), *Pull from Todo* with how many tasks wait with no week, which opens Tasks on *This
week* (#726), where Todo is pulled, and at its foot **next week**, its count of tasks and the marks
fixed in it (`next.marks`), which opens next week. A month has no side; its weeks say what they hold
(*The month*, below). In a day drawn in *Hours* the side begins with **what was picked for the day** (below).

**Under 720px** the views are a `select` (`dag-calendar__range`) on the header's views row, with
Today and **Plan** (`PlanSheet`), which opens the side as a sheet over the page (`Dialog`, Escape
gives the focus back). The words and arrows keep the title's place; every control is 44px.

**Rows and Days are gone**, and the small month with them: a `calendar=rows`, `calendar=days`, or a
remembered `{"view":"rows"}` opens the week (`viewOf`), and `days=` is dropped when the range moves.

### Colour on the calendar (#748)

The calendar's screens were agreed in grey (C4) and take the theme's roles in C6; the table, surface
by surface, is *The calendar's surfaces* in `DESIGN.md`, and `npm run check:design` holds it. All of
it is declarations in `src/styles/chrome/14-calendar.css` over what the drawing files already say on
the element, so no `.tsx` chooses a colour.

- **Only what is overdue has a hue** beside the accent (C6.1): *Overdue* is `dangerText` and heavy in
  a list's fact, the strip's word and a month's word. Today's disc and the line of now are `ink`
  with `paper` figures; the month to jump to rings today in `ink` and tints its range `paper200`.
- **An event has no hue**, and no calendar has one: a vault event in Hours is a `paper200` block with
  a `slate` edge, one over `paper100` with `slate` words, one of a day or more a `paper200` band (a
  month's, and the strip's, which drops the mark's outline for it), one from another calendar `paper`
  with a dashed `outline`. A mark's border is `outline` in every layout, a list's too.
- **The plan's side is a `paper100` strip**, so a row under the pointer on it is `paper200`, and so
  are a list's rows under the pointer on today's column.
- **The accent** is on *New event*, a focus ring, a row being typed (#746: the field's `accent` border
  and ring, and in Hours the drop target's tint and the drawn hours' outline), the block a drag in Hours
  would land as (`dag-cal-hrs__ghost`, #811: `accentSoft` and a dashed `accent` outline, a drop target
  drawn where it lands), a day a drag marks or a
  range is drawn over (`data-dag-cal-picked`: `accentSoft` and an inset `accent` outline, over
  today's grey, a column's stuck heading included) and an event page's link. A kind ticked in Display
  is `ink`.
- **Not drawn yet**: the thing whose card is open (#745, `paper200` and heavy) and a drop on a week's cell (#747, `accentSoft` and the outline) get
  their selectors, and their lines in the check, with the surface.
- `e2e/calendar-colours.spec.ts` reads these from the computed styles in all four themes, checks no
  other hue is anywhere on the calendar, and measures its text against 4.5:1.

### The two layouts of a week and a day (#742, #743)

A week and a day are drawn as *List* or *Hours* (`CAL_LAYOUTS`, `LAYOUTS` in `model.ts`; C3.2).
Display chooses, each range remembering its own in this browser (`dag:calendar-week-layout`,
`dag:calendar-day-layout`, `useLayouts`): *List* is written as nothing and is what a range opens in,
and a snapshot, which reads no preference, draws it. The page says which it drew as
`data-dag-calendar-drawn`.

**List** is **a week and a day as lists** (#742, decisions C3.1, C4.0 and C4.1; DESIGN.md's *A week
and a day, as lists*):

| Where | What it does |
|---|---|
| `src/calendar/list.ts` | what a day's rows say, no drawing: `dayList` turns one day of the range answer (`calendarDays`) into marks, events, tasks and notes — it filters (kinds, project, tag) and words them, and places and sorts nothing again; `weekShape` and `WEEK_COLUMN_MIN` say a week's shape |
| `src/ui/CalendarList.tsx` | the drawing: columns, bands or one day (`data-dag-cal-list`), the day's heading, the notes' count, and where a week down the page opens |
| `src/ui/calendarItem.tsx` | what the lists, the month and the hours share about one item: its link, its menu, its tooltip's words, and the drag over days that asks for an event |

- **A day's rows, in the range's order** (C2.0): marks, events by time, a hairline when both events
  and tasks are there, tasks, then the notes' count, which unfolds them. The filters are Display's:
  a kind off takes its rows, a project's own milestones and target are no kind's and are left out
  only by the project or tag filter (the filter names the project itself).
- **A row's one fact**: *Overdue* for a deadline's own day or a pick, passed and unfinished; else a
  task's project; an event's other calendar, `<calendar>, kept`, its place, that it repeats, or how
  long (`30 min`, `1 h`, `to 21:00`); a milestone's project. A week's columns say only *Overdue* and
  what a kept event says (*Moved*, *Gone from …*). A deadline with a `start:` is on each day of its
  span, saying *Due Fri 11* until its own.
- **What is past is quiet** (C4.1), against the minute: `useMinute` ticks, and an event is over once
  its end moment is (`at.end <= now`), a date once its last day is; a finished task; a note; a
  project's date or a task's start gone by. A deadline passed unfinished is not quiet.
- **The week's shape is measured, not asked of the window**: a `ResizeObserver` on the list, whose
  scrollbar's room is always kept (`scrollbar-gutter`), so the width does not move with what is in
  it. Seven columns of 120px need 840px: at 1440 with the sidebar and the plan's side that is there,
  at 1024 and on a phone it is not.
- **A week down the page opens at today** (`useOpensAtToday`): a spacer under the last day lets any
  day reach the top, and the place is held as the list arrives and the window changes, until the
  person scrolls, presses or takes focus there. A week without today opens at its first day.
- **Making from a list**: a press on the empty part of a day opens the event's row on it, a drag
  across days opens it over them (`useDayRange`), and a finger's tap does the first while its swipe
  scrolls (*Making an event*, below). A row of a list is moved by a drag and by the keys of *The
  calendar's keys and drags* (#747); a row's menu is the item's. Another calendar's row is no link; a
  project's date opens the project and has no menu.

**Hours** is `CalendarHours` in `src/ui/CalendarHours.tsx` (`dag-cal-hrs`), and all of its placing
is `src/calendar/hours.ts`, with no DOM and no clock (`test/calendar-hours.test.ts`):

| | |
|---|---|
| `hoursNeeded` | the hours drawn: from the first timed event of the days to the last, in whole hours, never less than 09:00 to 18:00 (`HOURS_AT_LEAST`). An event across midnight needs its part of each day |
| `stackDay` | one day's events placed: in the order they start, each **set in** once more than the events still going, up to `DEEPEST`, and drawn over them. Two that start closer than one line of a name — a number of minutes the caller passes, since the grid is fitted to the window — share the width side by side. A shorter event than that is a line tall, and each says its `room`: the minutes from its top nothing covers, which is how many lines its words get |
| `nowOn` | the line of now: on today only, in the zone shown, and only while the clock is inside the hours — they are the events', not the clock's |
| `isOver` | what is quiet: a timed event whose end has come, an all-day one whose last day has passed |
| `stripOf`, `stripRows` | the strip: each mark of the range answer once over its days (a project's milestone and target among them), then the tasks picked for each day, where the answer puts them (a pick past and unfinished is the side's again); packed into lines, and past `STRIP_LINES` how many more each day holds |
| `pickedOn` | a day's side: its picked tasks and the notes made on it |

The grid is **fitted to the window and never scrolls**: it is the flex space left under the headings
and the strip, and every block is placed in percentages of it (`--top`, `--len`). The page measures
one thing, the grid's height (a `ResizeObserver`), to say how many minutes a line of a name is. In a
week the headings open their days; in a day there is none, the strip holds marks alone (none, no
strip), the side adds the picked tasks and the notes' count, and a block shows its place after its
name. **Under 720px a week in hours is one day**, the one the address's `date` names, with the week's
seven days above to pick another (`dag-cal-hrs__pick`). A block is the calendar's own item
(`ItemLink`), so a press opens it and its menu is the calendar's; a block is
moved by a drag and by the keys (#747), and its foot pulls its end; a drag over empty hours makes an
event (*Making an event*, below).

    ---
    title: Team offsite
    kind: event
    start: 2026-10-03T09:00+02:00
    end: 2026-10-03T17:00+02:00
    where: 12 Rue Tarik Ibn Ziad
    remind: 30m
    ---
    Agenda, who is bringing what.

| Where | What it does |
|---|---|
| the sidebar | **Calendar** opens the page; **New event** makes `untitled` at the next whole hour, an hour long, and names it in its title; an event's row wears a calendar clock; a row's menu has *Turn into* an event, or from one a note, a task or a project |
| the Calendar page, in Hours | the hours the range needs fitted to the window, a strip of marks and picked tasks above, overlapping events one over the other, the line of now on today; a day's side adds what was picked for it; a drag over empty hours opens a row at them |
| the Calendar page | each occurrence of an event that repeats, with a small loop after its title, opening the series' file; a drag on one asks *This one* or *All* where it is let go; an event's place after its title; a month of week rows, each beginning with the week and what it holds, whose days hold marks and events and whose bands span days (on a phone, dots and the chosen day's list), or a week or a day as lists or as hours, with the plan's side at the left; the range's words, arrows and Today in the header, and a month to jump to from the words; how the week is going; Tasks, Events and Notes switched on and off; the Tasks page's project filter; a click opens a thing, a right-click on one — or `shift+F10` — opens its menu, `N`, *New event*, a click on a month's day or a list's empty room, or a drag across days, opens a row to type the event into, and Enter makes it; in a month a drag on an event or a task moves it by days or pulls one of its ends |
| an event's own page | the property line under the title (#679): *when* (`data-dag-fileline-when`), pressed to a card with all day, the start and the end and the zone they are shown in; *where* (`data-dag-fileline-where`), pressed to a card with the field, written when it is left, and a button that opens a place that is a link; how it repeats, as words (`data-dag-fileline-repeat`: the file's `repeat:` line says it, and nothing on the page writes it); then its tags. Since #745 the line is also *reminder* (`data-dag-fileline-remind`) and the days it skips (`data-dag-fileline-skip`), and **a day is a word that opens the app's date menu and a time is typed** — see *An event's page, and the card*. Its Details (#670) holds the same controls as its *Event* lines (`EventDetails`; one hook, `useEventControls`, and one `WhenLines` for both), the zone said under *Ends*; the top bar's `⋯` has *Turn into a note*, *a task* and *a project*, and a plain note's *Turn into an event* |
| a task's own page | a *Starts* date beside *Due* |
| a board | a placed event's card says *Event* and when |
| a project's bar | *Open calendar*, filtered to it |
| `?view=1`, a snapshot, the PDF | the event's time on a line above the text, in the reader's zone, and its place — a link that opens, or an address as written |
| Settings | *Weeks start on*, the person's; *This computer → Other calendars*, the calendars read by address |

Eighteen things are load-bearing:

- **An event is a note that says `kind: event` and has a `start:`** (#735, C2.0). A date is all day
  and a time is a time — there is no `all-day:` key, a second key that could disagree with the first.
  An all-day `end:` is the last day, inclusive; a timed one the moment it stops; an end in the other
  form is none; with no end an all-day event is a day and a timed one an hour (`EVENT_LENGTH_MS`, a
  working number, which the calendar's `HOUR` is). The kind decides first: a note that says
  `kind: task` is a task, whose `start:` is its start date; *Turn into a task* on an event keeps the
  event's lines, unread, and gives the task the day the event starts (#721). `kind: event` with no `start:` is no event: nothing puts it on a day. **A note with a
  `start:` and no kind is still an event** — every event written before #735 is one, and a
  `status:` decides nothing since #716, so a task written before it with a `start:` is one too —
  until `anydag tasks convert` (#722) writes their kinds; whether a `start:` with no kind is read after
  that is the maintainer's to say.
- **The kind follows the start** (`eventChangeFor`, `taskChangeFor`'s twin, inside `withEvent`): a
  plain note given a start is written `kind: event` with it — `event_set`, the route; *Turn into an
  event* writes its own (#721) — and an event whose start is taken out loses that line with
  its times, its `where:` left in the file, unread. An event written before #735 that is moved gains
  no kind line: only the lines asked for change. **A new event is written once, by `eventText`** —
  title, kind, start, end, place, body — which the page's `blankEventText` and `event_create` both
  call, so an agent's and the page's are the same bytes (`test/server/events.test.ts`); a time with
  no end is given one an hour on, in the vault's zone on the server and the viewer's on the page.
- **A place is a line, `where:`**: an address, shown as written, or a link, which opens — on the
  event's own page (a button beside the field) and its read-only line. `whereLink` is the one rule:
  a single absolute `http`/`https` URL, so no file can make the page follow `javascript:`. On the
  calendar it is the item's words after its title (`dag-calendar__place`), because the item is
  already a link to the note. It is written by `scalarOf`, the tags writer's rule.
- **An event across days is one event**: one file, one entry in `/__board/list`'s `events` and the
  index, one row in `event_list` — never one a day — and `itemsOf` gives it a first and a last day,
  which the month draws as one band, the strip of Hours as one bar across them, and a list puts
  on each day.
- **An event repeats by three lines, and one file is the series** (#736, C2.1): `repeat:` — `daily`,
  `weekdays`, `weekly`, `every N weeks`, `monthly`, `yearly`, read by `repeatOf`, no `rrule:` — `until:`,
  the last day it can fall on, **included**, and `skip:`, the dates it does not happen, written as a
  flow list earliest first (`withSeries`, `src/note/repeat.ts`; `until:` and `skip:` are read only on a
  series). The occurrences are **worked out for a range and never stored**, by one pure function,
  `occurrences` in `src/note/series.ts` (series + range + zone → occurrences), which the calendar's
  `itemsOf` (through `occurrencesOf`), `event_list` and the occurrence route all call. Its rules,
  held by `test/series.test.ts` and `spec/conformance/note/occurrences.json`:
  - **The start is the first occurrence** and each later one is a step **counted from the start**,
    never from the one before — so a short month drags no later one back.
  - **`monthly` on a day the month lacks falls on the month's last day**: 31 January → 28 (29)
    February → 31 March → 30 April. **`yearly` on 29 February falls on 28 February** in a year
    without one. `weekdays` is the start, whatever day it is, then each Monday to Friday after it.
  - **An occurrence keeps the series' wall-clock time in the vault's zone** (*The time zone*): the
    start's clock reading there, on the occurrence's date, with that day's offset — a weekly nine
    o'clock is at nine across both Europe's and the United States' changes. A time inside a
    spring-forward gap is an hour on (`instantOf`'s rule); a time written with no offset stays one.
    The server reads it in the vault's zone, the page in the viewer's — which is the vault's unless
    a person chose another.
  - **It jumps to the range**: `firstStep` is arithmetic — days, weeks, months or years from the
    start to the range — so a range a year away from a series ten years old costs what the range
    holds. `weekdays` walks the range's own days. At most `MOST_OCCURRENCES` (1,100) per call.
  - An occurrence's **date** is what `skip:` names and what `until:` is compared with.
    An `until:` before the start is therefore no occurrence at all: a file written by hand that way
    is read as a series on no day, and every writer refuses to make one (#818, `untilProblem`).
- **Moving or changing one occurrence asks *this one* or *all*.** On the calendar, an occurrence
  (`CalItem.occurrence`, its series in `CalItem.series`, `name` the series' file — so a click opens the
  series) is dragged in a month like any event, and **where it is let go a menu asks** — `ScopeMenu`, the item
  menu's own control (`MenuCard`): *This one* or *All*, Escape writing nothing. **All** writes the one
  file: `seriesMoved` carries the occurrence's move back to the series' first — its start and end
  keeping their clock, and `until:` and `skip:` moved the same days, so every occurrence follows and
  none falls off the end. **This one** is `POST /__board/event/occurrence`: the server checks the
  date is an occurrence of the file as it read it, writes **a new file** — the series' text, body
  and place included, without `repeat:`, `until:` and `skip:` (`detachedText`), at the new times,
  titled as the series and named `<title> <date>`, its `project:` line kept so it stays in the series'
  project (#719) — and then **the series with the date in its
  `skip:`, over the sha1 it read**. If that second write is refused the server deletes the copy and
  answers 409, *nothing was written*; if even that fails it says, in words, which two files to look
  at. The page shows a refusal in a toast (`data-dag-calendar-refused`). In MCP, `event_set` takes
  `scope: "this" | "all"` — **required when the event repeats** — and `date` for *this one*;
  `event_create` takes `repeat` and `until`, and `event_list` reports `repeat` (rule, `until`,
  `skip`) and, given `since` and `until`, each series' `occurrences` there. An event's own page is
  its series' file, and since #745 it says how the event repeats as a word that changes it
  (`data-dag-fileline-repeat`, *Repeats* in Details, `data-dag-eventbar-repeat`): a change to its
  **time, place or reminder asks *this one* or *all*** (`useSeriesQuestion`), and its rule and the day
  it stops are every occurrence's and ask nothing (see *An event's page, and the card*).
- **One parser reads it**, `eventOf` from `src/note/event.ts`, which the server imports, held to
  `test/fixtures/events.json` — the moments too (`whenOf`), lenient in spelling only: a space or a `t` for the `T`,
  `+0200` and `+02` for `+02:00`. **They check the form and never the order**: whether an end comes
  before a start in two zones is the calendar's arithmetic, done in the viewer's zone.
- **A time carries its offset, and every writer the app owns writes one** — `timeOf` on the page and
  in the CLI, **the chosen zone's** offset for that date (see *The time zone*
  below). The route and the MCP tools take a time without one and put that zone's on
  (`placed` in `server/frontmatter.ts`); a file written by
  hand without one is read as that wall-clock time wherever it is viewed, because refusing it would
  take an agent's `09:00` off the calendar with nothing anywhere to say so.
- **A note's created date is the index's**, `Tree.created`, beside the id: the SQLite row's
  `created`, an instant in UTC, never a line in the file. A rename, a folder move and a
  transfer between vaults carry it; a copy is new. A file the index has never seen is dated at its
  birth time, else its last modification, and that is kept; if the index is rebuilt the dates fall
  back the same way.
- **`src/calendar/model.ts` and `hours.ts` are all of the arithmetic and none of the drawing.** Days are strings in
  the viewer's zone and a step is `setDate` (see *Things that will bite*); `itemsOf` places every task,
  event and note of the kinds shown; `lanes` packs a run of days' bars lowest-lane-first; `cutDay`
  cuts timed events to a day, which Hours stacks (`stackDay`); `fieldsOf`, `eventFrom`,
  `withStart` (which keeps an event's length), `withEnd` and `withAllDay` are what the event bar
  writes.
- **A timed event of a day or more is drawn as an all-day one**, as every calendar draws a trip;
  shorter, Hours draws it at its time, cut at midnight into each day it touches. A month draws three
  lines of a day and says how many more it holds, which opens that day on its own (*The month*). **A
  day's number is a 24px button in its 30px header, and an all-day bar is 24px tall**; a timed block in Hours keeps
  its event's own height, because that height is the duration — the one deliberate exception to the
  24px floor `e2e/touch-targets.spec.ts` holds.
- **A drag across days makes an event, and in a month a drag on an event or a task moves it.** What
  makes one is a row to type in (*Making an event*, above). **The title is the file's, once**:
  `/create` names the file after the title and drops the `title:` line, so the event's own page reads
  the leaf of its name as its title (*Notes*), and the bar above agrees. A press on an
  item that does not move is a click that opens it (a real link, so a modifier opens a tab). One in a
  month that does picks it up, along the days, where the days it would land on wear the mark a range
  does. It keeps how long it is — `shiftEvent`, and a task's start and due move together
  (`shiftTask`). **The last few pixels at either side of a bar pull that end**, the other end kept and
  never passed (`withEdge`, `taskEdge`); an end off the page has none. `useCalendarDrag` is
  all of it, and what it previews is exactly what it writes. Four things about it: **the move is measured from where
  it was pressed**, never from the item's first day; **an `end:` nobody wrote stays unwritten** by a
  move; **a note does not move**, because its day is the store's and no line of its file says it; and
  **a finger scrolls** — a touch press is never picked up. Escape while it is held puts it back. The
  page shows the change at once and lets go once the list agrees (`pending`, the Tasks page's),
  because the change feed is a wait behind the write. **A week and a day are moved by the same drag and
  by keys** (#747, *The calendar's keys and drags*), and a block's foot pulls its end; **a drag over empty
  hours makes a timed event** (#746, *Making an event*): the arithmetic of a drag on hours (`minutesAt`,
  `snapMinute`, `clockOf`, `asAllDay`, `asTimed`, `blocks`) is in `model.ts`, held by
  `test/calendar.test.ts`, and `calendarMoves.ts` and `typed.ts` are what call it.
- **A task is on the calendar twice at most** (#720): on its `day:`, its pick, which a drag does not
  move, and from its `start:` to its `due:` — its deadline — which moves as above. `itemKey` keys a
  list by both, so the two never share a key.
- **An item's menu is the sidebar's menu control**: a right-click on an item, the context-menu key or
  `shift+F10` on it opens `ItemMenu` in `Calendar.tsx` — `role="menu"`, `dag-more__item` rows walked
  by the arrows, the popover layer, Escape or a press elsewhere to shut it — at the pointer, or under
  the item when the keyboard asked. It offers **Open**, **Open in new tab**, **Duplicate** and
  **Move to trash**. **Empty time has no menu**: the handler is on the item alone, so a right-drag
  there still draws nothing. **Duplicate opens nothing** — it is the sidebar's `/duplicate` route
  (`duplicateBoard`, named as the sidebar names a copy: `trip 2`), but without the sidebar's
  follow-up of opening and naming it, because a copy made to keep is not somewhere to go.
  **Move to trash is the sidebar's Delete**, through `Shell`'s `trash`, so the notice's Undo puts it
  back and an open file lets go; the item leaves the page at once through `guess`, as a row does.
  Read only, the two rows that change a file give way to the lock's sentence. `menuKey` and
  `menuWithin` in `src/calendar/menu.ts` are the two rules with no drawing in them
  (`test/calendar-menu.test.ts`).
- **Nothing is struck through** (#664, #742): a finished task's row is quiet and its state mark
  says done, in the lists, the hours and the month alike.
- **The toggles and the week start are the person's**, `dag:calendar-hide` (what is *off*, so a new
  kind is shown) and `dag:week-start` in `PREF_KEYS`, read through `useWeekStart`/`useCalendarHidden`
  (`src/calendar/usePrefs.ts`) — the Calendar page and Settings' Calendar tab both — so either
  redraws a calendar that is open. Which range a bare `?calendar=1` opens is this browser's
  (`dag:calendar-view`, read through `viewOf`), so is each range's layout (`useLayouts`), and so are the other calendars turned off in
  Display (`dag:calendar-outside-off`, `useOutsideOff`): which calendars this machine reads is
  already this machine's, and turning one off hides its events and nothing else.
- **The event bar writes through the note's own save**, `changeTask`'s path, and a time is shown and
  written in the chosen zone — so an event written in Paris and moved in New York is written in
  New York's offset, naming the moment the person saw.

Names claimed, grepped first: `dag-calendar*`, `dag-cal-*`, `dag-calside*`, `dag-cal-jump*`,
`dag-cal-going*`, `dag-app--calendar`, `dag-toolbar__place` (the header's `where`),
`dag-eventbar*` (since #735 `dag-eventbar__where*`, `dag-eventbar__open` and `dag-eventbar__place`
too), `dag-eventline`, `dag-sidebar__event`, `data-dag-calendar*`, `data-dag-cal-*` (`data-dag-cal-place`),
`data-dag-cal-side*`, `data-dag-cal-jump*`, `data-dag-cal-going`, `data-dag-cal-plan`, `data-dag-cal-sheet*`,
`data-dag-eventbar*` (`data-dag-eventbar-where`, `data-dag-eventbar-open`, `data-dag-eventbar-place`, and since #736
`data-dag-eventbar-repeat`), `data-dag-eventline-repeat`, `dag-calendar__repeat`, `data-dag-cal-occurrence`,
`data-dag-cal-scope`, `data-dag-cal-scope-item`, `data-dag-calendar-refused`,
`data-dag-eventline`, `data-dag-sidebar-calendar`, `data-dag-sidebar-new-event`,
`data-dag-sidebar-event`, `data-dag-note-make-event`, `data-dag-projectbar-calendar`, and for the
menu `dag-cal-menu*` and `data-dag-cal-menu*`, and for the month's drag `data-dag-cal-moving`,
`dag-calendar__edge`, `data-dag-cal-edge`, `data-dag-cal-pulling` on the root and `data-movable` on an
item,
`data-dag-setting-week-start`, for Hours `dag-cal-hrs*` and `data-dag-cal-hrs*`, `data-dag-cal-project-mark`,
`data-dag-cal-side-day`, `data-dag-cal-side-picked`, `data-dag-cal-side-notes`, `data-dag-cal-side-note`,
`data-dag-calendar-drawn`, `data-dag-calendar-layout-choice`, `dag-calside__notes`, `data-over` and
`data-mark` on an item,
the storage keys `dag:calendar-hide`, `dag:week-start`, `dag:calendar-view`, `dag:calendar-week-layout`,
`dag:calendar-day-layout` and `dag:calendar-outside-off`, and the query keys `calendar` and `date`. The lists'
are `dag-cal-list*` and `dag-cal-row*`, with `data-dag-cal-list`, `data-dag-cal-day-open`,
`data-dag-cal-notes` and `data-dag-cal-mark`.

### Making an event (#746)

**An event is made as a row to type in** (decision C5.2, which rejects a card of fields; DESIGN.md's
*Making an event*): `N`, a press on the empty part of a day, a drag across days or over empty hours,
or *New event*. A time typed first is its time, `Enter` makes it, `Escape` leaves nothing, a row with
no name makes no file, and the event made takes the focus, so `Enter` opens it. Where, how it repeats
and its reminder are set afterwards.

| Where | What it does |
|---|---|
| `src/calendar/typed.ts` | all of the reading, no browser and no React (`test/calendar-typed.test.ts`): `readTyped` takes a row's words apart, `typedEvent` makes the title, `start:` and `end:` in a zone, `readAs` is the line under the field, and `minuteIn`, `pressedAt`, `draggedOver`, `timeTyped` and `retimed` are the drag over the hours |
| `src/ui/EventRow.tsx` | the one row and its state: `useEventRow`, the Calendar page's, with `N`, the day in hand, the `app:new-event` command and the focus; `EventRow`, which a list's day, the hours' column and strip, a month's week and a phone's list each draw, through a context |
| `src/ui/CalendarHoursAdd.tsx` | the press, the tap and the drag on a day's empty hours |
| `src/ui/eventMake.ts` | `makeEvent`, the one write, and `calendarHand`, what the shell asks of a Calendar in front |
| `src/ui/capture.tsx` | `captureEvent`, find and run's *New event: …* |

- **A time needs a colon**: `H:MM` or `HH:MM` on the 24-hour clock, first, with a space or nothing
  after it; a dash and an end may follow, `24:00` allowed there. `9.30`, `9am`, `1630` and `25:00`
  are words of the name, because a name may start with a number. With no end the event lasts an hour;
  an end that is not after the start is the next day's.
- **The zone is the viewer's** (*The time zone*, below), and a time is written with its offset
  (`timeOf`). A time the clock skips is read an hour on, and the event keeps the length typed.
- **The write is `POST /__board/create`**, through `createNote` with `blankEventText`: one new file,
  named after the title, so there is no `base` to send and a taken name is numbered. It is made
  beside the project's note with its `project:` line when the page shows one project, and with the tag
  Display shows, so it stays in view.
- **The row is the page's, one at a time**, and goes when the range or the view changes. A blur closes
  one with no name — after the pointer is up, so a press lands on what was under it — and keeps one
  with a name; a press on another day moves the name there. Enter keeps the row, read only, until the
  list holds the new file (or five seconds), so nothing blinks; a refusal is said under the field and
  the words stay.
- **The day in hand** (`inHand`): the day of what has the focus (every day's heading, column and item
  says its day in an attribute), else on a phone's month the chosen day, else the day last pressed or
  focused, else today, else the day the range is around; the first of those that is drawn.
- **`N` is bare**: not typed into a field, not in a menu, a list box or a dialog. A tab kept behind
  hears nothing and publishes nothing (`useTabActive`).
- **Find and run**: on the Calendar, the command *New event* opens the row (`app:new-event`, rank 0,
  over the shell's, which makes `untitled` at the next hour from anywhere else). With a name typed,
  *New event: …* makes it at once and opens nothing, on the day in hand on the Calendar and today
  elsewhere; the toast says when, with *Open*.
- **A drag over hours** snaps each end to the quarter, at least a quarter apart; a press, or a finger's
  tap, is the quarter pressed. A finger's swipe is never a drag. The row stands in the column while it
  has a drawn time; without one it stands in the strip.
- **Locked, no row opens**: the lock's notice answers.

Names claimed, grepped first: `dag-cal-add*`, `data-dag-cal-add`, `data-dag-cal-add-at`,
`data-dag-cal-add-words`, `data-dag-cal-add-reads`, `data-dag-cal-add-problem`, `dag-cal-hrs__drawing`,
`data-dag-cal-hrs-drawing`, `data-dag-find-new-event` and
`data-dag-caught-event`.

### The month

**In a month, days hold what is fixed and a week says what it holds** (#744, decisions C3.3 and
C4.0; DESIGN.md's *The month*). The reason is the task model (T3): a task has a day only inside the
week being worked, so a month that drew every task on its day would crowd this week and show every
other one empty.

| Where | What it does |
|---|---|
| `src/calendar/month.ts` | what is drawn and where, no DOM and no clock: `monthThings` (the items but the notes and the picks, `as: "day"`, plus the projects' milestones and targets read off the range answer's days), `placeWeek` (one week's bands and lines), `thingsOn` and `daySigns` (a phone's day), `dateWord`, `isOver`, `weekHolds` (a week in words) |
| `src/calendar/range.ts` | `monthWeek`, a week's plan as a month says it: `calendarRange`'s month and the page's cells are both this, over `weekPlan` — one count, no second copy |
| `src/ui/CalendarMonth.tsx` | `MonthGrid` and `DotMonth`; the page hands them its item links, menu and drags as `draw` |

- **A day's order** is the marks — a milestone, a target, an event that lasts all day, a deadline, a
  start — then the events by their times. **A thing of more than one day is a band**, placed before
  the day's own things (the earlier start, then the longer, on top) so it keeps one line across its
  days; it is cut at a week's end and goes on in the next row. A band past the third line is not drawn
  and each day it covers counts it, which can leave a day with a free line and *1 more*.
- **A month holds no picked task on any day**, the page's and the route's alike. A task's **deadline**
  is the mark the range answer gives — from its `start:` to its `due:` — so its drag and its ends are
  as they were; the pick is set where the week is planned.
- **A project's marks** are links to its note, kept while Display's project and tag let that note
  through. They are dates in the project's file and have no item menu; **a drag or a key moves the date in
  that file and nothing else** (#747, `project` in `CalChange`).
- **The week's cell** counts the whole vault, as the header does, not the project or tag Display
  narrows to. It is a button, which opens the week; **a task dropped on it is planned for that week** (#747).
- **Notes are not lines of a month.** On a phone the chosen day says how many were made on it, and the
  count opens their list (a `details`); the desktop grid draws none, and Display's *Notes* changes
  nothing there.
- **Keyboard order** is the DOM's: a week's cell, then day by day its number, what starts on it and
  *N more*; the CSS grid places each.

Names claimed, grepped first: `dag-cal-weekof*`, `dag-cal-week__cell`, `dag-cal-day__num`,
`dag-cal-day__month`, `dag-cal-month__word`, `dag-cal-dots__head`, `dag-cal-dots__open`,
`dag-cal-dots__notes`, `dag-cal-dots__week`, `data-dag-cal-week`, `data-dag-cal-word`,
`data-dag-cal-project-mark`, `data-dag-cal-dots-notes`, and on a thing `data-mark`, `data-over`,
`data-all-day` and a sign's `data-sign`.

### The calendar's keys and drags (#747)

**Everything the pointer moves on the calendar the keyboard moves, in the same words** (decision C5.0;
DESIGN.md's *The calendar's keys and drags*, held by `npm run check:design`). Five files, and the one
that decides has no pointer, no key and no network in it:

| File | Owns |
|---|---|
| `src/ui/calendarMoves.ts` | **What a drag or a key means**: `calDrop(held, target, ask)` and `calKey(held, key, ask)` answer a move (`CalMove`: the change, what it would do, what it did), a refusal in words, or `null` for a drop that changes nothing. `applyChange(text, change, ask)` makes the change **in the file's own text** and gives `null` when the file no longer says what was drawn. `test/calendar-moves.test.ts` |
| `src/ui/calendarHand.ts` | `data-dag-cal-hand`, the word every row, block, bar and mark wears (`event:<name>:<occurrence or start>`, `pick:`, `dates:`, `note:`, `side:`, `project:<name>:<milestone>`), and `heldBy`, which names what each word is from the answer being drawn |
| `src/ui/useCalendarDrag.ts` | Finds what is held and what it is over, **in the attributes the drawings carry** — `data-dag-cal-hand`, `-edge`, `-day`, `-week`, `-hrs-column`, `-hrs-cell`, `-side`, `-side-day`, `-side-next` — and has the chip (`dag-taskghost`) and the mark (`data-dag-taskdrop`) say what letting go would do |
| `src/ui/useCalendarKeys.ts` | The keys of `calendarKeys.ts`'s `CAL_KEYS`, and every one of them as a `calendar:…` row of find and run, for the thing that last had the focus |
| `src/ui/calendarWrite.ts`, `useCalendarMoves.tsx` | The write, its one Undo and what is said at the foot |

- **A key and its drag cannot drift**: both ask `calendarMoves.ts`. A drag onto a day, `Shift ←` `→`,
  and a task's menu rows (*Put back with no day*, *Plan for next week*) are the same `CalMove`.
- **The meaning**: an event moves to another day or hour, to the quarter (`QUARTER`), keeping how long
  it is, and its lower edge changes its end; a task from the side goes to a day, between days, back to
  the side (it loses its `day:` and keeps its week), onto *Next week* or a month's week cell (planned
  for that week); a deadline changes the due date and keeps its span; a milestone or a target changes
  the project's file and nothing else; a task dropped on an hour takes the day only. **A day before
  today is no pick**: it is refused, in words. An event from another calendar, a kept event whose
  outside event is there, and a note do not move, by drag or by key (`whyFixed`).
- **A task's keys are Tasks' own**: `calToggle` is `weekToggle` and `dayToggle`; `S` `P` `D` `M` `L`
  and `Ctrl+Enter` open the menus and the log line of `taskList.tsx` through `TaskLayers quiet`, which
  leaves out a task page's own rows and its drag (`useTaskCommands(args, quiet)`,
  `useTaskDrag(on, quiet)`). `test/calendar-moves.test.ts` holds that no key of `CAL_KEYS` is a key of
  `TASK_KEYS`. **A task's state mark finishes it** wherever the calendar draws one
  (`data-dag-cal-finish`, caught on the page before the link's click opens the note).
- **A write is the file's text changed, under the sha1 it was read with** (`writeMove`): the file is
  read as the thing is picked up, and one that changed after that is a 409 when it is let go, said in
  the store's words with nothing written — the same refusal every write of the app shows. The move is
  **shown at once** (`pending`, a `Says` per file, until the list agrees) and taken back if refused.
  **Undo is a version of the file**: the text from before, under the sha1 the move left, and a file
  changed since is left alone and said so. *This one* of a repeating event is the one move that is two
  files — `/__board/event/occurrence` — undone by putting the series back and trashing the copy
  (`occurrenceBack`), and only while both are as the move left them.
- **The focus is the hand**: a day is its heading's button (`data-dag-cal-day-open`) or, in one day's
  list and one day's hours, the element that stands for it (`data-dag-cal-anchor`); the arrows walk
  the days and the rows of a day, a day past the edge of the range moves the range, and a key aimed at
  a field, a menu, a dialog or the page header's own controls is not the calendar's.
- **Names claimed, grepped first**: `data-dag-cal-hand`, `-first`, `-last`, `-anchor`, `-finish`,
  `-ghost`, `data-dag-cal-pulling="foot"`, `dag-calendar__finish`, `dag-calendar__foot`,
  `dag-cal-hrs__ghost`, `data-dag-calendar-moved`, `data-dag-calendar-undo`.

**Things that bite here**: the hand's word is read off the DOM and the thing off the answer being
drawn — never a date off the page — so a drawing that forgets `data-dag-cal-hand` is a thing that
neither moves nor is walked to; **`Shift` with an arrow selects in Tasks and moves here**, where
nothing is selected; the occurrence's question is asked *where it was let go*, and Escape or a press
elsewhere writes nothing.

### What a range holds (#740)

**One answer for what a day, a week or a month holds** (decisions C1.1, C2.0, C2.3, C3.3 and C4.3):
`GET /__board/calendar?range=day|week|month&date=&weekStart=`, the MCP tool `calendar_range`, and the
Calendar page all call `src/calendar/range.ts` over the same listing, so the calendar, an agent and
*This week* in Tasks never count a week two ways.

| Where | What it does |
|---|---|
| `src/calendar/range.ts` | the arithmetic, no drawing: `calendarDays` (each day from a first to a last, and the plan of each week that holds one), `calendarRange` (shaped into a day, a week or a month), `weekPlan` (one week's plan), `rangeDays` (the days a range holds). (index, range, zone, week start) → the answer; no clock is read, today is passed in |
| `server/routes/calendar.ts` · `server/schema/range.ts` | the route, over `Vault.tree()` — the index — with the vault's zone (`zoneOf`), the week start sent or else the person's (`planNow`), and the other calendars' copies over the days and next week |
| `src/calendar/bridge.ts` | the month and the hours drawn from the answer: `itemsOfDays` turns it back into the `CalItem`s those views draw |
| MCP | `calendar_range {range?, date?, week_start?}`, read only, in the agent's words (`from`, `no_day`, `waiting_in_todo`, `next_week`) |

The rules, held by `test/calendar-range.test.ts` (a fixed today, every rule below) and
`test/server/calendar-range.test.ts` (the route and the tool):

- **A day holds marks, then events, then tasks, then a count of notes.** Its **marks** are what is
  fixed: a task's **deadline**, its `due:` — from its `start:` when it has one, the span the calendar
  has always drawn — which says `overdue` once today is after it and the task is not finished; a
  task's **start** with no due date; a project's **milestone** and **target**, each saying the
  project's name; an **event** that is a date or lasts a day or more. A mark across days is one mark,
  listed on each of its days with its `first` and `last`. Its **events** are the timed ones, by
  start, each saying where it is from (absent `outside`, the vault; else the calendar's name and when
  its copy was read); an event across midnight is on both days. **A series is its occurrences** over
  the days asked, a day either side for the zone, through `occurrences()` — never a walk of the
  series. Its **tasks** are those picked for it (`day:`): **a finished one stays on its day; one not
  finished stays while its day is today or later**, and once that day has passed it goes back to its
  week's side, as *Left this week* (T3.1) or carried (T3.2). A finished task is drawn on its pick, not
  on the day its log says it was finished (`doneOn`, *This week*).
  Its **notes** are a count and their list (C2.3): every note made on it — by the index's `created`,
  in the zone — that is not a task or an event. A note is never a row among the plans.
- **A day's and a week's answer carry the week's side**: `noDay` — its tasks with no pick, carried
  in from a week that ended, or picked for a day already past and not finished — `planned` (its
  tasks but the cancelled), `done`, and `waiting`, the tasks in Todo planned for no week (*Pull from
  Todo*); and **`next`**, what next week already holds: how many tasks are planned for it and its
  marks (C4.3).
- **A month holds no picked task on any day** (C3.3): its days are its whole weeks (`rangeDays`, the
  month view's grid) with marks, events and notes, and `weeks` says each week's `planned` — and for
  this week and the past ones, `done` (`when`: `past`, `this`, `coming`).
- **One plan in two layouts.** The week's side and a month's week are `weekPlan(index, week, now)`,
  which is `weekTasks` (`src/note/plan.ts`) with the title, the no-day list and the counts. **#726's
  *This week* calls `weekPlan`**, so its *5 of 9 done* is the calendar's.
- **Weeks start on is a parameter.** The route takes `weekStart` (`0` Sunday to `6` Saturday) and,
  without it, reads the person's (`dag:week-start`); the page passes its `useWeekStart`. A snapshot
  reads no preference, so it is Monday.
- **A day is read in the vault's zone** on the server (`zoneOf`) and the viewer's on the page —
  which is the vault's unless the person chose another (*The time zone* below): today, a time's day,
  a note's created day and overdue all are. Every step is on the calendar (`src/note/week.ts`).
- **It is answered from the index, not by reading every file**: the route reads `Vault.tree()`, the
  listing kept between answers, and the other calendars' kept copies; it reads no file and writes
  no byte. A month on the bench's largest vault: `vault.50000.calendar.month` in
  `scripts/bench.mjs` (*Resource use and limits*).
- **The page reads the answer**: a week's and a day's lists read its days directly (`list.ts`), and
  so that nothing is lost while wave 2 redraws the rest, the page runs
  `calendarDays` over the listing it already holds live — with what it moved and has not heard back
  about (`pending`) — and `itemsOfDays` draws it exactly as `itemsOf` drew the listing
  (`test/calendar-range.test.ts` holds the two equal over a week, a run of days and a month): a
  deadline is its bar from start to due, a pick gone back to the side is still among its day's items (no view draws it there: a list reads the
  answer, where it is on the side, as the strip of Hours does), and each
  note made on a day is still a row. Hours draws those items; a month leaves out the picks
  and the notes and adds the projects' marks (*The month*). The side and next week are the frame's
  (#741).
  The page computes rather than asks, because a drag's change is drawn before the server has it and a
  fetched answer would put it back for the length of a round trip.

### Other calendars

A calendar the person already has is added by the address it publishes, or from a file, and its
events are drawn among the vault's (#738, decisions C1.2, C2.0 and C5.0). Settings → This computer →
Other calendars lists them, reads one again and removes one; the calendar reads them when it opens.

| Where | What it does |
|---|---|
| `server/calendars.ts` | the list and the addresses in `<home>/calendars.json` (mode `0600`), the copy last read of each in `<home>/calendars/<id>.ics`, reading them, and their occurrences over a range |
| `server/routes/calendars.ts` | `GET /api/calendars`, `POST /api/calendars/add` · `/read` · `/remove`, `GET /api/calendars/events?from&to`: about no vault, so answered with none open |
| `src/calendar/ics.ts` · `repeat.ts` | the calendar file read defensively into events · a series' days over a range, its repeats worked out (bundled into the server, so no browser API and no `@/`) |
| `src/calendar/outside.ts` · `useOutside.ts` | the page's half: the routes, and the events over the days a calendar shows |
| `src/ui/Calendar.tsx` | `OutsideLink`: an outside event drawn where a vault event is, and `Stale`, the line that says a calendar could not be read |
| `src/settings/panes/Calendars.tsx` | the Settings tab |
| MCP | `calendar_list` names them; `event_list` with `since` and `until` adds their events as `outside` |

Nine things are load-bearing:

- **The address is a secret** — it usually carries a token that reads the whole calendar — **and it is
  kept like the launch's token**: in the app's home on this machine, never in a vault (so no sync tool
  and no `server/sync/` link carries it), never in `<home>/settings.json` (the page's bundle), never in
  a route's or a tool's answer once saved, never in a log or the anonymous logs, never in an error.
  The page sends it once in the body of `add` and from then on knows a calendar by its id and name.
  `test/server/calendars.test.ts` holds each of those places.
- **The app asks another host for something only here, and only at addresses the person added.** The
  fetch is `server/fetch.ts`'s guard with the limits in `server/calendars.ts`, each a named constant:
  `https:` only (`webcal:` read as `https:`), no name or password in the address, every address the
  host resolves to public and the connection made to the one checked, every redirect checked the same
  way and five at most, 5 MB (`MAX_BYTES`), 15 s (`READ_TIMEOUT_MS`), and an answer that is a calendar.
  **A calendar on this machine or the person's own network is refused**: those are the addresses a
  forged request would aim at. `SECURITY.md` says what is refused; the maintainer has not settled the
  limits, so each is one line to change.
- **Adding reads at once, and what cannot be read is not kept**: a secret nobody can use is not one to
  hold. A refusal is one of `PROBLEMS`, a code and a sentence written in `server/calendars.ts` that
  names nothing of the address: what `server/fetch.ts` would say names the URL, so it is dropped.
- **It is read when the calendar opens and on asking, never on a timer.** Opening the calendar asks
  `POST /api/calendars/read` with no id, which reads every calendar not tried in the last five
  minutes (`FRESH_MS`); Settings' *Read again* reads one now. One read per calendar at a time.
- **Offline, the last copy is drawn and says when it was read.** A read that fails keeps the copy and
  records its `problem`; the calendar draws a line under its header for each such calendar
  (`data-dag-cal-stale`), and every outside event's words end with its calendar and when it was read.
  Removing a calendar removes its copy. A calendar from a file has no address and is read once.
- **An outside event is not a file.** It is a `CalItem` of kind `event` with `outside` set, keyed by
  its calendar, its `UID` and its start, so no file's name can be it. It is not a link, is never picked
  up or pulled (`movable`), its menu has one row, *Keep in the vault* (*A kept outside event*, #739), and is in no project and carries
  no tag, so either filter leaves it out. **It is told apart by its shape, not a hue**: `paper`, a
  dashed `outline`, `slate` words (C6.0, C6.1, `DESIGN.md`).
- **What a calendar file says is untrusted.** `ics.ts` keeps only the id, the title, the place, the
  times, the repeats and the cancellations; every value is unescaped, its control and direction
  characters taken out, and cut to 500 characters; a line that does not parse is skipped, never
  thrown; at most 20,000 events are read. The page draws the words as React text, so nothing in them is
  run or loaded.
- **Repeats are read whatever their rule**, at least the rules the common calendars publish: daily,
  weekly, monthly and yearly, every so many, a count or an end, named weekdays, the nth weekday
  (`3TH`, `-1FR`), named days and months, `BYSETPOS`, `EXDATE`, `RDATE` and an occurrence moved or
  cancelled on its own (`RECURRENCE-ID`). A repeat keeps its wall clock in its own zone across a clock
  change. A rule with a part not read (`BYWEEKNO`, `BYHOUR`, hourly) is drawn on its first day. It is
  bounded: 50,000 periods stepped for one event, 5,000 occurrences for one range, 400 days a question.
- **An outside repeat is not a series** (#736): its calendar's `RRULE` is worked out in the server by
  `src/calendar/repeat.ts`, and the page gets each occurrence as an event of its own, with no
  `repeat:`. A vault's series (`repeat:`, `until:`, `skip:`) is worked out by `src/note/series.ts` in
  `eventPlaces`. Neither reads the other's rule, and an outside occurrence is never asked *this one or
  all*: it does not move.
- **A time is read in its `TZID`**: an IANA name, a Windows name Outlook publishes (`WINDOWS` in
  `ics.ts`), else the file's own `VTIMEZONE` standard offset; a floating time is read in the calendar's
  `X-WR-TIMEZONE`, else in the viewer's zone. The server answers each occurrence in the vault's own
  spelling — a date, or a time ending in `Z` — so `placeEvent` places it like any event, and the range
  it answers is a day wider on each side for the viewer's zone to cut.

**Out, and why:** an agent adding, reading again or removing a calendar (page-only in
`docs/parity.json`: the address is the person's to type, and each read is a request to another host);
writing to another calendar, and signing in to Google or Microsoft (rejected at C1.2); reading on a
timer; and a colour per calendar (C6.1). **A calendar file dropped on the
calendar page** is added as one read from a file (`useCalendarDrop`), named what it calls itself or
after the file; any other drop there is left alone.

Names claimed, grepped first: `data-dag-cal-stale`, `data-dag-cal-stale-calendar`, `data-dag-cal-dropped`, `data-outside` on a
calendar item, `dag-calendar__stale`, `data-dag-setting-calendars`, `data-dag-calendars-*`, the
Settings tab id `calendars`, the event `dag:calendars`, and the routes under `/api/calendars`.

### An event's page, and the card (#745)

*Decisions C4.0, C5.0, C5.1 and C6.0; `DESIGN.md`, *The card where a thing was pressed*.* A press on a
thing of the calendar no longer opens its page on the spot: it opens a **card beside it**, and the page
is one key further.

- **What opens a card** (`useCardOpener`, `src/ui/cardPress.ts`; the page-wide provider `CardPress` is
  filled by `useCalendarCard`, `src/ui/CalendarCard.tsx`, called once by `Calendar.tsx`): a plain
  click or Enter on an **event**, a **task** (a list row, a month item, a strip entry, a row of the
  plan at the side), an **outside event** and a project's **milestone or target** mark. A note has no
  card and opens. Ctrl, ⌘, Alt or the middle button keep opening the file in a tab, and the phone's plan
  sheet (no provider: `PlanSheet` clears it) keeps opening pages. A row pressed while its card is open
  moves the card to it; Enter on the row whose card is open opens its page.
- **Beside it, never over it**: `placeCard` (`src/calendar/card.ts`, pure, `test/calendar-card.test.ts`)
  takes the anchor's rectangle, the card's size and the window's, and answers a side — right, left,
  below, above, in that order — and a `top`/`left`; where nothing fits it takes the side with most room
  and gives the card a `maxHeight` to scroll in. A sweep over 390, 1024 and 1440px holds that the card
  and the anchor never meet. It follows the anchor on scroll and resize (`ResizeObserver`), and marks it
  `data-dag-card-open`; a row that goes away closes the card.
- **What it reads**: the listing for the title and the line, and `GET /__board/get?kind=note` for the
  note's text and its sha1 `base` (`useNoteRead`, read again when the listing changes), so the start of
  the text (`startOfText`, which drops the frontmatter, the title, marks, fences and tables, and ends at
  a word) is the file's and **every write carries that `base`**. Its controls wait for the read; a 409 or
  a refusal is a toast (`data-dag-calendar-refused`, `RefusedToast`). The line it draws is the page's own:
  `EventWords` (event), `TaskWords` (task) and `ProjectWords` (a project's), so a word is the same
  control in the card, on the page and in Details.
- **Hooks**: `data-dag-calcard` (`event`, `task`, `outside`, `project`), `data-dag-calcard-side`,
  `data-dag-calcard-title`, `data-dag-calcard-open` (the *Open* button, focused when the card opens),
  `data-dag-calcard-keep`, `data-dag-calcard-milestone`; a thing that opens one carries
  `data-dag-card-for` and `aria-haspopup="dialog"`. Escape layering: the card is a non-modal
  `role="dialog"`, which `src/ui/escape.ts` counts with the menus, so Escape closes the card, a menu or
  month it opened closes first, and the focus is the row's.
- ***Open* is `Enter`**: it opens the page in the front tab, with Ctrl or ⌘ behind. For an occurrence
  of a series it first records *which* in `openedOn.ts` (`rememberOccurrence`, a window's own `Map`,
  never written), because the page is the series' file and *this one* needs a day.
- **Another calendar's event** has no write at all: its calendar's name, when, where and text, and
  *Keep in the vault*, which is the kept-event route (see *A kept outside event*).

**The event's page and its words.** `EventWords` is the line: *when* (a card with all-day, a start and
an end), *where*, *repeat* (a menu headed *Every one in the series*, the rules, *Stops on a day…*,
*Never stops*), the days it skips as a fact, *reminder* (a menu of `remindChoices`), then the tags;
`eventLine.ts` holds the words (`remindWords`, `skipWords`, `repeatChoices`). The event's menu is
`EVENT_ROWS` in `Calendar.tsx`: *Open*, *Open in a new tab*, *Duplicate*, *Turn into* (`turnsFrom("event")`),
*Copy the link* (`appLink` of the file's id, or *The link could not be copied.*) and *Move to trash*.

**A series asks *this one* or *all*** for the time, the place and the reminder, wherever they change:
a drag (`useScope`, `Calendar.tsx`), the card, and the page (`useSeriesQuestion`, `NoteView.tsx`).
The arithmetic is in `src/calendar/eventEdit.ts` and is pure (`test/calendar-event-edit.test.ts`):
`asksScope` says whether to ask; `allEdit` moves the series' own first date by what the occurrence
moved (through `seriesMoved`, so its end day and skipped days follow); `thisEdit` is the occurrence's
copy — the change as a start and end on *its* day, through `/__board/event/occurrence`. The
occurrence route and `event_set`'s `scope: "this"` now take **`remind`** too, so one occurrence can
have a reminder of its own (the copy is written with it; `null` takes it off). **A rule and the day it
stops are the series' and ask nothing**: one occurrence has no rule of its own. On the page *this one*
is the occurrence the page was opened from, else the next one from today, named in the question; after
it is written the copy is opened.

**One clock** (C5.0; read *The time zone* above). `src/ui/DateTime.tsx` is the one place a day and a
time of day are asked for: `DatePick` (a word that opens `dueRows` — *Today*, *Tomorrow*, *In a week*,
*Pick a date…*, and *No date* only where there may be none — and, from *Pick a date…*, `MonthDrop`, a
month portalled out of any card that would clip it, `data-dag-datepick`), and `TimeField`, a text field
read by `timeTyped` (`9`, `930`, `0930`, `9:30`, `9.30`, `9h30`, `17h`; not `24:00`, `9:60`, `5pm`) and
written when it is left or Enter is pressed, put back with a sentence if it is no time
(`data-dag-time-refused`). The day and the time are joined by `timeOf` in the **chosen zone**, which
writes that date's offset, so a time shown anywhere and a time typed are one clock. **No browser date
or time field on any event surface** — the line's card, Details, the calendar's card
and a task's or project's date on the card; `check:design` reads the sources. (A task's *own* page,
Tasks and a project's page, which #727 and the project screens own, still draw the browser's date field
for a date with no time; they are the next to move.)

Names claimed, grepped first: `dag-calcard*`, `data-dag-calcard*`, `data-dag-card-for`,
`data-dag-card-open`, `dag-datepick*`, `data-dag-datepick*`, `dag-timefield*`, `data-dag-time-refused`,
`data-dag-fileline-remind`, `data-dag-fileline-skip`, `data-dag-event-menu`, `data-dag-event-repeat`,
`data-dag-event-until`, `data-dag-event-remind`, `data-dag-cal-scope-item`, `chrome/24-calendar-card.css`.

**Out, and why:** a card for a note (it has no property but a title, and a press on it opens it); a
split pane or a *Details* panel instead of the card (rejected at C5.1: the week would lose columns); a
rule that is one occurrence's (a Google habit that nothing here needs: *this one* moves a time, a place
and a reminder); the date menu on a task's own page (#727) and the one that makes an event from a row
(#746).

### A kept outside event

*Keep in the vault* makes an outside event a file of its own, tied to the event it came from, so the
notes on a meeting have somewhere to be (#739, decision C2.4). The file is a `kind: event` note at the
outside event's time and place, with two more lines:

    from: Work
    uid: 7f3a9c@calendar.example.com

| Where | What it does |
|---|---|
| `src/note/kept.ts` | the two lines, read (`keptOfFront`, spread by `eventOfFront`) and written (`withKept`, after the event's last line) |
| `src/calendar/kept.ts` | `matchKept`, the one pure function that says which kept file stands for which outside occurrence and how each stands; `sameTime`; `movedTo`; `keptText`, a new kept file's bytes |
| `src/calendar/range.ts` | `putEvents` applies `matchKept` when the index carries `ties`: the outside occurrences a file stands for are left out, a moved one is placed at its time now (`movedTo`), and each kept file's `RangeEvent` says `kept` — so the page, `GET /__board/calendar` and `calendar_range` draw one row |
| `server/calendars.ts` | `tie(name, uid)`, how the event stands in the calendar's last copy, and `occurrence(id, uid, start?)`, the one to keep |
| `server/routes/kept.ts` | `POST /api/calendars/kept` (the ties, about no vault, reading only), `POST /__board/event/keep`, `POST /__board/event/kept` (the offer taken) |
| `src/calendar/useKept.ts` | the page's half: `useTies`, asked when the kept files change and when the calendars were read again, and handed to `calendarDays` as the index's `ties`; `keepOutside`, `followOutside` |
| `server/routes/calendar.ts` | `tiesOf`: the range route's `ties`, read off the same copies |
| `src/ui/Calendar.tsx` | an outside event's menu, *Keep in the vault*; a kept row's mark (*Moved*, *Gone from Work*) and its menu's *Move to its new time* |
| MCP | `event_keep`, `event_follow`; `event_list` says each event's `kept` and leaves out the `outside` entry a kept file stands for; `calendar_range` says `kept` on each event, from the route |

Load-bearing:

- **`from:` is the calendar's name, never its address.** The address is the person's secret and stays
  in the app's home (*Other calendars*); a vault is synced and shared, so it holds the name Settings
  shows. Two calendars may share a name: the first that has the event answers.
- **Both lines or neither.** One alone, a blank one or a value that is not a string ties the event to
  nothing, and it is a plain event — `spec/note.md`, *Kept from another calendar*.
- **How the outside event stands is read over the whole calendar, not the days in view**
  (`/api/calendars/kept`, `Calendars.tie`): an event moved to next month is *moved*, never *gone*.
  `absent` — no calendar of that name on this machine, or none read yet — leaves the file a plain event
  at the time it holds, with nothing said: another machine reads the same vault.
- **One row is drawn, not two.** When the event is there, `matchKept` leaves its outside occurrences
  out and the file's row stands for both. Moved, the row is drawn where the outside event is now, says
  *Moved*, and its menu offers *Move to its new time*. A kept row whose event is there is not dragged
  (`movable`): its time is that calendar's. Gone, the file stays where it is and its row says *Gone
  from Work*; it can be moved like any event.
- **The file's bytes change only when the person says yes.** Opening the calendar, reading the
  calendars again and asking the ties write nothing to the vault. `/__board/event/kept` takes a `base`
  — the page reads the note and checks it still holds the time the row was drawn from — and a stale
  one is a 409. It writes `start:` and `end:` only, in the vault's zone, through `withEvent`.
- **A series is matched occurrence by occurrence.** Its occurrences share its id, so a file kept from
  one stands for the occurrence starting when it starts, and only that one is left out; a series has
  no single time to have moved from, so there is no offer, and `/__board/event/kept` refuses one
  (`repeats`). Keeping the same occurrence twice, or a single event twice, answers the file that keeps
  it and writes nothing.
- **A new kept file's times are the outside event's**, written in the vault's zone with its offset; an
  event with no end is given none, so the two are the same time (`keptText`).

**Out, and why:** a copy that goes its own way (rejected at C2.4: when the meeting moves, nothing says
the copy is wrong); writing anything back to the outside calendar; and the card that holds *Keep in
the vault* (#745) — until it lands the action is the outside event's right-click menu.

Names claimed, grepped first: `data-dag-cal-kept`, `data-dag-cal-kept-said`, `dag-calendar__kept`,
`data-dag-calendar-kept-refused`, the routes `/api/calendars/kept`, `/__board/event/keep` and
`/__board/event/kept`.

### A reminder

**`remind: 30m` on an event**, how long before its start (`m`, `h`, `d`; #737, decision C2.2): the system's
notification, **only while the app is open**. Nothing else in the app notifies — not a deadline, not
a task, not the morning.

- **The line is `src/note/remind.ts`'s**, beside `event.ts`, which reads it in one line
  (`eventOfFront` spreads `remindOfFront`). `remindOf` reads it lenient in spelling and reports it
  `30m`; a value that does not read is no reminder, and `remindProblem` says why in words — the
  route and the MCP tools refuse one with it, and a file written by hand with one is read as an event
  with none. `withRemind` writes the one line after the event's last (a series' `skip`, `until` or `repeat`,
  its `where`, `end` or `start`), so
  every other writer of the event leaves it alone and a moved event keeps it. Through
  `POST /__board/event`'s `remind`, `event_create` and `event_set` (`none` takes it out); `event_list`
  reports it. Spec: *Reminder* in `spec/note.md`.
- **When it is due is `src/calendar/remind.ts`, pure**: `dueReminders(events, now, zone, fired)` gives
  the reminders to show now and when to look again, and `test/remind.test.ts` holds it to a fake clock.
  **An all-day event's start is the start of its day** in the zone the calendar draws in. **Written
  against a series' occurrences**: `occurrencesOf` asks `occurrences` (`src/note/series.ts`, #736)
  for the days around now, so a repeating event reminds once per occurrence, counted from that
  occurrence's start; a skipped date or one after `until:` is no occurrence and never reminds.
- **An outside calendar's events (#738) never remind.** They are not files, carry no `remind:`, and
  are not in the list's `events` the scheduler reads; the issue names only an event's own line.
- **Once, and never late.** A reminder's id is the event's name, the occurrence's date and its moment, kept for the session
  and per vault in this browser (`dag:reminders-shown`, a `writeLocal` key, a day's worth), so a reload
  in the same minute or a second tab does not show it again — and a move or a new value is another
  moment, so another reminder. One is shown from its moment until its event starts (a minute's grace
  for `0m`): a page opened a few minutes late still shows it, one opened after the start shows nothing,
  and **nothing is kept to show one missed while the app was closed**.
- **`useReminders` (`src/ui/useReminders.ts`) runs it on the page**, from `App`, on every change to
  the list's events — so moving an event moves its reminder and trashing one takes it away, with
  nothing to cancel — and again at the next reminder's moment, at most a minute on, since a timer set
  for hours drifts across a sleeping laptop. Never in a snapshot.
- **The desktop app shows it from the main process** (`notify:show` in `desktop/main.ts`, through the
  preload's `notify`), with no permission to ask. **A browser asks once** (`src/ui/notify.ts`), at the
  first reminder still ahead — never on a load with none — and `dag:notify-asked` remembers that it
  asked, so a refusal or a dismissed prompt is not asked again on each load.
- **Pressing it opens the calendar on that event**: the window comes forward, the page goes to
  `?calendar=1&date=<its day>`, and the event's item there takes the focus (`useReminderFocus`).
- **Settings → Calendar → Reminders says it plainly**: silent while the app is closed, then or later,
  and whether this browser may show them — allowed, blocked (and where to change that), not yet
  answered (with the one button that asks), or no notifications at all; on the desktop, the system's.

Names claimed, grepped first: `dag:reminders-shown`, `dag:notify-asked`, `dag:reminder-focus`,
`dag:notify`, `data-dag-setting-reminders` and the IPC channels `notify:show` and `notify:open`.

### The time zone

A time carries its offset, and **an offset is a fact about the day, not a constant**: Casablanca's
has been `+00` since tzdata 2026c, and the browser honouring it is what correctly drew an event
written `08:00+01:00` at seven. That is why every time is read and written in a time zone the
person can change, **defaulting to theirs**, used everywhere — the writer asks for the zone and
gets that date's offset.

- **`dag:time-zone` is the choice, `dag:time-zone-seen` the default**, both in `PREF_KEYS`' app-wide
  half. The first is Settings → Calendar's select, absent for *Automatic*; the second is written by
  the page (`watchZone`, from `main.tsx`) whenever the browser's zone differs
  from what it holds, because the server has no browser to ask and "the default is theirs" has to
  reach it. Two browsers in two zones take turns; the one used last wins.
- **One zone for the page, held in `src/note/zone.ts`**, not threaded through forty call sites: it
  plays exactly the part the machine's zone plays, a global nobody passed. `setZone` is called by
  `watchZone` and by the CLI; unset it is the machine's, which is what the server, a snapshot
  (which reads no preference) and a read-only view read. A test that sets it puts it back
  (`isolate: false`).
- **Nothing reads a `Date`'s local getters any more.** A moment becomes a wall clock through `Intl`
  with the zone named (`wallOf`, `offsetOf`), and a wall clock becomes a moment through `instantOf`,
  which is `Temporal`'s `compatible` by hand: the earlier of two in an overlap, an hour on in a gap.
  **A day is a calendar square**, `calendarDate` — noon UTC — and its arithmetic and its words are
  in UTC, so a zone fourteen hours from the machine's still calls 2026-10-03 a Saturday. `Date.UTC`
  reads a year under a hundred as 19xx, so `utc()` sets the full year.
- **The server reads the preferences, never writes them.** `zoneIn` in `server/frontmatter.ts`: the
  vault's choice, else the app's, else the seen zone, each checked against `Intl`.
  `/api/auth/me` answers `zone` and `event_list` answers `time_zone`.

Names claimed, grepped first: `data-dag-setting-time-zone` and the storage keys `dag:time-zone` and
`dag:time-zone-seen`.

**Out, and why:** writing to Google Calendar or any other (other calendars are read, above); notifications other than
an event's reminder (C2.2), and any while the app is closed; the calendar standard's repeat rules in a vault's file (`rrule:`, rejected at C2.1 —
they say *the third Thursday* and nobody writes them by hand; an outside calendar's own rules are read,
above, and drawn as its occurrences, never written or turned into a `repeat:`), and repeating tasks
(T2.0); attendees (the description holds them; C2.0 left guests out);
a colour per event (and a project has none, T7.2); and quizzes and boards on the calendar
(a board's created date is already in the listing).
