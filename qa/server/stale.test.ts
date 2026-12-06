/**
 * PR14 — a stale write is always a 409 (promise P4, #837). A document has two writers and neither
 * can take a lock: the person on the page and an agent. So a write carries the `base` it was made
 * from, and one whose base the file no longer has is refused with the text that won — never a
 * silent overwrite.
 *
 * Each case is a document of one family (a task, an event, a board, a table, a quiz, a note, a
 * project, the kept views) and two writes to it from the routes that write it, each with the base
 * it was read at, or none where the route takes none. The two are run three times, each on a fresh
 * server seeded the same:
 *
 *  - **at once** (`Promise.all`), as two writers do;
 *  - **A then B**, and **B then A**, one after the other.
 *
 * and the property says:
 *
 *  - S1 one after the other, a write whose base was read before the other write changed the file is a
 *    `409` whose `base` and `text` are the file as the other write left it, and it writes nothing;
 *  - S2 at once, the two answer as one of the two orders does and leave the vault as it does: no write
 *    is lost to the other, and no stale one lands — F-04 (#820) is this class across two files;
 *  - nothing answers a 5xx.
 */
import { createHash } from "node:crypto";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { BOARD, QUIZ, readText, TABLE } from "../../test/server/helpers";
import { finding } from "../finding";
import { LIMIT, runs } from "../runs";
import { type Answer, BARE, server, type Server } from "./harness";
import { comparable as comparableBytes, namesEveryWrite, vaultBytes } from "./routes";

const sha1 = (text: string): string => createHash("sha1").update(text, "utf8").digest("hex");

/** A write: its route, its query, and its body made with the base it was read at (or `null`, none). */
interface Write {
  label: string;
  route: string;
  query?: string;
  body(base: string | null): Record<string, unknown>;
  /** Whether it carries `base`: a route that takes one, and this write sent it. */
  based: boolean;
}

const w = (label: string, route: string, body: Record<string, unknown>, query?: string): Write => ({
  label,
  route,
  ...(query ? { query } : {}),
  body: () => body,
  based: false,
});

/** A write of a route that takes a `base`: sent with the one read before either write, or with none. */
const withBase = (label: string, route: string, body: Record<string, unknown>, query?: string) =>
  fc.boolean().map(
    (based): Write => ({
      label: `${label}${based ? " (base)" : ""}`,
      route,
      ...(query ? { query } : {}),
      body: (base) => (based ? { ...body, base } : body),
      based,
    }),
  );

/** A family: the vault each case starts from, the document the two writes are to, and its writes. */
interface Family {
  seed: Record<string, string>;
  /** The file, from the vault's root, whose base the writes carry. */
  file: string;
  writes: fc.Arbitrary<Write>;
}

const TASK = "---\ntitle: Ship it\nkind: task\nnumber: 1\nstate: todo\n---\nThe task, ünïcödé.\n";
const OTHER = "---\ntitle: Other\nkind: task\nnumber: 2\nstate: todo\n---\n";
const PROJECT = "---\ntitle: Launch\nkind: project\nstate: active\nmilestones: [Alpha, Beta]\n---\nThe goal.\n";
const NOTE = "---\ntitle: Notes\ntags: [web]\n---\n# Notes\n\nA paragraph.\n";
const SERIES =
  "---\ntitle: Weekly review\nkind: event\nstart: 2026-12-04T17:30+09:00\nend: 2026-12-04T18:00+09:00\nwhere: Room 4\nrepeat: weekly\nuntil: 2027-03-26\n---\nAgenda.\n";
const VIEWS = '{\n  "v1": {\n    "name": "Mine",\n    "layout": "list"\n  }\n}\n';

