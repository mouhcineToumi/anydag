import { describe, expect, it } from "vitest";

import { logOf, logStamp, logStart, withLogEntry } from "@/note/log";
import { merge3 } from "@/note/merge";
import { taskFactsOf, taskOf } from "@/note/task";
import { projectLogWords, taskLogWords } from "@/note/tasklog";

/**
 * A task's log (#717, T2.3): the last section of its file, `## Log`, one line for each entry. The
 * writer adds one line at the end and touches no other byte; the reader finds the section only when
 * it is the last; the app's words; and two lines added at the same moment both landing.
 */

const at = "2026-12-02 10:05";
const task = "---\nkind: task\nnumber: 31\nstate: todo\n---\n";

describe("the writer", () => {
  it("adds exactly one line at the end of a log, and every byte before it is as it was", () => {
    const text = `${task}Five calls.\n\n## Log\n- 2026-11-30 09:12  Inbox to Todo\n`;
    const out = withLogEntry(text, { at, text: "Todo to In progress" })!;
    expect(out.startsWith(text)).toBe(true);
    expect(out.slice(text.length)).toBe("- 2026-12-02 10:05  Todo to In progress\n");
  });

  it("makes the section with the first entry, behind a blank line, and adds nothing else", () => {
    const text = `${task}Five calls.\n`;
    const out = withLogEntry(text, { at, text: "Todo to In progress" })!;
    expect(out).toBe(`${text}\n## Log\n- 2026-12-02 10:05  Todo to In progress\n`);
    expect(logOf(text)).toBeUndefined();
  });

  it("needs no blank line when the text ends with one", () => {
    const text = `${task}Five calls.\n\n`;
    expect(withLogEntry(text, { at, text: "x" })).toBe(`${text}## Log\n- 2026-12-02 10:05  x\n`);
  });

  it("puts the section right under a frontmatter with no body", () => {
    expect(withLogEntry(task, { at, text: "x" })).toBe(`${task}## Log\n- 2026-12-02 10:05  x\n`);
    /* A block with no final break is ended first. */
    const unended = task.slice(0, -1);
    expect(withLogEntry(unended, { at, text: "x" })).toBe(`${task}## Log\n- 2026-12-02 10:05  x\n`);
  });

  it("keeps a CRLF file CRLF and its byte-order mark where it was", () => {
    const text = `\uFEFF---\r\nkind: task\r\nstate: todo\r\n---\r\nBody.\r\n\r\n## Log\r\n- 2026-11-30 09:12  Inbox to Todo\r\n`;
    const out = withLogEntry(text, { at, text: "Todo to Done" })!;
    expect(out).toBe(`${text}- 2026-12-02 10:05  Todo to Done\r\n`);
    const fresh = withLogEntry("\uFEFF---\r\nkind: task\r\n---\r\nBody.\r\n", { at, text: "x" })!;
    expect(fresh).toBe("\uFEFF---\r\nkind: task\r\n---\r\nBody.\r\n\r\n## Log\r\n- 2026-12-02 10:05  x\r\n");
  });

  it("ends a last line that had no break before adding its own, and changes no byte of it", () => {
    const text = `${task}## Log\n- 2026-11-30 09:12  Inbox to Todo`;
    expect(withLogEntry(text, { at, text: "y" })).toBe(`${text}\n- 2026-12-02 10:05  y\n`);
  });

  it("folds line breaks into one line, and writes nothing for an empty text", () => {
    expect(withLogEntry(task, { at, text: "  one\n\ntwo  \r\nthree " })).toBe(
      `${task}## Log\n- 2026-12-02 10:05  one two three\n`,
    );
    expect(withLogEntry(task, { at, text: " \n " })).toBeUndefined();
  });

  it("starts a section of its own when the person's `## Log` is not the last section", () => {
    const text = `${task}## Log\n- mine\n\n## Notes\nMore.\n`;
    expect(logOf(text)).toBeUndefined();
    expect(withLogEntry(text, { at, text: "x" })).toBe(`${text}\n## Log\n- 2026-12-02 10:05  x\n`);
  });

  it("leaves a task's state, number and frontmatter as they were", () => {
    const text = `${task}Body.\n`;
    expect(taskOf(withLogEntry(text, { at, text: "x" })!)).toEqual(taskOf(text));
  });
});

