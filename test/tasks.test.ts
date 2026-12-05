import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { splitNote } from "@/note/format";
import { indexTexts } from "@/refs/extract";
import {
  compareTasks,
  landingOf,
  PRIORITIES,
  priorityOf,
  dueOf,
  toggledState,
  overdue,
  numberOf,
  STATES,
  stateOf,
  taskChangeFor,
  taskOf,
  titleStem,
  today,
  withTask,
  type TaskChange,
} from "@/note/task";

/**
 * What makes a note a task.
 *
 * The server's list route, the note page, a card on a board and the index all read it through
 * `src/note/task.ts`, held here to `test/fixtures/tasks.json` — so a note cannot be a task in the
 * sidebar and a plain note on the Tasks page.
 */
const FIXTURE = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "tasks.json"), "utf8")) as {
  read: { why: string; text: string; task: { state: string; due?: string } | null }[];
  write: { why: string; text: string; set: TaskChange; out: string }[];
  stems: { why: string; title: string; stem: string }[];
};

describe("reading a task", () => {
  it.each(FIXTURE.read.map((c) => [c.why, c] as const))("%s", (_, c) => {
    expect(taskOf(c.text) ?? null).toEqual(c.task);
  });
});

describe("where a task lands", () => {
  it("is Inbox from anywhere, Todo and the week in This week, and a project's Backlog in it (T4.0)", () => {
    expect(landingOf({})).toEqual({ state: "inbox" });
    expect(landingOf({ week: "2026-W49" })).toEqual({ state: "todo", week: "2026-W49" });
    expect(landingOf({ project: "Launch" })).toEqual({ state: "backlog" });
    /* This week is the place, even when the form also names a project: the page it is made on wins. */
    expect(landingOf({ project: "Launch", week: "2026-W49" })).toEqual({ state: "todo", week: "2026-W49" });
  });
});

describe("writing a task", () => {
  it.each(FIXTURE.write.map((c) => [c.why, c] as const))("%s", (_, c) => {
    expect(withTask(c.text, c.set)).toBe(c.out);
  });

  it("writes what it reads back, for every state and with and without a due date", () => {
    for (const state of STATES) {
      for (const due of [undefined, "2026-10-03"]) {
        const text = withTask("---\ntitle: T\n---\nbody\n", { kind: "task", state, due: due ?? null });
        expect(taskOf(text)).toEqual(due ? { state, due } : { state });
        /* The note editor carries the frontmatter byte for byte and the body is the page's. */
        expect(splitNote(text).body).toBe("body\n");
        expect(splitNote(text).title).toBe("T");
      }
    }
  });

  it("works on a frontmatter alone, which is what the note page holds", () => {
    const front = splitNote("---\ntitle: T\n---\nbody").front;
    expect(withTask(front, { kind: "task" })).toBe("---\ntitle: T\nkind: task\n---\n");
    expect(withTask("", { kind: "task", state: "done" })).toBe("---\nkind: task\nstate: done\n---\n");
    expect(withTask("---\nkind: task\n---\n", { kind: null })).toBe("");
  });

  it("makes a note a task in Inbox, and a task made a note and back keeps its state (T3.4)", () => {
    expect(taskChangeFor("---\ntitle: T\n---\n", { kind: "task" })).toEqual({ kind: "task", state: "inbox" });
    expect(taskChangeFor("---\nstate: in-review\n---\n", { kind: "task" })).toEqual({ kind: "task" });
    expect(taskChangeFor("---\nstate: nonsense\n---\n", { kind: "task" })).toEqual({ kind: "task", state: "inbox" });
    /* A state asked for is the one written; a change that is not making a task is left alone. */
    expect(taskChangeFor("", { kind: "task", state: "todo" })).toEqual({ kind: "task", state: "todo" });
    expect(taskChangeFor("", { due: "2026-10-03" })).toEqual({ due: "2026-10-03" });
    const task = "---\ntitle: T\nkind: task\nnumber: 9\nstate: in-progress\nwho: codex\n---\nbody\n";
    const note = withTask(task, { kind: null });
    expect(taskOf(note)).toBeUndefined();
    const again = withTask(note, taskChangeFor(note, { kind: "task" }));
    expect(taskOf(again)).toEqual({ state: "in-progress", number: 9, who: "codex" });
  });
});

