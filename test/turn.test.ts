/**
 * *Turn into* (#721): every pair of the four kinds, and the rules each fills in (`src/note/turn.ts`).
 * The format's own cases are `spec/conformance/note/write/turn-*`; these hold the rest — each pair,
 * the hour, the zone, a mark and CRLF.
 */
import { describe, expect, it } from "vitest";

import { eventOf } from "../src/note/event";
import { frontBlock, leadingFront, readFront } from "../src/note/front";
import { joinOf, projectOf } from "../src/note/project";
import { taskOf } from "../src/note/task";
import {
  adoptedBy,
  kindNow,
  TURN_KINDS,
  turnInto,
  turnKindOf,
  withKind,
  type TurnContext,
  type TurnKind,
} from "../src/note/turn";

/** 10:20 UTC on Saturday 5 December 2026: the next whole hour is 11:00. */
const NOW = Date.UTC(2026, 11, 5, 10, 20);
const ctx: TurnContext = { now: NOW, zone: "UTC", weekStart: 1, number: 41 };

const TASK = `---
title: Interview customers
kind: task
number: 31
state: in-progress
priority: high
week: 2026-W49
day: 2026-12-03
---
Five calls about the export.
`;
const NOTE = `---
title: Interview customers
---
Five calls about the export.
`;
const EVENT = `---
title: Offsite
kind: event
start: 2026-12-10T14:00Z
end: 2026-12-10T16:00Z
where: The office
---
Agenda.
`;
const PROJECT = `---
title: Launch
kind: project
state: active
target: 2027-01-31
---
Ship it.
`;
const SAMPLES: Record<TurnKind, string> = { note: NOTE, task: TASK, event: EVENT, project: PROJECT };

describe("turn into: the kinds", () => {
  it("reads what each sample is", () => {
    for (const k of TURN_KINDS) expect(kindNow(SAMPLES[k])).toBe(k);
    expect(turnKindOf(" Task ")).toBe("task");
    expect(turnKindOf("chore")).toBeUndefined();
  });

  it("turns every kind into every other, and the result reads as that kind", () => {
    for (const from of TURN_KINDS)
      for (const to of TURN_KINDS) {
        const out = turnInto(SAMPLES[from], to, ctx);
        expect(kindNow(out), `${from} → ${to}`).toBe(to);
        if (from === to) expect(out).toBe(SAMPLES[from]);
        /* The body is never touched. */
        expect(out.endsWith(SAMPLES[from].slice(SAMPLES[from].lastIndexOf("---\n") + 4))).toBe(true);
      }
  });

  it("turns back every pair that fills nothing in to the same bytes", () => {
    for (const from of TURN_KINDS)
      for (const to of TURN_KINDS) {
        if (from === to) continue;
        const there = turnInto(SAMPLES[from], to, ctx);
        const back = turnInto(there, from, ctx);
        /* Only the kind changes when the way there fills nothing in: then the way back is exact. */
        if (there.split("\n").length === SAMPLES[from].split("\n").length)
          expect(back, `${from} → ${to} → ${from}`).toBe(SAMPLES[from]);
      }
  });
});

describe("turn into: a note and a task", () => {
  it("a task turned into a note and back is the same file, byte for byte, with the same number", () => {
    const note = turnInto(TASK, "note", ctx);
    expect(note).toBe(TASK.replace("kind: task\n", ""));
    expect(taskOf(note)).toBeUndefined();
    const back = turnInto(note, "task", ctx);
    expect(back).toBe(TASK);
    expect(taskOf(back)?.number).toBe(31);
  });

  it("a note that was never a task gets a number and lands in Inbox, and keeps both as a note again", () => {
    const task = turnInto(NOTE, "task", ctx);
    expect(task).toBe(
      "---\ntitle: Interview customers\nkind: task\nnumber: 41\nstate: inbox\n---\nFive calls about the export.\n",
    );
    const note = turnInto(task, "note", ctx);
    expect(note).toContain("number: 41\nstate: inbox\n");
    expect(turnInto(note, "task", { ...ctx, number: 99 })).toBe(task);
  });

  it("a note with no number is left with none when no number is given", () => {
    expect(taskOf(turnInto(NOTE, "task", { ...ctx, number: undefined }))?.number).toBeUndefined();
  });

  it("keeps a state line it has, whatever it says", () => {
    const odd = NOTE.replace("---\nFive", "state: someday\n---\nFive");
    expect(turnInto(odd, "task", ctx)).toContain("state: someday\n");
  });

  it("a task with a start date turned into a note says `kind: note`, so it is no event, and comes back exact", () => {
    const started = TASK.replace("day: 2026-12-03\n", "day: 2026-12-03\nstart: 2026-12-01\n");
    const note = turnInto(started, "note", ctx);
    expect(note).toContain("\nkind: note\n");
    expect(eventOf(note)).toBeUndefined();
    expect(kindNow(note)).toBe("note");
    expect(turnInto(note, "task", ctx)).toBe(started);
  });

  it("a kind line that comes back goes right above the number, where it was", () => {
    const moved = "---\nnumber: 7\ntitle: A\nstate: todo\n---\n";
    expect(withKind(moved, "task")).toBe("---\nkind: task\nnumber: 7\ntitle: A\nstate: todo\n---\n");
    expect(withKind("---\ntitle: A\n---\n", "task")).toBe("---\ntitle: A\nkind: task\n---\n");
  });

  it("keeps a CRLF file's line ends and its mark", () => {
    const crlf = `﻿${TASK.replace(/\n/g, "\r\n")}`;
    const note = turnInto(crlf, "note", ctx);
    expect(note.startsWith("﻿---\r\n")).toBe(true);
    expect(note).not.toMatch(/[^\r]\n/);
    expect(turnInto(note, "task", ctx)).toBe(crlf);
  });
});

