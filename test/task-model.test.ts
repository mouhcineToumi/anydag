import { describe, expect, it } from "vitest";

import { indexedTask, taskFactsOf } from "@/note/task";
import { blankDraft, newTaskName, newTaskText } from "@/ui/NewTask";
import { dueText } from "@/ui/TaskGlyph";
import { changedWords, compareRecent, countLine, dueDistance, onTab, rememberOrder, stepOrder, tabOf } from "@/ui/taskModel";

/**
 * The Tasks page's rules with no drawing in them (#311): what the listing counts off a task's body,
 * which tab a task is on, how a date and a last change are said, and what the count line says.
 */

describe("what the listing counts off a task's text", () => {
  it("counts check items ticked of all, and says there is a body", () => {
    const text =
      "---\nkind: task\nstate: todo\n---\n## Steps\n\n- [x] one\n- [ ] two\n* [X] three\n1. [ ] four\n2) [x] five\n- not a box\n";
    expect(taskFactsOf(text)).toEqual({ body: true, items: { done: 3, total: 5 } });
  });

  it("says nothing of a quick task: no body, no items", () => {
    expect(taskFactsOf("---\nkind: task\nstate: todo\ndue: 2026-11-12\n---\n")).toEqual({});
    expect(taskFactsOf("---\nkind: task\nstate: todo\n---\n\n  \n")).toEqual({});
  });

  it("has a body with no check items, and gives no items then", () => {
    expect(taskFactsOf("---\nkind: task\nstate: todo\n---\nWhy we are doing this.\n")).toEqual({ body: true });
  });

  it("does not count a check item inside a code fence, which is an example", () => {
    const text =
      "---\nkind: task\nstate: todo\n---\n- [ ] real\n```md\n- [x] example\n- [ ] example\n```\n~~~\n- [ ] also\n~~~\n- [x] real too\n";
    expect(taskFactsOf(text).items).toEqual({ done: 1, total: 2 });
  });

  it("needs the space after the box, as GFM does", () => {
    expect(taskFactsOf("---\nkind: task\nstate: todo\n---\n- [x]no\n- [ ]\n").items).toEqual({ done: 0, total: 1 });
  });

  it("is a task's frontmatter and its facts together, and nothing for a plain note", () => {
    expect(indexedTask("---\nkind: task\nstate: done\ndue: 2026-11-12\n---\n- [x] a\n", 1_700_000_000_123.4)).toEqual({
      state: "done",
      due: "2026-11-12",
      body: true,
      items: { done: 1, total: 1 },
      changed: 1_700_000_000_123,
    });
    expect(indexedTask("---\ntitle: Plain\n---\n- [ ] a\n", 1)).toBeUndefined();
  });
});

describe("the tabs", () => {
  it("lists what is not done on Open, what is on Done, and everything on All", () => {
    expect(onTab("todo", "open")).toBe(true);
    expect(onTab("in-progress", "open")).toBe(true);
    expect(onTab("done", "open")).toBe(false);
    expect(onTab("done", "done")).toBe(true);
    expect(onTab("todo", "done")).toBe(false);
    expect(onTab("done", "all")).toBe(true);
  });

  it("reads a stored tab, and anything else as Open", () => {
    expect(tabOf("done")).toBe("done");
    expect(tabOf("all")).toBe("all");
    expect(tabOf(null)).toBe("open");
    expect(tabOf("board")).toBe("open");
  });

  it("orders the Done tab by what changed last, then by title", () => {
    const rows = [
      { title: "B", task: { state: "done" as const, changed: 10 } },
      { title: "A", task: { state: "done" as const, changed: 30 } },
      { title: "C", task: { state: "done" as const, changed: 10 } },
      { title: "D", task: { state: "done" as const } },
    ];
    expect(rows.sort(compareRecent).map((r) => r.title)).toEqual(["A", "B", "C", "D"]);
  });
});

describe("the count line", () => {
  it("says how many are open and how many of them are late", () => {
    expect(countLine("open", { all: 13, shown: 13, late: 2 }, false)).toBe("13 open, 2 overdue");
    expect(countLine("open", { all: 13, shown: 13, late: 0 }, false)).toBe("13 open");
  });

  it("says how many the words leave of the tab's", () => {
    expect(countLine("open", { all: 13, shown: 3, late: 0 }, true)).toBe("3 of 13 open");
    expect(countLine("open", { all: 13, shown: 0, late: 0 }, true)).toBe("0 of 13 open");
  });

  it("never calls a done task overdue, and counts All as tasks", () => {
    expect(countLine("done", { all: 3, shown: 3, late: 1 }, false)).toBe("3 done");
    expect(countLine("all", { all: 16, shown: 16, late: 2 }, false)).toBe("16 tasks, 2 overdue");
    expect(countLine("all", { all: 1, shown: 1, late: 0 }, false)).toBe("1 task");
  });
});

