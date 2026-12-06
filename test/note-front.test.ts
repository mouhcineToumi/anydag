/**
 * `src/note/front.ts`: a note's frontmatter is the block between two `---` lines at its start only
 * when that block is one (#397). A body that opens with a rule and has another one further down is
 * all body — read so by the page, the index, search and a rename, and left alone by every writer.
 */
import { describe, expect, it } from "vitest";

import { joinNote, splitNote } from "@/note/format";
import { frontBlock, readFront } from "@/note/front";
import { eventOf, withEvent } from "@/note/event";
import { projectOf, withProject } from "@/note/project";
import { tagsOf, withTags } from "@/note/tags";
import { taskFactsOf, taskOf, withTask } from "@/note/task";
import { fillTemplate } from "@/note/template";
import { indexTexts, titleOf } from "@/refs/extract";
import { changeOf, relinkText } from "@/refs/relink";
import { noteCorpus } from "@/search/corpus";
import { locateItems } from "@/board/locate";
import { isItemType } from "@/board/types";
import { parseQuiz } from "@/quiz/parse";
import { parseTable } from "@/table/parse";

import { frontId, withId } from "../server/ids";
import { withoutTitle, withTitle } from "../server/frontmatter";

/** The issue's note: a rule, a paragraph, a rule, a paragraph — and no frontmatter. */
const RULED = "---\n\nText after a rule.\n\n---\n\nMore.\n";

describe("what is a frontmatter", () => {
  it.each([
    ["a mapping", "---\ntitle: Plan\nstatus: todo\n---\nbody\n"],
    ["a mapping with a comment", "---\n# kept\nowner: someone\n---\n"],
    ["nothing but a blank line", "---\n\n---\nbody\n"],
    ["CRLF line ends", "---\r\ntitle: Windows\r\n---\r\nbody"],
    ["a template's, which YAML reads only once it is filled", "---\ntitle: {{title}}\ndue: {{date:YYYY-MM-DD}}\n---\n"],
    ["one somebody broke, which still opens with a key", "---\nstatus: [\n---\nbody\n"],
    ["a key twice, which YAML refuses", "---\ntitle: a\ntitle: b\n---\n"],
  ])("%s is one", (_, text) => {
    expect(frontBlock(text)).not.toBeNull();
  });

  it.each([
    ["the issue's: a sentence between two rules", RULED],
    ["a sentence right under the rule", "---\nJust words\n---\nMore.\n"],
    ["a heading, which YAML reads as a comment", "---\n\n# Chapter one\n\n---\n\nMore.\n"],
    ["a list", "---\n- one\n- two\n---\n"],
    ["a broken line that names no key", "---\n: : :\n---\nbody\n"],
    ["CRLF line ends", "---\r\n\r\nText after a rule.\r\n\r\n---\r\n\r\nMore.\r\n"],
  ])("%s is not", (_, text) => {
    expect(frontBlock(text)).toBeNull();
  });
});

describe("a note whose body opens with a rule (#397)", () => {
  it("is all body: the text between the rules is the editor's", () => {
    const f = splitNote(RULED);
    expect(f).toEqual({ front: "", body: RULED });
    expect(joinNote(f.front, f.body)).toBe(RULED);
  });

  it("still splits off a real frontmatter above the rules", () => {
    const text = `---\ntitle: Plan\n---\n${RULED}`;
    const f = splitNote(text);
    expect(f.front).toBe("---\ntitle: Plan\n---\n");
    expect(f.body).toBe(RULED);
    expect(f.title).toBe("Plan");
  });

  it("is read by no frontmatter reader", () => {
    expect(taskOf(RULED)).toBeUndefined();
    expect(eventOf(RULED)).toBeUndefined();
    expect(projectOf(RULED)).toBeUndefined();
    expect(tagsOf(RULED)).toEqual([]);
    expect(titleOf(RULED)).toBeUndefined();
    expect(frontId(RULED)).toBeNull();
  });

  it("counts the check items between the rules", () => {
    const text = "---\n\n- [x] one\n- [ ] two\n\n---\n\nMore.\n";
    expect(taskFactsOf(text)).toEqual({ body: true, items: { done: 1, total: 2 } });
  });

  it("grows a frontmatter above the rules on a write, and keeps every byte of the body", () => {
    const writes = [
      withTask(RULED, { kind: "task", state: "todo" }),
      withEvent(RULED, { start: "2026-11-17" }),
      withProject(RULED, { kind: "project", state: "active" }),
      withTags(RULED, { add: ["pricing"] }),
      withTitle(RULED, "Plan", "note"),
      withId(RULED, "0123456789"),
    ];
    for (const out of writes) {
      expect(out.endsWith(RULED)).toBe(true);
      const f = splitNote(out);
      expect(f.front).not.toBe("");
      expect(f.body).toBe(RULED);
    }
    expect(taskOf(writes[0]!)).toEqual({ state: "todo" });
    expect(tagsOf(writes[3]!)).toEqual(["pricing"]);
    expect(titleOf(writes[4]!)).toBe("Plan");
    expect(frontId(writes[5]!)).toBe("0123456789");
  });

  it("is left alone by a writer with nothing to take out", () => {
    expect(withTask(RULED, { kind: null })).toBe(RULED);
    expect(withTags(RULED, { remove: ["pricing"] })).toBe(RULED);
    expect(withoutTitle(RULED)).toBe(RULED);
  });

  it("is searched, linked and relinked between the rules", () => {
    const text = "---\n\nSee [the plan](dag:0123456789) and [[Plan]].\n\n---\n\nMore.\n";
    expect(noteCorpus(text).units.some((u) => u.text.includes("See the plan"))).toBe(true);
    expect(indexTexts({ "a.note.md": text })["a.note.md"]!.refs.map((r) => r.id)).toContain("0123456789");
    const change = changeOf(
      [{ id: "plan000001", name: "Plan", kind: "note", title: "Plan" }],
      [{ id: "plan000001", name: "Budget", kind: "note", title: "Budget" }],
    );
    expect(relinkText(text, "note", change!).text).toBe(text.replace("[[Plan]]", "[[Budget]]"));
  });

  it("is filled as text by a template, not as YAML", () => {
    const text = "---\n\nWritten for {{title}}.\n\n---\n";
    const out = fillTemplate(text, { title: "Q3: the plan", at: 0, zone: "UTC" });
    expect(out).toBe("---\n\nWritten for Q3: the plan.\n\n---\n");
  });
});

