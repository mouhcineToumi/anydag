/**
 * *Turn into* (#721, decisions T1.0, T3.0 and T3.4): a note, a task, an event and a project turn into
 * each other in one step, from any kind to any other.
 *
 * **Only the kind changes** (T3.4). The `kind:` line is rewritten where it is, or taken out, and
 * every other line stays — the state, the priority, the week and the day of a task turned into a
 * note stay in the file, unread, so turning it back restores it exactly: **a task turned into a note
 * and back is the same file, byte for byte, with the same number** — an event and a project too,
 * whatever order the lines are in (#824). What makes that hold:
 *
 * - **A kind line is rewritten in place, spelled as it was** (#824): only the word changes, in the
 *   case it was written in (`task`, `Task`, `TASK`), its quotes, spaces and comment kept — so
 *   `kind: Task` made a note says `kind: Note`, and comes back `kind: Task`.
 * - **A kind line that comes back goes where it was**: right above the `number:` line when the note
 *   has one, which is where every writer here puts it (a new `number:` goes under `kind:`), and at
 *   the end of the block otherwise.
 * - **Turned into a note, the line goes only when putting it back puts it back where it was** (#824),
 *   the same bytes: `kind: <kind>` in lower case, right above `number:` or last in the block. Else — a
 *   project the app made says `kind: project` above its `state:`, a task written `kind`, `state`,
 *   `number` — the line stays, saying `kind: note`, so the way back rewrites it where it is. The line
 *   goes, too, only where the note is then not read as something else. A note
 *   with a `start:` moment and no kind is read as an event (every event written before #735 is one,
 *   and whether that reading stays is the maintainer's, #722). There the line is rewritten
 *   `kind: note` instead, so the file is a note and keeps every line, its start included.
 * - **The same where taking the line out would change what the rest of the file means** (#822): a
 *   block left holding only a YAML comment is no frontmatter, so the comment would be a heading in
 *   the body; and an emptied block goes, so a body that opens with its own `---` pair would have it
 *   read as the frontmatter. Whenever the body behind the block would not be the same bytes, the line
 *   says `kind: note` and the block stays one, whichever way an empty `---` pair is read.
 *
 * What a conversion fills in beside the kind, and only when the file lacks it (T3.0):
 *
 * - **A note, an event or a project made a task** gains the vault's next number when it has none
 *   (`ctx.number`, which the server mints), and a state when it has no `state:` line: Inbox, or Todo
 *   for an event, which has a day. A `state:` line it has is kept, whatever it says.
 * - **An event made a task** takes the day the event starts, in the vault's zone, and the week that
 *   holds it (`planChangeFor`'s rule: a day picks its week).
 * - **A task made an event** starts on its day, else its due date, else today, at the next whole hour,
 *   for an hour — 23:00 when that hour is the next day's, so it is always on that day. A `start:` the file already has on that day — an event turned into a task and back —
 *   is kept, end and all. A note or a project made an event keeps a start it has, and otherwise
 *   starts today at the next whole hour, as *New event* does.
 * - **A note made a project** with no `state:` line is Active, as *Make it a project* made one.
 * - **A task made a project** takes its sub-tasks with it: each gets the project's line and loses its
 *   `parent:` (`adoptedBy`), and no file moves. That is several files, so it is the server's
 *   (`server/routes/turn.ts`); this module writes each one.
 *
 * Every pair goes through {@link turnInto}'s `switch`es, each ending in `assertNever`. No browser, no
 * React, no `@/` aliases: the server and the CLI bundle this.
 */
import { underMark } from "./bom";
import { dayOf, EVENT_LENGTH_MS, eventOfFront, isDay, momentOf, timeOf, whenOf } from "./event";
import { frontBlock, leadingFront, readFront } from "./front";
import { planChangeFor } from "./plan";
import { joinOf, nameKey, projectOfFront, withJoin } from "./project";
import { withRelations } from "./relations";
import { keyEnd, taskOfFront, withKeys, withLines, withTask, type TaskState } from "./task";
import { instantOf, wallOf } from "./zone";

/** The four a file can be turned into, in the order a menu lists them. */
export const TURN_KINDS = ["note", "task", "event", "project"] as const;
export type TurnKind = (typeof TURN_KINDS)[number];

/** What a menu row says after *Turn into*. */
export const TURN_LABEL: Readonly<Record<TurnKind, string>> = {
  note: "a note",
  task: "a task",
  event: "an event",
  project: "a project",
};