/** What every document's family shares: its title, its tags, moved, copied, made again under its name, and its folder. */
function common(name: string, kind: string, folder: string | null): fc.Arbitrary<Write>[] {
  return [
    fc.constantFrom("Renamed", "Another title").map((title) => w(`retitle ${title}`, "/__board/retitle", { name, kind, title })),
    fc.constantFrom("web", "site").map((tag) => w(`tag ${tag}`, "/__board/tags/apply", { name, kind, add: [tag] })),
    fc.constant(w("untag web", "/__board/tags/apply", { name, kind, remove: ["web"] })),
    fc.constant(w("tag rename", "/__board/tags/rename", { from: "web", to: "site" })),
    fc.constant(w("tag delete", "/__board/tags/delete", { tag: "web" })),
    fc.constant(w("rename", "/__board/rename", { name, kind, to: `${name}-moved` })),
    fc.constant(w("duplicate", "/__board/duplicate", { name, kind, to: `${name}-copy` })),
    fc.constant(w("delete", "/__board/delete", { name, kind })),
    fc.constant(w("create", "/__board/create", { name, kind, text: "" })),
    ...(folder
      ? [
          fc.constant(w("mvdir", "/__board/mvdir", { name: folder, to: `${folder}-moved` })),
          fc.constant(w("rmdir", "/__board/rmdir", { name: folder, recursive: true })),
        ]
      : []),
  ];
}

const put = (name: string, kind: string, texts: string[]) =>
  fc
    .constantFrom(...texts)
    .chain((text) => withBase(`put ${JSON.stringify(text.slice(-12))}`, "/__board/put", { text }, `name=${name}&kind=${kind}`));

const turn = (name: string, kinds: string[]) =>
  fc.constantFrom(...kinds).chain((to) => withBase(`turn ${to}`, "/__board/turn", { name, to }));

