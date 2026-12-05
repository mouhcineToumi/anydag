import { finished, type Task } from "@/note/task";
import { weekTasks, type PlanNow } from "@/note/plan";
import { weekHolding } from "@/note/week";

/**
 * The places of the Tasks module, in the order the sidebar draws them (#724, decision T4.1): Inbox,
 * This week, All tasks and Projects, then whatever the person pinned under them.
 *
 * **A place is its own page and its own tab.** `page` is the `tasks=` value that opens it, and a
 * place whose page has not landed yet has none, so the sidebar does not draw a row that goes
 * nowhere — `places.ts`'s rule for a place with no page. This week and All tasks are here today
 * (#726 and #723); Inbox (#725) and Projects (#728) each add their row by setting `page`, and the
 * count beside Inbox and This week is already read from the listing. `TASK_HOME` is where the Tasks
 * row opens, and where the module opens: This week.
 *
 * **The counts are read off the task index the column already has**, so catching or making a task
 * updates the number without a reload. Inbox counts the tasks in that state; This week counts what
 * the week holds and is not finished — its `week:` tasks and, for this week, those carried into it
 * (`weekTasks`).
 */
export type TaskPlaceId = "inbox" | "week" | "all" | "projects";

/** The places the address can name today, which are the ones with a page. */
export type TasksPlace = "week" | "all";

/** The value of `tasks=` that names each place with a page. */
export const TASKS_QUERY: Readonly<Record<TasksPlace, string>> = { week: "week", all: "1" };

export interface TaskPlace {
  id: TaskPlaceId;
  label: string;
  /** The `tasks=` value of its own page, or `null` while the page does not exist yet. */
  page: TasksPlace | null;
  /** Whether the row says how many tasks it holds. */
  count?: boolean;
}

export const TASK_PLACES: readonly TaskPlace[] = [
  /* #725 Inbox: set `page: "inbox"` (and add it to `TasksPlace`); the row and its count are drawn
     from here. */
  { id: "inbox", label: "Inbox", page: null, count: true },
  { id: "week", label: "This week", page: "week", count: true },
  { id: "all", label: "All tasks", page: "all" },
  /* #728 Projects: set `page: "projects"` (and add it to `TasksPlace`). */
  { id: "projects", label: "Projects", page: null },
];

/** Where the Tasks row opens, and where the module opens: This week (#726). */
export const TASK_HOME: TaskPlaceId = "week";

/** The places with a page, which are the rows the sidebar draws. */
export const TASK_PLACES_SHOWN: readonly TaskPlace[] = TASK_PLACES.filter((p) => p.page !== null);

/**
 * The place an address draws, or `null` when it names no Tasks page. `tasks=1` is All tasks and
 * `tasks=week` is This week; anything else names no place of the module.
 */
export function tasksPlaceOf(query: string | URLSearchParams): TasksPlace | null {
  const q = typeof query === "string" ? new URLSearchParams(query) : query;
  const asked = q.get("tasks");
  return asked === TASKS_QUERY.week ? "week" : asked === TASKS_QUERY.all ? "all" : null;
}

/** The `tasks=` value that opens a place with a page; This week if the place has none yet. */
export function taskPageOf(place: TaskPlaceId = TASK_HOME): string {
  const found = TASK_PLACES.find((p) => p.id === place && p.page !== null);
  return found ? TASKS_QUERY[found.page!] : TASKS_QUERY.week;
}

/** What a place is called, for its row and its tab; All tasks for anything else. */
export function taskPlaceLabel(place: TaskPlaceId | null): string {
  return TASK_PLACES.find((p) => p.id === place)?.label ?? "All tasks";
}

/**
 * How many tasks a place holds, from the listing and now: Inbox's state, or the week's open work.
 * `null` for a place that says no number. The answer is a number even at zero; the row draws no
 * badge then, so a place is not crowded by a nought.
 */
export function taskPlaceCount(place: TaskPlaceId, tasks: Readonly<Record<string, Task>>, now: PlanNow): number | null {
  switch (place) {
    case "inbox":
      return Object.values(tasks).filter((task) => task.state === "inbox").length;
    case "week": {
      const week = weekHolding(now.today, now.weekStart);
      return weekTasks(tasks, week, now).filter(({ task }) => !finished(task.state)).length;
    }
    case "all":
    case "projects":
      return null;
  }
}
