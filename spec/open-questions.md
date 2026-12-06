# Changes, oddities and open questions, v0.2 (draft)

The spec describes the code as it is. This page lists what has changed since v0.1, every place
where the description still records something inconsistent or surprising (**oddities**, each with
an issue), and the questions the format has not answered yet (**open questions**). Fixing an oddity
changes what a file means, so each fix is a change to this spec, and its fixtures change in the
same commit.

## Changed in v0.2

| Issue | Kind | What changed | Cases |
|---|---|---|---|
| [#642](https://github.com/mouhcineToumi/anydag/issues/642) | board | An attribute-list error's `col` is the 1-based column on the opener's line. It was the 0-based offset into the text between the braces. | `board/read/attr-errors` |
| [#644](https://github.com/mouhcineToumi/anydag/issues/644) | board | A fence never closed is reported `WB_OPEN_FENCE`, a warning on its opener. It raised nothing. | `board/read/unclosed-fence` |
| [#645](https://github.com/mouhcineToumi/anydag/issues/645) | board | An unclosed fence's body stops before the file's final line break, and setting it keeps that break. The body held the break, and a write dropped it. | `board/read/unclosed-fence`, `board/write/unclosed-set-body`, `board/write/unclosed-opener-last`, `board/write/unclosed-crlf` |
| [#646](https://github.com/mouhcineToumi/anydag/issues/646) | board, table | An attribute key may hold upper-case letters anywhere: `fooBar=1` is the key `fooBar`. It was split into the flag `foo` and the key `Bar`, silently. | `board/read/attr-key-case` |
| [#647](https://github.com/mouhcineToumi/anydag/issues/647) | board | A negative or non-numeric `aspect=` is reported `EB_BAD_ASPECT` and dropped, as a bad `dir=` or `frame=` is. It was applied anyway. | `board/read/bad-values` |
| [#648](https://github.com/mouhcineToumi/anydag/issues/648) | board | A frontmatter op changes only the lines of the keys it sets. It wrote the whole block back, losing comments, quoting and list style. | `board/write/meta-set`, `board/write/meta-replace`, `board/write/meta-crlf` |
| [#651](https://github.com/mouhcineToumi/anydag/issues/651) | board, table | A line break in an attribute string is written `\n`. It was written raw, which broke the fence line in two and turned the item into prose. | `board/write/set-attrs-newline` |
| [#650](https://github.com/mouhcineToumi/anydag/issues/650) | all | A YAML comment after a document's `id:` is not part of the id. It made the id foreign. | `vault/ids.json` |
| [#643](https://github.com/mouhcineToumi/anydag/issues/643) | board, quiz, table | Every kind finds its frontmatter by the note's rule: a `---` pair that holds a mapping, nothing, or broken YAML opening with a `key:` line, closed by a `---` that ends its line. Boards, quizzes and tables took any leading pair. | `board/read/frontmatter-not-mapping`, `board/read/frontmatter-trailing-text`, `quiz/read/frontmatter-not-mapping` |
| [#460](https://github.com/mouhcineToumi/anydag/issues/460) | quiz, table | A quiz's and a table's frontmatter is found behind a byte-order mark. The mark hid it, and the block was read as description. | `quiz/read/bom`, `table/read/bom` |
| [#649](https://github.com/mouhcineToumi/anydag/issues/649) | all | Every writer leaves the whole file LF with no byte-order mark. Each kind chose a new line's ending its own way, kept a CRLF file CRLF and a mark at offset 0, and a quiz mixed the two. | every `crlf*`, `mixed-eol*` and `bom*` write case |
| [#716](https://github.com/mouhcineToumi/anydag/issues/716) | note, vault, references | A note is a task when its frontmatter says `kind: task`, and only then. Its `state:` is one of seven (`inbox` `backlog` `todo` `in-progress` `in-review` `done` `cancelled`; missing or unknown is `inbox`), and it may carry a `number:`, given from the vault's count in `.anydag/tasks.json`, and a `who:`. `kind:` is a key of its own: `event` and `project` are reserved. `#31` in text is a reference to task 31. A note was a task when its `status:` was `todo`, `in-progress` or `done`. Such a note is a plain note now, or an event when it has a `start:`, and nothing rewrites it. The note model gains `kind`, and the note edits gain `{"task": …}`. | `note/read/task`, `not-a-task`, `task-invalid-values`, `task-wins-over-event` (changed), `bom`, `broken-frontmatter` (inputs changed), `task-no-state`, `status-start-is-event`, `kind-reserved`, `kind-unknown`, every `note/write/task-*`, `references/read/task-numbers` |
| [#717](https://github.com/mouhcineToumi/anydag/issues/717) | note | A task keeps a log: the last section of its file, `## Log`, one line for each entry, `- YYYY-MM-DD HH:MM  text`, in the vault's time zone. The writer adds one line at the end of the file and changes no byte before it; the first entry makes the section. A task had no log. The note model gains `log`, and the note edits gain `{"log": …}`. | `note/read/task-log`, `task-log-not-last`, `task-log-in-fence`, `log-not-a-task`, every `note/write/log-*` |
| [#735](https://github.com/mouhcineToumi/anydag/issues/735) | note | A note that says `kind: event` is an event when its `start:` is a moment, and has a `where:`: an address, or an `http`/`https` link. A writer that makes an event writes `kind: event`; a note with a `start:` and no kind is still read as an event. With no `end:`, a timed event lasts an hour, and a new one is written with that end. An event across days is one event. `kind: event` was reserved. The note model's event gains `where`, and the note edits gain `{"event": …}`. | `note/read/kind-reserved` (input changed to `kind: project`), `event-kind`, `event-kind-no-start`, `event-across-days`, `event-where-link`, `event-where-blank`, every `note/write/event-*` |
| [#719](https://github.com/mouhcineToumi/anydag/issues/719) | note | A note is a project when its frontmatter says `kind: project`, and only then: a `state:` of five (`planned` `active` `paused` `done` `cancelled`; missing or unknown is `planned`), a `target:` date and `milestones:`, a list of `Name, YYYY-MM-DD`. A note that is not a project is in the project its `project:` names, at the `milestone:` it names, wherever its file is. A note was a project when its `project:` was `active`, `paused` or `done`, with a `hue:`, and its folder held its tasks. Such a note is a plain note now, in the project its `project:` names, and nothing rewrites it. Two projects must not share a name. Progress counts no cancelled task. A project, like a task, is never an event, whatever its `start:` says. The note model's `project` changes and gains `joins`, and the note edits gain `{"project": …}` and `{"join": …}`. | `note/read/project` (changed), `project-milestones`, `project-invalid`, `project-old-line`, `joins`, `joins-not`, `kind-reserved` (changed: a project with a `start:` is no event), `note/write/project-make`, `project-milestones`, `project-unmake`, `join-set`, `join-leave` |
| [#718](https://github.com/mouhcineToumi/anydag/issues/718) | note | A task may carry `parent:`, the number of the task it is a sub-task of, and `blocked-by:`, the number of the task it waits on. A parent's count is its `done` sub-tasks of those that are not `cancelled`, and a task is blocked while the task it names is in the vault and not finished; both are worked out, never written. A writer refuses a line that makes a task its own parent or blocker through a chain of any length. The note model's task gains `parent` and `blockedBy`, and the note edits gain `{"relations": …}`. | `note/read/task-relations`, `task-relations-invalid`, `relations-not-a-task`, `note/write/task-parent`, `task-blocked-by`, `task-relations-clear` |
| [#736](https://github.com/mouhcineToumi/anydag/issues/736) | note | An event repeats by three lines: `repeat:` (`daily`, `weekdays`, `weekly`, `every N weeks`, `monthly`, `yearly`), `until:` (the last day, included) and `skip:` (dates). One file is the series; its occurrences are worked out for a range, each keeping the series' wall-clock time in the vault's time zone. `monthly` on a day a month lacks falls on its last day, and `yearly` on 29 February on 28 February. The three lines were the author's. The note model's event gains `repeat`, `until` and `skip`, the note edits gain `{"series": …}`, and `note/occurrences.json` is new. | `note/read/event-repeats`, `event-repeat-unread`, `event-repeat-unknown`, `event-repeat-word`, every `note/write/series-*`, `note/occurrences.json` |
| [#720](https://github.com/mouhcineToumi/anydag/issues/720) | note | A task may carry `week:`, an ISO week label (`2026-W49`), and `day:`, a date: the week it is planned for and its pick for a day inside it. In a vault whose weeks start on another day than Monday, a label is the week that holds that ISO week's Monday. Carried over, left this week and overdue are worked out from the lines and today, never written. The task model and the task edit gain `week` and `day`. | `note/read/task-week-day`, `note/read/task-week-invalid`, `note/write/task-plan`, `note/write/task-plan-move`, `note/weeks.json` |
| [#737](https://github.com/mouhcineToumi/anydag/issues/737) | note | An event may carry `remind:`, how long before its start an app reminds: a number and `m`, `h` or `d`, reported normalised (`30m`). A value that is not one is no reminder. The note model's event gains `remind`, and the note edits gain `{"remind": …}`. | `note/read/event-remind`, `event-remind-spelling`, `event-remind-invalid`, `note/write/event-remind`, `event-remind-remove`, `event-remind-series` |
| [#739](https://github.com/mouhcineToumi/anydag/issues/739) | note | An event may be kept from another calendar: `from:`, the calendar's name (never its address), and `uid:`, the outside event's id, both strings, both needed. The file's own `start:` and `end:` stay its time; an app with that calendar may show where the outside event is now, and writes a new time only when the person asks. The two lines were the author's. The note model's event gains `from` and `uid`, and the note edits gain `{"kept": …}`. | `note/read/event-kept`, `event-kept-half`, `event-kept-not-string`, `note/write/event-kept`, `event-kept-remove`, `event-kept-quoted` |
| [#721](https://github.com/mouhcineToumi/anydag/issues/721) | note | *Turning into another kind*: a note, a task, an event and a project turn into each other, and only the kind line changes — rewritten where it is, taken out for a note, put back right before `number:` — so a task turned into a note and back is the same file. What the new kind lacks is filled in: a task's number and state (`inbox`, or `todo` from an event), an event's day as a task's `day:` and `week:`, a task's start as an event at the next whole hour on its day, else its due date, else today, and `state: active` for a project. A task made a project takes its sub-tasks: their `parent:` becomes its `project:`. `kind: note` is new: a plain note, never an event, written where taking the kind out would leave a `start:` that reads as one. The note model's `kind` gains `note`, and the note edits gain `{"turn": …}` and `{"adopt": …}`. | `note/read/kind-note`, every `note/write/turn-*`, `note/write/adopt-subtask` |
| [#722](https://github.com/mouhcineToumi/anydag/issues/722) | note | *Converting the lines written before v0.2*: a person's one-off conversion of a `status:` task into `kind: task` with a number and the `state:` of the same word, a `project:` note into `kind: project` (its `hue:` taken out) with its folder's tasks given a `project:` line, and a `start:` event into `kind: event`. No reader changes: nothing converts a file on its own, and no old line gains a meaning. The note edits gain `{"upgrade": …}`. | every `note/write/upgrade-*` |
| [#731](https://github.com/mouhcineToumi/anydag/issues/731) | vault | `.anydag/views.json` is part of the format: the kept views of a vault's tasks, a JSON object keyed by view id, each a name with what it narrows to, its order and its groups. A writer changes it only under the hash of what was read, keeps the keys it does not know, and rewrites a view's project or tag when it renames one. | `vault/views.json` |
| [#733](https://github.com/mouhcineToumi/anydag/issues/733) | note | A task is **handed** to an agent while its `who:` names it: worked while it is also `in-progress`, and back, waiting for the person, when it is `in-review` with no `who:`. A writer hands a task over with `state: in-progress`, `who:` and the log's lines for both, and hands it back with `state: in-review` (a finished task keeps its state), the `who:` line taken out and the log's lines, after a line of the hander's own; a task another agent holds is not handed over. `who:` was the agent's name and nothing more. The note edits gain `{"hand": …}`. | every `note/write/hand-*` |
| [#817](https://github.com/mouhcineToumi/anydag/issues/817) | table | Removing a tab's last column while it has rows refuses the op list. It wrote a grid with no columns, which holds no rows, so every row and its id went with it. | `table/write/refused-last-column` |
| [#822](https://github.com/mouhcineToumi/anydag/issues/822) | note | *Turning into a note* keeps what the rest of the file means: where taking the `kind:` line out would change the body — a block left holding only a YAML comment, which is no frontmatter, or an emptied block taken out so that the body's own `---` pair reads as the frontmatter — the line is rewritten `kind: note` instead, and the block stays one. | `note/write/turn-task-note-comment`, `note/write/turn-task-note-comment-crlf`, `note/write/turn-task-note-rule-pair`, `note/write/turn-task-note-rule-pair-crlf` |
| [#824](https://github.com/mouhcineToumi/anydag/issues/824) | note | *Turning into a note* and back is the same file, byte for byte, whatever order the lines are in and however the kind is spelled. A one-word `kind:` line is rewritten word for word, in the case it was written in (`kind: Task` turned into a note says `kind: Note`), and into a note the line is taken out only when putting it back — right before `number:`, else last in the block — gives the same bytes; otherwise it says `kind: note` where it was. The line was taken out wherever the rest stayed a plain note, came back right before `number:` or at the end of the block, and in lower case. | `note/write/turn-project-note`, `note/write/turn-project-note-back`, `note/write/turn-task-note-spelled`, `note/write/turn-task-note-spelled-back` |

## Oddities

Every oddity v0.1 recorded is fixed above. These were found later, writing the grammar suite, and
stay here with their issues until they are fixed in turn.

| Issue | Grammar | What the spec records | Cases |
|---|---|---|---|
| [#686](https://github.com/mouhcineToumi/anydag/issues/686) | shared | A second string on a node's row is dropped without a diagnostic. | `grammar/arch/row-extra-string` |
| [#687](https://github.com/mouhcineToumi/anydag/issues/687) | `chart` | A `min` greater than the `max` is kept, with no diagnostic. | `grammar/chart/inverted-range` |
| [#688](https://github.com/mouhcineToumi/anydag/issues/688) | `gitgraph` | A merge of the branch you are on makes a commit with the same parent edge twice, and no diagnostic. | `grammar/gitgraph/merge-self` |

## Open questions for v0.2

These are not bugs. They are choices the code made without the format deciding them, and a second
implementation would have to copy them by accident.

1. **A version marker.** No file says which version of the format it was written for. Should a
   document carry one (a frontmatter key, say `format: 0.2`), or should the vault carry it once in
   `.anydag/vault.json`, or should the format promise only additive change so that none is needed?
2. **What a column counts.** Columns count UTF-16 code units, which is what JavaScript strings count.
   A Rust or Go reader counts bytes or code points natively. Should v0.2 count Unicode code points
   (or grapheme clusters) and say so?
3. **One frontmatter rule.** *Settled in v0.2:* every kind finds its frontmatter by the note's rule,
   behind a mark and only when YAML reads a mapping (or a blank or broken block), so a `---` pair
   means the same in every file (#643, #460).
4. **One line-ending rule for new lines.** *Settled in v0.2:* every writer leaves the whole file LF
   with no byte-order mark, the canonical form most tools write, whatever the file held (#649).
5. **One spelling of severity.** The board's reader says `warn`, and the quiz and table readers say
   `warning`. The suite maps `warn` to `warning`. The wire should have one.
6. **Typed frontmatter values in the line writer.** The note's key writer writes a value verbatim, so
   the caller must quote `yes` or `12:30` to keep them strings. Should the writer quote for YAML 1.2
   itself, as the tag and title writers do?
7. **Prompts keep their escapes.** A quiz prompt is reported with `\{` and `\#` still in it, the way
   the heading writes them. Should the reader unescape them, the way a table reads `\|`?
8. **Column ops rewrite the grid.** Adding, removing or moving a table column rewrites every row of
   that tab in house form, padding included. That is the one place a table write is not the smallest
   span, and the one place two people's row edits cannot merge. Is that acceptable for v0.2?
9. **An empty board has no pages.** A board with no items and no `pages:` has an empty page list,
   but adding an item creates `page-1` implicitly. Should every board have at least one page?
10. **Auto ids are positions.** An item with no written id gets `<type>-<n>` from where it is in the
    file, so inserting a fence above it changes its id. The stamp pins ids on write. Should the format
    require a written id on every item a link names?
11. **What a `#part` names.** A `dag:` reference or a wikilink may name a board item, a note heading
    or a `^name` block. The format carries the part as text. It could say how it resolves, and what a
    reader reports when it names nothing.
12. **Where the grammars' own contract lives.** *Settled in v0.2:* the grammars stay written in
    [`docs/dsl/`](../docs/dsl/common.md), and [`grammars.md`](grammars.md) defines the model a reader
    of them must produce, checked by `conformance/grammar/` (#685).
13. **Two devices, one task number.** A task number is unique within one copy of a vault, but two
    devices that each make a task while apart can both give `#32`, and sync keeps both tasks (#716).
    Should the format give each device a range, renumber the later task on merge (which breaks a
    `#32` somebody already typed), or let a number name more than one task, as it does now?
14. **What a kind is for.** `kind:` is a key of its own (#716). `task`, `event` (#735) and
    `project` (#719) read as their kinds, and none is reserved now. A `start:` still makes any note
    but a task or a project an event, so the events written before v0.2 stay on the calendar: should
    a later version read only `kind: event`, now that a vault can be converted (#722 writes the kind
    into them)? *Turning into a note* (#721) writes `kind: note` only because of this reading: were
    only `kind: event` an event, it could always take the line out, and `kind: note` would never be
    written.
15. **Two projects, one name.** A project is called by its title, and the app refuses to give one a
    name another has (#719). A vault written by hand, or two devices apart, can still hold two. The
    format says a note that names them is in the first by file name, and both are told. Should a
    project be named by its id instead, which would make `project:` lines unreadable by hand, or
    should sync rename the later one?
16. **Who may be in a project.** Any note that is not a project is in the one its `project:` names
    (#719), an event and a plain note too, so the calendar can show a project's events. Only tasks
    count toward its progress. Should membership be for tasks alone, as the issue's words have it?
17. **Two kept views, one name.** An app refuses to keep a view under a name another has (#731), but
    two devices apart can still make two, and sync keeps both. The format says a name names the first
    by name and then id. Should sync rename the later one?