const FAMILIES: Record<string, Family> = {
  task: {
    seed: { "Tasks/t.md": TASK, "Tasks/u.md": OTHER, "Projects/Launch.md": PROJECT },
    file: "Tasks/t.md",
    writes: fc.oneof(
      put("Tasks/t", "note", [TASK.replace("The task", "Rewritten"), TASK.replace("todo", "done")]),
      turn("Tasks/t", ["note", "event", "project"]),
      fc.constantFrom("claude", "codex").chain((who) => withBase(`take ${who}`, "/__board/task/take", { name: "Tasks/t", who })),
      withBase("back", "/__board/task/back", { name: "Tasks/t", text: "Done the thing." }),
      fc
        .constantFrom<Record<string, unknown>>(
          { state: "done" },
          { state: "in-progress" },
          { priority: "high" },
          { due: "2026-12-24" },
          { start: "2026-12-10" },
          { who: "claude" },
          { project: "Launch" },
          { project: "Launch", milestone: "Alpha" },
          { kind: null },
        )
        .map((change) => w(`task ${JSON.stringify(change)}`, "/__board/task", { name: "Tasks/t", ...change })),
      fc
        .constantFrom<Record<string, unknown>>(
          { week: "2026-W50" },
          { day: "2026-12-09" },
          { week: null },
          { state: "backlog", week: null },
        )
        .map((plan) => w(`plan ${JSON.stringify(plan)}`, "/__board/task/plan", { name: "Tasks/t", ...plan })),
      fc.constantFrom("A line.", "Another.").map((text) => w(`log ${text}`, "/__board/task/log", { name: "Tasks/t", text })),
      fc.constantFrom(2, null).map((parent) => w(`parent ${parent}`, "/__board/task/parent", { name: "Tasks/t", parent })),
      fc.constantFrom(2, null).map((by) => w(`blocked-by ${by}`, "/__board/task/blocked-by", { name: "Tasks/t", by })),
      ...common("Tasks/t", "note", "Tasks"),
    ),
  },
  event: {
    seed: { "Events/e.md": SERIES },
    file: "Events/e.md",
    writes: fc.oneof(
      put("Events/e", "note", [SERIES.replace("Agenda", "Minutes"), SERIES.replace("Room 4", "Room 5")]),
      turn("Events/e", ["note", "task"]),
      fc
        .constantFrom<Record<string, unknown>>(
          { where: "Room 9" },
          { start: "2026-12-04T18:30+09:00", end: "2026-12-04T19:00+09:00" },
          { remind: "30m" },
          { repeat: "daily" },
          { repeat: null },
          { until: "2027-01-29" },
          { skip: ["2026-12-25"] },
        )
        .chain((change) => withBase(`event ${JSON.stringify(change)}`, "/__board/event", { name: "Events/e", ...change })),
      fc
        .constantFrom<Record<string, unknown>>(
          { date: "2026-12-11", where: "Elsewhere" },
          { date: "2026-12-18", start: "2026-12-18T19:00+09:00", end: "2026-12-18T19:30+09:00" },
        )
        .chain((change) =>
          withBase(`occurrence ${JSON.stringify(change)}`, "/__board/event/occurrence", { name: "Events/e", ...change }),
        ),
      ...common("Events/e", "note", "Events"),
    ),
  },
  board: {
    seed: { "b.board.md": BOARD },
    file: "b.board.md",
    writes: fc.oneof(
      put("b", "board", [BOARD.replace("hi", "hello"), `${BOARD}\n\`\`\`md {#two}\nmore\n\`\`\`\n`]),
      fc
        .constantFrom<Record<string, unknown>[]>(
          [{ id: "one", body: "changed" }],
          [{ id: "one", attrs: { x: 40, y: 80 } }],
          [{ insert: "```md {#two}\nnew\n```", after: "one" }],
          [{ meta: { title: "Patched" } }],
          [{ id: "one", remove: true }],
        )
        .chain((ops) => withBase(`patch ${JSON.stringify(ops)}`, "/__board/patch", { ops }, "name=b")),
      ...common("b", "board", null),
    ),
  },
  table: {
    seed: { "t.table.md": TABLE },
    file: "t.table.md",
    writes: fc.oneof(
      put("t", "table", [TABLE.replace("Acme", "Globex")]),
      fc
        .constantFrom<Record<string, unknown>[]>(
          [{ op: "cell", tab: "deals", row: "racme", column: "name", value: "Initech" }],
          [{ op: "addRow", tab: "deals", values: { name: "Hooli" }, id: "rhooli" }],
          [{ op: "addColumn", tab: "deals", name: "Size", id: "size" }],
          [{ op: "removeRow", tab: "deals", row: "racme" }],
          [{ op: "setTab", tab: "deals", name: "Leads" }],
        )
        .chain((ops) => withBase(`table ${JSON.stringify(ops)}`, "/__board/table", { name: "t", ops })),
      ...common("t", "table", null),
    ),
  },
  quiz: {
    seed: { "q.quiz.md": QUIZ },
    file: "q.quiz.md",
    writes: fc.oneof(
      put("q", "quiz", [QUIZ.replace("One?", "Uno?")]),
      fc
        .constantFrom<Record<string, unknown>[]>(
          [{ op: "set", markdown: "## Three? {#q3}\n- [x] y\n- [ ] n\n" }],
          [{ op: "set", markdown: "## One again? {#q1}\n- [ ] y\n- [x] n\n" }],
          [{ op: "remove", id: "q1" }],
        )
        .chain((ops) => withBase(`quiz ${JSON.stringify(ops)}`, "/__board/quiz", { name: "q", ops })),
      ...common("q", "quiz", null),
    ),
  },
  note: {
    seed: { "Notes/a.md": NOTE },
    file: "Notes/a.md",
    writes: fc.oneof(
      put("Notes/a", "note", [NOTE.replace("A paragraph", "Another paragraph"), "# Bare\n"]),
      turn("Notes/a", ["task", "event", "project"]),
      ...common("Notes/a", "note", "Notes"),
    ),
  },
  project: {
    seed: { "Projects/Launch.md": PROJECT, "Tasks/t.md": TASK.replace("state: todo", "state: todo\nproject: Launch") },
    file: "Projects/Launch.md",
    writes: fc.oneof(
      put("Projects/Launch", "note", [PROJECT.replace("The goal", "A new goal")]),
      fc
        .constantFrom<Record<string, unknown>>(
          { state: "paused" },
          { state: "done" },
          { target: "2027-01-15" },
          { milestones: ["Alpha"] },
          { milestones: ["Alpha", "Beta", "Gamma"] },
        )
        .map((change) => w(`project ${JSON.stringify(change)}`, "/__board/project", { name: "Projects/Launch", ...change })),
      fc.constant(w("project rename", "/__board/project/rename", { name: "Projects/Launch", to: "Liftoff" })),
      fc.constant(w("project create", "/__board/project/create", { title: "Launch", folder: "Projects" })),
      ...common("Projects/Launch", "note", "Projects"),
    ),
  },
  views: {
    seed: { ".anydag/views.json": VIEWS },
    file: ".anydag/views.json",
    /* Every write of the kept views takes a base: there is no write of them without one. */
    writes: fc.oneof(
      fc.constantFrom("Theirs", "Ours").map((name) => keepView(`keep new ${name}`, { name, view: { layout: "board" } })),
      fc.constant(keepView("keep v1", { id: "v1", view: { layout: "board" } })),
      fc.constant(keepView("rename v1", { id: "v1", name: "Renamed" }, "/__board/views/rename")),
      fc.constant(keepView("remove v1", { id: "v1" }, "/__board/views/remove")),
    ),
  },
};

