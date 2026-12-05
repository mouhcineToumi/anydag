import { collation } from "@/locale";
import { compareTasks, finished, numberOf, numberText, overdue, today, type Task, type TaskState } from "@/note/task";

/**
 * The Tasks page's rules with no drawing in them (#311): which tab a task is on, how its date and
 * its last change are said, and what the count line says. `test/task-model.test.ts` holds them.
 */

/** The three tabs in the top bar: what is still to do, what is finished (done or cancelled), and both. */
export const TABS = ["open", "done", "all"] as const;
export type TaskTab = (typeof TABS)[number];

export const TAB_LABEL: Readonly<Record<TaskTab, string>> = { open: "Open", done: "Done", all: "All" };

/** Whether a task in `status` is listed on `tab`. */
export const onTab = (state: TaskState, tab: TaskTab): boolean =>
  tab === "all" ? true : tab === "done" ? finished(state) : !finished(state);

/** A stored tab, or the open one for anything else. */
export const tabOf = (raw: string | null | undefined): TaskTab =>
  (TABS as readonly string[]).includes(raw ?? "") ? (raw as TaskTab) : "open";

/** What the count line under the top bar says, off the tasks the tab and the scope keep. */
export interface Counted {
  /** Every task the tab lists, before the words in the filter field narrow them. */
  all: number;
  /** How many of them the words leave. */
  shown: number;
  /** Of those, how many are past their date and not done. */
  late: number;
}

/**
 * *13 open, 2 overdue*; *3 done*; *16 tasks, 2 overdue*. With words in the filter field, how many of
 * the tab's they leave: *3 of 13 open*.
 */
export function countLine(tab: TaskTab, c: Counted, filtered: boolean): string {
  const noun = tab === "open" ? "open" : tab === "done" ? "done" : c.all === 1 ? "task" : "tasks";
  const head = filtered ? `${c.shown} of ${c.all} ${noun}` : `${c.all} ${noun}`;
  return c.late && tab !== "done" ? `${head}, ${c.late} overdue` : head;
}

/** Work that came back and waits for the person (T6.2): in review, and not past its date. */
export const waitingOn = (task: Task, now: string = today()): boolean => task.state === "in-review" && !overdue(task, now);

/** What makes a task need the person (#723): a date that has passed, or work that came back. */
export const needsYou = (task: Task, now: string = today()): boolean => overdue(task, now) || waitingOn(task, now);

/** The Done tab's order: what was finished most recently first, then by title. */
export function compareRecent(a: { task: Task; title: string }, b: { task: Task; title: string }): number {
  return (b.task.changed ?? 0) - (a.task.changed ?? 0) || collation({ numeric: true }).compare(a.title, b.title);
}

/**
 * How far a due date is, in words, for a task's page: *Due today*, *1 day left*, *7 days left*,
 * *2 days late*. Nothing for a done task — its date says when and nothing more, as on the row.
 */
export function dueDistance(due: string, state: TaskState, now: string = today()): string {
  if (finished(state)) return "";
  const day = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  const diff = Math.round((day(due) - day(now)) / 86_400_000);
  if (diff === 0) return "Due today";
  const n = Math.abs(diff);
  return `${n} ${n === 1 ? "day" : "days"} ${diff > 0 ? "left" : "late"}`;
}

/** When a task last changed, in words, for its page: *just now*, *5 minutes ago*, *3 days ago*. */
export function changedWords(changed: number, now: number = Date.now()): string {
  const s = Math.max(0, (now - changed) / 1000);
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (s < 60) return "just now";
  if (s < 3600) return say(Math.floor(s / 60), "minute");
  if (s < 86_400) return say(Math.floor(s / 3600), "hour");
  if (s < 30 * 86_400) return say(Math.floor(s / 86_400), "day");
  if (s < 365 * 86_400) return say(Math.floor(s / (30 * 86_400)), "month");
  return say(Math.floor(s / (365 * 86_400)), "year");
}

/*
 * The order the Tasks page last drew its rows in — the tab, the filter, the grouping and the order
 * as they were — so a task's page can step to the one before and after it ("2 of 13"). Kept in this
 * module rather than in storage: it is what this tab was just looking at, and a reload that lost it
 * falls back to the page's default order.
 */
let lastOrder: readonly string[] | null = null;

export function rememberOrder(names: readonly string[]): void {
  lastOrder = names;
}

/** The order to step through: the Tasks page's last one when it holds `name`, else `fallback`. */
export function stepOrder(name: string, fallback: () => readonly string[]): readonly string[] {
  return lastOrder?.includes(name) ? lastOrder : fallback();
}

/** A task the sub-task and blocker picker can offer (#718): its note's name, the task, and what it is called. */
export interface TaskChoice {
  name: string;
  task: Task;
  title: string;
}

/**
 * Which tasks `typed` finds: by number when it is one (`31`, `#31` — every number that starts with
 * those digits, the exact one first), and otherwise every task whose title holds each word. In the
 * Tasks page's order, so what is being worked on comes first.
 */
export function pickable(choices: readonly TaskChoice[], typed: string): TaskChoice[] {
  const q = typed.trim();
  const digits = /^#?\d+$/.test(q) ? String(numberOf(q) ?? q.replace(/^#/, "")) : null;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = choices.filter(
    (c) =>
      c.task.number !== undefined &&
      (digits !== null
        ? String(c.task.number).startsWith(digits)
        : words.every((w) => `${c.title} ${numberText(c.task.number!)}`.toLowerCase().includes(w))),
  );
  return found.sort(
    (a, b) =>
      (digits !== null ? Number(String(b.task.number) === digits) - Number(String(a.task.number) === digits) : 0) ||
      compareTasks(a, b) ||
      collation({ numeric: true }).compare(a.name, b.name),
  );
}
