/**
 * J-CONVERT — *Turn into* (`src/note/turn.ts`, docs/architecture/tasks-projects-calendar.md *Turn into*).
 * The promises, held over generated files:
 *  P1 only the kind changes: the body behind the frontmatter is the same bytes, the mark stays first;
 *  P2 a task (event, project) turned into a note and back is the same file, byte for byte — P2b for every
 *     kind, its lines in any order and its kind line spelled `task`, `Task` or `TASK` (#824);
 *  P3 the result is the kind asked for, and turning it again into that kind changes nothing;
 *  P4 every frontmatter line the original had, that the conversion does not own, is still there.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { frontBlock, readFront } from "../../src/note/front";
import { kindNow, TURN_KINDS, turnInto, type TurnContext, type TurnKind } from "../../src/note/turn";
import { bodyOf, noteText as anyText } from "./gen";
import { projectText } from "../../src/note/project";
import { LIMIT, runs } from "../runs";

/* F-05 (an empty block `---\n---` is not read as one) is held in front.test.ts; the properties skip it. */
const noteText = anyText.filter(([t]) => !/^\uFEFF?---\r?\n---/.test(t));

const ctx: TurnContext = { now: Date.UTC(2026, 11, 5, 10, 20), zone: "UTC", weekStart: 1, number: 77 };
const kindArb = fc.constantFrom(...TURN_KINDS);
type Back = Exclude<TurnKind, "note">;
const OWNED = /^(kind|state|number|day|week|start|end)\s*:/;

