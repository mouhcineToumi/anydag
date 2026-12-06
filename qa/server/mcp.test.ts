/**
 * PR19 — MCP does what the page does (promise P10, #837). An agent reaches every write the page
 * makes through the MCP server (`server/mcp/tools.ts`), and the same change must leave the same
 * file: a random sequence of ops is run twice, on two servers seeded the same —
 *
 *  - **the page's way**: each op is the request the page sends, to its route, with the body the page
 *    builds (its own text builders where it has them: `newTaskText`, `blankEventText`);
 *  - **the agent's way**: each op is a call of the MCP tool for it, through an MCP client, over the
 *    tools' own server (`buildMcp`) on the same app —
 *
 * and after every op:
 *
 *  - M1 both took it, or both refused it;
 *  - M2 a refusal the tool passed on from its route is in the route's words (the tool adds a code and,
 *    for a 409, the base to read again; it may refuse first, in its own words, what the route would
 *    refuse too);
 *  - M3 the two vaults hold the same bytes (ids, trash entries' names and minutes aside: `comparable`),
 *    and the answers recorded in the home — the quiz threshold and the practice — read the same.
 *
 * The CLI is not here: it is an admin tool, not a second copy of the app (decided on 6 December,
 * `docs/architecture/cli.md`), and `test/parity.test.ts` holds its admin commands as it did.
 */
import { createHash } from "node:crypto";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { blankEventText } from "../../src/board/useBoard";
import { findView } from "../../src/note/keptview";
import { newTaskName, newTaskText } from "../../src/ui/NewTask";
import { type Backend, inProcess } from "../../server/mcp/backend";
import { buildMcp } from "../../server/mcp/server";
import { BOARD, QUIZ, TABLE } from "../../test/server/helpers";
import { finding } from "../finding";
import { LIMIT, runs } from "../runs";
import type { Answer, Server } from "./harness";
import { comparable, NOTE, namesEveryWrite, SEED, seeded } from "./routes";

const sha1 = (text: string): string => createHash("sha1").update(text, "utf8").digest("hex");
type Json = Record<string, any>;

/* -- the two ways in ------------------------------------------------------------------------------ */

/** What an op got: taken, or refused in these words. */
type Got = { ok: true } | { ok: false; words: string; route: boolean };

/** The page's way: requests to the routes, as the page sends them. */
interface Page {
  s: Server;
  get(at: string): Promise<Json>;
  call(method: string, at: string, body?: unknown, bytes?: Uint8Array): Promise<Got>;
}

/** The agent's way: MCP tool calls, and which write routes each reached. */
interface Agent {
  s: Server;
  tool(name: string, args: Json): Promise<Got>;
  close(): Promise<void>;
}

function page(s: Server): Page {
  const got = (a: Answer): Got =>
    a.status < 400
      ? { ok: true }
      : { ok: false, words: typeof a.body === "string" ? a.body : String(a.body.error ?? ""), route: true };
  return {
    s,
    get: async (at) => (await s.get(at)).body as Json,
    call: async (method, at, body, bytes) => got(await s.call(method, at, body, bytes)),
  };
}

async function agent(s: Server): Promise<Agent> {
  /* The status of the last call the tool made to a route that writes, so a refusal can be told from
     the route's or the tool's own. */
  let last: { status: number; words: string } | null = null;
  const inner = inProcess(s.app, "t");
  const backend: Backend = {
    via: inner.via,
    async call(method, route, opts) {
      const a = await inner.call(method, route, { ...opts, query: { ...opts?.query, vault: s.env.vault.id } });
      if (method !== "GET") last = { status: a.status, words: String(a.json?.error ?? "") };
      return a;
    },
  };
  const server = await buildMcp(backend, { readOnly: false });
  const [x, y] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "qa", version: "0" });
  await Promise.all([server.connect(x), client.connect(y)]);
  return {
    s,
    async tool(name, args) {
      last = null;
      const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text?: string }[] };
      if (!res.isError) return { ok: true };
      const words = res.content[0]?.text ?? "";
      /* Set by the backend's call above, which TypeScript cannot see from here. */
      const sent = last as { status: number } | null;
      return { ok: false, words, route: !!sent && sent.status >= 400 };
    },
    close: () => client.close(),
  };
}

/* -- the ops ------------------------------------------------------------------------------------- */

interface Op {
  label: string;
  /** The write routes the page's way sends to, for the coverage rule. */
  routes: string[];
  page(p: Page): Promise<Got>;
  agent(a: Agent): Promise<Got>;
}

const KINDS = ["note", "board", "quiz", "table"] as const;
type Kind = (typeof KINDS)[number];
const DOCS: Record<Kind, string[]> = {
  note: ["Notes/a", "Tasks/t", "Events/one", "Notes/new"],
  board: ["b", "b2", "components/c"],
  quiz: ["q", "q2"],
  table: ["t", "t2"],
};
const TEXTS: Record<Kind, string[]> = {
  note: ["# New\n\nWords.\n", NOTE, ""],
  board: [BOARD, BOARD.replace("hi", "hello")],
  quiz: [QUIZ, "---\ntitle: Drill 2\n---\n"],
  table: [TABLE, TABLE.replace("Acme", "Globex")],
};
const FILE_OF = (kind: Kind, name: string) => `${name}${kind === "note" ? "" : `.${kind}`}.md`;
const seedText = (kind: Kind, name: string): string => String(SEED[FILE_OF(kind, name)] ?? "");

