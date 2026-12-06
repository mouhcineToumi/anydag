/**
 * PR16, SM-SAVE (#834): one model test for the load, edit, write, retry and conflict loop of the
 * note, the quiz and the table, in Node, with no browser.
 *
 * The model is three things: **what the file on the server holds** (`FakeServer`), **what the editor
 * shows** (`Store.shown()`, and the conflict view), and **what was typed** — every token the person
 * typed and has not given up with *Use theirs*. The person types into the form the way that kind's
 * form does (`qa/props/save/stores.ts`); other writers rewrite and delete the file between the steps;
 * each request is answered 200, 400, 404, 409 (with the merge succeeding or failing), 413, 5xx, or not
 * at all, in an order fast-check's scheduler chooses (`fc.scheduledModelRun`).
 *
 * The properties:
 *  P1 what was typed is never lost: each token is in the file, in the trash, on screen or in the
 *     conflict view — after every step;
 *  P2 every stop that is not "saved" shows the one form: when everything in flight has landed, the
 *     page is saved, or says it failed, asks about a conflict, or shows the file's problem card;
 *  P3 the editor never shows text the file does not hold without saying so: at a stop, a screen that
 *     differs from the file is one of those forms;
 *  P4 no state is entered and never left: with the server healthy again, a person who answers the
 *     conflict with *Keep mine* (or presses *Try again*) and types once more ends saved, or on the card
 *     of a file that is gone.
 *
 * The Calendar's event row, which saves once through `/__board/create`, is held to P1, P2 and P4 on the
 * same server further down; the findings the model made are at the foot, each the case it shrank to.
 */
import { readFileSync } from "node:fs";

import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";

import { finding } from "../finding";
import { LIMIT, runs } from "../runs";
import { ANSWERS, type AnswerKind, FakeServer, type Logged } from "./save/server";
import { makeEvent } from "../../src/ui/eventMake";
import { EventRowLoop, FORMS, type Store, storeOf } from "./save/stores";

const KINDS = ["quiz", "table", "note"] as const;
type Kind = (typeof KINDS)[number];

/** Three lines a writer can change, a blank line apart, so two changes to different lines merge. */
const START = "one\n\ntwo\n\nthree\n";
const LINES = 3;

const has = (text: string, token: string) => new RegExp(`(^|\\s)${token}(?=\\s|$)`).test(text);
/** A change to the `line`th line someone can write: a token at its end. */
const append = (line: number, token: string) => (text: string) => {
  const lines = text.split("\n");
  const at = lines.map((l, i) => (l.trim() ? i : -1)).filter((i) => i >= 0)[line % LINES];
  if (at === undefined) return text;
  lines[at] = `${lines[at]} ${token}`;
  return lines.join("\n");
};

interface Model {
  /** What the person typed and still means: every token, until *Use theirs* gives it up. */
  typed: Set<string>;
  n: number;
  steps: string[];
}
interface Real {
  store: Store;
  server: FakeServer;
}

/* ------------------------------------------------------------------------------------------------ */
/* The properties                                                                                    */

class Broken extends Error {
  readonly requests: Logged[];
  readonly steps: string[];
  /** Whether another writer had deleted the file. */
  readonly gone: boolean;
  /** Whether the screen showed exactly what the file held. */
  readonly same: boolean;
  constructor(
    readonly property: string,
    readonly kind: Kind,
    readonly stand: string,
    m: Model,
    r: Real,
    message: string,
  ) {
    super(message);
    this.requests = [...r.server.log];
    this.steps = [...m.steps];
    this.gone = r.server.text === null;
    this.same = r.store.shown() === r.server.text;
  }
}

function fail(p: string, why: string, m: Model, r: Real): never {
  throw new Broken(
    p,
    r.store.kind,
    r.store.stand(),
    m,
    r,
    `${p} ${why}\n  page: ${r.store.describe()}\n  screen: ${JSON.stringify(r.store.shown())}\n` +
      `  file: ${JSON.stringify(r.server.text)}\n  asking: ${JSON.stringify(r.store.asking())}\n` +
      `${trail(m.steps, r.server.log)}`,
  );
}

/** The steps a case took and the requests it made, for a failure's message. */
const trail = (steps: string[], log: Logged[]) =>
  `  steps: ${steps.join(" ")}\n  requests: ${log.map((l) => `${l.op}:${l.answer}→${l.status}`).join(" ")}`;