/*
 * An empty properties block (#816, F-05). Obsidian writes `---\n---` at the top of a note when every
 * property is removed. The closing line sits directly under the opening one, so a reader waiting for
 * a line *between* them ran on to the next `---` rule in the body and hid the text above it.
 */
describe("an empty frontmatter block", () => {
  const BODY = "# Meeting\nAgenda: budget\n\n---\n\nMore text after the rule.\n";
  const EMPTY = `---\n---\n${BODY}`;

  it("is a frontmatter with nothing in it, and the whole body under it", () => {
    expect(frontBlock(EMPTY)?.[0]).toBe("---\n---\n");
    expect(frontBlock(EMPTY)?.[1]).toBe("");
    expect(readFront(EMPTY).data).toBeUndefined();
    expect(splitNote(EMPTY)).toEqual({ front: "---\n---\n", body: BODY });
  });

  it("leaves the body to every reader", () => {
    expect(taskOf(EMPTY)).toBeUndefined();
    expect(eventOf(EMPTY)).toBeUndefined();
    expect(projectOf(EMPTY)).toBeUndefined();
    expect(tagsOf(EMPTY)).toEqual([]);
    expect(titleOf(EMPTY)).toBeUndefined();
    expect(frontId(EMPTY)).toBeNull();
    /* The heading and the line below it are body, and a rule further down is a rule. */
    expect(noteCorpus(EMPTY).units.some((u) => u.text.includes("Agenda: budget"))).toBe(true);
  });

  it.each([
    ["CRLF line ends", "---\r\n---\r\n", BODY.replaceAll("\n", "\r\n")],
    ["a byte-order mark", "\uFEFF---\n---\n", BODY],
    ["a mark and CRLF", "\uFEFF---\r\n---\r\n", BODY.replaceAll("\n", "\r\n")],
  ])("is one with %s", (_, front, body) => {
    const text = front + body;
    expect(frontBlock(text)?.[0]).toBe(front);
    expect(splitNote(text)).toEqual({ front, body });
  });

  it("is one at the end of the text, with nothing under it", () => {
    const text = "---\n---";
    expect(frontBlock(text)?.[0]).toBe(text);
    expect(splitNote(text)).toEqual({ front: text, body: "" });
  });

  it("takes a write into the block, never above it or over the body", () => {
    const writes = [
      withTask(EMPTY, { kind: "task", state: "todo" }),
      withEvent(EMPTY, { start: "2026-11-17" }),
      withProject(EMPTY, { kind: "project", state: "active" }),
      withTags(EMPTY, { add: ["pricing"] }),
      withTitle(EMPTY, "Plan", "note"),
      withId(EMPTY, "0123456789"),
    ];
    for (const out of writes) {
      expect(out).toMatch(/^---\n[\s\S]+---\n/);
      expect(out.endsWith(BODY)).toBe(true);
      expect(splitNote(out).body).toBe(BODY);
    }
    expect(taskOf(writes[0]!)).toEqual({ state: "todo" });
    expect(eventOf(writes[1]!)).toEqual({ start: "2026-11-17" });
    expect(projectOf(writes[2]!)).toEqual({ state: "active" });
    expect(tagsOf(writes[3]!)).toEqual(["pricing"]);
    expect(splitNote(writes[4]!).title).toBe("Plan");
    expect(frontId(writes[5]!)).toBe("0123456789");
  });

  it("is read as one by a quiz, a table and a board", () => {
    const quiz = parseQuiz("---\n---\n\n## What does VACUUM reclaim? {#qvac}\n\n- [x] Dead tuples\n- [ ] Index pages\n");
    expect(quiz.front).toBe("---\n---\n");
    expect(quiz.questions.map((q) => q.id)).toEqual(["qvac"]);

    const table = parseTable("---\n---\n\n## Deals {#deals}\n\n| Name {#name} |\n| --- |\n| Acme {#racme} |\n");
    expect(table.front).toBe("---\n---\n");
    expect(table.tabs.map((tab) => tab.name)).toEqual(["Deals"]);

    const board = locateItems("---\n---\n\n```md {#a}\nHello.\n```\n", isItemType);
    expect(board.frontmatter).toBe("");
    expect(board.items.map((item) => item.id)).toEqual(["a"]);
    expect(board.items[0]!.body).toBe("Hello.");
  });

  it("is left alone by a write with nothing to take out", () => {
    expect(withTask(EMPTY, { kind: null })).toBe(EMPTY);
    expect(withTags(EMPTY, { remove: ["pricing"] })).toBe(EMPTY);
    expect(withoutTitle(EMPTY)).toBe(EMPTY);
  });
});