const TASKS = ["Tasks/t", "Tasks/u", "Notes/a", "Tasks/none"];
const STATES = ["inbox", "todo", "in-progress", "done", "Done"];

/** How a base is chosen: none, the one read just before, or the seed's — stale once the file moved. */
const baseChoice = fc.constantFrom("none", "fresh", "seed");
async function baseOf(read: () => Promise<Json>, choice: string, seed: string): Promise<string | undefined> {
  if (choice === "none") return undefined;
  if (choice === "seed") return sha1(seed);
  return ((await read()).base as string | undefined) ?? sha1("");
}

const op = (label: string, routes: string[], p: Op["page"], a: Op["agent"]): Op => ({ label, routes, page: p, agent: a });
const same = (label: string, route: string, body: Json, tool: string, args: Json): Op =>
  op(
    label,
    [`POST ${route}`],
    (p) => p.call("POST", route, body),
    (a) => a.tool(tool, args),
  );

const kind = fc.constantFrom(...KINDS);
const docOf = (k: Kind) => fc.constantFrom(...DOCS[k]);

const docOps: fc.Arbitrary<Op>[] = [
  kind.chain((k) =>
    fc.tuple(docOf(k), fc.constantFrom(...TEXTS[k])).map(([name, text]) =>
      op(
        `${k}_create ${name}`,
        ["POST /__board/create"],
        (p) => p.call("POST", "/__board/create", { name, text, kind: k }),
        (a) => a.tool(`${k}_create`, { name, text }),
      ),
    ),
  ),
  kind.chain((k) =>
    fc.tuple(docOf(k), fc.constantFrom(...TEXTS[k]), baseChoice).map(([name, text, choice]) =>
      op(
        `${k}_write ${name} (${choice})`,
        ["POST /__board/put"],
        async (p) => {
          const base = await baseOf(() => p.get(`/__board/get?name=${name}&kind=${k}`), choice, seedText(k, name));
          return p.call("POST", `/__board/put?name=${encodeURIComponent(name)}&kind=${k}`, {
            text,
            ...(base !== undefined ? { base } : {}),
          });
        },
        async (a) => {
          const read = async () => (await a.s.get(`/__board/get?name=${name}&kind=${k}`)).body as Json;
          const base = await baseOf(read, choice, seedText(k, name));
          return a.tool(`${k}_write`, { name, text, ...(base !== undefined ? { base } : {}) });
        },
      ),
    ),
  ),
  kind.chain((k) =>
    fc
      .tuple(docOf(k), fc.constantFrom("Archive/x", "renamed", ""))
      .map(([name, to]) =>
        same(`${k}_rename ${name} → ${to}`, "/__board/rename", { name, to, kind: k }, `${k}_rename`, { name, to }),
      ),
  ),
  kind.chain((k) =>
    fc
      .tuple(docOf(k), fc.constantFrom("copy", "Archive/copy"))
      .map(([name, to]) =>
        same(`${k}_duplicate ${name}`, "/__board/duplicate", { name, to, kind: k }, `${k}_duplicate`, { name, to }),
      ),
  ),
  kind.chain((k) =>
    docOf(k).map((name) => same(`${k}_delete ${name}`, "/__board/delete", { name, kind: k }, `${k}_delete`, { name })),
  ),
  kind.chain((k) =>
    fc.tuple(docOf(k), fc.constantFrom("A title", "Launch", ""), fc.boolean()).map(([name, title, follow]) =>
      same(`${k}_title ${name} ${title}`, "/__board/retitle", { name, kind: k, title, follow }, `${k}_title`, {
        name,
        title,
        follow,
      }),
    ),
  ),
  fc
    .tuple(
      fc.constantFrom<Json[]>(
        [{ id: "one", body: "changed" }],
        [{ insert: "```md {#two}\nnew\n```", after: "one" }],
        [{ id: "nope", remove: true }],
      ),
      baseChoice,
    )
    .map(([ops, choice]) =>
      op(
        `board_patch ${JSON.stringify(ops)} (${choice})`,
        ["POST /__board/patch"],
        async (p) => {
          const base = await baseOf(() => p.get("/__board/get?name=b&kind=board"), choice, BOARD);
          return p.call("POST", "/__board/patch?name=b", { ops, ...(base !== undefined ? { base } : {}) });
        },
        async (a) => {
          const base = await baseOf(async () => (await a.s.get("/__board/get?name=b&kind=board")).body as Json, choice, BOARD);
          return a.tool("board_patch", { name: "b", ops, ...(base !== undefined ? { base } : {}) });
        },
      ),
    ),
  fc
    .constantFrom<Json[]>(
      [{ op: "cell", tab: "deals", row: "racme", column: "name", value: "Initech" }],
      [{ op: "addTab", name: "Q3", id: "q3" }],
      [{ op: "removeRow", tab: "deals", row: "nope" }],
    )
    .map((ops) =>
      same(`table_edit ${JSON.stringify(ops)}`, "/__board/table", { name: "t", ops }, "table_edit", { name: "t", ops }),
    ),
  fc
    .constantFrom(
      {
        tool: "quiz_question_set",
        args: { markdown: "## Three? {#q3}\n- [x] y\n- [ ] n\n" },
        ops: [{ op: "set", markdown: "## Three? {#q3}\n- [x] y\n- [ ] n\n" }],
      },
      { tool: "quiz_question_set", args: { markdown: "not a question" }, ops: [{ op: "set", markdown: "not a question" }] },
      { tool: "quiz_question_remove", args: { id: "q1" }, ops: [{ op: "remove", id: "q1" }] },
      { tool: "quiz_question_move", args: { id: "q1", after: "q2" }, ops: [{ op: "move", id: "q1", after: "q2" }] },
    )
    .map((q) =>
      same(`${q.tool} ${JSON.stringify(q.args)}`, "/__board/quiz", { name: "q", ops: q.ops }, q.tool, { name: "q", ...q.args }),
    ),
  fc
    .constantFrom("Ideas", "Notes", "")
    .map((name) => same(`board_mkdir ${name}`, "/__board/mkdir", { name }, "board_mkdir", { name })),
  fc.tuple(fc.constantFrom("Ideas", "Notes", "Templates"), fc.boolean()).map(([name, recursive]) =>
    same(`board_rmdir ${name} ${recursive}`, "/__board/rmdir", { name, recursive }, "board_rmdir", {
      name,
      recursive,
      ...(recursive ? { confirm: name } : {}),
    }),
  ),
  fc
    .tuple(fc.constantFrom("Notes", "Events"), fc.constantFrom("Archive/Notes", "Old"))
    .map(([name, to]) => same(`board_mvdir ${name} → ${to}`, "/__board/mvdir", { name, to }, "board_mvdir", { name, to })),
];