function keepView(label: string, body: Record<string, unknown>, route = "/__board/views/keep"): Write {
  return { label, route, body: (base) => ({ ...body, base }), based: true };
}

/* -- the routes this property runs, and the ones it leaves out ---------------------------------- */

const RUN = [
  ...[
    "put",
    "patch",
    "turn",
    "task",
    "task/take",
    "task/back",
    "task/plan",
    "task/log",
    "task/parent",
    "task/blocked-by",
    "event",
    "event/occurrence",
    "table",
    "quiz",
    "project",
    "project/rename",
    "project/create",
    "retitle",
    "tags/apply",
    "tags/rename",
    "tags/delete",
    "rename",
    "duplicate",
    "delete",
    "create",
    "mvdir",
    "rmdir",
    "views/keep",
    "views/rename",
    "views/remove",
  ].map((r) => `POST /__board/${r}`),
];

const NOT_A_DOCUMENT =
  "writes no document of the vault — the app's or the window's own state, the home's index, or nothing at all — so there is no second writer of a file to be stale against";
const OUTSIDE =
  "reaches outside this process — a model run, a sync server, a calendar's host or the feedback relay — so two of them at once are not two writers of one file";

const LEFT_OUT: Record<string, string> = {
  "PUT /api/settings": `${NOT_A_DOCUMENT}; one writer, the page, replacing the whole bundle by design`,
  "PUT /api/vault/settings": `${NOT_A_DOCUMENT}; one writer, the page, replacing the whole bundle by design`,
  "PUT /api/tabs": `${NOT_A_DOCUMENT}; the window's tabs, replaced whole by the one window`,
  "PUT /api/graph-view": `${NOT_A_DOCUMENT}; the Graph page's view, replaced whole by the one window`,
  "POST /__board/components/delete":
    "a saved component is a board under `components/`: its writes are the board family's, run here",
  "POST /__board/llm/test": OUTSIDE,
  "POST /__board/generate": `${OUTSIDE}; it answers a draft and writes nothing`,
  "POST /api/practice": `${NOT_A_DOCUMENT}: answers are rows of the home's index, appended, never a text with a base`,
  "PUT /api/practice": `${NOT_A_DOCUMENT}: one number in the home's index`,
  "POST /api/vaults/open": `${NOT_A_DOCUMENT}: it opens a folder`,
  "POST /api/vaults/create": `${NOT_A_DOCUMENT}: it makes a folder outside any vault`,
  "POST /api/vaults/close": `${NOT_A_DOCUMENT}: it stops serving a vault`,
  "POST /__board/transfer":
    "moves a whole file between two open vaults, with no text and no base; a second vault per server is beyond this property's three",
  "POST /__board/from-template":
    "makes a new note from a template, numbered when its name is taken — `create`, which runs here, is the same write",
  "POST /__board/templates/starters":
    "writes the starter templates once, each only where none is: a new file each, never an edit of one",
  "POST /__board/task/number": `${NOT_A_DOCUMENT}: it counts in .anydag/tasks.json; numbers minted twice are I1 of qa/server/tasks-model.test.ts`,
  "POST /__board/diagnostics": `${NOT_A_DOCUMENT}: it reads a draft`,
  "POST /__board/task/hand": `${OUTSIDE}: it starts the Assistant on the task; its base is held by test/server/handoff.test.ts`,
  "POST /__board/trash/restore":
    "takes a trash entry's id, which only a delete answers, and puts a whole file back: no text, no base",
  "POST /__board/trash/delete": "deletes a trash entry for good: no document of the vault, no base",
  "POST /__board/trash/empty": "deletes every trash entry for good: no document of the vault, no base",
  "POST /__board/mkdir": "makes a folder and is idempotent: there is nothing in it to overwrite",
  "POST /__board/file": "an upload is a new attachment, numbered when its name is taken, never written over another",
  "POST /__board/asset": "a pasted picture is a new attachment beside the board; the board's own write is `patch`, run here",
  "POST /__board/upload": "a pasted picture is a new attachment; the note's own write is `put`, run here",
  "POST /__board/assets/sweep": "deletes legacy pictures no text names: a file is either named or not, with no text to be stale",
  "POST /__board/tags/color": `${NOT_A_DOCUMENT}: a tag's colour in .anydag, set whole`,
  "POST /api/calendars/add": OUTSIDE,
  "POST /api/calendars/read": OUTSIDE,
  "POST /api/calendars/remove": `${NOT_A_DOCUMENT}: it forgets a calendar in the home`,
  "POST /api/calendars/kept": `${NOT_A_DOCUMENT}: it reads how kept events stand`,
  "POST /__board/event/keep":
    "makes a new note from an outside calendar's event, which needs a calendar read from its host first",
  "POST /__board/event/kept":
    "moves a kept event to its outside event's time, which needs a calendar read from its host first; its base is held by test/server/kept-event.test.ts",
  "POST /__board/chat": `${OUTSIDE}; a chat is the home's record, not a document`,
  "POST /__board/chat/rename": `${NOT_A_DOCUMENT}: a chat's record in the home`,
  "POST /__board/chat/delete": `${NOT_A_DOCUMENT}: a chat's record in the home`,
  "POST /__board/chat/turn": OUTSIDE,
  "POST /__board/chat/stop": `${OUTSIDE}: it stops a running model turn`,
  "POST /__board/chat/approve": `${OUTSIDE}: it answers a running model turn`,
  "POST /__board/chat/grant": `${NOT_A_DOCUMENT}: a chat's grant in the home`,
  "POST /__board/chat/undo": "undoes a chat block's writes, which only a model turn makes",
  "POST /__board/chat/redo": "redoes a chat block's writes, which only a model turn makes",
  "POST /__board/chat/block": "answers only a chat's own MCP server during a running turn",
  "POST /__board/chat/access": "answers only a chat's own MCP server during a running turn",
  "POST /api/sync/pair": OUTSIDE,
  "POST /api/sync/link": OUTSIDE,
  "POST /api/sync/unlink": `${OUTSIDE}; sync is phase 2 (#840)`,
  "POST /api/sync/now": `${OUTSIDE}; sync is phase 2 (#840)`,
  "POST /api/sync/devices/revoke": OUTSIDE,
  "PUT /api/telemetry": `${NOT_A_DOCUMENT}: the person's consent, in the home`,
  "POST /api/telemetry/events": OUTSIDE,
  "POST /api/feedback": OUTSIDE,
};

