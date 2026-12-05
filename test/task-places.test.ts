import { describe, expect, it } from "vitest";

import type { Task } from "@/note/task";
import type { PlanNow } from "@/note/plan";
import {
  TASK_HOME,
  TASK_PLACES,
  TASK_PLACES_SHOWN,
  TASKS_QUERY,
  taskPageOf,
  taskPlaceCount,
  taskPlaceLabel,
  tasksPlaceOf,
} from "@/ui/taskPlaces";

/**
 * The places inside Tasks (#724, decision T4.1): the order, the address each is opened by, and the
 * count beside Inbox and This week — with no drawing in it. Today is Friday 4 December 2026.
 */

const NOW: PlanNow = { today: "2026-12-04", weekStart: 1 };
const task = (state: Task["state"], more: Partial<Task> = {}): Task => ({ state, ...more });
const tasks = (...list: Task[]): Record<string, Task> => Object.fromEntries(list.map((t, i) => [`t${i}`, t]));

describe("the places", () => {
  it("runs Inbox, This week, All tasks and Projects in the order the sidebar draws them", () => {
    expect(TASK_PLACES.map((p) => p.id)).toEqual(["inbox", "week", "all", "projects"]);
    expect(TASK_PLACES.map((p) => p.label)).toEqual(["Inbox", "This week", "All tasks", "Projects"]);
  });

  it("draws the places whose page exists — This week and All tasks today — and opens the module on This week", () => {
    expect(TASK_PLACES_SHOWN.map((p) => p.id)).toEqual(["week", "all"]);
    expect(TASK_HOME).toBe("week");
    expect(TASKS_QUERY).toEqual({ week: "week", all: "1" });
    expect(taskPageOf("week")).toBe("week");
    expect(taskPageOf("all")).toBe("1");
  });
});

describe("an address", () => {
  it("names the place it draws, and nothing when it names no Tasks page", () => {
    expect(tasksPlaceOf("tasks=week")).toBe("week");
    expect(tasksPlaceOf("tasks=1")).toBe("all");
    expect(tasksPlaceOf("tasks=1&project=launch")).toBe("all");
    expect(tasksPlaceOf("tasks=inbox")).toBeNull();
    expect(tasksPlaceOf("note=ideas")).toBeNull();
    expect(tasksPlaceOf("")).toBeNull();
  });

  it("is called by its name, and All tasks for anything unknown", () => {
    expect(taskPlaceLabel("week")).toBe("This week");
    expect(taskPlaceLabel("all")).toBe("All tasks");
    expect(taskPlaceLabel("inbox")).toBe("Inbox");
    expect(taskPlaceLabel(null)).toBe("All tasks");
  });
});

describe("the counts", () => {
  it("counts Inbox's tasks whatever their date or priority", () => {
    expect(
      taskPlaceCount(
        "inbox",
        tasks(task("inbox"), task("inbox", { due: "2026-12-01", priority: "urgent" }), task("todo"), task("done")),
        NOW,
      ),
    ).toBe(2);
    expect(taskPlaceCount("inbox", {}, NOW)).toBe(0);
  });

  it("counts what this week holds and is not finished, the carried ones included", () => {
    expect(
      taskPlaceCount(
        "week",
        tasks(
          task("todo", { week: "2026-W49" }),
          task("in-progress", { week: "2026-W49", day: "2026-12-04" }),
          task("done", { week: "2026-W49" }),
          task("cancelled", { week: "2026-W49" }),
          /* Carried into this week: planned for one that ended, and not finished. */
          task("todo", { week: "2026-W48" }),
          /* Some other week, and none. */
          task("todo", { week: "2026-W50" }),
          task("todo"),
        ),
        NOW,
      ),
    ).toBe(3);
  });

  it("says no number for a place that has none", () => {
    expect(taskPlaceCount("all", tasks(task("todo")), NOW)).toBeNull();
    expect(taskPlaceCount("projects", tasks(task("todo")), NOW)).toBeNull();
  });
});
