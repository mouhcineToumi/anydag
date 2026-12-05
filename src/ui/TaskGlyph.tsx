import { locale } from "@/locale";
import {
  finished,
  numberText,
  overdue,
  PRIORITIES,
  PRIORITY_LABEL,
  STATE_LABEL,
  today,
  toggledState,
  type Priority,
  type Task,
  type TaskState,
} from "@/note/task";

/**
 * How a task's state and due date are drawn, wherever one is: a row in the sidebar, the
 * Tasks page, the bar on a task's own page, and a card on a board.
 *
 * **The seven states are seven marks, told apart by shape alone** (#723, decision T5.0 of the design
 * refresh), so they read the same in greyscale and in a theme whose hues are greys: a **dotted** ring
 * for Inbox, a **dashed** one for Backlog, an **open** one for Todo, a ring **half** filled for In
 * progress, **three quarters** for In review, **full** for Done, and **struck** through for
 * Cancelled. The fill grows with the work, so the marks also read in order. One component draws
 * them everywhere, and `test/task-marks.test.ts` holds each one to its shape.
 *
 * No colour here, and no length: the mark is `currentColor`, and `.dag-task-glyph[data-status]` in
 * `chrome/12-tasks.css` gives each state the theme's own — slate while waiting, the warning text under
 * way, the success text done — which sorts them and never tells them apart. It imports nothing but
 * `src/note/task.ts`, because a card on a board is drawn by `src/refs/` in the read-only view too,
 * and that page must not reach the editor.
 */

/** The ring every mark is drawn on, in a 16-unit box: its radius and its stroke. */
const RING = 6.25;
const STROKE = 1.75;
/** The fill inside the ring, which grows with the work: a quarter, a half, three quarters, all. */
const CORE = 3.5;

/** The slice of the core a state fills, as a fraction of the turn, clockwise from twelve o'clock. */
const CORE_FILLED: Partial<Record<TaskState, number>> = { "in-progress": 0.5, "in-review": 0.75, done: 1 };

/** The core filled `part` of the turn: a pie from twelve o'clock, or the whole disc. */
function core(part: number) {
  if (part >= 1) return <circle cx={8} cy={8} r={CORE} data-dag-task-glyph-core="" />;
  const turn = part * 2 * Math.PI;
  const x = 8 + CORE * Math.sin(turn);
  const y = 8 - CORE * Math.cos(turn);
  return (
    <path
      d={`M8 8V${8 - CORE}A${CORE} ${CORE} 0 ${part > 0.5 ? 1 : 0} 1 ${x.toFixed(3)} ${y.toFixed(3)}Z`}
      data-dag-task-glyph-core=""
    />
  );
}

/**
 * The ring's line: dots for Inbox (a dash of nothing with round caps is a dot), dashes for Backlog,
 * whole for the rest. The circumference is cut into a whole number of each, so they meet evenly.
 */
const CIRCUMFERENCE = 2 * Math.PI * RING;
const DOTTED = `0 ${(CIRCUMFERENCE / 12).toFixed(3)}`;
const DASHED = `${((CIRCUMFERENCE / 8) * 0.55).toFixed(3)} ${((CIRCUMFERENCE / 8) * 0.45).toFixed(3)}`;

export function TaskGlyph({ state, size = 14 }: { state: TaskState; size?: number }) {
  const part = CORE_FILLED[state];
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" className="dag-task-glyph" data-status={state} aria-hidden="true">
      <circle
        cx={8}
        cy={8}
        r={RING}
        fill="none"
        stroke="currentColor"
        strokeWidth={STROKE}
        strokeLinecap={state === "inbox" ? "round" : "butt"}
        strokeDasharray={state === "inbox" ? DOTTED : state === "backlog" ? DASHED : undefined}
        data-dag-task-glyph-ring={state === "inbox" ? "dotted" : state === "backlog" ? "dashed" : "solid"}
      />
      {part ? <g fill="currentColor">{core(part)}</g> : null}
      {state === "cancelled" ? (
        <path
          d="M3.6 12.4L12.4 3.6"
          fill="none"
          stroke="currentColor"
          strokeWidth={STROKE}
          strokeLinecap="round"
          data-dag-task-glyph-strike=""
        />
      ) : null}
    </svg>
  );
}