describe("behind a byte-order mark (#394 with #397)", () => {
  const BOM = "﻿";

  it("finds a frontmatter behind the mark, and carries the mark in front", () => {
    const text = `${BOM}---\ntitle: Plan\nkind: task\nstate: todo\n---\nbody\n`;
    expect(frontBlock(text)?.[0]).toBe(`${BOM}---\ntitle: Plan\nkind: task\nstate: todo\n---\n`);
    const f = splitNote(text);
    expect(f).toEqual({ front: `${BOM}---\ntitle: Plan\nkind: task\nstate: todo\n---\n`, body: "body\n", title: "Plan" });
    expect(taskOf(text)).toEqual({ state: "todo" });
    expect(titleOf(text)).toBe("Plan");
  });

  it("reads two rules behind the mark as body, the mark alone in front", () => {
    const text = BOM + RULED;
    expect(frontBlock(text)).toBeNull();
    expect(splitNote(text)).toEqual({ front: BOM, body: RULED });
    expect(taskOf(text)).toBeUndefined();
    expect(titleOf(text)).toBeUndefined();
    expect(frontId(text)).toBeNull();
  });

  it("grows a frontmatter behind the mark and above the rules, every byte of the body kept", () => {
    const text = BOM + RULED;
    for (const out of [
      withTask(text, { kind: "task" }),
      withTags(text, { add: ["pricing"] }),
      withTitle(text, "Plan", "note"),
      withId(text, "0123456789"),
    ]) {
      expect(out.startsWith(`${BOM}---\n`)).toBe(true);
      expect(out.indexOf(BOM, 1)).toBe(-1);
      const f = splitNote(out);
      expect(f.front.startsWith(BOM)).toBe(true);
      expect(f.body).toBe(RULED);
    }
    expect(withoutTitle(text)).toBe(text);
  });

  it("relinks a wikilink between the rules behind the mark", () => {
    const text = `${BOM}---\n\nSee [[Plan]].\n\n---\n`;
    const change = changeOf(
      [{ id: "plan000001", name: "Plan", kind: "note", title: "Plan" }],
      [{ id: "plan000001", name: "Budget", kind: "note", title: "Budget" }],
    );
    expect(relinkText(text, "note", change!).text).toBe(text.replace("[[Plan]]", "[[Budget]]"));
  });
});

/*
 * Every kind finds its frontmatter the same way (#643), so an empty block is one to all of them
 * (#816) — not only a note.
 */
describe("an empty frontmatter block in every kind", () => {
  const QUIZ = "---\n---\n\n## What does VACUUM reclaim? {#qvac}\n\n- [x] Dead tuples\n- [ ] Index pages\n";
  const TABLE =
    "---\n---\n\n## Deals {#deals}\n\n| Name {#name} | Amount {#amount number} |\n| --- | --- |\n| Acme {#racme} | 1,200 |\n";
  const BOARD = "---\n---\n\n```md {#a}\nHello.\n```\n";

  it("is a quiz's own", () => {
    const quiz = parseQuiz(QUIZ);
    expect(quiz.front).toBe("---\n---\n");
    expect(quiz.questions.map((q) => q.id)).toEqual(["qvac"]);
  });

  it("is a table's own", () => {
    const table = parseTable(TABLE);
    expect(table.front).toBe("---\n---\n");
    expect(table.tabs.map((t) => t.name)).toEqual(["Deals"]);
    expect(table.diagnostics).toEqual([]);
  });

  it("is a board's own", () => {
    const board = locateItems(BOARD, isItemType);
    expect(board.frontmatter).toBe("");
    expect(board.bodyStart).toBe("---\n---\n".length);
    expect(board.items.map((i) => i.id)).toEqual(["a"]);
  });
});