/** The newest trash entry, as each side's own listing says it. */
const newest = async (s: Server): Promise<Json | undefined> => {
  const entries = (((await s.get("/__board/trash")).body as Json).entries ?? []) as Json[];
  /* Two deleted in one second: told apart the same way on both sides, by what each is and holds. */
  const key = (e: Json) => `${e.kind}:${e.name}:${JSON.stringify(e.holds ?? null)}`;
  return [...entries].sort((x, y) => String(y.deleted).localeCompare(String(x.deleted)) || key(x).localeCompare(key(y)))[0];
};

const trashOps: fc.Arbitrary<Op>[] = [
  fc.constant(
    op(
      "trash_restore newest",
      ["POST /__board/trash/restore"],
      async (p) => p.call("POST", "/__board/trash/restore", { id: (await newest(p.s))?.id ?? "none" }),
      async (a) => a.tool("trash_restore", { id: (await newest(a.s))?.id ?? "none" }),
    ),
  ),
  fc.constant(
    op(
      "trash_delete newest",
      ["POST /__board/trash/delete"],
      async (p) => p.call("POST", "/__board/trash/delete", { id: (await newest(p.s))?.id ?? "none" }),
      async (a) => {
        const e = await newest(a.s);
        return a.tool("trash_delete", { id: e?.id ?? "none", confirm: e?.name ?? "" });
      },
    ),
  ),
  fc.constant(
    op(
      "trash_empty",
      ["POST /__board/trash/empty"],
      (p) => p.call("POST", "/__board/trash/empty"),
      (a) => a.tool("trash_empty", { confirm: "empty the trash" }),
    ),
  ),
];

/** `task_set`'s words for none, and the route's null. */
const orNull = (x: unknown) => (x === "none" ? null : x);

