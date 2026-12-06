/**
 * A task: a note whose frontmatter says `kind: task` (#716).
 *
 * The kind is its own line (`src/note/kind.ts`), so the file is a note in every other respect — the
 * block editor, the references in its description, search, share, export — and a note becomes a
 * task by gaining the line and stops being one by losing it, everything else staying (T3.4). Beside
 * the kind a task has a `number:` (the vault's count, `#31`), a `state:` (seven, fixed), and may have
 * a `priority:`, a `due:` and a `start:` date, a `who:`, and a `week:` and a `day:` (#720,
 * `src/note/week.ts` and `src/note/plan.ts`). **A `status:` line means nothing any
 * more**: a note with only that is a note.
 *
 * **One parser reads a task**, this one: the local server's list route, the page, the CLI and the
 * MCP tools all import it, with `test/fixtures/tasks.json` and `spec/conformance/note/` as its cases.
 *
 * No browser, no React, no `@/` aliases: the local server imports this through `src/refs/extract.ts`.
 */
import { collation } from "../locale";

import { underMark } from "./bom";
import { frontBlock, type FrontRead, readFront } from "./front";
import { kindOfFront } from "./kind";
import { logOf, logStart } from "./log";
import { relationsOf, type TaskRelations } from "./relations";
import { scalarOf } from "./scalar";
import { weekOf } from "./week";
import { wallOf } from "./zone";

/**
 * The seven a task can be (T2.2), in the order work moves through them — the board's columns.
 * Waiting: Inbox (captured, not yet decided), Backlog (worth doing, not now), Todo (next). Under
 * way: In progress, In review (the work is back and waits for me). Finished: Done, Cancelled.
 */
export const STATES = ["inbox", "backlog", "todo", "in-progress", "in-review", "done", "cancelled"] as const;
export type TaskState = (typeof STATES)[number];

export const STATE_LABEL: Readonly<Record<TaskState, string>> = {
  inbox: "Inbox",
  backlog: "Backlog",
  todo: "Todo",
  "in-progress": "In progress",
  "in-review": "In review",
  done: "Done",
  cancelled: "Cancelled",
};

/** The two states a task is finished in: what the Done tab lists, and what is never overdue. */
export const finished = (state: TaskState): boolean => state === "done" || state === "cancelled";

/** The state a task with no `state:` line, or one that names none of the seven, reads as: not yet decided. */
export const DEFAULT_STATE: TaskState = "inbox";

/**
 * How much a task matters, most first (#311). No `priority:` line is none — the default, and what
 * most tasks are — so there is no fifth word for it in the file.
 */
export const PRIORITIES = ["urgent", "high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PRIORITY_LABEL: Readonly<Record<Priority, string>> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
};

/**
 * What a task is, off its frontmatter. `number` is the vault's count for it, absent until one is
 * minted (a task written by hand with no `number:` has none). `due` is `YYYY-MM-DD`, and absent when
 * there is none; so is `start`, the day it begins — a task with both spans the days between on the
 * calendar. `who` is the agent it is handed to; absent, the task is the person's.
 */
export interface Task extends TaskFacts, TaskRelations {
  state: TaskState;
  number?: number;
  due?: string;
  start?: string;
  priority?: Priority;
  who?: string;
  /** The week it is planned for, `2026-W49` (#720, `src/note/week.ts`); absent, none. */
  week?: string;
  /** Its pick for a day inside the week, `YYYY-MM-DD` (#720); absent, none. */
  day?: string;
}

/**
 * What the listing knows of a task beside its frontmatter, **and never a line in the file** (#311):
 * how many check items its body ticks of how many it has, whether it has a body at all, when
 * the file last changed and, for a done task, the day it was finished (#726). `items` and `body` are
 * counted from the text by {@link taskFactsOf} and the day is read off its log by {@link doneDayOf};
 * `changed` is the file's own modified time, in ms, which only the server's stat knows. Each is
 * absent when there is nothing to say — no check items, no body, a task the page made a moment ago —
 * so a quick task is `{state, number}` and nothing more, and `withTask` never writes any of them.
 */