/** What the page draws as the note: the text behind the frontmatter, past any mark. */
const bodyOf = (text: string): string => text.slice(leadingFront(text).start);

describe("turn into a note: the rest of the file means what it meant (#822)", () => {
  /* F-02: a block left holding only a comment is no frontmatter, so the comment would be a heading. */
  const COMMENTED = "---\nkind: task\n# from my template\n---\nBody\n";
  /* F-02b: the emptied block goes, and the body's own `---` pair would be read as the frontmatter. */
  const RULED = "---\nkind: task\n---\n---\nkey: value\n---\nText\n";

  it("a task whose block also holds a comment says `kind: note`, so the comment stays in the frontmatter", () => {
    const note = turnInto(COMMENTED, "note", ctx);
    expect(note).toBe("---\nkind: note\n# from my template\n---\nBody\n");
    expect(frontBlock(note)).not.toBeNull();
    expect(bodyOf(note)).toBe("Body\n");
    expect(kindNow(note)).toBe("note");
  });

  it("a task whose body opens with a `---` pair says `kind: note`, so the pair stays in the body", () => {
    const note = turnInto(RULED, "note", ctx);
    expect(note).toBe("---\nkind: note\n---\n---\nkey: value\n---\nText\n");
    expect(bodyOf(note)).toBe(bodyOf(RULED));
    expect(readFront(note).data).not.toHaveProperty("key");
    expect(kindNow(note)).toBe("note");
  });

  it("holds both with CRLF line ends and a mark", () => {
    for (const lf of [COMMENTED, RULED]) {
      const crlf = `\uFEFF${lf.replace(/\n/g, "\r\n")}`;
      const note = turnInto(crlf, "note", ctx);
      expect(note).toBe(crlf.replace("kind: task", "kind: note"));
      expect(bodyOf(note)).toBe(bodyOf(crlf));
    }
  });

  it("turns back into the same task, byte for byte", () => {
    for (const lf of [COMMENTED, RULED]) {
      const task = lf.replace("kind: task\n", "kind: task\nnumber: 31\nstate: todo\n");
      expect(turnInto(turnInto(task, "note", ctx), "task", ctx)).toBe(task);
    }
  });

  it("still takes the block out when the kind was all it held and the body reads the same without it", () => {
    expect(turnInto("---\nkind: task\n---\nBody\n", "note", ctx)).toBe("Body\n");
    /* One rule opening the body is no pair: the body is the same bytes with the block gone. */
    expect(turnInto("---\nkind: task\n---\n---\nJust a rule\n", "note", ctx)).toBe("---\nJust a rule\n");
  });

  it("still takes the kind line alone out when the rest of the block reads as a frontmatter", () => {
    expect(turnInto("---\n# from my template\nkind: task\nnumber: 3\nstate: todo\n---\nBody\n", "note", ctx)).toBe(
      "---\n# from my template\nnumber: 3\nstate: todo\n---\nBody\n",
    );
  });
});