const taskOps: fc.Arbitrary<Op>[] = [
  fc
    .tuple(
      fc.constantFrom("Ship the docs", "Write it", "Ship it"),
      fc.constantFrom<"todo" | "in-progress" | "backlog" | undefined>(undefined, "todo", "in-progress", "backlog"),
      fc.constantFrom<"high" | "low" | undefined>(undefined, "high", "low"),
      fc.constantFrom<string | undefined>(undefined, "2026-12-24"),
    )
    .map(([title, state, priority, due]) =>
      op(
        `task_create ${title} ${state} ${priority} ${due}`,
        ["POST /__board/create"],
        (p) => {
          /* The New task dialog with no project: it lands in Inbox unless a state is said (T4.0). */
          const d = { title, state: state ?? ("inbox" as const), priority: priority ?? null, project: null, due: due ?? null };
          return p.call("POST", "/__board/create", { name: newTaskName(d), text: newTaskText(d), kind: "note" });
        },
        (a) =>
          a.tool("task_create", {
            title,
            ...(state ? { state } : {}),
            ...(priority ? { priority } : {}),
            ...(due ? { due } : {}),
          }),
      ),
    ),
  fc
    .tuple(
      fc.constantFrom(...TASKS),
      fc.constantFrom<Json>(
        ...STATES.filter((s) => s !== "Done").map((state) => ({ state })),
        { priority: "high" },
        { priority: "none" },
        { due: "2026-12-24" },
        { due: "none" },
        { due: "2026-02-30" },
        { start: "2026-12-01" },
        { who: "claude" },
        { who: "none" },
        { project: "Launch" },
      ),
    )
    .map(([name, change]) =>
      op(
        `task_set ${name} ${JSON.stringify(change)}`,
        ["POST /__board/task"],
        (p) =>
          p.call("POST", "/__board/task", {
            name,
            ...Object.fromEntries(Object.entries(change).map(([k, v]) => [k, orNull(v)])),
          }),
        (a) => a.tool("task_set", { name, ...change }),
      ),
    ),
  fc
    .tuple(
      fc.constantFrom(...TASKS),
      fc.constantFrom<Json>(
        { week: "2026-W50" },
        { week: "none" },
        { day: "2026-12-09" },
        { day: "none" },
        { week: "none", state: "backlog" },
        { week: "2026-W99" },
      ),
    )
    .map(([name, plan]) =>
      op(
        `task_plan ${name} ${JSON.stringify(plan)}`,
        ["POST /__board/task/plan"],
        (p) =>
          p.call("POST", "/__board/task/plan", {
            name,
            ...Object.fromEntries(Object.entries(plan).map(([k, v]) => [k, orNull(v)])),
          }),
        (a) => a.tool("task_plan", { name, ...plan }),
      ),
    ),
  fc
    .tuple(fc.constantFrom(...TASKS), fc.constantFrom("A line.", "", "  "))
    .map(([name, text]) =>
      same(`task_log ${name} ${JSON.stringify(text)}`, "/__board/task/log", { name, text }, "task_log", { name, text }),
    ),
  fc
    .tuple(fc.constantFrom(...TASKS), fc.constantFrom("claude", "", "  "))
    .map(([name, who]) =>
      same(`task_take ${name} ${JSON.stringify(who)}`, "/__board/task/take", { name, who }, "task_take", { name, who }),
    ),
  /* Never an empty text: an agent says what it did, and `task_hand_back` refuses one that does not, by
     design; the page's hand back with nothing said is a person's. */
  fc.tuple(fc.constantFrom(...TASKS), fc.constantFrom("Did it.", "Done, see the log.")).map(([name, text]) =>
    same(`task_hand_back ${name} ${JSON.stringify(text)}`, "/__board/task/back", { name, text }, "task_hand_back", {
      name,
      text,
    }),
  ),
  ...(["parent", "blocked-by"] as const).map((rel) =>
    fc.tuple(fc.constantFrom(...TASKS), fc.constantFrom<number | string>(1, 2, "#2", "none", 9)).map(([name, other]) => {
      const key = rel === "parent" ? "parent" : "by";
      const sent = other === "none" ? null : typeof other === "string" ? Number(other.slice(1)) : other;
      return same(
        `task_${rel} ${name} ${other}`,
        `/__board/task/${rel}`,
        { name, [key]: sent },
        rel === "parent" ? "task_parent" : "task_blocked_by",
        {
          name,
          [key]: other,
        },
      );
    }),
  ),
  fc
    .tuple(fc.constantFrom(...TASKS, "Events/one", "Projects/Launch"), fc.constantFrom("note", "task", "event", "project"))
    .map(([name, to]) => same(`turn_into ${name} → ${to}`, "/__board/turn", { name, to }, "turn_into", { name, to })),
];