export interface TaskFacts {
  items?: { done: number; total: number };
  body?: true;
  changed?: number;
  /** The day a done task was finished, `YYYY-MM-DD`, off the state's lines in its log ({@link doneDayOf}). */
  doneOn?: string;
}

/**
 * What a write asks for: a key left out stays as it is, `null` takes its line out. `kind: "task"`
 * makes a note a task and `kind: null` a note again — the kind line alone, every other line kept
 * (T3.4). `number` is the server's to give (`server/tasknumber.ts`): a page or an agent asks for one
 * rather than choosing it.
 */
export interface TaskChange {
  kind?: "task" | null;
  number?: number | null;
  state?: TaskState | null;
  due?: string | null;
  start?: string | null;
  priority?: Priority | null;
  who?: string | null;
  /** The week and the day (#720): `src/note/plan.ts`'s `planChangeFor` keeps the day inside the week. */
  week?: string | null;
  day?: string | null;
}

/**
 * A `state:` value, or `undefined` when it is not one of the seven.
 *
 * Lenient in spelling only — case, and a space or an underscore where the hyphen goes, so `In
 * progress` and `in_review` are what they look like; `to-do` is `todo` and the American `canceled`
 * is `cancelled`. Not in meaning: `doing` or `blocked` would be a table of synonyms two parsers had
 * to agree on for ever.
 */
export function stateOf(raw: unknown): TaskState | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-");
  if (s === "to-do") return "todo";
  if (s === "canceled") return "cancelled";
  return (STATES as readonly string[]).includes(s) ? (s as TaskState) : undefined;
}

/**
 * A `number:` value, or `undefined` when it is not a task's number: a whole number from 1, as YAML
 * reads `number: 31`, or the same digits as a string (`"31"`, `"#31"`), which is how somebody
 * quoting it would write it.
 */
export function numberOf(raw: unknown): number | undefined {
  if (typeof raw === "number") return Number.isSafeInteger(raw) && raw >= 1 ? raw : undefined;
  if (typeof raw !== "string") return undefined;
  const m = /^#?(\d{1,15})$/.exec(raw.trim());
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isSafeInteger(n) && n >= 1 ? n : undefined;
}

/** A `who:` value: the agent a task is handed to, trimmed, or `undefined` — the person's — for none. */
export function whoOf(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim();
  return s ? s : undefined;
}

/**
 * The folder a new task is made in when the vault's settings name none (`dag:tasks-folder`). Made by
 * the first task created in it, never by opening the vault. A task's folder means nothing: moving the
 * file changes nothing about the task.
 */
export const TASKS_FOLDER_DEFAULT = "Tasks";

/** How a task's number is said and typed: `#31`. */
export const numberText = (n: number): string => `#${n}`;

/**
 * A `priority:` value, or `undefined` for none — which is what any other value is read as, and the
 * line is left as it is in the file: a note saying `priority: P1` or `priority: 3` is not refused,
 * only drawn with none until someone picks one. Lenient in case and surrounding space only, as
 * {@link stateOf} is.
 */
export function priorityOf(raw: unknown): Priority | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim().toLowerCase();
  return (PRIORITIES as readonly string[]).includes(s) ? (s as Priority) : undefined;
}

/**
 * A `due:` value, or `undefined` when it is not a real calendar date written `YYYY-MM-DD`.
 *
 * `setUTCFullYear` rather than `Date.UTC`, which reads a year below 100 as 1900-something and would
 * disagree with Python's `date` about `0026-10-03`. Year 0 is refused, which is Python's floor.
 */
export function dueOf(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return undefined;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1) return undefined;
  const at = new Date(0);
  at.setUTCFullYear(y, mo - 1, d);
  return at.getUTCFullYear() === y && at.getUTCMonth() === mo - 1 && at.getUTCDate() === d ? s : undefined;
}

