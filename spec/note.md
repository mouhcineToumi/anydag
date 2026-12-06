# Notes (`.md`, `.note.md`), v0.2 (draft)

A note is a Markdown file. It may start with a YAML frontmatter, and everything after that is the
**body**: GitHub-flavoured Markdown (CommonMark plus GFM tables, task lists, strikethrough and
autolinks), with `$…$` equations, `[[wikilinks]]` and `#31` task numbers. A few frontmatter keys make
a note a **task**, a **project** or an **event**, and the lines that put a note in a project. Every other key is the author's, and every writer
keeps it.

```markdown
---
title: Ship the sync server
kind: task
number: 31
state: in-progress
due: 2026-10-03
priority: high
tags: [sync, release]
reviewer: dana
---

Notes on the release. Depends on [[Plan#Budget]] and on [the board](dag:k3f9x2m1qa).
The cost is $O(n \log n)$.
```

## Reading

### The byte-order mark and line endings

A U+FEFF at offset 0 is not part of the frontmatter or the body. A reader reports it (`bom`) and
reads what follows. Line breaks may be LF, CRLF or a mix, and the body is reported byte for byte.
Cases: `bom`, `crlf`.

### Frontmatter

A note has a frontmatter when, after any mark, the text matches
`^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)`, the shortest such pair, **and** the lines between
the two `---` (the *inner text*) are one of these:

1. text the YAML 1.2 core schema reads as a **mapping**;
2. blank (only white space): an empty frontmatter;
3. text YAML **cannot read**, whose first line that is neither blank nor a `#` comment is a key line,
   `^[\p{L}\p{N}_][\p{L}\p{N}_.-]*[ \t]*:([ \t]|$)`. This is a frontmatter somebody broke. It is
   still carried byte for byte, and it means nothing (no key in it is read).

Anything else, such as a sentence, a heading or a YAML list, is not a frontmatter. Then the two `---`
lines are two Markdown rules in the body. Cases: `rule-pair-is-body`, `empty-frontmatter`,
`broken-frontmatter`.

The frontmatter is everything from the first `---` to the line break after the second, and the body
is the rest. A reader must never change, reorder or drop a key it does not know. Case:
`unknown-keys`.

YAML is read with the **1.2 core schema**: `yes`, `on`, `2026-10-03` and `09:00` are strings, so a
date is the text the author wrote. Duplicate keys are an error, and a block with one reads as YAML
that cannot be read (rule 3). Case: `yaml-1-2`.

### The keys a note reads

Each reader below reads its keys from a frontmatter that YAML reads as a mapping. A broken one has
none of them.

| Key | Read as |
|---|---|
| `title` | the note's title, when it is a string that is not blank, trimmed. Otherwise there is none, and an app may show the file's name. |
| `id` | the document id ([`vault.md`](vault.md), *Document ids*) |
| `kind` | what the note is: `task`, `event`, `project` or `note` (below) |
| `number` `state` `due` `start` `priority` `who` `week` `day` | a **task** (below), when `kind` is `task` |
| `parent` `blocked-by` | a task's **sub-task and blocker** lines (below), when `kind` is `task` |
| `state` `target` `milestones` | a **project** (below), when `kind` is `project` |
| `project` `milestone` | the project a note is **in** (below), unless the note is a project |
| `start` `end` `where` | an **event** (below), unless the note is a task or a project |
| `repeat` `until` `skip` | a **series**: an event that repeats (below) |
| `remind` | an event's **reminder** (below) |
| `from` `uid` | an event **kept from another calendar** (below) |
| `tags` | the **tags** (below) |

A `status:` line is not one of them. It is the author's, like any key the table does not name.

#### Kind

`kind` says what a note is. Its value is read when it is a string: trimmed and lower-cased, it is one
of `task`, `event`, `project` and `note`. Anything else, another word or a value that is not a string, is no
kind, and the line is the author's. A reader reports the kind, or none.