const eventOps: fc.Arbitrary<Op>[] = [
  fc
    .tuple(
      fc.constantFrom("Lunch", "Review"),
      fc.constantFrom<[string, string | undefined]>(
        ["2026-12-10", undefined],
        ["2026-12-10", "2026-12-11"],
        ["2026-12-10T12:00+00:00", "2026-12-10T13:00+00:00"],
      ),
    )
    .map(([title, [start, end]]) =>
      op(
        `event_create ${title} ${start} ${end}`,
        ["POST /__board/create"],
        /* The Calendar's new event, made at the top of the vault (`makeEvent` in src/ui/eventMake.ts). */
        (p) => p.call("POST", "/__board/create", { name: title, text: blankEventText(start, end, title), kind: "note" }),
        (a) => a.tool("event_create", { title, start, ...(end ? { end } : {}) }),
      ),
    ),
  fc
    .constantFrom<Json>(
      { where: "Room 9" },
      { where: "none" },
      { remind: "30m" },
      { remind: "soon" },
      { start: "2026-12-09T10:00+00:00", end: "2026-12-09T10:30+00:00" },
    )
    .map((change) =>
      op(
        `event_set Events/one ${JSON.stringify(change)}`,
        ["POST /__board/event"],
        (p) =>
          p.call("POST", "/__board/event", {
            name: "Events/one",
            ...Object.fromEntries(Object.entries(change).map(([k, v]) => [k, orNull(v)])),
          }),
        (a) => a.tool("event_set", { name: "Events/one", ...change }),
      ),
    ),
  /* A series: the page's *All* answer writes the series' file under the base it read; *This one* moves one occurrence. */
  fc.constantFrom<Json>({ where: "Room 9" }, { until: "2027-01-29" }, { repeat: "daily" }).map((change) =>
    op(
      `event_set Events/e all ${JSON.stringify(change)}`,
      ["POST /__board/event"],
      async (p) => {
        const { base } = await p.get("/__board/get?name=Events/e&kind=note");
        return p.call("POST", "/__board/event", { name: "Events/e", ...change, base });
      },
      (a) => a.tool("event_set", { name: "Events/e", scope: "all", ...change }),
    ),
  ),
  fc
    .constantFrom<Json>({ date: "2026-12-11", where: "Elsewhere" }, { date: "2026-12-12", where: "Not on the series" })
    .map((change) =>
      op(
        `event_set Events/e this ${JSON.stringify(change)}`,
        ["POST /__board/event/occurrence"],
        async (p) => {
          const { base } = await p.get("/__board/get?name=Events/e&kind=note");
          return p.call("POST", "/__board/event/occurrence", { name: "Events/e", ...change, base });
        },
        (a) => a.tool("event_set", { name: "Events/e", scope: "this", ...change }),
      ),
    ),
];

const projectOps: fc.Arbitrary<Op>[] = [
  fc
    .tuple(
      fc.constantFrom("Liftoff", "Launch"),
      fc.constantFrom<Json>({}, { state: "paused" }, { target: "2027-01-15" }, { milestones: ["One"] }),
    )
    .map(([title, more]) =>
      same(`project_create ${title} ${JSON.stringify(more)}`, "/__board/project/create", { title, ...more }, "project_create", {
        title,
        ...more,
      }),
    ),
  fc
    .constantFrom<Json>(
      { state: "done" },
      { state: "none" },
      { target: "2027-02-01" },
      { target: "none" },
      { milestones: ["Alpha"] },
      { target: "soon" },
    )
    .map((change) =>
      op(
        `project_set ${JSON.stringify(change)}`,
        ["POST /__board/project"],
        (p) =>
          p.call("POST", "/__board/project", {
            name: "Projects/Launch",
            ...Object.fromEntries(
              Object.entries(change).map(([k, v]) => (k === "state" && v === "none" ? ["kind", null] : [k, orNull(v)])),
            ),
          }),
        (a) => a.tool("project_set", { project: "Projects/Launch", ...change }),
      ),
    ),
  fc.constantFrom("Liftoff", "").map((to) =>
    same(`project_rename → ${to}`, "/__board/project/rename", { name: "Projects/Launch", to }, "project_rename", {
      project: "Projects/Launch",
      to,
    }),
  ),
];

const tagOps: fc.Arbitrary<Op>[] = [
  fc
    .tuple(
      fc.constantFrom("Notes/a", "b", "Tasks/none"),
      fc.constantFrom<Json>({ add: ["site"] }, { remove: ["web"] }, { add: ["1"] }),
    )
    .map(([name, change]) => {
      const k = name === "b" ? "board" : "note";
      return same(
        `tag_apply ${name} ${JSON.stringify(change)}`,
        "/__board/tags/apply",
        { name, kind: k, ...change },
        "tag_apply",
        {
          name,
          kind: k,
          ...change,
        },
      );
    }),
  fc
    .constantFrom(["web", "site"], ["web", ""], ["nope", "site"])
    .map(([from, to]) => same(`tag_rename ${from} → ${to}`, "/__board/tags/rename", { from, to }, "tag_rename", { from, to })),
  fc
    .constantFrom("web", "site")
    .map((tag) => same(`tag_delete ${tag}`, "/__board/tags/delete", { tag }, "tag_delete", { tag, confirm: tag })),
  fc
    .tuple(fc.constantFrom("web", "site"), fc.constantFrom("teal", null))
    .map(([tag, hue]) => same(`tag_color ${tag} ${hue}`, "/__board/tags/color", { tag, hue }, "tag_color", { tag, hue })),
];

/** The kept views' base and the one named, on one side. */
async function views(s: Server, ref: string): Promise<{ base: string; id: string | undefined }> {
  const got = (await s.get("/__board/views")).body as Json;
  return { base: got.base as string, id: findView(got.views as never, ref)?.id };
}