/** The task a note's text describes, or `undefined` for a note that is not one. */
export function taskOf(text: string): Task | undefined {
  return taskOfFront(readFront(text));
}

/**
 * {@link taskOf} over a frontmatter read once (`readFront`). A note is a task when its `kind:` says
 * so, and only then: its state is `state:`'s, or Inbox when that line is missing or names none of the
 * seven — the line is left as it is, as an unknown priority is. Every other field is absent when its
 * line is missing or wrong.
 */
export function taskOfFront(front: FrontRead): Task | undefined {
  if (kindOfFront(front) !== "task") return undefined;
  const fields = front.data as {
    state?: unknown;
    number?: unknown;
    due?: unknown;
    start?: unknown;
    priority?: unknown;
    who?: unknown;
    week?: unknown;
    day?: unknown;
  };
  const state = stateOf(fields.state) ?? DEFAULT_STATE;
  const number = numberOf(fields.number);
  /* A task's start is a day, as its due date is: a timed `start:` is no start date. */
  const due = dueOf(fields.due);
  const start = dueOf(fields.start);
  const priority = priorityOf(fields.priority);
  const who = whoOf(fields.who);
  const week = weekOf(fields.week);
  const day = dueOf(fields.day);
  return {
    state,
    ...(number ? { number } : {}),
    ...(priority ? { priority } : {}),
    ...(due ? { due } : {}),
    ...(start ? { start } : {}),
    ...(who ? { who } : {}),
    ...(week ? { week } : {}),
    ...(day ? { day } : {}),
    /* Its `parent:` and `blocked-by:` (#718), read in `relations.ts`. */
    ...relationsOf(front.data),
  };
}

/** A Markdown check item, `- [ ]` or `1. [x]`, as remark's GFM reads one: the box and the space after it. */
const CHECK_ITEM = /^\s*(?:[-*+]|\d{1,9}[.)])\s+\[([ xX])\](?:\s|$)/;
/** A code fence's opening line: what it opens with is what closes it. */
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;

/**
 * What a task's text says beside its frontmatter: its check items, ticked of all, and whether it
 * has a body. Counted, never stored — the Tasks page's progress bar and page mark, and the task
 * page's *Check items*. A check item inside a code fence is an example, not a step, and is not counted.
 */
export function taskFactsOf(text: string): Pick<TaskFacts, "items" | "body"> {
  return taskFactsIn(text, frontBlock(text));
}

/**
 * {@link taskFactsOf} with the frontmatter `text` opens with already found. The log (`log.ts`, #717)
 * is the app's record, not the task's text: a task whose only body is its log has none.
 */
function taskFactsIn(text: string, m: RegExpExecArray | null): Pick<TaskFacts, "items" | "body"> {
  const log = logStart(text);
  const body = text.slice(m ? m[0].length : 0, log < 0 ? text.length : log);
  if (body.trim() === "") return {};
  let done = 0;
  let total = 0;
  let fence: string | null = null;
  for (const line of body.split(/\r?\n/)) {
    const f = FENCE.exec(line);
    if (f) {
      if (fence === null) fence = f[1]!;
      else if (f[1]!.startsWith(fence)) fence = null;
      continue;
    }
    if (fence !== null) continue;
    const c = CHECK_ITEM.exec(line);
    if (!c) continue;
    total++;
    if (c[1] !== " ") done++;
  }
  return { body: true, ...(total ? { items: { done, total } } : {}) };
}

/** A change of state as the app writes it in the log (`taskLogWords`): `Todo to Done`. */
const STATE_LINE = new RegExp(`^(?:${Object.values(STATE_LABEL).join("|")}) to (${Object.values(STATE_LABEL).join("|")})$`);

/**
 * The day a done task was finished, as its log says it (#717, #726): the date of the last line that
 * says a change of state, when that change is to Done. Nothing for a task whose log has no such line —
 * one written done by hand, or in the editor with no line of the app's — because a day nobody
 * recorded is not made up from the file's time. A log line is the vault's zone's wall clock.
 */