describe("turn into", () => {
  it(
    "P1 never changes a byte behind the frontmatter, and keeps the mark first",
    () => {
      fc.assert(
        fc.property(noteText, kindArb, ([text], to) => {
          const out = turnInto(text, to, ctx);
          expect(out.startsWith("﻿")).toBe(text.startsWith("﻿"));
          expect(bodyOf(out, frontBlock(out))).toBe(bodyOf(text, frontBlock(text)));
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  it(
    "P2 a task turned into a note and back is the same file",
    () => {
      /* A task as the app writes one — kind, then number, then state — with anything else around it. */
      const task = noteText
        .filter(([t]) => frontBlock(t) !== null && readFront(t).data !== undefined)
        .map(([t, spec]) => {
          const lines = t.split(spec.eol);
          const at = lines[0] === "---" || lines[0] === "\uFEFF---" ? 1 : 0;
          const kept = lines.filter((l, i) => i < at || !/^(kind|number|state)\s*:/.test(l));
          kept.splice(at, 0, "kind: task", "number: 12", "state: todo");
          return kept.join(spec.eol);
        })
        .filter((t) => kindNow(t) === "task");
      fc.assert(
        fc.property(task, (text) => {
          expect(turnInto(turnInto(text, "note", ctx), "task", ctx)).toBe(text);
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  it(
    "P2b every kind, its lines in any order and its kind spelled any way, turned into a note and back is the same file",
    () => {
      /* What each kind needs to read as one and to come back with nothing filled in. */
      const NEEDS: Record<Back, string[]> = {
        task: ["number: 12", "state: todo"],
        event: ["start: 2026-12-10T14:00Z"],
        project: ["state: active"],
      };
      const file = fc
        .tuple(
          noteText.filter(([t]) => frontBlock(t) !== null && readFront(t).data !== undefined),
          fc.constantFrom<Back>("task", "event", "project"),
          fc.constantFrom(
            (k: string) => k,
            (k: string) => k[0]!.toUpperCase() + k.slice(1),
            (k: string) => k.toUpperCase(),
          ),
          fc.array(fc.nat(), { minLength: 3, maxLength: 3 }),
        )
        .map(([[t, spec], kind, spell, picks]) => {
          const lines = t.split(spec.eol);
          const close = lines.indexOf("---", 1);
          const inner = lines.slice(1, close).filter((l) => !/^(kind|number|state|start|end)\s*:/.test(l));
          [`kind: ${spell(kind)}`, ...NEEDS[kind]].forEach((line, i) => {
            /* Between keys only: never inside a list or under a key whose value goes on. */
            const free = [...inner.keys(), inner.length].filter((at) => at === inner.length || /^[^\s-]/.test(inner[at]!));
            inner.splice(free[picks[i]! % free.length]!, 0, line);
          });
          return { text: [lines[0], ...inner, ...lines.slice(close)].join(spec.eol), kind };
        })
        .filter(({ text, kind }) => kindNow(text) === kind);
      fc.assert(
        fc.property(file, ({ text, kind }) => {
          const note = turnInto(text, "note", ctx);
          expect(kindNow(note)).toBe("note");
          expect(turnInto(note, kind, ctx)).toBe(text);
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  it(
    "P3 the result is the kind asked for, and a second turn into it changes nothing",
    () => {
      fc.assert(
        fc.property(noteText, kindArb, ([text], to) => {
          fc.pre(!frontBlock(text) || readFront(text).data !== undefined); // YAML that does not read: the route refuses it (#815, qa/server/turn.test.ts)
          const out = turnInto(text, to, ctx);
          expect(kindNow(out)).toBe(to);
          expect(turnInto(out, to, ctx)).toBe(out);
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  it(
    "P4 keeps every frontmatter line the conversion does not own, in order",
    () => {
      fc.assert(
        fc.property(noteText, kindArb, ([text], to) => {
          const linesOf = (t: string) => {
            const m = frontBlock(t);
            return m ? m[1]!.split(/\r?\n/).filter((l) => !OWNED.test(l) && /^\S/.test(l)) : [];
          };
          const out = turnInto(text, to, ctx);
          expect(linesOf(out)).toEqual(linesOf(text));
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );
});

describe("findings", () => {
  it("F-01 (#824) a project the app made, turned into a note and back, is the same file", () => {
    /* Fixed by #824: the line says `kind: note` where it was, above `state:`; before, it was taken out and came
       back at the end of the block. */
    const made = projectText("Launch", { target: "2027-01-01" }, "Goal");
    expect(turnInto(turnInto(made, "note", ctx), "project", ctx)).toBe(made);
  });

  it("F-01b (#824) a hand-written task whose kind line is not right above number: comes back the same", () => {
    /* Fixed by #824 the same way; and `kind: Task` comes back `Task` (P2b). */
    const task = "---\nkind: task\nstate: todo\nnumber: 4\n---\n";
    expect(turnInto(turnInto(task, "note", ctx), "task", ctx)).toBe(task);
  });

  it("F-02 (#822) a task whose block also holds a comment, turned into a note, keeps its frontmatter", () => {
    const task = "---\nkind: task\n# from my template\n---\nBody\n";
    /* Fixed by #822: the line says `kind: note`, so the block is still one; before, `---\n# from my template\n---`
       was no block, and the comment was a heading in the note. */
    const out = turnInto(task, "note", ctx);
    expect(frontBlock(out)).not.toBeNull();
    expect(bodyOf(out, frontBlock(out))).toBe("Body\n");
  });
});

describe("more findings", () => {
  it("F-02b (#822) a task whose body opens with a rule, turned into a note, keeps its body as body", () => {
    const task = "---\nkind: task\n---\n---\nkey: value\n---\nText\n";
    /* Fixed by #822: the line says `kind: note` and the block stays, so the body's `---` pair stays the body's;
       before, the emptied block went and the pair was read as the frontmatter, `key: value` hidden. The block
       now reads `{kind: "note"}`, so what is held is that `key` is not read and the body is the same bytes. */
    const out = turnInto(task, "note", ctx);
    expect(readFront(out).data).not.toHaveProperty("key");
    expect(bodyOf(out, frontBlock(out))).toBe(bodyOf(task, frontBlock(task)));
  });
});