const viewOps: fc.Arbitrary<Op>[] = [
  fc.tuple(fc.constantFrom("Theirs", "mine"), fc.constantFrom("list", "board")).map(([name, layout]) =>
    op(
      `view_keep ${name} ${layout}`,
      ["POST /__board/views/keep"],
      async (p) => p.call("POST", "/__board/views/keep", { base: (await views(p.s, name)).base, name, view: { layout } }),
      (a) => a.tool("view_keep", { name, layout }),
    ),
  ),
  fc.constantFrom("Renamed", "").map((to) =>
    op(
      `view_rename Mine → ${to}`,
      ["POST /__board/views/rename"],
      async (p) => {
        const { base, id } = await views(p.s, "Mine");
        return p.call("POST", "/__board/views/rename", { base, id: id ?? "none", name: to });
      },
      (a) => a.tool("view_rename", { view: "Mine", to }),
    ),
  ),
  fc.constant(
    op(
      "view_remove Mine",
      ["POST /__board/views/remove"],
      async (p) => {
        const { base, id } = await views(p.s, "Mine");
        return p.call("POST", "/__board/views/remove", { base, id: id ?? "none" });
      },
      (a) => a.tool("view_remove", { view: "Mine", confirm: "Mine" }),
    ),
  ),
];

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const fileOps: fc.Arbitrary<Op>[] = [
  fc.constantFrom("b", "missing").map((name) =>
    op(
      `image_add board ${name}`,
      ["POST /__board/asset"],
      (p) => p.call("POST", `/__board/asset?name=${name}`, { dataUrl: `data:image/png;base64,${PNG}` }),
      (a) => a.tool("image_add", { name, data: `data:image/png;base64,${PNG}` }),
    ),
  ),
  fc.constantFrom("Notes/a", "missing").map((name) =>
    op(
      `image_add note ${name}`,
      ["POST /__board/upload"],
      (p) =>
        p.call("POST", `/__board/upload?name=${encodeURIComponent(name)}&kind=note`, { dataUrl: `data:image/png;base64,${PNG}` }),
      (a) => a.tool("image_add", { name, kind: "note", data: PNG, mime: "image/png" }),
    ),
  ),
  fc.constant(
    op(
      "image_sweep b",
      ["POST /__board/assets/sweep"],
      (p) => p.call("POST", "/__board/assets/sweep?name=b"),
      (a) => a.tool("image_sweep", { name: "b" }),
    ),
  ),
  fc.constantFrom("r.pdf", "r.exe").map((filename) =>
    op(
      `file_upload ${filename}`,
      ["POST /__board/file"],
      (p) => p.call("POST", `/__board/file?name=${filename}&folder=`, undefined, Buffer.from("%PDF-1.4\n")),
      (a) => a.tool("file_upload", { filename, data: Buffer.from("%PDF-1.4\n").toString("base64") }),
    ),
  ),
  fc.constantFrom("g.pdf", "Docs/g.pdf").map((to) =>
    same(`file_rename f.pdf → ${to}`, "/__board/rename", { name: "f.pdf", to, kind: "file" }, "file_rename", {
      name: "f.pdf",
      to,
    }),
  ),
  fc.constant(
    same("file_duplicate f.pdf", "/__board/duplicate", { name: "f.pdf", to: "f.pdf", kind: "file" }, "file_duplicate", {
      name: "f.pdf",
    }),
  ),
  fc.constantFrom("The report", "").map((title) =>
    same(`file_title f.pdf ${title}`, "/__board/retitle", { name: "f.pdf", kind: "file", title, follow: true }, "file_title", {
      name: "f.pdf",
      title,
    }),
  ),
  fc.constant(
    same("file_delete f.pdf", "/__board/delete", { name: "f.pdf", kind: "file" }, "file_delete", {
      name: "f.pdf",
      confirm: "f.pdf",
    }),
  ),
  fc
    .constantFrom("c", "missing")
    .map((name) => same(`component_delete ${name}`, "/__board/components/delete", { name }, "component_delete", { name })),
];