describe("a due date in words", () => {
  it("names the days either side of today", () => {
    expect(dueText("2026-11-15", "2026-11-15")).toBe("Today");
    expect(dueText("2026-11-16", "2026-11-15")).toBe("Tomorrow");
    expect(dueText("2026-11-14", "2026-11-15")).toBe("Yesterday");
  });

  it("gives the weekday within a week, the day further off, and the year when it is another", () => {
    const week = dueText("2026-11-12", "2026-11-15");
    expect(week).toMatch(/Thu/);
    expect(week).toMatch(/12/);
    expect(dueText("2026-11-25", "2026-11-15")).not.toMatch(/Wed/);
    expect(dueText("2027-01-03", "2026-11-15")).toMatch(/2027/);
  });
});

describe("a task being made", () => {
  it("is one text with every line it was given, and the description under them", () => {
    const d = { ...blankDraft(), title: "  Ship it  ", priority: "high" as const, due: "2026-11-20" };
    expect(newTaskText(d, "Why.\n\n- [ ] a\n\n")).toBe(
      '---\ntitle: "Ship it"\nkind: task\nstate: inbox\npriority: high\ndue: 2026-11-20\n---\nWhy.\n\n- [ ] a\n',
    );
    expect(newTaskText({ ...blankDraft(null, "in-progress"), title: "Quick" })).toBe(
      '---\ntitle: "Quick"\nkind: task\nstate: in-progress\n---\n',
    );
    /* Made in This week: Todo, and the week it is planned for. */
    expect(newTaskText({ ...blankDraft(null, undefined, "2026-W49"), title: "Quick" })).toBe(
      '---\ntitle: "Quick"\nkind: task\nstate: todo\nweek: 2026-W49\n---\n',
    );
    /* Its project is the line that names it, and made there it is in its Backlog (T4.0). */
    expect(newTaskText({ ...blankDraft("launch/launch"), title: "Quick" }, "", "Launch: Q3")).toBe(
      '---\ntitle: "Quick"\nkind: task\nstate: backlog\nproject: "Launch: Q3"\n---\n',
    );
  });

  it("goes in the vault's tasks folder, its project's wherever that is, named after its title", () => {
    expect(newTaskName({ ...blankDraft(), title: "Book the room" })).toBe("Tasks/book-the-room");
    expect(newTaskName({ ...blankDraft(), folder: "Work/Todo", title: "Book the room" })).toBe("Work/Todo/book-the-room");
    expect(newTaskName({ ...blankDraft(), folder: "", title: "Book the room" })).toBe("book-the-room");
    /* A project is a line, not a folder (#719): the task goes where every task goes. */
    expect(newTaskName({ ...blankDraft("launch/launch"), title: "Book the room" })).toBe("Tasks/book-the-room");
    expect(newTaskName({ ...blankDraft(), title: "!!!" })).toBe("Tasks/untitled");
  });
});

describe("a task's page in words", () => {
  it("says how far the due date is, and nothing for a done task", () => {
    expect(dueDistance("2026-11-15", "todo", "2026-11-15")).toBe("Due today");
    expect(dueDistance("2026-11-16", "todo", "2026-11-15")).toBe("1 day left");
    expect(dueDistance("2026-11-22", "in-progress", "2026-11-15")).toBe("7 days left");
    expect(dueDistance("2026-11-13", "todo", "2026-11-15")).toBe("2 days late");
    expect(dueDistance("2026-11-13", "done", "2026-11-15")).toBe("");
  });

  it("says when it changed as a sentence does", () => {
    const now = Date.UTC(2026, 10, 15, 12);
    expect(changedWords(now - 5_000, now)).toBe("just now");
    expect(changedWords(now - 60_000, now)).toBe("1 minute ago");
    expect(changedWords(now - 5 * 3_600_000, now)).toBe("5 hours ago");
    expect(changedWords(now - 3 * 86_400_000, now)).toBe("3 days ago");
    expect(changedWords(now - 400 * 86_400_000, now)).toBe("1 year ago");
  });

  it("steps through the order the Tasks page drew, or the fallback when it does not hold the task", () => {
    rememberOrder(["a", "b", "c"]);
    expect(stepOrder("b", () => ["x"])).toEqual(["a", "b", "c"]);
    expect(stepOrder("z", () => ["z", "y"])).toEqual(["z", "y"]);
  });
});