/* -- running a pair ----------------------------------------------------------------------------- */

interface Ran {
  answers: Answer[];
  /** The vault after both, as compared: see `comparable`. */
  bytes: Record<string, string>;
}

const comparable = (s: Server): Record<string, string> => comparableBytes(s.env.root);

const send = (s: Server, x: Write, base: string) =>
  s.post(`${x.route}${x.query ? `?${x.query}` : ""}`, x.body(x.based ? base : null));

async function seeded(f: Family): Promise<Server> {
  const s = server({ env: BARE });
  for (const [file, text] of Object.entries(f.seed)) s.write(file, text);
  /* One read, so the listing has the seed before either write. */
  await s.get("/__board/list");
  return s;
}

const fileText = (s: Server, file: string): string | null => {
  try {
    return readText(s.env.root, file);
  } catch {
    return null;
  }
};

/** A then B, one after the other, and S1 for the second; `alone` is the vault after A only. */
async function inOrder(
  f: Family,
  first: Write,
  second: Write,
  base: string,
  open: Server[],
): Promise<Ran & { alone: Record<string, string> }> {
  const s = await seeded(f);
  open.push(s);
  const a = await send(s, first, base);
  const afterFirst = fileText(s, f.file);
  const bytesAfterFirst = vaultBytes(s.env.root);
  const alone = comparable(s);
  const b = await send(s, second, base);
  if (second.based && afterFirst !== null && sha1(afterFirst) !== base) {
    const said = `${first.label} changed ${f.file}, then ${second.label} with the base before it → ${b.status} ${JSON.stringify(b.body)}`;
    expect(b.status, said).toBe(409);
    expect(b.body, said).toMatchObject({ base: sha1(afterFirst), text: afterFirst });
    expect(vaultBytes(s.env.root), `${second.label}, refused as stale, wrote`).toEqual(bytesAfterFirst);
  }
  return { answers: [a, b], bytes: comparable(s), alone };
}