const appOps: fc.Arbitrary<Op>[] = [
  fc.constantFrom<Json>({ title: "Standup" }, {}, { title: "Standup", folder: "Notes" }).map((more) =>
    same(
      `note_from_template ${JSON.stringify(more)}`,
      "/__board/from-template",
      { template: "Templates/Meeting", ...more },
      "note_from_template",
      {
        template: "Templates/Meeting",
        ...more,
      },
    ),
  ),
  fc.constant(
    op(
      "template_starters",
      ["POST /__board/templates/starters"],
      (p) => p.call("POST", "/__board/templates/starters", {}),
      (a) => a.tool("template_starters", {}),
    ),
  ),
  fc.constantFrom(2, 5).map((graduate) =>
    op(
      `quiz_threshold ${graduate}`,
      ["PUT /api/practice"],
      (p) => p.call("PUT", "/api/practice", { graduate }),
      (a) => a.tool("quiz_threshold", { graduate }),
    ),
  ),
  fc.constantFrom(true, false).map((correct) =>
    op(
      `quiz_answer q1 ${correct}`,
      ["POST /api/practice"],
      async (p) => {
        const { id } = await p.get("/__board/get?name=q&kind=quiz");
        return p.call("POST", "/api/practice", { events: [{ quiz: id, question: "q1", correct, run: "quiz" }] });
      },
      (a) => a.tool("quiz_answer", { name: "q", answers: [{ question: "q1", correct }] }),
    ),
  ),
  fc
    .tuple(fc.constantFrom("app", "vault"), fc.constantFrom<Json>({ weekStart: "sunday" }, { qa: { a: 1 } }))
    .map(([level, set]) =>
      op(
        `settings ${level} ${JSON.stringify(set)}`,
        [level === "app" ? "PUT /api/settings" : "PUT /api/vault/settings"],
        async (p) => {
          const route = level === "app" ? "/api/settings" : "/api/vault/settings";
          const held = ((await p.get(route)).settings ?? {}) as Json;
          return p.call("PUT", route, { settings: { ...held, ...set } });
        },
        (a) => a.tool("settings", { level, set }),
      ),
    ),
  /* What reaches outside the machine, refused alike in a session that reaches nothing (`BARE`). */
  fc.constant(
    op(
      "sync_now",
      ["POST /api/sync/now"],
      (p) => p.call("POST", "/api/sync/now"),
      (a) => a.tool("sync_now", {}),
    ),
  ),
  fc.constant(
    same("feedback", "/api/feedback", { kind: "idea", text: "More.", boards: [], notes: [], files: [] }, "feedback", {
      kind: "idea",
      text: "More.",
    }),
  ),
  fc.constant(same("llm test claude", "/__board/llm/test", { provider: "claude" }, "llm", { test: "claude" })),
  fc.constant(same("generate", "/__board/generate", { prompt: "a web app" }, "generate", { prompt: "a web app" })),
  fc
    .constantFrom(BOARD, "```flow\nstep a\n")
    .map((text) =>
      same("board_diagnose draft", "/__board/diagnostics", { text, kind: "board", name: "" }, "board_diagnose", { text }),
    ),
];

const OPS = fc.oneof(
  ...docOps,
  ...trashOps,
  ...taskOps,
  ...eventOps,
  ...projectOps,
  ...tagOps,
  ...viewOps,
  ...fileOps,
  ...appOps,
);

/* -- the routes this property runs, and the ones it leaves out ---------------------------------- */

/** One sample of every op, for the routes they send to. */
const RUN = new Set(
  fc.sample(fc.array(OPS, { minLength: 2000, maxLength: 2000 }), { numRuns: 1, seed: 1 })[0]!.flatMap((o) => o.routes),
);

const REFUSED_BY_DESIGN = "has no MCP tool by design — docs/parity.json says why: ";
const LEFT_OUT: Record<string, string> = {
  "PUT /api/tabs": `${REFUSED_BY_DESIGN}which documents a window has open is the person's window`,
  "PUT /api/graph-view": `${REFUSED_BY_DESIGN}how one person looks at the graph is their window's`,
  "PUT /api/telemetry": `${REFUSED_BY_DESIGN}consent is the person's to give`,
  "POST /api/telemetry/events": `${REFUSED_BY_DESIGN}events are what the page observes about itself`,
  "POST /api/calendars/add": `${REFUSED_BY_DESIGN}a calendar's address is the person's secret`,
  "POST /api/calendars/read": `${REFUSED_BY_DESIGN}each read is a request to a host the person chose`,
  "POST /api/calendars/remove": `${REFUSED_BY_DESIGN}adding and removing a calendar are the person's`,
  "POST /api/calendars/kept":
    "has no tool of its own: event_list says each kept event's state (docs/parity.json); it reads, and writes nothing",
  "POST /__board/event/keep":
    "needs an outside calendar read from its host first, which a session that reaches nothing (BARE) cannot add",
  "POST /__board/event/kept":
    "needs an outside calendar read from its host first, which a session that reaches nothing (BARE) cannot add",
  "POST /api/sync/pair": `${REFUSED_BY_DESIGN}a passphrase is the person's`,
  "POST /api/sync/link": `${REFUSED_BY_DESIGN}a passphrase is the person's`,
  "POST /api/sync/unlink": `${REFUSED_BY_DESIGN}undoing a link is the person's`,
  "POST /api/sync/devices/revoke": `${REFUSED_BY_DESIGN}signing a device out is the person's`,
  "POST /__board/chat": `${REFUSED_BY_DESIGN}a chat is the person's conversation, and an MCP client is itself an agent`,
  "POST /__board/chat/rename": `${REFUSED_BY_DESIGN}a chat is the person's conversation`,
  "POST /__board/chat/delete": `${REFUSED_BY_DESIGN}a chat is the person's conversation`,
  "POST /__board/chat/turn": `${REFUSED_BY_DESIGN}a chat is the person's conversation`,
  "POST /__board/chat/stop": `${REFUSED_BY_DESIGN}a chat is the person's conversation`,
  "POST /__board/chat/approve": `${REFUSED_BY_DESIGN}a chat is the person's conversation`,
  "POST /__board/chat/grant": `${REFUSED_BY_DESIGN}a chat is the person's conversation`,
  "POST /__board/chat/undo": `${REFUSED_BY_DESIGN}a chat is the person's conversation`,
  "POST /__board/chat/redo": `${REFUSED_BY_DESIGN}a chat is the person's conversation`,
  "POST /__board/chat/block": `${REFUSED_BY_DESIGN}only a chat's own MCP server calls it, during a running turn`,
  "POST /__board/chat/access": `${REFUSED_BY_DESIGN}only a chat's own MCP server calls it, during a running turn`,
  "POST /__board/task/hand": `${REFUSED_BY_DESIGN}an MCP client is itself an agent, and takes a task with task_take`,
  "POST /__board/task/number":
    "has no tool of its own: task_create and task_set mint a number through the routes they call (docs/parity.json), both run here",
  "POST /__board/transfer":
    "moves a document to a second open vault; both sides would need a second vault, and board_transfer sends the route's body as it is",
  "POST /api/vaults/open":
    "acts on a folder outside the vault and the server's list of vaults, not on a file; vault_open sends the route's body as it is",
  "POST /api/vaults/create": "makes a folder outside the vault; vault_create sends the route's body as it is",
  "POST /api/vaults/close": "would close the one vault both sides are served; vault_close sends the route's body as it is",
};