/**
 * The state as the task's checkbox (#311, T2.0): a click on a task that is not finished marks it
 * done, and on a finished one — done or cancelled — reopens it to Todo; or the glyph alone where
 * nothing may change it (`onState` absent). It is a `role="checkbox"`, checked when finished and
 * mixed while under way, so a screen reader hears what a sighted person sees. Every other state is
 * one step further away: a row's menu, the task's own page.
 *
 * The press is stopped, because every place this sits is inside something else a press means:
 * a row that opens the task, a card on a board that selects the item and would start a drag.
 */
export function StatusButton({
  state,
  onState,
  size = 14,
  label,
}: {
  state: TaskState;
  onState?(next: TaskState): void;
  size?: number;
  /** What the task is called, so the checkbox is named after it. */
  label?: string;
}) {
  if (!onState) {
    return (
      <span className="dag-task-status" data-dag-task-status={state} title={STATE_LABEL[state]}>
        <TaskGlyph state={state} size={size} />
      </span>
    );
  }
  const next = toggledState(state);
  const stop = (e: { stopPropagation(): void }) => e.stopPropagation();
  const what = next === "done" ? "Mark as done" : "Reopen";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={finished(state) ? true : state === "in-progress" || state === "in-review" ? "mixed" : false}
      className="dag-task-status"
      data-dag-task-status={state}
      aria-label={label ? `${label}: ${STATE_LABEL[state].toLowerCase()}` : STATE_LABEL[state]}
      title={`${STATE_LABEL[state]}: ${what.toLowerCase()}`}
      onPointerDown={stop}
      onDoubleClick={stop}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onState(next);
      }}
    >
      <TaskGlyph state={state} size={size} />
    </button>
  );
}

/** How many of the four bars each priority fills: urgent all of them, low one. */
const FILLED: Readonly<Record<Priority, number>> = { urgent: 4, high: 3, medium: 2, low: 1 };

/**
 * A task's priority (#311): four bars rising left to right, as many filled as it matters — four for
 * urgent, one for low — and none filled for a task with no priority, so the column keeps its place
 * and a row without one reads as *not set* rather than as a gap. The filled bars take the level's
 * colour from `chrome.css` (`[data-priority]`: the danger hue, the warning text, the accent, slate);
 * the others are the outline. Drawn on the row, the task's page, the New task row and a card.
 */
export function PriorityMark({ priority, size = 16 }: { priority?: Priority; size?: number }) {
  const on = priority ? FILLED[priority] : 0;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      className="dag-task-priority"
      data-priority={priority ?? "none"}
      aria-hidden="true"
    >
      {[0, 1, 2, 3].map((i) => (
        <rect
          key={i}
          x={1 + i * 3.75}
          y={11 - i * 3}
          width={2.5}
          height={4 + i * 3}
          rx={0.75}
          data-on={i < on ? "" : undefined}
        />
      ))}
    </svg>
  );
}

/** The levels a menu offers, most first, with the key that picks each (`P` then `1`–`4`, `0` for none). */
export const PRIORITY_KEYS: readonly { priority: Priority | null; key: string; label: string }[] = [
  ...PRIORITIES.map((priority, i) => ({ priority, key: String(i + 1), label: PRIORITY_LABEL[priority] })),
  { priority: null, key: "0", label: "No priority" },
];

/* Made once per locale: a list of a hundred dates would otherwise build a formatter for each. */
const formats = new Map<string, Intl.DateTimeFormat>();
function format(kind: "week" | "day" | "year"): Intl.DateTimeFormat {
  const key = `${locale() ?? ""}|${kind}`;
  let f = formats.get(key);
  if (!f) {
    const parts: Intl.DateTimeFormatOptions =
      kind === "week"
        ? { weekday: "short", month: "short", day: "numeric" }
        : kind === "day"
          ? { month: "short", day: "numeric" }
          : { month: "short", day: "numeric", year: "numeric" };
    formats.set(key, (f = new Intl.DateTimeFormat(locale(), { ...parts, timeZone: "UTC" })));
  }
  return f;
}