- `task` makes the note a task (below).
- `event` makes the note an event when it has a `start:` moment (below).
- `project` makes the note a project (below).
- `note` says it is a plain note: never a task, an event or a project, whatever its other lines say.
  *Turning into another kind* (below) writes it where taking the `kind:` line out would leave a
  `start:` moment that reads as an event (v0.2, #721), would change what the body is (#822), or
  could not be put back as it was (#824).

Cases: `kind-reserved`, `kind-unknown`, `kind-note`.

#### Task

A note is a task when its `kind` is `task`, **and only then**. Its fields:

| Field | Values | When missing or wrong |
|---|---|---|
| `state` | `inbox` `backlog` `todo` `in-progress` `in-review` `done` `cancelled` | `inbox` |
| `number` | a whole number from 1 to 2⁵³ − 1, or a string of one to fifteen digits with an optional leading `#` (`"31"`, `"#31"`), trimmed | absent |
| `due`, `start` | a calendar date `YYYY-MM-DD` (year ≥ 1, a real day of the proleptic Gregorian calendar), trimmed | absent |
| `priority` | `urgent` `high` `medium` `low` (trimmed, any case) | absent |
| `who` | a string that is not blank, trimmed: the agent the task is handed to | absent (the person's own) |
| `week` | an ISO 8601 week label `YYYY-Www` naming a week the year has (`2026-W49`; `2026-W53` but not `2027-W53`), trimmed, lenient in the case of the `W`, a missing hyphen and a one-digit week (`2026-w9` is `2026-W09`) | absent |
| `day` | a calendar date, as `due` | absent |

Before a state is compared, the value is trimmed, lower-cased, and each run of white space or `_`
becomes one `-`. `to-do` means `todo` and `canceled` means `cancelled`. A state that is none of the
seven reads as `inbox`, and its line is left as it is. `done` and `cancelled` are **finished**: an
app never draws a finished task as overdue.

A task's `number` is the vault's count for it, said and typed `#31`. The app gives it
([`vault.md`](vault.md), *Task numbers*). A reader reports the number it finds and does not check
that no other task has it. A task with no `number:` line has none until a writer gives it one.

Before v0.2 (#716) a note was a task when it had a `status:` of `todo`, `in-progress` or `done`. Such
a note is a plain note now, or an event when its `start:` is a moment. No reader or writer changes
it on its own; a person converts it (*Converting the lines written before v0.2*, below).

Cases: `task`, `task-no-state`, `task-invalid-values`, `not-a-task`, `status-start-is-event`.

#### Handed to an agent

A task with a `who` is **handed** to that agent (#733): it is the agent's work until it is handed
back, and the person's own again once the line is gone. The app's own Assistant is `who: assistant`;
an agent outside the app is its own name (`claude-code`, `codex`). Two of the lines together say how
the work stands, and a reader may show it:

- **Worked**: a `who` and `state: in-progress`. The agent has the task and is on it.
- **Back, waiting for the person**: `state: in-review` and no `who`. The agent handed it back, and
  the person finishes it or hands it over again.

The log ([*The log*](#the-log), below) says each step: who it was handed to and when, what the agent
reported, and that it came back. Nothing else in the file records a hand-over: a reader that does not
know of one reads a task with a `who`. A `who` on a task in any other state is read as written.

#### A task's week, day and due date

Three lines, each with one job (v0.2, #720):

- **`week`** is the week the task is planned for.
- **`day`** is a pick for one day inside that week: what the person said today holds.
- **`due`** is a deadline something outside the person sets. Most tasks have a week and no due date.

A task has a day, not an hour: a thing with an hour is an event.

**Which days a week holds.** A vault's weeks start on a day of the person's choosing (Sunday,
Monday or Saturday, or any other; Monday when nobody said). `week: 2026-W49` names **the week that
holds ISO week 49's Monday**: with weeks starting on Monday, exactly ISO's week (30 November to 6
December 2026); on Sunday, the Sunday before that Monday to the Saturday after (29 November to 5
December); on Saturday, the Saturday two days before it to the Friday after (28 November to 4
December). Each week of any start holds exactly one Monday, so a label names exactly one week and a
day is in exactly one labelled week. Changing the day weeks start on changes which days a week holds
and never which week a task is in.

A `day` that a writer sets makes the `week` the week that holds it, and a writer that moves a task's
`week` away from its `day` takes the `day` out. A `day` with no `week` (written by hand) is read as
planned for the week that holds it. A reader reports both lines as they read and checks neither
against the other.

**What they say today is worked out, never written.** "Today" is a day in the vault's time zone.

- A task that is not finished, not in `backlog`, and planned for a week before this one is **carried over**, by the
  number of weeks between the two. Nothing is written to its file until the person keeps it in this
  week, sends it to Backlog or cancels it.
- A task that is not finished whose `day` is an earlier day of this week is **left this week**.
- A task that is not finished whose `due` is before today is **overdue**, and an app says so in
  words, with the date.
- **This week** holds the tasks planned for it, the ones carried into it, and one planned for an
  earlier week that was finished during it. The day a task was finished is read off its log
  (*The log*, below).

Cases: `task-week-day`, `task-week-invalid`, and `weeks.json` (the labels, the days a week holds,
and the week that holds a day, for each start).

#### The log

A task's **log** is the last section of its file (#717): a `## Log` heading, then one line for each
entry, oldest first.

    ## Log
    - 2026-11-30 09:12  Inbox to Todo
    - 2026-12-02 10:05  Todo to In progress
    - 2026-12-03 16:30  Two calls done. Both stopped at the CSV step.

- **The section** is there when the last heading of level one or two in the body, outside a code
  fence, is an ATX `## Log` (trimmed, any case, closing `#`s allowed). A `## Log` that another
  `#` or `##` heading follows is the author's text, and so is one inside a fence. A heading of level
  three or more does not end the section. Only a task has a log: a plain note's `## Log` is its text.
- **An entry** is a line in the section that starts at column 0 with `-`, `*` or `+` and white space.
  Its **stamp** is the date `YYYY-MM-DD` it starts with, then a space and `HH:MM` when there is one,
  then white space: a local date and time with no zone, in the vault's time zone. `text` is the rest,
  trimmed. An entry with no stamp has only `text`. A line indented under an entry goes on with it,
  joined with one space. Any other line in the section — blank, a paragraph — is no entry.
- What an entry says is the writer's: the app writes `Todo to In progress` for a change of state,
  `Handed to <who>` and `Back from <who>` for a change of `who`, `Planned for the week of 7 Dec 2026`,
  `Moved to the week of 7 Dec 2026` or `Taken out of the week of 7 Dec 2026` for a change of `week`
  (said by the ISO Monday that names it; a write that moves a task into `backlog` and takes its week off,
  or out of `backlog` and gives it one, writes the change of state alone), and `Moved to <project>` or `Moved out of <project>` when
  its `project:` line comes to name another project, or goes (#719). A reader does not interpret them,
  with one exception a reader may make: the day a `done` task was **finished** is the date of the last
  entry that is a change of state in the app's own words, when that change is to `Done`. A log that
  has no such entry says no day.

Cases: `task-log`, `task-log-not-last`, `task-log-in-fence`, `log-not-a-task`.

#### Sub-tasks and blockers

A task may name two other tasks (#718). **Both name the other task by its number**, never by its
name or id, because a number never changes and a name does on every move and rename.

| Field | Key | Values | When missing or wrong |
|---|---|---|---|
| `parent` | `parent` | a task number, read as `number` is (`31`, `"31"`, `"#31"`) | absent |
| `blockedBy` | `blocked-by` | the same | absent |

- **`parent: 31`** makes the note a **sub-task** of task 31. A sub-task is a task in every respect,
  with its own number, state and dates. Check items in the body stay for steps too small to track.
- **`blocked-by: 29`** says the task waits on task 29: it must finish first.
- A number resolves to a task as a `#31` in text does ([`references.md`](references.md)): the task
  whose `number` it is, and of two that carry it, the shortest name, then the lesser.
- On a note that is not a task neither line is read. A value that names no number is no relation,
  and its line is left as it is.

What the lines mean together is **worked out by a reader and never written**:

- **A parent's count** (*2 of 3*) is how many of its sub-tasks are `done`, of how many count. **A
  `cancelled` sub-task counts in neither.** A parent whose sub-tasks are all cancelled has no count.
- **A task is blocked** while the task its `blocked-by` names is in the vault and not finished. Once
  that task is `done` or `cancelled`, or is trashed, the task is not blocked, and nothing is written
  to its file.
- **A sub-task whose parent is gone** — trashed, or never in the vault — is still a task. Its
  `parent:` line stays until a writer changes it, and an app says that the parent is gone.
- A line naming the task's own number is read as written and means nothing to either rule.

Cases: `task-relations`, `task-relations-invalid`, `relations-not-a-task`.

#### Project

A note is a project when its `kind` is `project`, **and only then** (#719). Its goal is its body, in
words. Its fields:

| Field | Values | When missing or wrong |
|---|---|---|
| `state` | `planned` `active` `paused` `done` `cancelled` (trimmed, any case; `canceled` means `cancelled`) | `planned` |
| `target` | a calendar date `YYYY-MM-DD`, as a task's `due` | absent |
| `milestones` | a YAML list of strings, each `Name, YYYY-MM-DD` or a name alone | absent |

A milestone entry is split at its **last** comma when what follows that comma is a date, so a name may
hold commas (`'Launch, day one'` is a name). The name is trimmed, and an entry whose name is blank, or
that is not a string, is dropped. Two entries whose names are the same, trimmed and without case, are
one: the first is kept. A `milestones:` that is not a list has none. A state that is none of the five
reads as `planned`, and its line is left as it is. `done` and `cancelled` are **finished**.

A project is **called** by its title, or, when it has none, by the last part of its name in the
vault ([`vault.md`](vault.md), *Which files are documents*): `work/Launch.md` is called `Launch`. Names compare trimmed and without case. **Two projects in one vault
must not share a name**: an app refuses to make or rename one into a name another has. A vault written
by hand may still hold two. Each is then told so, and a note that names that project is in the first
of them by file name.

Before v0.2 (#719) a note was a project when its `project:` was `active`, `paused` or `done`, it had a
`hue:`, and its folder held its tasks. Such a note is a plain note now, in a project called `active`
(say) if one exists. No reader or writer changes it on its own, and a `hue:` line is the author's.

Cases: `project`, `project-milestones`, `project-invalid`, `project-old-line`, `kind-reserved`.

#### In a project

A note that is **not a project** is in the project its `project:` names: a string that is not blank,
trimmed, compared with project names as above. Any note may say it: a task, an event, a plain note.
`milestone:`, a string that is not blank and trimmed, names one of that project's milestones. It means
nothing without a `project:`. A project's own `project:` line is the author's: a project is in no
project.

**Where a file is says nothing about its project.** Moving a note changes no project, and a note
joins one by its line alone. A note that names no project anyone is called, or a milestone its
project does not have, is still read as written. An app tells the person, in words, on the note and
on the project.

A project's **progress** is read off the tasks in it: how many are in each state and, of those that
are **not cancelled**, how many are done. A cancelled task is not counted at all, neither done nor
left to do. A note in a project that is not a task has no part in its progress.

**Renaming a project** is a write to each note that names it, one at a time: each note's `project:`
line is rewritten, under that note's own check that nothing changed since it was read
([`vault.md`](vault.md), *Writing*). A note that changed meanwhile is read again and rewritten over
what changed. One that kept changing is left naming the old name, and the app says which.

Cases: `joins`, `joins-not`, `project-old-line`.

#### Event

A note is an event when it is **not a task, a project or a note that says so** (its `kind` is none of
`task`, `project` and `note`, #719, #721) and `start` is a *moment*. A
note that says `kind: event` is how every writer makes one (v0.2, #735); a note with a `start:` moment
and no `kind`, as every event was written before, is read as one too. A note that says `kind: event`
with no `start:` moment is no event: it has nothing to put on a day. A moment is one of:

- a date, `YYYY-MM-DD`, as for a task: an all-day event;
- a time, `YYYY-MM-DD` then `T`, `t` or a space, `HH:MM`, optional `:SS`, and an optional zone, which
  is `Z`, `z`, or `±HH`, `±HHMM` or `±HH:MM`. Hours must be 0–23, minutes and seconds 0–59, and an
  offset at most `±14:00`. It is reported **normalised**: `T`, seconds only if written, and the zone
  as `Z` or `±HH:MM`. A time with no zone is a wall-clock time in the vault's time zone.

`end` is read the same way, and it is kept only when it is the same kind (date or time) as `start`. An
all-day `end` is the last day, inclusive, and a timed one the moment it stops. With no `end`, an
all-day event lasts its one day and a timed one **an hour**. An end before the start is the app's to
flag and does not change the reading. **An event across days is one event**: one file, which an app
draws on each day it touches, and never one a day.

`where` is where the event is: a string that is not blank, trimmed, reported as written. Anything
else is no place, and its line is left as it is. A place is an **address**, shown as written, or a
**link**, which an app may open: one absolute URL whose scheme is `http` or `https`, with no white
space in it. No other scheme is a link, so a file cannot make an app follow `javascript:` or `file:`.

Cases: `event-all-day`, `event-timed`, `event-mismatched-end`, `event-kind`, `event-kind-no-start`,
`event-across-days`, `event-where-link`, `event-where-blank`, `task-wins-over-event`,
`status-start-is-event`, `kind-reserved`, `kind-note`.

#### An event that repeats

An event is a **series** when its `repeat` is one of these words (v0.2, #736):

| `repeat` | Falls on |
|---|---|
| `daily` | every day |
| `weekdays` | every Monday to Friday |
| `weekly` | every week, on the start's weekday |
| `every N weeks` | every `N` weeks, `N` a whole number from 1 to 5218 (`every 1 week` is `weekly`) |
| `monthly` | every month, on the start's day of the month |
| `yearly` | every year, on the start's day and month |

The value is trimmed and lower-cased, and each run of white space is one space, before it is
compared; `week` means `weeks`. It is reported as the table writes it: `every 3 weeks`, and `weekly`
for one. Any other value is no series: the event happens once, and the line is the author's. There
is no rule for *the third Thursday*, and no `rrule:`.

`until` is the last day a series can fall on, **included**: a calendar date, as for a task.
`skip` is the days it does not happen: a YAML list of dates, or one date. Each entry that is not a
date is dropped, and the rest are reported earliest first, each once; a list with none is no skip.
Both are read only on a series. On an event that does not repeat they are the author's lines. An
`until` before the series' first day names a last day before any occurrence: such a file written
by hand is read as a series with no occurrence at all, and an app that writes events refuses to
make one, saying which day is before which (#818).

**One file is the series.** Its occurrences are worked out for the days somebody asks about and
are never written anywhere. They are, in order:

- **The start is the first occurrence**, whatever the rule; nothing falls before it.
- Each later one is a **step from the start**, never from the one before: `daily` and
  `every N weeks` add a fixed number of days, `weekdays` takes each Monday to Friday after the start,
  `monthly` takes the start's day of each later month and `yearly` the start's day and month of each
  later year.
- **A day the month lacks** falls on the month's last day: a series that starts on 31 January falls
  on 28 (or 29) February, 31 March and 30 April. **29 February** falls on 28 February in a year that
  has none.
- An occurrence's **date** is the day its step lands on. A date after `until`, or in `skip`, is no
  occurrence.
- An occurrence of an all-day event is all day on its date, and ends as many days after it as the
  series' `end` is after its `start`.
- **An occurrence of a timed event keeps the series' wall-clock time in the vault's time zone**: the
  start's clock reading there, on the occurrence's date, written with the offset that zone keeps that
  day. A weekly call at nine is at nine the week the clocks change too. A time no clock showed —
  inside a spring-forward gap — is read as the time the clocks show an hour on; in an overlap, the
  first of the two. Its end is the series' `end`'s clock reading, as many days after its date as the
  series' end's day is after its start's. A time written with no offset stays one with none.
- An occurrence **touches** the days `first` to `last` when its date is on or before `last` and its
  end's day (its date, with no `end`) is on or after `first`.

An app answers a range without walking every occurrence since the start: the first step that can
touch it is a matter of arithmetic. A series ten years old asked about next year costs what next
year holds.

Moving or changing **one** occurrence is the app's question, *this one* or *all*. *All* changes the
series' file. *This one* makes the occurrence a file of its own — the series' text without its
`repeat`, `until` and `skip`, at the occurrence's new times — and adds the date to the series'
`skip`. Those are two writes, and an app that makes the first and cannot make the second takes the
first back.

Cases: `event-repeats`, `event-repeat-unread`, `event-repeat-unknown`, `event-repeat-word`, and
the occurrences, `occurrences.json`.

#### Reminder

`remind` is how long before its start an app reminds of an event (v0.2, #737): a whole number of up to
four digits, then `m` (minutes), `h` (hours) or `d` (days), as in `30m`, `1h`, `1d`. It is read lenient
in spelling only: the value is trimmed, one space may come before the unit, and the unit may be in
either case. It is reported **normalised**, `30m`: the number with no leading zeros, the unit in lower
case. Anything else, a number alone, another unit or a value that is not a string, is no reminder, the
event is read without one, and its line is left as it is. An all-day event's start, for a reminder, is
the start of its day in the vault's time zone, and a series' reminder is counted from each
occurrence's start, so each occurrence has one. A reminder is part of an event only: on a note that is
no event it means nothing. When an app shows it, and whether it shows one missed, is the app's.

Cases: `event-remind`, `event-remind-spelling`, `event-remind-invalid`.

#### Kept from another calendar

An event kept from another calendar names the event it came from by two keys (v0.2, #739): `from`,
**the name** the app gives that calendar, and `uid`, the outside event's own id, its calendar file's
`UID`. Each is read when it is a string: trimmed, it is the value, and a blank one is none. An event
is kept when **both** read; one alone, or a value that is not a string, ties it to nothing, the event
is read as it would be without them, and the lines are the author's. The two are part of an event
only: on a note that is no event they mean nothing.

**`from` is never an address.** A calendar's address usually carries what reads the whole calendar,
and a vault is synced, shared and exported: it holds only the name. Which calendar a name means is
the app's, on the machine that reads the file; where no calendar of that name is added the event is
a plain event at the times it holds, and nothing about it is an error.

**The file's own lines are its time.** An app that has the calendar may show where the outside event
is now — that it moved, or is gone from its calendar — but a reader reports `start` and `end` as the
file writes them, and an app writes a moved time to the file only when the person asks.

Cases: `event-kept`, `event-kept-half`, `event-kept-not-string`.

#### Tags

Tags are read **from the lines of the frontmatter, not from YAML**, so a block YAML cannot read can
still have tags. The `tags:` line at column 0 and the lines that continue it (indented lines, and
lines starting `- ` after a bare `tags:`) give the entries. Each is one of:

- a block list, `tags:` then `- a` lines;
- a flow list, `tags: [a, "b c", d]`, split at commas outside quotes;
- a scalar, `tags: a b, c`, split at white space and commas (a quoted scalar is unquoted first).

A `#` comment after the value is dropped. Each entry is unquoted (a double-quoted one as JSON, a
single-quoted one with `''` as `'`), trimmed, and loses any leading `#`. It is a tag when it is
made only of letters, marks, digits, `_`, `/` and `-`, and is not only digits. Tags compare
without case, and the first spelling of each is kept. Cases: `tags`, `tags-flow`.

### The body

The body is CommonMark with GFM. Two extensions are part of this format:

- **Equations.** Inline maths follows Pandoc's `tex_math_dollars` rule. `$` opens maths only when
  followed by a character that is not white space, and closes it only when preceded by one that is
  not white space and not followed by a digit, so `$5 and $10` is a price. Inside single-dollar maths,
  `\$` is a dollar. `$$…$$` within a line is display maths. A `$$` line opens a display block that
  runs to the next `$$` line. `\$` outside maths is a literal dollar. Nothing in code is maths.
  Case: `math`.
- **References**: `dag:` links and embeds, `[[wikilinks]]` and `#31` task numbers
  ([`references.md`](references.md)). Case: `references`.

## Writing

A note's body belongs to the person, and an editor writes only the blocks the person changed. This
spec does not fix how Markdown is re-serialised. It fixes the **frontmatter writers**, which change
only the lines they are about:

- The note is written in the canonical form ([`README.md`](README.md), *Conventions*): LF, and a
  byte-order mark dropped (#649).
- A note with no frontmatter grows one at the start, **with no blank line after it** (the body starts
  at once). If nothing would go in it, nothing is written.

Cases: `bom`, `bom-grow`, `crlf`, `grow-frontmatter`.

### Setting keys

An edit is `{"frontmatter": {key: value | null}}`, a string per key, applied in the order given:

- A key is found by its line, `^<key>\s*:` at column 0. The key's lines are that line and the
  lines after it that are indented, plus, when the line has no value (or only a comment), the `- `
  lines of a block list.
- **Setting** an existing key replaces all its lines with the one line `<key>: <value>`. A new key goes
  after the block's last line that is not blank. **The value is written as given**, so a caller that
  needs quoting must quote it.
- **Removing** (`null`) drops the key's lines. When that leaves the block blank, the whole block goes,
  both `---` lines and the line break after them.
- Every other line, comments included, is left as it was.

Cases: `replace-keep-unknown`, `multi-line-key`, `remove-last-key`, `id`.

### A task

An edit is `{"task": {"kind"?, "number"?, "state"?, "priority"?, "due"?, "start"?, "who"?, "week"?,
"day"?}}`. A field left out stays as it is, and `null` takes its line out. The lines are set by
*Setting keys*, in the order `kind`, `number`, `state`, `priority`, `due`, `start`, `who`, `week`,
`day`, with three rules of their own:

- **Making a note a task** (`"kind": "task"`) writes `state: inbox` too, unless the edit names a
  state or the note already has a `state:` line that names one of the seven. A task made a note and
  then a task again keeps the state it had.
- **Making a task a note** (`"kind": null`) takes the `kind:` line out and nothing else. Its other
  task lines stay, unread, and are read again if the kind comes back.
- A `number:` the note did not have goes **right after the `kind:` line's lines** when there is
  one, and at the end of the block otherwise.

`state`, `priority`, `due`, `start`, `week` (as `YYYY-Www`) and `day` are written bare. A `who` is written bare when every YAML
(1.1 and 1.2) reads it back as the same string, and otherwise as a JSON string: `yes`, `123`, a
name holding `: `. That is the tags writer's rule (below). A writer never writes `status:`.

Cases: `task-make`, `task-unmake`, `task-remake`, `task-number`, `task-state`, `task-who`,
`task-status-kept`, `task-plan`, `task-plan-move`.

### A log entry

An edit is `{"log": {"at", "text"}}`, `at` a stamp `YYYY-MM-DD HH:MM`. Only a task is written to,
and an entry whose text is blank is refused. The entry is written `- <at>  <text>` (two spaces after
the stamp), its line breaks folded into single spaces and trimmed.

**The writer adds one line at the end of the file and changes no byte before it**:

- When the file has its log section, the line goes at the end.
- When it has none, the first entry makes it: `## Log` and the line at the end, after a blank line
  when the last line is not blank, or right after the frontmatter when there is no body.
- A last line with no line break is given one first. The new lines take the line break the file's last
  one has and end with it. The canonical form (*Writing*, above) is then the store's, as for any write.

Two writers adding an entry at the same moment both land: each is an append at the end, so the one
that finds the file changed reads it again and appends. An entry is changed or taken out by editing
the text, never by this writer.

Cases: `log-append`, `log-first`, `log-first-no-body`, `log-crlf-bom`, `log-unended`, `log-fold`,
`log-not-a-task`, `log-empty`.

### A task's parent and blocker

An edit is `{"relations": {"parent"?, "blockedBy"?}}`, each a task number or `null`. A field left
out stays as it is, and `null` takes its line out. The lines are `parent:` and `blocked-by:`, set by
*Setting keys* in that order, and a number is written bare (`parent: 31`).

**A writer never closes a loop.** Before it writes `parent: N` on task M, a writer follows `parent`
from task N, task to task; if the walk reaches M, M would be its own parent and the write is refused.
The same holds for `blocked-by`, a chain of any length, and for N being M itself. The refusal names
the chain in words (*#31 cannot be a sub-task of #33: #33 is a sub-task of #32, which is a sub-task
of #31*). A loop already in the files, written by hand, is read as written and refuses only a write
that passes through it. A writer that sets either line on a task with no `number:` gives it one in
the same write ([`vault.md`](vault.md), *Task numbers*), since only a numbered task can be named back.

Cases: `task-parent`, `task-blocked-by`, `task-relations-clear`.

### Handing a task over

An edit is `{"hand": {"to", "at", "text"?}}` (#733): `to` the agent's name to hand the task to it, or
`null` to hand it back to the person; `at` a log stamp `YYYY-MM-DD HH:MM`; `text` a line of the
hander's own. Only a task is written to. It is the task writer (*A task*) and the log writer (*A log
entry*) together, in this order:

1. `text`, when it is not blank, is written as a log entry: what the person asks for when they hand
   the task over again, or what the agent did when it hands it back.
2. **Handing it to an agent** sets `state: in-progress` and `who: <to>`. A task another agent holds is
   refused: it is handed back first. Handing it to the agent that holds it changes no line.
   **Handing it back** sets `state: in-review` and takes the `who:` line out; a task that is `done` or
   `cancelled` keeps its state, and only the `who:` goes. A task nobody holds is refused.
3. The log takes the app's own lines for what changed, as for any change of state and of `who`:
   `Todo to In progress` then `Handed to <to>`, or `In progress to In review` then `Back from <who>`.

However a task comes back — the agent finished, stopped, or failed, or the person took it back — it
comes back the same way, so the person always has the next move.

Cases: `hand-to`, `hand-to-again`, `hand-to-held`, `hand-back`, `hand-back-finished`, `hand-back-not-handed`.

### An event

An edit is `{"event": {"kind"?, "start"?, "end"?, "where"?}}`. A field left out stays as it is, and
`null` takes its line out. The lines are set by *Setting keys*, in the order `kind`, `start`, `end`,
`where`, with the kind following the start when the edit does not name it:

- **Giving a note a start makes it an event**: when the note is no event yet and it has no `kind`, or
  its `kind` is `note`, `kind: event` is written too (replacing `kind: note` where it is). Its lines go
  at the end of the block, the kind first.
- **Taking an event's start out makes it a note**: when its `kind` is `event`, that line goes too.
  Its `where:` stays, unread.
- **An event with no `kind`**, written before v0.2, that is moved gains no kind line: only the
  lines the edit names change.

`start` and `end` are written as moments are reported, and a writer writes a time with its offset.
A `where` is written by the tags writer's rule: bare when every YAML reads it back as the same
string, and otherwise as a JSON string.

**A new event** is its title, `kind: event`, its `start`, its `end` and its `where`, in that order,
then its body. One made with a time and no end is given an `end` an hour on, written with the
offset of the vault's time zone at that moment. One made with a date and no end is given none: it is
that one day.

Cases: `event-make`, `event-unmake`, `event-where`, `event-move-unkinded`.

### A series

An edit is `{"series": {"repeat"?, "until"?, "skip"?}}`. A field left out stays as it is, and `null`
takes its line out. The lines are set by *Setting keys*, in the order `repeat`, `until`, `skip`, at
the end of the block when they are new. `repeat` and `until` are written as they are reported.
`skip` is written as a flow list of its dates, earliest first and each once —
`skip: [2026-12-25, 2027-01-01]` — whatever form the line had; an empty list takes the line out.
Taking all three out makes the series one event again. Cases: `series-make`, `series-skip`,
`series-unmake`.

### A project

An edit is `{"project": {"kind"?, "state"?, "target"?, "milestones"?}}`. A field left out stays as it
is, and `null` takes its line out. `kind`, `state` and `target` are set by *Setting keys*, in that
order, written bare. Making a project a note (`"kind": null`) takes the `kind:` line out and nothing
else.

`milestones` is the whole list, each `{"name", "date"?}`. It replaces the `milestones:` key's lines,
whatever their style, with a block list: `milestones:` then one `  - Name, YYYY-MM-DD` (or `  - Name`)
line per entry, each written as the tags writer writes an entry, bare when every YAML reads it back
as the same string and as a JSON string otherwise. An empty list takes the key out.

Cases: `project-make`, `project-milestones`, `project-unmake`.

### A note's project

An edit is `{"join": {"project"?, "milestone"?}}`. Each is set by *Setting keys*, written as the tags
writer writes an entry. A new `milestone:` goes right after the `project:` line's lines. Leaving a
project (`"project": null`) takes the `milestone:` line out too. Cases: `join-set`, `join-leave`.

### Turning into another kind

An edit is `{"turn": {"to", "number"?, "now", "zone"?, "weekStart"?}}`, or a list of them applied in
order. `to` is `note`, `task`, `event` or `project`. `number` is the number a task with none is given
(a writer takes it from the vault's count, [`vault.md`](vault.md), *Task numbers*); `now` is the
moment of the edit, an ISO 8601 instant; `zone` the vault's time zone (an IANA name), in which today
and an hour are read; `weekStart` the day weeks start on, `0` Sunday to `6` Saturday, `1` when absent.

What a note **is now** is read in this order: a task, a project, an event, else a plain note. Turning a
note into what it is already changes nothing. Otherwise **only the kind changes** (v0.2, #721), and
every other line stays, read again if the kind comes back:

- **The kind line** is rewritten where it is. When it is one line holding one word, maybe quoted,
  maybe with a comment after it, only the word changes, and it is written in the case the old one was:
  all capitals for `TASK`, a capital first for `Task`, else lower case (v0.2, #824). Any other kind
  line is rewritten `kind: <kind>`. A note that has none gains it right before its `number:` line when
  it has one, and at the end of the block otherwise.
- **Into a note**, the `kind:` line is taken out only when putting it back, by the rule above, would
  give the same bytes: it is `kind: <kind>` in lower case and stands right before `number:`, or with
  no `number:` last in the block (v0.2, #824). Otherwise it is rewritten `kind: note` where it is, so
  **a task, an event or a project turned into a note and back is the same file, byte for byte**,
  whatever order its lines are in. It is rewritten `kind: note` too where what is left would read as
  an event (a `start:` moment and no kind, *Event*); an event written with no `kind` gains `kind: note`,
  and turned back says `kind: event`. A block that taking the line out leaves blank is taken out with it.
- **The rest of the file means what it meant** (v0.2, #822). Where taking the `kind:` line out would
  change the body — the text after the frontmatter, by *Frontmatter* — it is rewritten `kind: note`
  instead, and the block stays a frontmatter. Two cases come up: a block left holding only YAML
  comments is no frontmatter, so its lines would be the body's; and when the emptied block is taken
  out, a body that opens with its own `---` pair around a mapping would have that pair read as the
  frontmatter. The rule compares the body before and after, so it holds however a reader reads an
  empty `---` pair.
- **Into a task**, a note with no `state:` line gains `state: inbox`, or `state: todo` when it was an
  event; a `state:` line it has stays, whatever it says. A note with no task number gains `number`,
  right after the `kind:` line. An event made a task gains the day its `start` falls on in `zone` as
  `day:`, and the week that holds that day as `week:` (*A task*'s rule: a day picks its week).
- **Into an event**, a task starts on its `day`, else its `due` date, else today, and a plain note or a
  project today. It is given `start:` at the next whole hour after `now` on that day, in `zone`, and
  `end:` an hour later, both with their offset — unless it has a `start:` moment already that falls on
  that day (for a plain note or a project, on any day), which is kept with its `end:`.
- **Into a project**, a note with no `state:` line gains `state: active`.

**A task made a project takes its sub-tasks**: every task whose `parent:` is its number becomes the
project's task — its `parent:` line goes, and its `project:` is set to the project's name (its title,
else its file's name) by *A note's project*, a `milestone:` of another project going with it. No file
moves. An edit of one such task is `{"adopt": {"project"}}`.

**A turn whose result would not read as the kind asked for is refused, and nothing is written**
(#815). The one way there is a frontmatter YAML cannot read — `title: Budget: Q1`, a colon in a value —
which is still carried as one (*Frontmatter*) but whose `kind:` line reads as nothing: the note would
stay a plain note. A writer says so, and where YAML stops reading, rather than write the line.

A writer writes each file under its own check that nothing changed since it was read ([`vault.md`](vault.md),
*Writing*), and writes no log entry: a kind changing is none of the log's.

Cases: `turn-unreadable`, `turn-task-note`, `turn-task-note-back`, `turn-note-task`, `turn-note-task-number-kept`,
`turn-start-note`, `turn-task-event`, `turn-task-event-due`, `turn-event-task`, `turn-event-note`,
`turn-task-project`, `turn-note-project`, `turn-same`, `turn-crlf-bom`, `turn-task-note-comment`,
`turn-task-note-comment-crlf`, `turn-task-note-rule-pair`, `turn-task-note-rule-pair-crlf`, `turn-project-note`,
`turn-project-note-back`, `turn-task-note-spelled`, `turn-task-note-spelled-back`, `adopt-subtask`.

### Converting the lines written before v0.2

A vault written before v0.2 marks a task by a `status:`, a project by a `project:` that is a state and
an event by a `start:` alone. **A person converts it; nothing converts it on opening, reading or
writing** (v0.2, #722; AnyDag's is `anydag tasks convert`). An edit of one note is `{"upgrade":
{"number"?, "project"?, "projects"?}}`: `number` is the number an old task is given (from the vault's
count, [`vault.md`](vault.md), *Task numbers*), `project` the name of the project it is put in, and
`projects` the names of the projects the vault already has as `kind: project`. A writer that has
nothing to write refuses.

A note whose `kind` is one of the four is converted already. Otherwise it is read in this order, the
words compared as the old readers compared them:

| The note has | It becomes | Its lines |
|---|---|---|
| a `project:` of `active`, `paused` or `done` (trimmed, any case) that names none of `projects` (as *In a project* compares names) | a **project** | the `project:` line is replaced by `kind: project` and `state:` of the same word, and `hue:` is taken out; a `status:` or `start:` stays, unread |
| a `status:` of `todo`, `in-progress` or `done` (spelled as a `state` is) | a **task** | the `status:` line is replaced by `kind: task`, `number:` and `state:` of the same word |
| a `start:` that is a moment | an **event** | `kind: event` is written right above `start:` |

- **No line of the author's is overwritten.** A note whose `kind:` says anything else, a project or a
  task with a `state:` that says another word, and a task with a `number:` of its own are left as they
  are. A `kind:`, `state:` or `number:` line with no value counts as none, and goes.
- A `state:` line that already says the same word stays where it is, and no other is written.
- A frontmatter a line writer cannot change without changing another key (a flow mapping, a quoted
  key, YAML that cannot be read) is left.
- A task, converted by this edit or already `kind: task`, that is given a `project` and has no
  `project:` line gains one by *A note's project*; one that has a line keeps it.
- A `due:`, `start:`, `priority:` and every other line stay as they are, and the file is written in the
  canonical form.

Over a whole vault, **a project was a folder**: of the project notes directly in a folder, the first by
file name named it, and every document under it, the innermost such folder winning, was in it. The
conversion gives that project's name to the **tasks** in the folder, old and new, and to nothing else;
a second project of a name another has (*Project*) is left, and its tasks gain no line. Numbers are
given to the oldest task first. No file is moved or renamed. A note in the templates folder is
converted with no `number` and no `project`.

Cases: `upgrade-task`, `upgrade-task-in-project`, `upgrade-member`, `upgrade-project`,
`upgrade-project-word-taken`, `upgrade-event`, `upgrade-crlf-bom`, `upgrade-twice`,
`upgrade-not-a-status`, `upgrade-state-in-the-way`.

### A reminder

An edit is `{"remind": "…" | null}`. A value is written as it is reported (normalised, `30m`), and
`null` takes its line out. The line is set by *Setting keys*; a new one goes right after the event's
last line, the first present of `skip`, `until`, `repeat`, `where`, `end` and
`start`, and at the end of the block when the note
has none of them. A writer checks the value first and refuses one that is no reminder, saying why.

Cases: `event-remind`, `event-remind-remove`, `event-remind-series`.

### Kept from another calendar

An edit is `{"kept": {"from", "uid"} | null}`. Each value is trimmed and written as the tags writer
writes an entry, bare when every YAML reads it back as the same string and as a JSON string
otherwise; `null` takes both lines out. The lines are set by *Setting keys*; a new `from` goes right
after the event's last line, the first present of `remind`, `skip`, `until`, `repeat`, `where`, `end`
and `start`, and a new `uid` right after `from`.

**A new kept event** is its title, `kind: event`, its `start`, its `end` and its `where`, each as the
outside event has them — an event that had no end is given none — then `from` and `uid`, then its
body. Cases: `event-kept`, `event-kept-remove`, `event-kept-quoted`.

### Tags

An edit is `{"tags": {"add"?: [...], "remove"?: [...], "rename"?: {"from", "to"}}}`. Removing and
renaming match without case. Rename keeps the entry's place and drops it if `to` is already there.
Add appends a tag that is not there, and skips one that is not a valid tag. The list keeps the style
it was written in: a block list stays a block list (with its own `- ` indent), and anything else is
written as a flow list `tags: [a, b]`. An entry is written bare when YAML would read it back as the
same string, and otherwise as a JSON string (`yes`, `123`). An empty list removes the `tags:` line.
If no entry changes, no byte changes. Cases: `tags-add-block`, `tags-add-none`, `tags-remove-rename`.

### The title

An edit is `{"title": "…"}` and follows the board's title rule ([`board.md`](board.md), *The title*).
The `title:` line is replaced, with its continuation lines, or added as the block's **first** line.
The only difference from a board is that a new block has no blank line after it. Cases: `title`,
`title-grow`.

### A whole-text write

A writer that replaces the whole text keeps the document's id ([`vault.md`](vault.md), *Writing*).