export function doneDayOf(text: string): string | undefined {
  let to: string | undefined;
  let at: string | undefined;
  for (const entry of logOf(text) ?? []) {
    const line = STATE_LINE.exec(entry.text);
    if (!line) continue;
    to = line[1];
    at = entry.at;
  }
  return to === STATE_LABEL.done ? at?.slice(0, 10) : undefined;
}

/**
 * A task as the listing carries it: {@link taskOf} and {@link taskFactsOf} together, with the time
 * the file last changed when the caller knows it. `undefined` for a note that is not a task.
 */
export function indexedTask(text: string, changed?: number | null): Task | undefined {
  return indexedTaskOfFront(text, readFront(text), changed);
}

/** {@link indexedTask} with `text`'s frontmatter read once (`readFront`): the body is still `text`'s. */
export function indexedTaskOfFront(text: string, front: FrontRead, changed?: number | null): Task | undefined {
  const task = taskOfFront(front);
  if (!task) return undefined;
  const doneOn = task.state === "done" ? doneDayOf(text) : undefined;
  return {
    ...task,
    ...taskFactsIn(text, front.block),
    ...(doneOn ? { doneOn } : {}),
    ...(changed ? { changed: Math.round(changed) } : {}),
  };
}

/**
 * The Tasks page's order, and `task_list`'s: what is being worked on first — in progress, then in
 * review, then todo, inbox and backlog — and what is finished last, done before cancelled. Within
 * each, the soonest due first and a task with no date after every one that has one, then by title.
 */
const RANK: Readonly<Record<TaskState, number>> = {
  "in-progress": 0,
  "in-review": 1,
  todo: 2,
  inbox: 3,
  backlog: 4,
  done: 5,
  cancelled: 6,
};

export function compareTasks(a: { task: Task; title: string }, b: { task: Task; title: string }): number {
  return (
    RANK[a.task.state] - RANK[b.task.state] ||
    (a.task.due ?? "9999-99-99").localeCompare(b.task.due ?? "9999-99-99") ||
    collation({ numeric: true }).compare(a.title, b.title)
  );
}

/** Where `state` sorts in {@link compareTasks}: what is under way first, what is finished last. */
export const stateRank = (state: TaskState): number => RANK[state];

/**
 * Today, as a `due:` is written — which is what "overdue" is measured against. In the zone times are
 * read in (`src/note/zone.ts`: the person's choice, else the machine's), never the machine's own
 * getters, so overdue and a task's plan agree about when today is (#720).
 */