describe("turn into a note and back: the same bytes, any order, any spelling (#824)", () => {
  /** A project as the app makes one (`projectText`): its kind line above its state, and no number. */
  const MADE = '---\ntitle: "Launch"\nkind: project\nstate: planned\ntarget: 2027-01-01\n---\nGoal\n';

  it("a project the app made says `kind: note` where its kind was, and comes back the same", () => {
    const note = turnInto(MADE, "note", ctx);
    expect(note).toBe(MADE.replace("kind: project", "kind: note"));
    expect(kindNow(note)).toBe("note");
    expect(turnInto(note, "project", ctx)).toBe(MADE);
  });

  it("a task whose kind line is not right above its number comes back where it was", () => {
    for (const task of [
      "---\nkind: task\nstate: todo\nnumber: 4\n---\n",
      "---\nstate: todo\nnumber: 4\nkind: task\ntitle: A\n---\nBody\n",
      "---\nnumber: 4\nkind: task\nstate: todo\n---\n",
    ]) {
      const note = turnInto(task, "note", ctx);
      expect(kindNow(note), task).toBe("note");
      expect(turnInto(note, "task", ctx), task).toBe(task);
    }
  });

  it("keeps the case, the quotes, the spaces and the comment the kind was written with", () => {
    const cases: [string, string][] = [
      ["kind: Task", "kind: Note"],
      ["kind: TASK", "kind: NOTE"],
      ['kind: "task"', 'kind: "note"'],
      ["kind:   'Task'   # from my template", "kind:   'Note'   # from my template"],
      ["kind : task", "kind : note"],
    ];
    for (const [line, said] of cases) {
      const task = `---\ntitle: A\n${line}\nnumber: 4\nstate: todo\n---\nBody\n`;
      const note = turnInto(task, "note", ctx);
      expect(note, line).toBe(task.replace(line, said));
      expect(kindNow(note), line).toBe("note");
      expect(turnInto(note, "task", ctx), line).toBe(task);
    }
  });

  it("a kind turned into another kind keeps the spelling too", () => {
    expect(turnInto("---\nkind: Task\nnumber: 4\nstate: todo\n---\n", "project", ctx)).toBe(
      "---\nkind: Project\nnumber: 4\nstate: todo\n---\n",
    );
    expect(withKind("---\nkind: EVENT\nstart: 2026-12-10T14:00Z\n---\n", "task")).toBe(
      "---\nkind: TASK\nstart: 2026-12-10T14:00Z\n---\n",
    );
  });

  it("a kind line that is not one word is written `kind: <kind>`", () => {
    expect(withKind("---\nkind: >-\n  task\nnumber: 4\n---\n", "note")).toBe("---\nkind: note\nnumber: 4\n---\n");
  });

  it("every kind, its line anywhere in the block, turned into a note and back, is the same file", () => {
    const rest: Record<Exclude<TurnKind, "note">, string[]> = {
      task: ["number: 31", "state: todo", "title: A"],
      event: ["start: 2026-12-10T14:00Z", "end: 2026-12-10T16:00Z", "title: A"],
      project: ["state: planned", "target: 2027-01-31", "title: A"],
    };
    for (const kind of ["task", "event", "project"] as const)
      for (let at = 0; at <= 3; at++)
        for (const eol of ["\n", "\r\n"]) {
          const lines = [...rest[kind]];
          lines.splice(at, 0, `kind: ${kind}`);
          const file = ["---", ...lines, "---", "Body", ""].join(eol);
          const note = turnInto(file, "note", ctx);
          expect(kindNow(note), `${kind} at ${at}`).toBe("note");
          expect(turnInto(note, kind, ctx), `${kind} at ${at}`).toBe(file);
        }
  });

  it("a CRLF block the kind line was all of keeps it, saying `kind: note`, so it comes back CRLF", () => {
    /* Taken out, the block would go, and a block put back is written LF: not the same bytes. */
    const crlf = "---\r\nkind: task\r\n---\r\nBody\r\n";
    const note = turnInto(crlf, "note", ctx);
    expect(note).toBe("---\r\nkind: note\r\n---\r\nBody\r\n");
    expect(turnInto(note, "task", { ...ctx, number: undefined })).toBe(
      crlf.replace("kind: task\r\n", "kind: task\r\nstate: inbox\r\n"),
    );
  });
});