/** P1, after every step. */
function kept(m: Model, r: Real): void {
  const places = [r.server.text ?? "", ...r.server.trash, r.store.shown() ?? "", r.store.asking()?.mine ?? ""];
  const lost = [...m.typed].filter((t) => !places.some((p) => has(p, t)));
  /* A file another writer deleted takes what was typed since its last save with it — said, by the
     file's card or the failed line, is all a page can do (#583's expected behaviour). */
  if (lost.length && !(r.server.text === null && FORMS.includes(r.store.stand())))
    fail("P1", `typed ${lost.join(", ")} is nowhere: not in the file, the trash, the screen or the conflict view`, m, r);
}

/** P2 and P3, at a stop. */
function stopped(m: Model, r: Real): void {
  const stand = r.store.stand();
  if (stand !== "saved" && !FORMS.includes(stand))
    fail("P2", `the page stopped "${stand}", which is neither saved nor the one form`, m, r);
  const shown = r.store.shown();
  if (shown !== null && shown !== r.server.text && !FORMS.includes(stand))
    fail("P3", `the screen is not the file and the page says "${stand}"`, m, r);
}

/** P4, after the person answers what the page asks and types once more, against a healthy server. */
function left(m: Model, r: Real): void {
  const stand = r.store.stand();
  const gone = r.server.text === null && (stand === "problem" || stand === "deleted");
  const saved = stand === "saved" && r.store.shown() === r.server.text;
  if (!gone && !saved && stand !== "conflict") fail("P4", `with the server healthy the page stays "${stand}"`, m, r);
}

/* ------------------------------------------------------------------------------------------------ */
/* The steps                                                                                         */

type Step = fc.AsyncCommand<Model, Real>;

const step = (label: string, run: (m: Model, r: Real) => void): Step => ({
  check: () => true,
  run: async (m, r) => {
    m.steps.push(label);
    run(m, r);
    kept(m, r);
  },
  toString: () => label,
});

/** The person types a token at the end of a line, if the form is there to type into. */
const type = (line: number) =>
  step(`type(${line})`, (m, r) => {
    if (!r.store.canType()) return;
    const token = `m${++m.n}`;
    r.store.type(append(line, token));
    m.typed.add(token);
  });
/** Another writer changes a line of the file. */
const outside = (line: number) => step(`outside(${line})`, (m, r) => r.server.outside(append(line, `o${++m.n}`)));
/** Another writer deletes the file, or renames it away. */
const remove = () => step("delete", (_, r) => r.server.remove());
const keepMine = () => step("keepMine", (_, r) => r.store.asking() && r.store.keepMine());
const useTheirs = () =>
  step("useTheirs", (m, r) => {
    const asking = r.store.asking();
    if (!asking) return;
    /* The person gives up what the other writer's text does not hold. */
    for (const t of m.typed) if (!has(asking.theirs, t)) m.typed.delete(t);
    r.store.useTheirs();
  });
/** Time passes: the debounce, a retry's backoff. */
const tick = (ms: number) => step(`tick(${ms})`, () => vi.advanceTimersByTime(ms));

const steps = fc.commands(
  [
    fc.nat(LINES - 1).map(type),
    fc.nat(LINES - 1).map(type),
    fc.nat(LINES - 1).map(outside),
    fc.constant(null).map(remove),
    fc.constant(null).map(keepMine),
    fc.constant(null).map(useTheirs),
    fc.constantFrom(50, 250, 1_000, 16_000).map(tick),
    fc.constantFrom(50, 250, 1_000, 16_000).map(tick),
  ],
  { maxCommands: 14 },
);
const answers = fc.array(fc.constantFrom<AnswerKind>("ok", "ok", ...ANSWERS), { maxLength: 6 });

/* ------------------------------------------------------------------------------------------------ */
/* The run                                                                                           */

/** Until nothing is in flight and no timer is set: every answer released, every retry run. */
async function settle(s: fc.Scheduler): Promise<void> {
  for (let i = 0; i < 500; i++) {
    await new Promise((r) => setImmediate(r));
    if (s.count() > 0) await s.waitIdle();
    else if (vi.getTimerCount() > 0) vi.advanceTimersToNextTimer();
    else return;
  }
  throw new Error("the page never stops: a timer or a request every time");
}

