/**
 * *This week* (#726, T3.x and T5.0): the four bands, the day a task was finished read off its log,
 * what a carried task finished this week counts as, what waits in Todo, and where the module opens.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { newTaskText } from "../src/ui/NewTask";
import { identity, tabLabel } from "../src/ui/tabs/model";
import { tasksPlaceOf } from "../src/ui/taskPlaces";
import { changedTask } from "../src/ui/taskList";
import { finishedWords, todoWaiting, weekBands, weekDone, type Bandable } from "../src/ui/weekModel";
import { carriedWords, planOf, todayIn, weekTasks, type PlanNow } from "../src/note/plan";
import { doneDayOf, indexedTask, type Task } from "../src/note/task";

afterEach(() => {
  vi.useRealTimers();
});

/** Monday 30 November 2026, weeks starting on Monday: 2026-W49, the day after W48 ended. */
const MONDAY: PlanNow = { today: "2026-11-30", weekStart: 1 };
const TUESDAY: PlanNow = { today: "2026-12-01", weekStart: 1 };

const t = (fields: Partial<Task> = {}): Task => ({ state: "todo", ...fields });
const row = (name: string, fields: Partial<Task> = {}): Bandable => ({ name, place: t(fields) });
const byName = (a: Bandable, b: Bandable) => a.name.localeCompare(b.name);
const names = (rows: readonly Bandable[]) => rows.map((r) => r.name);
const bands = (rows: readonly Bandable[], now: PlanNow = MONDAY) => {
  const got = weekBands(rows, now, null, byName);
  return { carried: names(got.carried), today: names(got.today), left: names(got.left), done: names(got.done) };
};

describe("a Monday with two unfinished tasks from last week", () => {
  const rows = [
    row("a-printer", { week: "2026-W48" }),
    row("b-invoice", { week: "2026-W48", state: "in-progress", day: "2026-11-27" }),
    row("c-new", { week: "2026-W49" }),
  ];

  it("reads Monday in the vault's zone, while the machine's clock still says Sunday", () => {
    vi.useFakeTimers({ now: new Date("2026-11-29T23:30:00Z") });
    expect(todayIn("Europe/Paris")).toBe("2026-11-30");
    expect(todayIn("America/New_York")).toBe("2026-11-29");
  });

  it("puts both under Carried over, each saying how long", () => {
    expect(bands(rows)).toEqual({ carried: ["a-printer", "b-invoice"], today: [], left: ["c-new"], done: [] });
    for (const r of rows.slice(0, 2)) expect(carriedWords(planOf(r.place, MONDAY).carried!)).toBe("Carried from last week");
  });

  it("reads the longest carried first", () => {
    expect(bands([...rows, row("z-old", { week: "2026-W46" })]).carried).toEqual(["z-old", "a-printer", "b-invoice"]);
  });

  it("has no Carried over once each is answered", () => {
    const answered = [row("a-printer", { week: "2026-W49" }), row("b-invoice", { state: "backlog", week: "2026-W48" })];
    expect(bands(answered)).toEqual({ carried: [], today: [], left: ["a-printer"], done: [] });
  });
});

