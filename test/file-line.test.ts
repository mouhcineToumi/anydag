/**
 * The property line under a file's title (#679): every word on it hands its change to the writer the
 * note's page already has — `withTask` (through `taskChangeFor`, as `changeTask` does), `withJoin`,
 * `withProject`, `withEvent` and `withTags`, each on the frontmatter the page holds, joined back to the
 * body as the page's one save joins them (`joinNote`). Held here: **a change made on the line writes
 * that property's line of the frontmatter and nothing else** — every other byte of the file, the other
 * keys, the comments an agent left, the body, a byte-order mark and the file's own line ends, is as
 * it was. A CRLF file keeps CRLF in the line written (the store makes it LF on its first write, #649,
 * which is the store's rule and not the line's).
 */
import { describe, expect, it } from "vitest";

import { withStart } from "../src/calendar/model";
import { eventOf, withEvent, type EventChange } from "../src/note/event";
import { joinNote, splitNote } from "../src/note/format";
import { withJoin, withProject, type JoinChange, type ProjectChange } from "../src/note/project";
import { withTags, type TagChange } from "../src/note/tags";
import { taskChangeFor, withTask, type TaskChange } from "../src/note/task";

/** A file as an agent might leave it: a comment, a key nobody here writes, a body with a frontmatter-looking rule. */
const TASK = [
  "---",
  "# written by an agent",
  "kind: task",
  "number: 31",
  "state: todo",
  "priority: medium",
  "owner-note: keep me",
  "tags:",
  "  - writing",
  "---",
  "The landing page and the release note.",
  "",
  "---",
  "",
  "- [ ] draft",
  "",
].join("\n");

const PROJECT = ["---", "kind: project", "state: active", "# the goal is below", "hue: teal", "---", "Ship the launch.", ""].join(
  "\n",
);

const EVENT = [
  "---",
  "start: 2031-03-10T09:00:00+01:00",
  "end: 2031-03-10T10:00:00+01:00",
  "x-calendar: home",
  "---",
  "Agenda.",
  "",
].join("\n");

const NOTE = ["---", "title: Plain", "aliases: [p]", "---", "Words.", ""].join("\n");

/** What the page writes for one word's change: its frontmatter rewritten, the body as it was. */
type Write = (front: string) => string;

const task =
  (change: TaskChange): Write =>
  (front) =>
    withTask(front, taskChangeFor(front, change));
const join =
  (change: JoinChange): Write =>
  (front) =>
    withJoin(front, change);
const project =
  (change: ProjectChange): Write =>
  (front) =>
    withProject(front, change);
const event =
  (change: (front: string) => EventChange): Write =>
  (front) =>
    withEvent(front, change(front));
const tags =
  (change: TagChange): Write =>
  (front) =>
    withTags(front, change);

/** The page's save: the frontmatter it holds, written, then the body it holds, untouched. */
function save(text: string, write: Write): string {
  const { front, body } = splitNote(text);
  return joinNote(write(front), body);
}

/** The text in lines that keep their own line ends, and a BOM, so a changed end is a changed line. */
const linesOf = (text: string): string[] => text.split(/(?<=\n)/);

/** The lines of the frontmatter keys `keys` names, with the lines indented or listed under them. */
function withoutKeys(text: string, keys: readonly string[]): string[] {
  const lines = linesOf(text);
  const out: string[] = [];
  let skipping = false;
  for (const line of lines) {
    const bare = line.replace(/^﻿/, "");
    if (keys.some((k) => new RegExp(`^${k}\\s*:`).test(bare))) {
      skipping = true;
      if (line.startsWith("﻿")) out.push("﻿");
      continue;
    }
    if (skipping && /^([ \t]|-\s)/.test(line)) continue;
    skipping = false;
    out.push(line);
  }
  return out;
}

/** Every byte the change was not asked to touch is the same: the other lines, in order, and the body. */
function onlyKeysChanged(before: string, after: string, keys: readonly string[]): void {
  expect(after).not.toBe(before);
  expect(withoutKeys(after, keys)).toEqual(withoutKeys(before, keys));
  expect(splitNote(after).body).toBe(splitNote(before).body);
  const nl = before.includes("\r\n") ? "\r\n" : "\n";
  for (const line of linesOf(after).filter((l) => keys.some((k) => new RegExp(`^﻿?${k}\\s*:`).test(l))))
    expect(line.endsWith(nl)).toBe(true);
}

const CASES: { file: string; text: string; what: string; keys: string[]; write: Write }[] = [
  { file: "task", text: TASK, what: "status", keys: ["state"], write: task({ state: "in-progress" }) },
  { file: "task", text: TASK, what: "priority", keys: ["priority"], write: task({ priority: "high" }) },
  { file: "task", text: TASK, what: "priority taken off", keys: ["priority"], write: task({ priority: null }) },
  {
    file: "task",
    text: TASK,
    what: "project",
    keys: ["project", "milestone"],
    write: join({ project: "Launch", milestone: null }),
  },
  { file: "task", text: TASK, what: "due date", keys: ["due"], write: task({ due: "2026-12-04" }) },
  { file: "task", text: TASK, what: "a tag added", keys: ["tags"], write: tags({ add: ["launch"] }) },
  { file: "task", text: TASK, what: "a tag taken off", keys: ["tags"], write: tags({ remove: ["writing"] }) },
  { file: "project", text: PROJECT, what: "state", keys: ["state"], write: project({ state: "paused" }) },
  { file: "project", text: PROJECT, what: "target date", keys: ["target"], write: project({ target: "2026-12-31" }) },
  {
    file: "event",
    text: EVENT,
    what: "when",
    keys: ["start", "end"],
    write: event((front) => withStart(eventOf(front)!, "2031-03-12", "14:30")),
  },
  { file: "event", text: EVENT, what: "where", keys: ["where"], write: event(() => ({ where: "Room 4" })) },
  { file: "note", text: NOTE, what: "its first tag", keys: ["tags"], write: tags({ add: ["writing"] }) },
];

const crlf = (text: string): string => text.replace(/\n/g, "\r\n");

describe("a change on the property line writes the file's frontmatter and nothing else", () => {
  for (const c of CASES) {
    it(`a ${c.file}'s ${c.what}`, () => onlyKeysChanged(c.text, save(c.text, c.write), c.keys));
    it(`a ${c.file}'s ${c.what}, in a CRLF file`, () => onlyKeysChanged(crlf(c.text), save(crlf(c.text), c.write), c.keys));
    it(`a ${c.file}'s ${c.what}, behind a byte-order mark`, () => {
      const text = `﻿${crlf(c.text)}`;
      const after = save(text, c.write);
      expect(after.startsWith("﻿---\r\n")).toBe(true);
      onlyKeysChanged(text, after, c.keys);
    });
  }

  it("writes what it was asked: the line read back says the new value", () => {
    expect(save(TASK, task({ due: "2026-12-04" }))).toContain("\ndue: 2026-12-04\n");
    expect(save(crlf(TASK), task({ priority: "high" }))).toContain("\r\npriority: high\r\n");
    expect(save(PROJECT, project({ state: "paused" }))).toContain("\nstate: paused\n");
  });
});