const statusesOf = (answers: Answer[]) => answers.map((a) => a.status);

/**
 * F-40: `/__board/event` checks its `base` once, before it writes through `recompute`, which redoes the
 * change on whatever text is there by then — so a write at once with it lands though its base went
 * stale. Held in its finding below; kept out of the run here, so S2 goes on looking for others.
 */
const eventRace = (a: Write, b: Write) => [a, b].some((x) => x.route === "/__board/event" && x.based);

/**
 * F-41: two writes at once that each rename a project — its title, or `project/rename` — leave its
 * tasks' `project:` lines naming the title the first gave it, which the project no longer has: each
 * rejoins the tasks from the title it read. Held in its finding below; kept out of the run here.
 */
const PROJECT_NAMING = ["/__board/retitle", "/__board/project/rename"];
const projectRace = (f: Family, a: Write, b: Write) =>
  f === FAMILIES.project && PROJECT_NAMING.includes(a.route) && PROJECT_NAMING.includes(b.route);

/**
 * F-42: a copy made at once with its folder's move or removal answers 404 — "no note" — though the
 * copy was made, and went with the folder. Held in its finding below; kept out of the run here.
 */
const copyRace = (a: Write, b: Write) =>
  [a, b].some((x) => x.route === "/__board/duplicate") &&
  [a, b].some((x) => x.route === "/__board/rmdir" || x.route === "/__board/mvdir");

async function pair(f: Family, a: Write, b: Write): Promise<void> {
  fc.pre(!eventRace(a, b) && !projectRace(f, a, b) && !copyRace(a, b));
  const base = sha1(f.seed[f.file]!);
  const open: Server[] = [];
  try {
    const x = await seeded(f);
    open.push(x);
    const both = await Promise.all([send(x, a, base), send(x, b, base)]);
    const atOnce: Ran = { answers: both, bytes: comparable(x) };
    const ab = await inOrder(f, a, b, base, open);
    const ba = await inOrder(f, b, a, base, open);
    for (const r of [atOnce, ab, ba])
      for (const answer of r.answers) expect(answer.status, JSON.stringify(answer.body)).toBeLessThan(500);
    /* A stale write at once is refused with the file as the winner left it. */
    const now = fileText(x, f.file);
    for (const [i, answer] of both.entries())
      if (answer.status === 409 && typeof answer.body === "object" && "base" in answer.body && now !== null)
        expect(answer.body, `${[a, b][i]!.label} refused at once`).toMatchObject({ base: sha1(now), text: now });
    /* S2: at once is one of the two orders — the answers each write got, and the vault. Or one write
       alone, the other refused at once with a 409 that wrote nothing: two writers meeting, told so,
       with nothing lost — what a write with no base may get when the server will not redo it. */
    const orders = [
      { name: "A then B", answers: statusesOf(ab.answers), bytes: ab.bytes },
      { name: "B then A", answers: statusesOf(ba.answers).reverse(), bytes: ba.bytes },
      { name: "A alone", answers: [ab.answers[0]!.status, 409], bytes: ab.alone },
      { name: "B alone", answers: [409, ba.answers[0]!.status], bytes: ba.alone },
    ];
    const like = orders.filter((o) => JSON.stringify(o.answers) === JSON.stringify(statusesOf(both)));
    const said =
      `${a.label} ‖ ${b.label}: at once ${statusesOf(both)}, ` +
      orders.map((o) => `${o.name} ${o.answers}`).join(", ") +
      `\nat once: ${JSON.stringify(both.map((r) => r.body))}`;
    expect(like.length, `${said}\nno order answers as the two did at once`).toBeGreaterThan(0);
    expect(
      like.map((o) => o.bytes),
      `${said}\nthe vault at once is neither order's`,
    ).toContainEqual(atOnce.bytes);
  } finally {
    for (const s of open) await s.close();
  }
}