describe("the bands", () => {
  it("has a row picked for today under Today, and under Left this week the next day", () => {
    const rows = [row("p", { week: "2026-W49", day: "2026-11-30" })];
    expect(bands(rows, MONDAY).today).toEqual(["p"]);
    expect(bands(rows, TUESDAY)).toEqual({ carried: [], today: [], left: ["p"], done: [] });
  });

  it("reads the overdue first under Left this week", () => {
    const rows = [row("a", { week: "2026-W49" }), row("b", { week: "2026-W49", due: "2026-11-29" })];
    expect(bands(rows).left).toEqual(["b", "a"]);
  });

  it("moves a finished task to Done this week, the latest first, and counts it", () => {
    const rows = [
      row("a", { week: "2026-W49", state: "done", doneOn: "2026-11-30" }),
      row("b", { week: "2026-W49", state: "done", doneOn: "2026-12-01" }),
      row("c", { week: "2026-W49" }),
      row("d", { week: "2026-W49", state: "cancelled" }),
    ];
    expect(bands(rows, TUESDAY)).toEqual({ carried: [], today: [], left: ["c"], done: ["b", "a"] });
    const tasks = Object.fromEntries(rows.map((r) => [r.name, r.place]));
    expect(weekDone(tasks, TUESDAY, null)).toEqual({ done: 2, planned: 3 });
  });

  it("keeps a carried task finished this week in this week, and drops one finished before it", () => {
    const tasks = {
      now: t({ week: "2026-W48", state: "done", doneOn: "2026-11-30" }),
      before: t({ week: "2026-W48", state: "done", doneOn: "2026-11-27" }),
      unsaid: t({ week: "2026-W48", state: "done" }),
      cancelled: t({ week: "2026-W48", state: "cancelled" }),
    };
    expect(weekTasks(tasks, "2026-W49", TUESDAY).map((w) => w.name)).toEqual(["now"]);
    expect(weekDone(tasks, TUESDAY, null)).toEqual({ done: 1, planned: 1 });
  });

  it("offers from Todo what is in Todo and planned for no week, the overdue first", () => {
    const rows = [
      row("a"),
      row("b", { due: "2026-11-01" }),
      row("planned", { week: "2026-W49" }),
      row("picked", { day: "2026-11-30" }),
      row("backlog", { state: "backlog" }),
      row("Templates/x"),
    ];
    expect(names(todoWaiting(rows, MONDAY, "Templates", byName))).toEqual(["b", "a"]);
  });

  it("says a finished day as its weekday within the week, and as a date before it", () => {
    expect(finishedWords("2026-12-03", { today: "2026-12-05", weekStart: 1 }).long).toMatch(/^Finished .*3/);
    expect(finishedWords("2026-12-03", { today: "2026-12-05", weekStart: 1 }).short).not.toMatch(/\d/);
    expect(finishedWords("2026-11-20", { today: "2026-12-05", weekStart: 1 }).short).toMatch(/20/);
  });
});

describe("the day a task was finished", () => {
  const text = (state: string, ...log: string[]) => `---\nkind: task\nstate: ${state}\n---\n\n## Log\n${log.join("\n")}\n`;

  it("is the day of the log's last change of state, when that was to Done", () => {
    const done = text(
      "done",
      "- 2026-11-27 09:00  Todo to Done",
      "- 2026-12-01 10:00  Done to Todo",
      "- 2026-12-03 18:20  In review to Done",
    );
    expect(doneDayOf(done)).toBe("2026-12-03");
    expect(indexedTask(done)?.doneOn).toBe("2026-12-03");
  });

  it("is not said when the log's last change is another, when there is none, or for a task not done", () => {
    expect(doneDayOf(text("done", "- 2026-11-27 09:00  Done to Todo"))).toBeUndefined();
    expect(indexedTask("---\nkind: task\nstate: done\n---\n")?.doneOn).toBeUndefined();
    expect(indexedTask(text("todo", "- 2026-11-27 09:00  Todo to Done"))?.doneOn).toBeUndefined();
  });

  it("is not read from a line of a person's own", () => {
    expect(doneDayOf(text("done", "- 2026-11-27 09:00  Todo to Done", "- 2026-12-01 09:00  Moved it to Done by hand"))).toBe(
      "2026-11-27",
    );
  });
});

describe("a change, before the list says it", () => {
  it("takes a week and its day off, and says the day a task is finished", () => {
    const was = t({ week: "2026-W48", day: "2026-11-27", number: 4 });
    expect(changedTask(was, { state: "backlog", week: null, day: null }, "2026-11-30")).toEqual({ state: "backlog", number: 4 });
    expect(changedTask(was, { state: "done" }, "2026-11-30")).toMatchObject({ doneOn: "2026-11-30", week: "2026-W48" });
    expect(changedTask(t({ state: "done", doneOn: "2026-11-30" }), { state: "todo" }, "2026-12-01")).toEqual({ state: "todo" });
  });
});

describe("a task made on This week", () => {
  it("is written in Todo and in this week", () => {
    const text = newTaskText({ title: "Call", state: "todo", priority: null, project: null, due: null, week: "2026-W49" });
    expect(text).toContain("state: todo\n");
    expect(text).toContain("week: 2026-W49\n");
  });
});

describe("the module's places", () => {
  it("are two addresses, two tabs and two names", () => {
    expect(tasksPlaceOf(new URLSearchParams("tasks=week"))).toBe("week");
    expect(tasksPlaceOf(new URLSearchParams("tasks=1&project=p"))).toBe("all");
    expect(tasksPlaceOf(new URLSearchParams("tasks=2"))).toBeNull();
    expect(tabLabel("tasks=week", {})).toBe("This week");
    expect(tabLabel("tasks=1", {})).toBe("All tasks");
    expect(identity("tasks=week")).not.toBe(identity("tasks=1"));
    expect(identity("tasks=1&project=p")).toBe(identity("tasks=1"));
  });
});