/** A kind a request names, or `undefined`: one of the four, trimmed and lower-cased. */
export function turnKindOf(raw: unknown): TurnKind | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim().toLowerCase();
  return (TURN_KINDS as readonly string[]).includes(s) ? (s as TurnKind) : undefined;
}

/** Exhaustiveness: a `switch` over the four ends here, so a fifth kind is a type error everywhere. */
function assertNever(x: never): never {
  throw new Error(`not a kind: ${String(x)}`);
}

/**
 * What a note's text is now, as the readers say: a task first, then a project, then an event — the
 * order each reader already gives way in (`eventOfFront` reads no task's or project's `start:`).
 */
export function kindNow(text: string): TurnKind {
  const front = readFront(text);
  if (taskOfFront(front)) return "task";
  if (projectOfFront(front)) return "project";
  if (eventOfFront(front)) return "event";
  return "note";
}

/** What a conversion reads beside the text: only the server knows the next number and the vault's zone. */
export interface TurnContext {
  /** The number a task with none is given. Absent, it is left with none. */
  number?: number;
  /** Now, in ms: today and the next whole hour are read off it. */
  now: number;
  /** The zone today and the hour are in — the vault's on the server; the reader's when absent. */
  zone?: string;
  /** The day weeks start on, `0` Sunday to `6` Saturday: which week holds an event's day. */
  weekStart: number;
}

/**
 * `text` turned into `to`: its kind line and what the conversion fills in, and every other byte as it
 * was. A text that is `to` already is given back as it is.
 */
export function turnInto(text: string, to: TurnKind, ctx: TurnContext): string {
  const from = kindNow(text);
  if (from === to) return text;
  switch (to) {
    case "note":
      return toNote(text, from);
    case "task":
      return toTask(text, from, ctx);
    case "event":
      return toEvent(text, from, ctx);
    case "project":
      return toProject(text);
    default:
      return assertNever(to);
  }
}

/* -- the kind line ------------------------------------------------------------------------------ */

const keyLine = (key: string) => new RegExp(`^${key}\\s*:`);