describe("PR14: a stale write is always a 409", () => {
  it("names every write route of the document: run, or left out with why", () => {
    namesEveryWrite(RUN, LEFT_OUT);
  });

  for (const [family, f] of Object.entries(FAMILIES)) {
    it(
      `${family}: two writes at once are one order of the two, and a stale one is a 409 with the winner's text`,
      async () => {
        /* Three fresh servers and up to six writes a case, about 60 ms: a fifth of the run count (20 a
           family in the gate, 160 in all). */
        await fc.assert(
          fc.asyncProperty(f.writes, f.writes, (a, b) => pair(f, a, b)),
          { numRuns: runs(0.2) },
        );
      },
      LIMIT,
    );
  }
});

describe("findings", () => {
  const at = async (seed: Record<string, string>) => {
    const s = server({ env: BARE });
    for (const [file, text] of Object.entries(seed)) s.write(file, text);
    await s.get("/__board/list");
    return s;
  };

  finding("F-40", 907, "two writes to an event at once under one base: the second is a 409", async () => {
    const s = await at({ "Events/e.md": SERIES });
    try {
      const base = sha1(SERIES);
      const answers = await Promise.all([
        s.post("/__board/event", { name: "Events/e", where: "Room 9", base }),
        s.post("/__board/event", { name: "Events/e", remind: "30m", base }),
      ]);
      /* Expected: one lands and the other, whose base the first made stale, is a 409 with its text.
         Actual: both 200 — the second is redone on the text the first wrote. */
      expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
    } finally {
      await s.close();
    }
  });

  finding("F-41", 908, "two retitles of a project at once: its task's `project:` line names the title it ends with", async () => {
    const s = await at({
      "Projects/Launch.md": PROJECT,
      "Tasks/t.md": TASK.replace("state: todo", "state: todo\nproject: Launch"),
    });
    try {
      await Promise.all([
        s.post("/__board/retitle", { name: "Projects/Launch", kind: "note", title: "Another title" }),
        s.post("/__board/retitle", { name: "Projects/Launch", kind: "note", title: "Renamed" }),
      ]);
      const title = /^title: (.*)$/m.exec(fileText(s, "Projects/Launch.md") ?? "")?.[1];
      /* Expected: `project: Renamed` (or both `Another title`). Actual: the project is `Renamed` and
         the task says `Another title`, a project that is not there — it has fallen out of its project. */
      expect(/^project: (.*)$/m.exec(fileText(s, "Tasks/t.md") ?? "")?.[1]).toBe(title);
    } finally {
      await s.close();
    }
  });

  for (const [move, body, where] of [
    ["rmdir", { name: "Tasks", recursive: true }, "in the trash"],
    ["mvdir", { name: "Tasks", to: "Done" }, "as Done/t-copy.md"],
  ] as const)
    finding("F-42", 909, `a copy made at once with its folder's ${move} is not refused after it was made`, async () => {
      const s = await at({ "Tasks/t.md": TASK });
      try {
        const [, copy] = await Promise.all([
          s.post(`/__board/${move}`, body),
          s.post("/__board/duplicate", { name: "Tasks/t", kind: "note", to: "Tasks/t-copy" }),
        ]);
        const copies = Object.keys(vaultBytes(s.env.root)).filter((f) => f.includes("t-copy"));
        /* Expected: a copy answered 200, or refused with no copy made. Actual: 404 "no note
           `Tasks/t-copy`", and the copy is there. */
        expect(
          copy.status === 200 || copies.length === 0,
          `${copy.status} ${JSON.stringify(copy.body)}; the copy is ${where}`,
        ).toBe(true);
      } finally {
        await s.close();
      }
    });
});