/* -- the property ------------------------------------------------------------------------------- */

/** What the home records, read the same way on each side: the quiz threshold, the practice, the settings. */
async function home(s: Server): Promise<string> {
  const practice = (await s.get("/api/practice")).body;
  const app = (await s.get("/api/settings")).body;
  const vault = (await s.get("/api/vault/settings")).body;
  return JSON.stringify({ practice, app, vault })
    .replace(/\b[a-z0-9]{10}\b/g, "<id>")
    .replace(/"\d{4}-\d\d-\d\dT[^"]*"/g, '"<time>"');
}

/**
 * F-48: a task set to a project no note has any more — `Launch`, after an op renamed, retitled,
 * turned, rewrote or deleted the project — is taken by `POST /__board/task` and refused by `task_set`.
 * Held in its finding below; kept out of the run here.
 */
const UNMAKES_LAUNCH = /Projects\/Launch|^project_set|^project_rename/;
const projectGone = (ops: Op[]): boolean =>
  ops.some((o, i) => UNMAKES_LAUNCH.test(o.label) && ops.slice(i + 1).some((x) => x.label.includes('"project":"Launch"')));

async function sequence(ops: Op[]): Promise<void> {
  fc.pre(!projectGone(ops));
  const ps = await seeded();
  const as = await seeded();
  const a = await agent(as);
  const p = page(ps);
  try {
    for (const [i, o] of ops.entries()) {
      const before = ops
        .slice(0, i + 1)
        .map((x) => x.label)
        .join(" ▸ ");
      const byPage = await o.page(p);
      const byAgent = await o.agent(a);
      const said = `${before}\n  page: ${JSON.stringify(byPage)}\n  mcp:  ${JSON.stringify(byAgent)}`;
      /* M1 */
      expect(byAgent.ok, `${said}\none took it and the other refused`).toBe(byPage.ok);
      /* M2 */
      if (!byPage.ok && !byAgent.ok && byAgent.route)
        expect(byAgent.words.startsWith(byPage.words), `${said}\nthe tool passed on its route's refusal in other words`).toBe(
          true,
        );
      /* M3 */
      expect(comparable(as.env.root), `${said}\nthe vaults differ`).toEqual(comparable(ps.env.root));
    }
    expect(await home(as), "the home's records differ").toBe(await home(ps));
  } finally {
    await a.close();
    await ps.close();
    await as.close();
  }
}

describe("PR19: MCP does what the page does", () => {
  it("names every write route of the document: run, or left out with why", () => {
    namesEveryWrite(RUN, LEFT_OUT);
  });

  it(
    "the same ops, through the routes and through the tools, are taken and refused alike and leave the same files",
    async () => {
      /* Two fresh servers and up to 12 ops a case, about 80 ms: half the run count (50 in the gate). */
      await fc.assert(fc.asyncProperty(fc.array(OPS, { minLength: 1, maxLength: 12 }), sequence), { numRuns: runs(0.5) });
    },
    LIMIT,
  );
});

describe("findings", () => {
  finding("F-48", 918, "a task set to a project no note has: the route and `task_set` answer alike", async () => {
    const ps = await seeded();
    const as = await seeded();
    const a = await agent(as);
    const p = page(ps);
    try {
      for (const s of [ps, as]) await s.post("/__board/project/rename", { name: "Projects/Launch", to: "Liftoff" });
      /* A page whose project picker was drawn before the rename sends the title it shows. */
      const byPage = await p.call("POST", "/__board/task", { name: "Tasks/u", project: "Launch" });
      const byAgent = await a.tool("task_set", { name: "Tasks/u", project: "Launch" });
      /* Expected: both refuse, or both take it. Actual: the route writes `project: Launch`, a project
         no note has, and the tool refuses "no project `Launch`". */
      expect(byPage.ok, `page ${JSON.stringify(byPage)}, mcp ${JSON.stringify(byAgent)}`).toBe(byAgent.ok);
    } finally {
      await a.close();
      await ps.close();
      await as.close();
    }
  });
});