async function model(kind: Kind, s: fc.Scheduler, list: Iterable<Step>, planned: AnswerKind[]): Promise<void> {
  const server = new FakeServer(s, START, [...planned]);
  const store = storeOf(kind);
  server.feed = (sha1) => store.feed(sha1);
  vi.stubGlobal("fetch", server.fetch);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    /* The page opens on the file, the server answering truthfully. */
    server.healthy = true;
    store.open();
    await settle(s);
    server.healthy = false;
    const m: Model = { typed: new Set(), n: 0, steps: [] };
    const r: Real = { store, server };
    await fc.scheduledModelRun(s, () => ({ model: m, real: r }), list);
    /* A stop: every request answered, as drawn, every timer run. */
    await settle(s);
    kept(m, r);
    stopped(m, r);
    /* The server is healthy again; the person answers the question, if there is one, and types once more. */
    server.healthy = true;
    if (store.asking()) store.keepMine();
    if (store.stand() === "problem") store.retry();
    await settle(s);
    if (store.canType()) {
      store.type(append(0, "last"));
      m.typed.add("last");
      m.steps.push("type(last)");
    }
    await settle(s);
    kept(m, r);
    left(m, r);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/* ------------------------------------------------------------------------------------------------ */
/* The findings the property runs past                                                               */

/**
 * A failure that is a filed finding, told by what it looks like, so the property goes on looking for
 * the others (`qa/README.md`, *A counterexample*, step 4): a case that breaks a property the way a
 * held finding does is skipped with `fc.pre`. Each is taken out when its finding is fixed.
 * `QA_SAVE_FIND=<finding>` holds every one but that one, to see a case of it shrunk.
 */
const puts = (e: Broken) => e.requests.filter((l) => l.op === "put").map((l) => l.status);
/** #588's look: a note's *Keep mine* that met a 409, and the person's text gone with it. */
const midConflict = (e: Broken) =>
  e.kind === "note" && e.property === "P1" && e.steps.includes("keepMine") && puts(e).at(-1) === 409;
/** A merge that landed: a 409, then the merged text written. */
const merged = (e: Broken) => puts(e).some((st, i, all) => st === 409 && all[i + 1] === 200);

const HELD: { finding: string; holds(e: Broken): boolean }[] = [
  {
    /* #583: a quiz or table save refused with a 4xx that is not a 409 leaves the page saving for good,
       and the feed's delete is dropped while a change is pending, a conflict included. */
    finding: "#583",
    holds: (e) =>
      e.kind !== "note" &&
      ((e.stand === "saving" && (e.gone || puts(e).some((st) => st === 400 || st === 413))) || (e.gone && e.stand === "saved")),
  },
  {
    /* #584: while a quiz's or table's conflict bar is up, what is typed is not drawn, and the quiz builds
       the next edit from the text that is. */
    finding: "#584",
    holds: (e) => e.kind !== "note" && e.property === "P1" && e.stand === "conflict",
  },
  {
    /* #588: an outside write while a note's conflict is unanswered is adopted over the person's text, and
     *Keep mine* then meets a 409 and drops the question. */
    finding: "#588",
    holds: midConflict,
  },
  {
    /* #450: a note deleted while its save is out ends on "could not be saved, tried again with the next
       one" instead of the deleted notice, and takes edits that every save then refuses. */
    finding: "#450",
    holds: (e) => e.kind === "note" && e.gone && e.stand === "failed" && puts(e).includes(404),
  },
  {
    /* F-12 (#884): the note's merge adopts the merged text over whatever was typed while the save was out. */
    finding: "F-12",
    holds: (e) => e.kind === "note" && e.property === "P1" && merged(e),
  },
  {
    /* F-13 (#885): an outside write whose read gets no answer leaves the note on the old text, saying nothing. */
    finding: "F-13",
    holds: (e) =>
      e.kind === "note" && e.property === "P3" && e.requests.slice(1).some((l) => l.op === "get" && l.answer !== "ok"),
  },
  {
    /* F-14 (#886): a note save that lands through the merge leaves an earlier failure's notice up. */
    finding: "F-14",
    holds: (e) => e.kind === "note" && e.stand === "failed" && e.same && merged(e),
  },
  {
    /* F-15 (#887): after a save that failed and is not retried — a 400 or 413, or a merge whose second write met
       another 409 — an outside write is adopted over the note's unsaved text. */
    finding: "F-15",
    holds: (e) => e.kind === "note" && e.property === "P1" && e.stand === "failed" && !midConflict(e),
  },
  {
    /* F-16 (#888): *Use theirs* takes the other writer's text as it was when the conflict was raised, not as the
       file holds it now, and the page then says nothing (all three kinds). */
    finding: "F-16",
    holds: (e) => e.property === "P3" && e.stand === "saved" && !e.gone && e.steps.includes("useTheirs"),
  },
];

describe.each(KINDS)("SM-SAVE, the %s", (kind) => {
  it(
    "holds P1–P4 over every order of answers, outside writes and edits",
    async () => {
      await fc.assert(
        fc.asyncProperty(fc.scheduler(), steps, answers, (s, list, planned) =>
          model(kind, s, list, planned).catch((e: unknown) => {
            if (e instanceof Broken && HELD.some((h) => h.finding !== process.env.QA_SAVE_FIND && h.holds(e))) fc.pre(false);
            throw e;
          }),
        ),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );
});

/* ------------------------------------------------------------------------------------------------ */
/* The event row                                                                                     */

/**
 * #611 was the New event card closing on a refused create. #809 replaced the card with the event row,
 * which saves once, through `/__board/create`, not through the loop above; the same server, scheduler
 * and properties hold it: what was typed is in a made file or still in the row (P1), a stop is the
 * row made and closed, or the row with the server's sentence under it (P2), and with the server
 * healthy a second Enter makes the event (P4).
 */
interface RowModel {
  /** The words the row holds as the person last typed them. */
  meant: string | null;
  n: number;
  steps: string[];
}
interface RowReal {
  row: EventRowLoop;
  server: FakeServer;
}

function rowFail(p: string, why: string, m: RowModel, r: RowReal): never {
  throw new Error(
    `${p} ${why}\n  row: ${r.row.describe()}\n  made: ${JSON.stringify([...r.server.made])}\n` + trail(m.steps, r.server.log),
  );
}

/** P1 for the row: the words are in the row, or in a file it made. */
function rowKept(m: RowModel, r: RowReal): void {
  if (m.meant === null) return;
  const token = m.meant.split(" ").at(-1) as string;
  const places = [r.row.row?.words ?? "", ...r.server.made.values()];
  if (!places.some((p) => has(p, token))) rowFail("P1", `typed "${m.meant}" is in no file and not in the row`, m, r);
}

const rowStep = (label: string, run: (m: RowModel, r: RowReal) => void): fc.AsyncCommand<RowModel, RowReal> => ({
  check: () => true,
  run: async (m, r) => {
    m.steps.push(label);
    run(m, r);
    rowKept(m, r);
  },
  toString: () => label,
});
const rowSteps = fc.commands(
  [
    fc.constant(null).map(() =>
      rowStep("type", (m, r) => {
        if (!r.row.canType()) return;
        m.meant = `Launch m${++m.n}`;
        r.row.type(m.meant);
      }),
    ),
    fc.constant(null).map(() => rowStep("enter", (_, r) => void r.row.make())),
  ],
  { maxCommands: 8 },
);

describe("SM-SAVE, the event row", () => {
  it(
    "#611: a refused create keeps the row and its words, and says why (the card is now the row, #809)",
    async () => {
      await fc.assert(
        fc.asyncProperty(fc.scheduler(), rowSteps, answers, async (s, list, planned) => {
          const server = new FakeServer(s, "", [...planned]);
          vi.stubGlobal("fetch", server.fetch);
          try {
            const r: RowReal = { row: new EventRowLoop((event) => makeEvent(event)), server };
            const m: RowModel = { meant: null, n: 0, steps: [] };
            await fc.scheduledModelRun(s, () => ({ model: m, real: r }), list);
            await s.waitIdle();
            rowKept(m, r);
            const stand = r.row.stand();
            if (stand !== "saved" && stand !== "failed") rowFail("P2", `the row stopped "${stand}"`, m, r);
            server.healthy = true;
            if (r.row.row && m.meant !== null) {
              m.steps.push("enter(last)");
              void r.row.make();
              await s.waitIdle();
            }
            rowKept(m, r);
            if (m.meant !== null && r.row.row)
              rowFail("P4", "with the server healthy the row still has not made its event", m, r);
          } finally {
            vi.unstubAllGlobals();
          }
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );
});

/* ------------------------------------------------------------------------------------------------ */
/* The copies, pinned                                                                                */

/**
 * The lines `NoteLoop` and `EventRowLoop` copy (`qa/props/save/stores.ts`), and the lines of each
 * form the quiz and table adapters model. The note's loop and the event row live in components with
 * no seam that runs without a DOM (F-17, #889), so the model runs copies of them; a copy is only worth what
 * it still copies. A change to one of these lines fails here: bring the copy into step, and then see
 * which finding the change fixed.
 */
const PINS: Record<string, string[]> = {
  "src/ui/NoteView.tsx": [
    /* putNote and fetchNote */
    "if (r.status === 409) return { ok: false, conflict: (await r.json()) as { text: string; base: string } };",
    "if (!r.ok) return { ok: false, retry: r.status >= 500 };",
    'if (r.status === 404) return { ok: false, problem: { reason: "missing" }, again: false };',
    /* flush */
    "if (text === h.text) return;",
    "const retry = !p.ok && p.retry === true && !leaving;",
    'setStatus({ kind: "failed", retrying: retry });',
    "if (!retry || timer.current) return;",
    "timer.current = setTimeout(() => void again.current(false), wait);",
    "const put = await putNote(name, text, h.base, leaving);",
    'setStatus((st) => (st.kind === "failed" ? { kind: "ready" } : st));',
    "if (!put.conflict) return failed(put);",
    "const merged = merge3(h.text, text, theirs.text);",
    'setStatus({ kind: "conflict", theirs: heldOf(theirs.text, theirs.base), mine: text });',
    "const second = await putNote(name, merged, theirs.base);",
    "if (!second.ok) return failed(second);",
    "adopt(merged, second.base);",
    /* adopt: the editor is made to hold the new body, whatever was typed into it */
    "const next = plan(l, ed.document(), h.body);",
    "ed.apply(next.steps);",
    /* onChange */
    "if (applying.current) return;",
    "timer.current = setTimeout(() => void flush(false), WRITE_AFTER_MS);",
    /* the onNote listener */
    'if (change.sha1 === null) return setStatus({ kind: "deleted" });',
    "if (change.sha1 === held.current?.base) return;",
    "if (timer.current || writing.current) return;",
    "if (!got.ok || got.base === held.current?.base) return;",
    "adopt(got.text, got.base);",
    /* keepMine and takeTheirs */
    "const put = await putNote(nameRef.current, status.mine, status.theirs.base);",
    'if (!put.ok) return setStatus({ kind: "failed", retrying: false });',
    "openText(status.mine, put.base);",
    "openText(status.theirs.text, status.theirs.base);",
    /* what takes typing */
    'editable={!locked && status.kind !== "conflict" && status.kind !== "deleted"}',
  ],
  "src/note/markdown.ts": [
    /* plan: a block somebody typed into is not intact, so it is taken out and the new body's put in */
    "const intact = new Set(",
    "const gone = oldTop.filter((id) => !keptIds.has(id));",
  ],
  "src/ui/EventRow.tsx": [
    "const type = useCallback((words: string) => setRow((was) => was && { ...was, words, problem: null }), []);",
    "if (!was || was.busy) return;",
    "const event = typedEvent(was.words, was.day, was.last);",
    "setRow({ ...was, busy: true, problem: null });",
    "const made = await makeEvent(event, page.current.home);",
    'if ("error" in made) setRow((r) => (r?.seq === was.seq ? { ...r, busy: false, problem: made.error } : r));',
    "readOnly={row.busy}",
  ],
  /* The quiz editor is drawn while the conflict bar is up, and builds each edit from the hook's \`text\`. */
  "src/App.tsx": ["<QuizEditor name={name} scheme={scheme} text={file.text} onChange={file.change}"],
  "src/ui/quiz/Editor.tsx": ["onCommit={(md) => onChange(setDescription(text, md))}"],
  "src/ui/table/TablePage.tsx": [
    "latest.current = file.text;",
    "const before = latest.current;",
    "latest.current = next;",
    'const ready = file.state.status === "ready" || file.state.status === "conflict";',
  ],
};

describe("the copies the model runs", () => {
  const flat = (text: string) => text.replace(/\s+/g, " ");
  for (const [file, lines] of Object.entries(PINS))
    it(`still copy ${file}`, () => {
      const source = flat(readFileSync(new URL(`../../${file}`, import.meta.url), "utf8"));
      for (const line of lines) expect(source, `${file} no longer has: ${line}`).toContain(flat(line));
    });
});

/* ------------------------------------------------------------------------------------------------ */
/* The findings                                                                                      */

/**
 * The scheduler a shrunk case printed (`schedulerFor()` with its task numbers), as an ordering, and
 * then every task still to come in the order it was scheduled — so the same case runs on, the same
 * way every time, once the bug is fixed and the run goes past where it used to break.
 */
function order(...ids: number[]): fc.Scheduler {
  const max = Math.max(...ids);
  const rest = Array.from({ length: max }, (_, i) => i + 1).filter((i) => !ids.includes(i));
  return fc.schedulerFor([...ids, ...rest, ...Array.from({ length: 500 }, (_, i) => max + 1 + i)]);
}

/**
 * A finding: the model run on the case it shrank to, written out. It throws while the bug is there,
 * with the property the bug breaks. Anything else — the property holding, or the replay failing some
 * other way — returns, so the `it.fails` goes red and says which.
 */
async function replay(property: string, kind: Kind, s: fc.Scheduler, list: Step[], planned: AnswerKind[] = []) {
  try {
    await model(kind, s, list, planned);
  } catch (e) {
    if (e instanceof Broken && e.property === property) throw e;
    console.error(`the case no longer breaks ${property} the way it was filed:`, e);
  }
}

describe("findings", () => {
  for (const kind of ["quiz", "table"] as const) {
    finding("SM-SAVE", 583, `a ${kind} whose file is deleted while its save is out stops saying it is saving`, () =>
      /* P2: the put is answered 404 and the page stays "ready, saving" for good. */
      replay("P2", kind, order(1, 2, 3, 4, 5, 6, 7, 8), [type(0), remove()]),
    );
    finding("SM-SAVE", 584, `what is typed into a ${kind} while its conflict bar is up is drawn`, () =>
      /* P1: the edit goes into the controller's hidden \`mine\`; the screen keeps the conflict's text. */
      replay("P1", kind, order(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), [type(0), outside(0), tick(16_000), type(0)]),
    );
    finding("F-16", 888, `Use theirs on a ${kind} takes the file as it is now, not as it was at the conflict`, () =>
      /* P3: another write after the conflict was raised; *Use theirs* draws the older text and says "saved". */
      replay("P3", kind, order(1, 2, 3, 4, 5, 6, 8, 7, 9, 10, 11, 12, 13, 14, 15), [
        type(1),
        outside(1),
        tick(250),
        outside(0),
        useTheirs(),
      ]),
    );
  }
  finding("SM-SAVE", 588, "an outside write while a note's conflict is unanswered keeps the person's text", () =>
    /* P1: the second outside write is adopted over the editor, and *Keep mine* meets a 409. */
    replay("P1", "note", order(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 14, 16, 17), [
      type(0),
      outside(0),
      tick(250),
      outside(0),
      keepMine(),
    ]),
  );
  finding("SM-SAVE", 450, "a note deleted while its save is out says it was deleted", () =>
    /* P4: the save's 404 replaces "deleted" with "tried again with the next one", and every next save 404s. */
    replay("P4", "note", order(1, 2, 3, 4, 5, 6, 7, 8, 9), [type(0), remove()]),
  );
  finding("F-12", 884, "what is typed into a note while a save that merges is out is kept", () =>
    /* P1: the merge's \`adopt\` puts the merged text over the editor, and m3 was typed after the save left. */
    replay("P1", "note", order(1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 7, 13, 14), [type(1), tick(1_000), outside(0), type(0)]),
  );
  finding("F-13", 885, "a note whose re-read after an outside write fails says it may be out of date", () =>
    /* P3: the third outside write's read is answered 500; the note keeps the second's text and says nothing. */
    replay(
      "P3",
      "note",
      order(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14),
      [outside(0), outside(0), outside(0)],
      ["ok", "ok", "500"],
    ),
  );
  finding("F-14", 886, "a note save that lands through the merge takes back the failed notice", () =>
    /* P4: a lost answer, then a 400; the next save merges and lands, and "could not be saved" stays up. */
    replay("P4", "note", order(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), [type(1), useTheirs()], ["lost", "400"]),
  );
  finding("F-15", 887, "an outside write after a note save failed keeps the person's unsaved text", () =>
    /* P1: the save is refused 413; the next outside write is adopted over m2, which no save holds. */
    replay(
      "P1",
      "note",
      order(1, 2, 3, 4, 6, 5, 8, 7, 9, 10, 11, 12, 13, 15, 16, 14, 17),
      [outside(0), type(0), tick(16_000), outside(0), tick(50)],
      ["ok", "413"],
    ),
  );
  finding("F-16", 888, "Use theirs on a note takes the file as it is now, not as it was at the conflict", () =>
    /* P3: the outside write during the conflict is adopted (#588), and *Use theirs* goes back to the older text. */
    replay("P3", "note", order(1, 2, 3, 4, 5, 6, 8, 9, 7, 10, 11, 12, 13, 14, 15, 17, 16, 18), [
      type(2),
      outside(2),
      tick(16_000),
      tick(50),
      outside(0),
      useTheirs(),
    ]),
  );
});