describe("the reader", () => {
  it("reads the entries, stamped and not, and a line indented under one", () => {
    const text = `${task}Body.\n\n## Log\n- 2026-11-30 09:12  Made, in Inbox\n- 2026-12-01 Called\n  them twice\n* no stamp\n\nA paragraph.\n- 2026-12-03 16:30  Two calls done.\n`;
    expect(logOf(text)).toEqual([
      { at: "2026-11-30 09:12", text: "Made, in Inbox" },
      { at: "2026-12-01", text: "Called them twice" },
      { text: "no stamp" },
      { at: "2026-12-03 16:30", text: "Two calls done." },
    ]);
  });

  it("does not take a heading in a code fence for one, and reads `## log ##` as the section", () => {
    expect(logOf(`${task}\`\`\`\n## Log\n- x\n\`\`\`\n`)).toBeUndefined();
    expect(logOf(`${task}## Log\n\`\`\`\n## Other\n\`\`\`\n- y\n`)).toEqual([{ text: "y" }]);
    expect(logOf(`${task}## log ##\n- y\n`)).toEqual([{ text: "y" }]);
    expect(logOf(`${task}### Log\n- y\n`)).toBeUndefined();
  });

  it("finds the section only after the frontmatter", () => {
    expect(logStart("---\nkind: task\n---\n")).toBe(-1);
    const text = `${task}## Log\n`;
    expect(logStart(text)).toBe(task.length);
  });

  it("is not the task's body: a task whose only text is its log has none, and a check item there is no step", () => {
    expect(taskFactsOf(`${task}## Log\n- ${at}  Todo to Done\n`)).toEqual({});
    expect(taskFactsOf(`${task}- [ ] one\n\n## Log\n- [x] not a step\n`)).toEqual({
      body: true,
      items: { done: 0, total: 1 },
    });
  });
});

describe("the stamp", () => {
  it("is the wall clock in the vault's zone, with no zone written", () => {
    const moment = Date.UTC(2026, 11, 2, 9, 5);
    expect(logStamp(moment, "UTC")).toBe("2026-12-02 09:05");
    expect(logStamp(moment, "Asia/Tokyo")).toBe("2026-12-02 18:05");
    expect(logStamp(Date.UTC(2026, 11, 2, 2, 0), "America/New_York")).toBe("2026-12-01 21:00");
  });
});

