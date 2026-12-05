/**
 * What the app writes in a task's log (#717, T2.3): one line when the state, the week, the project or
 * the owner changes, in words a person reads months later — `Todo to In progress`, `Moved to the week
 * of 7 Dec 2026`, `Moved to Launch`, `Handed to claude-code`. The log itself, its reader and its
 * one-line writer, is `log.ts`.
 *
 * A week is said by the Monday that names it (#720, `week.ts`): the week of that Monday is the same
 * days whatever day the person's weeks start on, so the line stays true when they change it. A
 * carried task writes nothing — carried is worked out, never written — and a day picked inside the
 * week it was already in is no change of week.
 *
 * Nothing here is written for a note becoming a task or a task a note: neither is a change of state,
 * project or owner, and *Made, in Inbox* (the drawing's first line) is not in #717's list.
 *
 * No browser, no React, no `@/` aliases: the server and the CLI bundle this.
 */
import { type Joined, memberOf, nameKey } from "./project";
import { STATE_LABEL, type Task } from "./task";
import { isoMonday } from "./week";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `2026-W50` as a person reads it: `the week of 7 Dec 2026`, by the ISO Monday that names it. */
function weekWords(week: string): string {
  const [y, m, d] = isoMonday(week).split("-").map(Number) as [number, number, number];
  return `the week of ${d} ${MONTHS[m - 1]} ${y}`;
}

/** The entry a change of week gives: planned for one, moved to another, taken out of one. */
function weekLogWords(before: string | undefined, after: string | undefined): string | undefined {
  if (before === after) return undefined;
  if (!after) return `Taken out of ${weekWords(before!)}`;
  return before ? `Moved to ${weekWords(after)}` : `Planned for ${weekWords(after)}`;
}

/**
 * A write that sends a task to Backlog out of its week, or brings it back into one (#726): one
 * answer, and its Undo, so the change of state is its one line.
 */
const withBacklog = (before: Task, after: Task): boolean =>
  before.state !== after.state && ((after.state === "backlog" && !after.week) || (before.state === "backlog" && !before.week));

/**
 * An Inbox answer sets the state and the week in one write (#725): *Inbox to Todo* is the answer,
 * and *Planned for …* would be a second line for the same click, and again for its Undo.
 */
const inboxAnswer = (before: Task, after: Task): boolean =>
  before.state !== after.state && (before.state === "inbox" || after.state === "inbox");

/**
 * The entries a change from `before` to `after` gives, in the order they are written: the state,
 * the week, then the owner. Nothing when either is no task, or when nothing the log follows changed.
 */
export function taskLogWords(before: Task | undefined, after: Task | undefined): string[] {
  if (!before || !after) return [];
  const out: string[] = [];
  if (before.state !== after.state) out.push(`${STATE_LABEL[before.state]} to ${STATE_LABEL[after.state]}`);
  const week = weekLogWords(before.week, after.week);
  if (week && !withBacklog(before, after) && !inboxAnswer(before, after)) out.push(week);
  if (before.who !== after.who) out.push(after.who ? `Handed to ${after.who}` : `Back from ${before.who}`);
  return out;
}

/**
 * The entry a move between projects gives: `Moved to Launch`, `Moved out of Launch` for none, and
 * nothing when the project it is in did not change. A project is its note's name, and is said by its
 * title: two projects may share a title and still be two.
 */
export interface Named {
  name: string;
  title: string;
}

/**
 * Where a `project:` line puts a task (#719), for {@link projectLogWords}: the project note it
 * resolves to among `names` (`projectNames`), said by that note's title. A project is its note, so
 * moving the task's file is no move, and a project renamed, its tasks' lines rewritten with it, is
 * still the one project. A line naming no project is that name.
 */
export function placeOf(
  join: Joined | undefined,
  names: ReadonlyMap<string, readonly string[]>,
  titles: Readonly<Record<string, string>>,
): Named | undefined {
  if (!join) return undefined;
  const note = memberOf(join, names);
  if (!note) return { name: nameKey(join.project), title: join.project };
  return { name: note, title: titles[note] ?? note.slice(note.lastIndexOf("/") + 1) };
}

export function projectLogWords(before: Named | undefined, after: Named | undefined): string | undefined {
  if (before?.name === after?.name) return undefined;
  return after ? `Moved to ${after.title}` : `Moved out of ${before!.title}`;
}