describe("the parts", () => {
  it("a click on the mark is done, and a done one is to do again", () => {
    for (const state of STATES) expect(toggledState(state)).toBe(state === "done" || state === "cancelled" ? "todo" : "done");
  });

  it("writes every priority it reads back, and none takes the line out", () => {
    for (const priority of PRIORITIES) {
      const text = withTask("---\nkind: task\nstate: todo\n---\n", { priority });
      expect(taskOf(text)).toEqual({ state: "todo", priority });
      expect(withTask(text, { priority: null })).toBe("---\nkind: task\nstate: todo\n---\n");
    }
    expect(priorityOf(" URGENT ")).toBe("urgent");
    expect(priorityOf("p1")).toBeUndefined();
    expect(priorityOf(1)).toBeUndefined();
  });

  it("reads only strings", () => {
    expect(stateOf(undefined)).toBeUndefined();
    expect(stateOf(["todo"])).toBeUndefined();
    expect(numberOf([31])).toBeUndefined();
    expect(numberOf(2 ** 60)).toBeUndefined();
    expect(dueOf(new Date())).toBeUndefined();
  });
});

describe("the index", () => {
  it("says which notes are tasks, and never a board, whatever its frontmatter says", () => {
    const got = indexTexts({
      "work/ship.note.md": "---\ntitle: Ship\nkind: task\nnumber: 3\nstate: in-progress\ndue: 2026-10-03\n---\nbody\n",
      "idea.note.md": "---\ntitle: Idea\n---\n",
      "old.note.md": "---\ntitle: Old\nstatus: todo\n---\n",
      plan: "---\ntitle: Plan\nkind: task\nstate: todo\n---\n\n```md {#a}\nx\n```\n",
    });
    expect(got["work/ship.note.md"]!.task).toEqual({ state: "in-progress", number: 3, due: "2026-10-03" });
    expect("task" in got["idea.note.md"]!).toBe(false);
    /* A note written before #716, with only a `status:`, is a note. */
    expect("task" in got["old.note.md"]!).toBe(false);
    expect("task" in got.plan!).toBe(false);
  });
});

describe("the order and the date", () => {
  it("puts what is being worked on first, then by due date with no date last, then by title", () => {
    const rows = [
      { title: "b", task: { state: "todo" as const } },
      { title: "a", task: { state: "done" as const, due: "2026-01-01" } },
      { title: "c", task: { state: "todo" as const, due: "2026-10-03" } },
      { title: "d", task: { state: "in-progress" as const } },
      { title: "a", task: { state: "todo" as const } },
      { title: "e", task: { state: "cancelled" as const } },
      { title: "f", task: { state: "inbox" as const } },
      { title: "g", task: { state: "backlog" as const } },
      { title: "h", task: { state: "in-review" as const } },
    ];
    expect([...rows].sort(compareTasks).map((r) => `${r.task.state}:${r.title}`)).toEqual([
      "in-progress:d",
      "in-review:h",
      "todo:c",
      "todo:a",
      "todo:b",
      "inbox:f",
      "backlog:g",
      "done:a",
      "cancelled:e",
    ]);
  });

  it("is overdue only past its date and only while it is not finished", () => {
    expect(today(new Date(2026, 8, 26))).toBe("2026-09-26");
    expect(overdue({ state: "todo", due: "2026-09-25" }, "2026-09-26")).toBe(true);
    expect(overdue({ state: "inbox", due: "2026-09-25" }, "2026-09-26")).toBe(true);
    expect(overdue({ state: "todo", due: "2026-09-26" }, "2026-09-26")).toBe(false);
    expect(overdue({ state: "done", due: "2026-09-25" }, "2026-09-26")).toBe(false);
    expect(overdue({ state: "cancelled", due: "2026-09-25" }, "2026-09-26")).toBe(false);
    expect(overdue({ state: "todo" }, "2026-09-26")).toBe(false);
  });
});

describe("the name a task is filed under", () => {
  /* The stem a typed task is filed under. */
  it.each(FIXTURE.stems.map((c) => [c.why, c] as const))("%s", (_, c) => {
    expect(titleStem(c.title)).toBe(c.stem);
  });
});