describe("the app's words", () => {
  const t = (state: string, who?: string) => taskOf(`---\nkind: task\nstate: ${state}\n${who ? `who: ${who}\n` : ""}---\n`);

  it("says a change of state, then of owner", () => {
    expect(taskLogWords(t("todo"), t("in-progress"))).toEqual(["Todo to In progress"]);
    expect(taskLogWords(t("todo"), t("in-review", "claude-code"))).toEqual(["Todo to In review", "Handed to claude-code"]);
    expect(taskLogWords(t("todo", "claude-code"), t("todo"))).toEqual(["Back from claude-code"]);
  });

  it("says nothing for a note becoming a task or a task a note, or for a change it does not follow", () => {
    expect(taskLogWords(undefined, t("inbox"))).toEqual([]);
    expect(taskLogWords(t("todo"), undefined)).toEqual([]);
    expect(taskLogWords(t("todo"), t("todo"))).toEqual([]);
  });

  it("says a change of week by the Monday that names it, between the state's line and the owner's (#720)", () => {
    const w = (week?: string, day?: string, state = "todo") => ({
      ...t(state)!,
      ...(week ? { week } : {}),
      ...(day ? { day } : {}),
    });
    expect(taskLogWords(w(), w("2026-W50"))).toEqual(["Planned for the week of 7 Dec 2026"]);
    expect(taskLogWords(w("2026-W49"), w("2026-W50"))).toEqual(["Moved to the week of 7 Dec 2026"]);
    expect(taskLogWords(w("2026-W49"), w())).toEqual(["Taken out of the week of 30 Nov 2026"]);
    /* Across a year's end, by the Monday's own year. */
    expect(taskLogWords(w("2026-W53"), w("2027-W01"))).toEqual(["Moved to the week of 4 Jan 2027"]);
    expect(taskLogWords({ ...w("2026-W49"), who: "claude-code" }, w("2026-W50", undefined, "in-progress"))).toEqual([
      "Todo to In progress",
      "Moved to the week of 7 Dec 2026",
      "Back from claude-code",
    ]);
    /* A pick inside the week it was already in, and a day taken off, are no change of week. */
    expect(taskLogWords(w("2026-W49"), w("2026-W49", "2026-12-03"))).toEqual([]);
    expect(taskLogWords(w("2026-W49", "2026-12-03"), w("2026-W49"))).toEqual([]);
  });

  it("says a move into Backlog out of a week, and the way back into one, in the state's line alone (#726)", () => {
    const w = (state: string, week?: string) => ({ ...t(state)!, ...(week ? { week } : {}) });
    expect(taskLogWords(w("todo", "2026-W48"), w("backlog"))).toEqual(["Todo to Backlog"]);
    expect(taskLogWords(w("backlog"), w("todo", "2026-W48"))).toEqual(["Backlog to Todo"]);
    /* A week that is not what the state's move takes or brings is still said. */
    expect(taskLogWords(w("todo"), w("backlog", "2026-W50"))).toEqual(["Todo to Backlog", "Planned for the week of 7 Dec 2026"]);
    expect(taskLogWords(w("todo", "2026-W48"), w("cancelled"))).toEqual([
      "Todo to Cancelled",
      "Taken out of the week of 23 Nov 2026",
    ]);
    expect(taskLogWords(w("backlog", "2026-W48"), w("backlog"))).toEqual(["Taken out of the week of 23 Nov 2026"]);
  });

  it("says an Inbox answer's state and week in one line, and its Undo too (#725)", () => {
    const w = (state: string, week?: string) => ({
      ...t(state)!,
      ...(week ? { week } : {}),
    });
    expect(taskLogWords(w("inbox"), w("todo", "2026-W49"))).toEqual(["Inbox to Todo"]);
    expect(taskLogWords(w("inbox"), w("backlog"))).toEqual(["Inbox to Backlog"]);
    expect(taskLogWords(w("inbox"), w("cancelled"))).toEqual(["Inbox to Cancelled"]);
    expect(taskLogWords(w("todo", "2026-W49"), w("inbox"))).toEqual(["Todo to Inbox"]);
  });

  it("says a move between projects by the project's title", () => {
    const launch = { name: "launch/launch", title: "Launch" };
    const site = { name: "site/site", title: "Launch" };
    expect(projectLogWords(undefined, launch)).toBe("Moved to Launch");
    expect(projectLogWords(launch, undefined)).toBe("Moved out of Launch");
    expect(projectLogWords(launch, site)).toBe("Moved to Launch");
    expect(projectLogWords(launch, { ...launch })).toBeUndefined();
    expect(projectLogWords(undefined, undefined)).toBeUndefined();
  });
});

describe("two lines added at the same moment", () => {
  const base = `${task}Body.\n\n## Log\n- 2026-11-30 09:12  Inbox to Todo\n`;
  const app = withLogEntry(base, { at, text: "Todo to In progress" })!;
  const person = `${base}- 2026-12-02 10:05  Two calls done.\n`;

  it("both land when the note's save meets the app's line: theirs first, then ours", () => {
    expect(merge3(base, person, app)).toBe(`${app}- 2026-12-02 10:05  Two calls done.\n`);
    expect(merge3(base, app, person)).toBe(`${person}- 2026-12-02 10:05  Todo to In progress\n`);
  });

  it("both land when the base's last line had no break", () => {
    const open = base.slice(0, -1);
    expect(merge3(open, `${open}\n- a\n`, `${open}\n- b\n`)).toBe(`${open}\n- b\n- a\n`);
    expect(merge3(open, `${open}\n- a`, `${open}\n- b`)).toBe(`${open}\n- b\n- a`);
  });

  it("leaves anything that is not two appends to the line merge", () => {
    /* One side changed the last line rather than adding one: the same place, asked. */
    expect(merge3(base, `${base.slice(0, -1)} more\n`, app)).toBeNull();
    /* A change in the body and a line at the end are two places, and merge as before. */
    const edited = base.replace("Body.", "Body, edited.");
    expect(merge3(base, edited, app)).toBe(app.replace("Body.", "Body, edited."));
  });
});