/** The frontmatter's lines, behind any mark, split at its own line end; none without a block. */
function blockLines(text: string): string[] {
  const m = frontBlock(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  if (!m || m[1] === "") return [];
  return m[1]!.split(m[0].includes("\r\n") ? "\r\n" : "\n");
}

/** Whether the frontmatter has a line for `key`. */
const hasKey = (text: string, key: string): boolean => blockLines(text).some((l) => keyLine(key).test(l));

/** A `kind:` line that is one line: its key and the space after, a quote, the word, the quote and what follows. */
const KIND_LINE = /^(kind[ \t]*:[ \t]*)(["']?)([A-Za-z]+)\2((?:[ \t]+#.*)?[ \t]*)$/;

/** `kind` in the case `like` is written in: `TASK`, `Task`, else lower case. */
function spelledLike(kind: TurnKind, like: string): string {
  if (like === like.toUpperCase()) return kind.toUpperCase();
  if (like[0] === like[0]!.toUpperCase() && like.slice(1) === like.slice(1).toLowerCase())
    return kind[0]!.toUpperCase() + kind.slice(1);
  return kind;
}

/**
 * `text` saying `kind: <kind>`: the line rewritten where it is — only its word, spelled as the word
 * it replaces, when it is one line of a word (#824) — or, with none, put right above the `number:`
 * line, where a kind line taken out stood, and otherwise at the end of the block.
 */
export function withKind(text: string, kind: TurnKind): string {
  const lines = blockLines(text);
  const at = lines.findIndex((l) => keyLine("kind").test(l));
  const word = at >= 0 && keyEnd(lines, at) === at + 1 ? KIND_LINE.exec(lines[at]!) : null;
  if (word) {
    const [, key, quote, was, rest] = word;
    lines[at] = `${key!}${quote!}${spelledLike(kind, was!)}${quote!}${rest!}`;
    return underMark(text, (body) => withLines(body, frontBlock(body), lines, false));
  }
  if (at >= 0 || !hasKey(text, "number")) return withKeys(text, { kind }, ["kind"]);
  lines.splice(
    lines.findIndex((l) => keyLine("number").test(l)),
    0,
    `kind: ${kind}`,
  );
  return underMark(text, (body) => withLines(body, frontBlock(body), lines, false));
}

/* -- each kind ------------------------------------------------------------------------------------ */

/** What follows the frontmatter, past any mark: what the page draws as the note. */
const bodyOf = (text: string): string => text.slice(leadingFront(text).start);

/**
 * A note: the kind line out — or `kind: note` where the line could not be put back as it was (#824),
 * where the rest would read as an event, or where taking the line out would change the body (#822: a
 * comment left alone in the block, or the body's own `---` pair read as the frontmatter once the
 * emptied block goes).
 */
function toNote(text: string, from: TurnKind): string {
  const out = withKeys(text, { kind: null }, ["kind"]);
  const clean = kindNow(out) === "note" && bodyOf(out) === bodyOf(text) && withKind(out, from) === text;
  return clean ? out : withKind(text, "note");
}

/** A project: the kind, and Active for a note that says no state. */
function toProject(text: string): string {
  const out = withKind(text, "project");
  return hasKey(out, "state") ? out : withKeys(out, { state: "active" }, ["state"]);
}

/** The day `start` falls on, in `zone`: a date is its own day. */
const dayOfStart = (start: string, zone?: string): string => (isDay(start) ? start : dayOf(momentOf(start), zone));

/**
 * A task: the kind, a state when it has no `state:` line, the day an event started on, and the
 * number `ctx` gives when it has none.
 */
function toTask(text: string, from: TurnKind, ctx: TurnContext): string {
  let fill: TaskState;
  let day: string | undefined;
  switch (from) {
    case "task":
      return text;
    case "note":
    case "project":
      fill = "inbox";
      break;
    case "event": {
      fill = "todo";
      const start = eventOfFront(readFront(text))?.start;
      day = start ? dayOfStart(start, ctx.zone) : undefined;
      break;
    }
    default:
      return assertNever(from);
  }
  let out = withKind(text, "task");
  if (!hasKey(out, "state")) out = withTask(out, { state: fill });
  if (day) out = withTask(out, planChangeFor({}, { day }, ctx.weekStart));
  if (taskOfFront(readFront(out))?.number === undefined && ctx.number !== undefined) out = withTask(out, { number: ctx.number });
  return out;
}

/** Today in `zone`, `YYYY-MM-DD`. */
const todayAt = (ctx: TurnContext): string => dayOf(ctx.now, ctx.zone);

/**
 * An event: the kind, and a start and an end unless the file has a start that will do. A task's
 * start is its day, else its due date, else today; a note's or a project's is the one it has, else
 * today — each at the next whole hour, for an hour.
 */
function toEvent(text: string, from: TurnKind, ctx: TurnContext): string {
  const front = readFront(text);
  const data = front.data && typeof front.data === "object" && !Array.isArray(front.data) ? front.data : {};
  const had = whenOf((data as { start?: unknown }).start);
  let on: string | undefined;
  switch (from) {
    case "task": {
      const task = taskOfFront(front)!;
      on = task.day ?? task.due ?? todayAt(ctx);
      break;
    }
    case "note":
    case "project":
      on = had ? undefined : todayAt(ctx);
      break;
    case "event":
      return text;
    default:
      return assertNever(from);
  }
  const out = withKind(text, "event");
  /* A start the file has on that day — an event made a task and back — is the event's own. */
  if (had && (on === undefined || dayOfStart(had, ctx.zone) === on)) return out;
  const day = on ?? todayAt(ctx);
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  /* On its day, always: after 23:00 the next whole hour is the next day's, so the last hour is taken. */
  const hour = Math.min(wallOf(ctx.now, ctx.zone).hour + 1, 23);
  const at = instantOf({ year: y, month: m, day: d, hour }, ctx.zone);
  return withKeys(out, { start: timeOf(at, ctx.zone), end: timeOf(at + EVENT_LENGTH_MS, ctx.zone) }, ["start", "end"]);
}

/* -- a task that grew ------------------------------------------------------------------------- */

/**
 * A sub-task of a task made a project, as the project's task: its `project:` line names the project
 * (`withJoin`; a milestone of another project goes with it) and its `parent:` line goes. Nothing else
 * changes, and the file stays where it is.
 */
export function adoptedBy(text: string, project: string): string {
  const join = joinOf(text);
  const joined = join && nameKey(join.project) === nameKey(project) ? text : withJoin(text, { project, milestone: null });
  return withRelations(joined, { parent: null });
}