describe("turn into: a task and an event", () => {
  it("a task with a day becomes an event on that day, at the next whole hour, for an hour", () => {
    const event = turnInto(TASK, "event", ctx);
    expect(eventOf(event)).toEqual({ start: "2026-12-03T11:00+00:00", end: "2026-12-03T12:00+00:00" });
    /* Its state and the rest stay, unread. */
    expect(event).toContain("state: in-progress\npriority: high\n");
  });

  it("a task with no day starts on its due date, else today", () => {
    const due = TASK.replace("week: 2026-W49\nday: 2026-12-03\n", "due: 2026-12-20\n");
    expect(eventOf(turnInto(due, "event", ctx))?.start).toBe("2026-12-20T11:00+00:00");
    const none = TASK.replace("week: 2026-W49\nday: 2026-12-03\n", "");
    expect(eventOf(turnInto(none, "event", ctx))?.start).toBe("2026-12-05T11:00+00:00");
  });

  it("keeps the event on its day after 23:00, at the last hour of it", () => {
    const late = { ...ctx, now: Date.UTC(2026, 11, 5, 23, 40) };
    expect(eventOf(turnInto(TASK, "event", late))?.start).toBe("2026-12-03T23:00+00:00");
  });

  it("reads the hour and the day in the zone it is given", () => {
    const none = TASK.replace("week: 2026-W49\nday: 2026-12-03\n", "");
    /* 10:20 UTC is 19:20 in Tokyo: the next whole hour there is 20:00. */
    expect(eventOf(turnInto(none, "event", { ...ctx, zone: "Asia/Tokyo" }))?.start).toBe("2026-12-05T20:00+09:00");
  });

  it("an event becomes a task with the day it starts, in that day's week, in Todo", () => {
    const task = turnInto(EVENT, "task", ctx);
    expect(taskOf(task)).toMatchObject({ state: "todo", number: 41, day: "2026-12-10", week: "2026-W50" });
    /* Its times and place stay, unread. */
    expect(task).toContain("start: 2026-12-10T14:00Z\nend: 2026-12-10T16:00Z\nwhere: The office\n");
  });

  it("an event turned into a task and back keeps its own times", () => {
    const back = turnInto(turnInto(EVENT, "task", ctx), "event", ctx);
    expect(eventOf(back)).toEqual(eventOf(EVENT));
  });

  it("an event's day is the vault zone's", () => {
    const late = EVENT.replace("2026-12-10T14:00Z", "2026-12-10T23:30Z").replace("end: 2026-12-10T16:00Z\n", "");
    expect(taskOf(turnInto(late, "task", { ...ctx, zone: "Asia/Tokyo" }))?.day).toBe("2026-12-11");
  });

  it("an event turned into a note keeps its times, and says `kind: note`, so it is no event", () => {
    const note = turnInto(EVENT, "note", ctx);
    expect(note).toBe(EVENT.replace("kind: event", "kind: note"));
    expect(eventOf(note)).toBeUndefined();
    expect(turnInto(note, "event", ctx)).toBe(EVENT);
  });

  it("an event written before `kind:` turned into a note gains `kind: note`", () => {
    const old = "---\ntitle: Old\nstart: 2026-10-12\n---\n";
    expect(kindNow(old)).toBe("event");
    expect(turnInto(old, "note", ctx)).toBe("---\ntitle: Old\nstart: 2026-10-12\nkind: note\n---\n");
  });

  it("a plain note made an event starts today at the next whole hour", () => {
    expect(eventOf(turnInto(NOTE, "event", ctx))).toEqual({ start: "2026-12-05T11:00+00:00", end: "2026-12-05T12:00+00:00" });
  });
});

describe("turn into: a project", () => {
  it("a task made a project keeps every line but the kind, and a project made a task keeps its own", () => {
    const project = turnInto(TASK, "project", ctx);
    expect(project).toBe(TASK.replace("kind: task", "kind: project"));
    expect(projectOf(project)?.state).toBe("planned");
    expect(turnInto(project, "task", ctx)).toBe(TASK);
    const task = turnInto(PROJECT, "task", ctx);
    expect(taskOf(task)).toMatchObject({ state: "inbox", number: 41 });
    expect(task).toContain("state: active\ntarget: 2027-01-31\n");
  });

  it("a note made a project with no state is active", () => {
    expect(turnInto(NOTE, "project", ctx)).toBe(
      "---\ntitle: Interview customers\nkind: project\nstate: active\n---\nFive calls about the export.\n",
    );
  });

  it("a sub-task adopted by the project loses its parent and names the project, and nothing else changes", () => {
    const sub = "---\ntitle: Call Ana\nkind: task\nnumber: 32\nstate: todo\nparent: 31\n---\nNotes.\n";
    const out = adoptedBy(sub, "Interview customers");
    expect(out).toBe("---\ntitle: Call Ana\nkind: task\nnumber: 32\nstate: todo\nproject: Interview customers\n---\nNotes.\n");
    expect(joinOf(out)).toEqual({ project: "Interview customers" });
    const elsewhere = sub.replace("parent: 31\n", "parent: 31\nproject: Other\nmilestone: Beta\n");
    expect(joinOf(adoptedBy(elsewhere, "Interview customers"))).toEqual({ project: "Interview customers" });
  });
});