/**
 * A due date as a person reads it, in their locale: *Today*, *Tomorrow*, *Yesterday*; the weekday
 * and the day within a week either side (*Thu 12 Nov*), the day alone further off (*25 Nov*), and
 * the year when it is not this one. Read in UTC because the date is a calendar day, not an instant:
 * in any other zone `2026-10-03` at midnight is sometimes the second.
 */
export function dueText(due: string, now: string = today()): string {
  const day = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  const diff = Math.round((day(due) - day(now)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  const at = new Date(day(due));
  if (due.slice(0, 4) !== now.slice(0, 4)) return format("year").format(at);
  return format(Math.abs(diff) < 7 ? "week" : "day").format(at);
}

/**
 * The due date: bold in the danger text when it has passed and the task is not done, bold ink when
 * it is today and not done, and plain otherwise — a done task's date says when and nothing more.
 * Nothing when there is none.
 *
 * `said` makes a date that has passed **say so in words** (*Overdue, Tue 1 Dec*), so it is not told
 * by its hue alone (#664): a list row, where the date stands by itself at the row's end. A line that
 * already says *due* before the date (`TaskLine`) leaves it off.
 */
export function DueLabel({ task, said = false }: { task: Task; said?: boolean }) {
  if (!task.due) return null;
  const now = today();
  const late = overdue(task, now);
  const soon = !late && !finished(task.state) && task.due === now;
  return (
    <span
      className="dag-task-due"
      data-dag-task-due={task.due}
      data-overdue={late ? "" : undefined}
      data-today={soon ? "" : undefined}
      title={late ? `Overdue: due ${task.due}` : `Due ${task.due}`}
    >
      {late && said ? overdueText(task.due, now) : dueText(task.due, now)}
    </span>
  );
}

/** A date that has passed, in words: *Overdue, Tue 1 Dec*, *Overdue, yesterday*. */
export function overdueText(due: string, now: string = today()): string {
  const when = dueText(due, now);
  return `Overdue, ${when === "Yesterday" ? "yesterday" : when}`;
}

/**
 * Who a task is handed to (#716): its `who:`, said as "for codex"; nothing when it is the person's own.
 * `hook` names it for the line it is drawn in.
 */
function WhoMark({ who, hook }: { who: string | undefined; hook: string }) {
  if (!who) return null;
  return (
    <span className="dag-task-who dag-voice-fact" {...{ [hook]: who }} title={`Handed to ${who}`}>
      {`for ${who}`}
    </span>
  );
}

/**
 * A task's number, state, priority, date and who it is for, read-only, above its text wherever it is drawn with nothing to change
 * it with: `?view=1`, a share link, `?snapshot=1`, and the PDF. The bar on the task's own page is
 * the editable twin, in `NoteView`.
 */
export function TaskLine({ task }: { task: Task }) {
  return (
    <p className="dag-taskbar dag-taskbar--read" data-dag-taskline={task.state}>
      {task.number ? <span data-dag-taskline-number={task.number}>{numberText(task.number)}</span> : null}
      <TaskGlyph state={task.state} />
      <span>{STATE_LABEL[task.state]}</span>
      {task.priority ? (
        <>
          <span aria-hidden="true">·</span>
          <PriorityMark priority={task.priority} size={14} />
          <span data-dag-taskline-priority={task.priority}>{PRIORITY_LABEL[task.priority]}</span>
        </>
      ) : null}
      {task.due ? (
        <>
          <span aria-hidden="true">·</span>
          <span>due</span>
          <DueLabel task={task} />
        </>
      ) : null}
      <WhoMark who={task.who} hook="data-dag-taskline-who" />
    </p>
  );
}