export function today(at: Date = new Date()): string {
  const w = wallOf(at);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(w.year).padStart(4, "0")}-${pad(w.month)}-${pad(w.day)}`;
}

/** A task past its date and not finished. Dates compare as strings because they are written `YYYY-MM-DD`. */
export function overdue(task: Task, now: string = today()): boolean {
  return !finished(task.state) && task.due !== undefined && task.due < now;
}

/**
 * What a click on a task's mark does (#311, T2.0): one click finishes it, so a task that is not
 * finished is done, and a finished one — done or cancelled — reopened goes to Todo. Every other
 * state is one step further away: a row's menu, `S` on the Tasks page, the task's own page. Cancelling
 * is in the menu.
 */
export function toggledState(state: TaskState): TaskState {
  return finished(state) ? "todo" : "done";
}

/**
 * The place a task is being made in (T4.0): the week, when it is This week; the project, when it is
 * a project's page. Neither is a place a task is made from anywhere else.
 */
export interface TaskPlace {
  /** The week the place is, `2026-W49`, when it is This week. */
  week?: string;
  /** The project the place is, by name, when it is a project. */
  project?: string;
}

/** Where a task made in a place lands: its state, and — in This week — the week it is planned for. */
export interface TaskLanding {
  state: TaskState;
  week?: string;
}

/**
 * **A task lands where it was made** (T4.0). Made in This week, it is in Todo and in this week; made
 * in a project, in that project's Backlog; made from anywhere else, in Inbox. The one rule, so the
 * New task row, the dialog, the sidebar's New task and `task_create` cannot disagree.
 */
export function landingOf(place: TaskPlace): TaskLanding {
  if (place.week) return { state: "todo", week: place.week };
  if (place.project) return { state: "backlog" };
  return { state: "inbox" };
}

/**
 * `change` with what making a note a task needs beside the kind: a note given `kind: "task"` that has
 * no state of its own lands in Inbox, written (T3.0); one that had a state — a task turned into a
 * note and back — keeps it, exactly as it was (T3.4).
 */
export function taskChangeFor(text: string, change: TaskChange): TaskChange {
  if (change.kind !== "task" || "state" in change) return change;
  const data = readFront(text).data as { state?: unknown } | null | undefined;
  const had = data && typeof data === "object" && !Array.isArray(data) ? stateOf(data.state) : undefined;
  return had ? change : { ...change, state: DEFAULT_STATE };
}

/** The frontmatter lines a task's write sets, in the order a new one is added: the kind first. */
const TASK_KEYS = ["kind", "number", "state", "priority", "due", "start", "who", "week", "day"] as const;

/**
 * `text` with its frontmatter's task lines — `kind:`, `number:`, `state:`, `priority:`, `due:`,
 * `start:` and `who:` — set as `change` asks, one line each, and every other byte as it was.
 *
 * `with_title`'s rule, because a frontmatter is carried byte for byte by the note editor
 * and may hold keys and comments an agent wrote: a key's line, and any continuation lines indented
 * under it, is replaced where it is, or added at the end of the block, or taken out. A text with no
 * frontmatter grows one — with nothing after it, because everything after the block is the
 * Markdown the editor holds and a blank line there would be a change to the body nobody made. A
 * block that a removal leaves with nothing in it goes altogether: `---` twice with nothing between
 * is not a frontmatter to any reader here, and would draw as two rules.
 *
 * A `who:` is written as every YAML reads it back (`scalarOf`, the tags writer's rule): a name YAML
 * would read as something else — `yes`, `123`, one holding `: ` — is a JSON string. A `number:` a task did not have goes right under its `kind:`, so a
 * task numbered after it was written still says what it is and which it is on its first two lines.
 */
export function withTask(text: string, change: TaskChange): string {
  const lines: Record<string, string | null> = {};
  for (const key of TASK_KEYS) {
    if (!(key in change)) continue;
    const v = change[key];
    lines[key] = v === null || v === undefined ? null : key === "who" ? scalarOf(String(v)) : String(v);
  }
  return withKeys(text, lines, TASK_KEYS, NUMBER_UNDER_KIND);
}

/** Where a new `number:` line goes: under the `kind:` line, when there is one. */
const NUMBER_UNDER_KIND: Readonly<Record<string, string>> = { number: "kind" };

/**
 * Where the key on `lines[at]` ends: the line after its last. A key's lines are its own, the lines
 * indented under it (a folded title, an indented list), and — when the key's line holds no value —
 * the `- ` lines at column 0 after it, which is a block list as Obsidian writes one (`tags:\n- a`).
 * Taking only the indented lines left such a list behind as YAML no reader parses (*Things that will
 * bite*).
 */
export function keyEnd(lines: readonly string[], at: number): number {
  const bare = /^[^:]*:\s*(#.*)?$/.test(lines[at]!);
  let end = at + 1;
  while (end < lines.length && (/^[ \t]/.test(lines[end]!) || (bare && /^-(\s|$)/.test(lines[end]!)))) end++;
  return end;
}

/**
 * `text` with the frontmatter lines `keys` names set as `change` asks — `withTask`'s rule for any
 * set of keys, and the one place it is written. A project's lines are the second caller, and both
 * fixtures hold it. A key that is added goes at the end of the block, or — when
 * `under` names a key for it and that key's line is there — right after that key's lines.
 */
export function withKeys(
  text: string,
  change: object,
  keys: readonly string[],
  under: Readonly<Record<string, string>> = {},
): string {
  /* Behind a byte-order mark, which stays first and is never mistaken for the text (#394). */
  return underMark(text, (rest) => keysIn(rest, change, keys, under));
}

function keysIn(text: string, change: object, keys: readonly string[], under: Readonly<Record<string, string>>): string {
  const m = frontBlock(text);
  const block = m ? m[1]! : "";
  /* Read off the whole block, fences included: a one-line block has no line end of its own to say. */
  const nl = m?.[0].includes("\r\n") ? "\r\n" : "\n";
  const lines = block === "" ? [] : block.split(nl);
  let removed = false;
  for (const key of keys) {
    if (!(key in change)) continue;
    /* An object rather than a record, so an interface — `TaskChange`, `ProjectChange` — is one. */
    const value = (change as Record<string, string | null | undefined>)[key];
    const at = lineOf(lines, key);
    const end = at >= 0 ? keyEnd(lines, at) : at + 1;
    if (value === null || value === undefined) {
      if (at >= 0) {
        lines.splice(at, end - at);
        removed = true;
      }
    } else if (at >= 0) {
      lines.splice(at, end - at, `${key}: ${value}`);
    } else {
      lines.splice(newLineAt(lines, under[key]), 0, `${key}: ${value}`);
    }
  }
  return withLines(text, m, lines, removed);
}

/**
 * `text` with the inner lines of its frontmatter block `m` replaced by `lines`, joined with the
 * block's own line end — the end of every frontmatter line writer here (this one, the tags').
 * A text with no block grows one, `gap` after it, when there are lines to put in it. A block that
 * a removal (`emptied`) left with nothing in it goes altogether.
 */
export function withLines(text: string, m: RegExpExecArray | null, lines: readonly string[], emptied: boolean, gap = ""): string {
  if (!m) return lines.length ? `---\n${lines.join("\n")}\n---\n${gap}${text}` : text;
  if (emptied && lines.every((l) => l.trim() === "")) return text.slice(m[0].length);
  const nl = m[0].includes("\r\n") ? "\r\n" : "\n";
  const start = m[0].startsWith("---\r\n") ? 5 : 4;
  /* An empty block — `---` and `---` with nothing between — has no break after the first line's
     own to hold the block's last line: the line written goes in with one (#816). */
  const inner = m[1] === "" && lines.length ? `${lines.join(nl)}${nl}` : lines.join(nl);
  return text.slice(0, start) + inner + text.slice(start + m[1]!.length);
}

/** The line `key:` starts at column 0 in `lines`, or `-1`. */
const lineOf = (lines: readonly string[], key: string): number => lines.findIndex((raw) => new RegExp(`^${key}\\s*:`).test(raw));

/**
 * Where a key that is not in the block yet goes: after the lines of `over` when that key is there,
 * else after the last line with anything on it, so a blank line an author left at the end of the
 * block stays at the end.
 */
export function newLineAt(lines: readonly string[], over?: string): number {
  const above = over === undefined ? -1 : lineOf(lines, over);
  if (above >= 0) return keyEnd(lines, above);
  let last = lines.length;
  while (last > 0 && lines[last - 1]!.trim() === "") last--;
  return last;
}

/**
 * The file name a title reads as — `Ship the pricing page` → `ship-the-pricing-page` — or `""` when
 * nothing in it can be spelled in a name. What a task typed into the Tasks page, or made with
 * `anydag task new`, is filed under.
 *
 * The stem a typed task is filed under (a local `/retitle` names a file by its title verbatim),
 * held to the `stems` cases in `test/fixtures/tasks.json` beside it: accents folded rather than dropped,
 * a `/` a character of the title and never a folder, and capped so a long title is not a long path.
 */
export function titleStem(title: string): string {
  const folded = title.normalize("NFKD").replace(/[^\x00-\x7f]/g, "");
  return folded
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
}
