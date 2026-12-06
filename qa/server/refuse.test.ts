/**
 * PR18 — routes refuse, and never coerce (promise P8, #837). Bodies are generated from each write
 * route's schema in `docs/api/local.openapi.json`, then bent off it, and sent to a fresh server on a
 * seeded vault:
 *
 *  - R1 a body the schema takes is never answered with a 5xx, and a refusal of it is in words, with no
 *    byte of the vault written;
 *  - R2 a body bent off its schema — a field of a type the schema does not take, a required field
 *    left out, not JSON, not an object — is a 400 in words, with no byte written;
 *  - R3 a body naming what is not there — a document, a trash entry, a template; or naming it with
 *    `""` — and a date that does not read are refused in words, with no byte written;
 *  - R4 a field the schema does not name changes nothing: the same body without it answers the same
 *    and leaves the same bytes (a body is an open object, so it is not refused — it is ignored);
 *  - R5 a body far too large is never a 5xx, and refused, writes nothing.
 *
 * "Never a 5xx" has one exception: a 502 or a 503 that says a server this one reaches did not answer
 * or is not set (`sync/pair`, `feedback`) — the route's row lists it (`answers.setup.ts` holds that),
 * and it is held as a refusal: in words, with no byte written.
 *
 * Five findings are held in the run, each tested on its own at the foot of this file: F-43 (a field of
 * the wrong type is read as text, or dropped), F-44 (a name left out or of the wrong type is a 404, not
 * a 400), F-45 (a body that is not a JSON object is a 400 five rows do not list), F-46 (a vault path
 * too long for the disk is a 500) and F-47 (a folder made where a file is, or a name through a file, is
 * a 500). What the run still holds of those cases is said where it does.
 *
 * fast-check, not Schemathesis: it keeps the property in Node and in the gate, at the gate's count
 * and seed, and it sees what Schemathesis cannot — the vault's bytes before and after, so "no byte
 * written" is checked, not assumed — on the real routes in this process, with no server to start.
 * The schemas are the document's own, read here with Ajv, so a body is generated from what a client
 * of the HTTP API reads.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { Ajv2020 } from "ajv/dist/2020.js";
import fc from "fast-check";
import { afterAll, describe, expect, it, vi } from "vitest";

import { BOARD } from "../../test/server/helpers";
import { finding } from "../finding";
import { LIMIT, runs } from "../runs";
import type { Answer, Server } from "./harness";
import { bodySchema, comparable as comparableBytes, NOTE, namesEveryWrite, queryOf, seeded, vaultBytes } from "./routes";

type Json = Record<string, any>;

/** A folder each case may open or make a vault in: never the repository, never the home. */
const OUTSIDE = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-qa-vaults-"));
afterAll(() => fs.rmSync(OUTSIDE, { recursive: true, force: true }));

/* -- what a field may be: the schema's, and the values that reach past a 404 ------------------- */

const NAMES = ["Notes/a", "Tasks/t", "Tasks/u", "Events/e", "Projects/Launch", "b", "q", "t", "f.pdf", "c"];
const DAYS = ["2026-12-10", "2026-12-11", "2027-01-15"];
const TIMES = ["2026-12-10T10:00", "2026-12-11T08:30+00:00"];

/**
 * Values a field is drawn from beside what its schema alone would give, by its name — so a body
 * names a document that is there, a date that reads, an op a table knows. A route that names a
 * field otherwise has its own (`ROUTE_HINTS`). `closed`: only these, never a generated string — a
 * path a vault is opened or made at must stay in `OUTSIDE`, and an address must not leave the machine.
 */
const HINTS: Record<string, unknown[]> = {
  name: NAMES,
  to: ["Notes/z", "Archive/a", "Liftoff", "Tasks/v"],
  kind: ["board", "note", "quiz", "table", "file"],
  text: ["Some words.", NOTE, BOARD, "# Heading\n"],
  title: ["A title", "Launch", "Ship it"],
  folder: ["Notes", "New", ""],
  tag: ["web", "site"],
  from: ["web"],
  template: ["Templates/Meeting"],
  due: DAYS,
  start: [...DAYS, ...TIMES],
  end: [...DAYS, ...TIMES],
  until: DAYS,
  day: DAYS,
  date: ["2026-12-11", "2026-12-18"],
  target: DAYS,
  week: ["2026-W50", "2026-W51"],
  where: ["Room 9", "https://example.invalid/room"],
  remind: ["30m", "1h"],
  repeat: ["weekly", "daily"],
  who: ["claude", "codex"],
  parent: [1, 2, "#2", null],
  by: [1, 2, "#2", null],
  milestone: ["Alpha"],
  project: ["Launch"],
  id: ["v1"],
  provider: ["claude", "custom", "anthropic"],
  model: ["a-model"],
  dataUrl: [
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  ],
  markdown: ["## Three? {#q3}\n- [x] y\n- [ ] n\n"],
};

/** By route, then field: `HINTS`' `closed` lists. */
const CLOSED: Record<string, Record<string, unknown[]>> = {
  "POST /api/vaults/open": { path: [OUTSIDE, path.join(OUTSIDE, "missing")] },
  "POST /api/vaults/create": { parent: [OUTSIDE, path.join(OUTSIDE, "missing")] },
  "POST /api/sync/pair": { server: ["http://127.0.0.1:9", "not an address"] },
  "POST /api/sync/link": { passphrase: ["a passphrase that is long enough"] },
  "POST /api/calendars/add": { address: ["http://127.0.0.1:9/calendar.ics", "not an address"] },
};

const ROUTE_HINTS: Record<string, Record<string, unknown[]>> = {
  "POST /__board/patch": {
    ops: [[{ id: "one", body: "changed" }], [{ insert: "```md {#two}\nnew\n```", after: "one" }], [{ meta: { title: "P" } }]],
  },
  "POST /__board/table": {
    name: ["t"],
    ops: [
      [{ op: "cell", tab: "deals", row: "racme", column: "name", value: "Initech" }],
      [{ op: "addRow", tab: "deals", values: { name: "Hooli" } }],
    ],
  },
  "POST /__board/quiz": {
    name: ["q"],
    ops: [[{ op: "set", markdown: "## Three? {#q3}\n- [x] y\n- [ ] n\n" }], [{ op: "remove", id: "q1" }]],
  },
  "POST /__board/event/occurrence": { name: ["Events/e"] },
  "POST /__board/event": { name: ["Events/e", "Notes/a"] },
  "POST /__board/project": { name: ["Projects/Launch"] },
  "POST /__board/components/delete": { name: ["c", "components/c"] },
  "POST /__board/views/keep": { name: ["Theirs"], view: [{ layout: "board" }, {}] },
  "POST /__board/views/rename": { name: ["Theirs"] },
  "POST /api/vaults/create": { name: ["made"] },
};

/* -- a body from a schema ----------------------------------------------------------------------- */

const ajv = new Ajv2020({ strict: false, validateFormats: false });
const compiled = new WeakMap<object, ReturnType<typeof ajv.compile>>();
/** Whether `value` is what `schema` takes. */
function takes(schema: Json, value: unknown): boolean {
  let v = compiled.get(schema);
  if (!v) compiled.set(schema, (v = ajv.compile(schema)));
  return v(value) as boolean;
}

const anyJson: fc.Arbitrary<unknown> = fc.oneof(
  fc.string({ maxLength: 8 }),
  fc.integer({ min: -5, max: 50 }),
  fc.boolean(),
  fc.constant(null),
);

/** An arbitrary of the values `s` takes; `key` is the field's name, for its hints. */
function gen(s: Json, key: string | undefined, route: string): fc.Arbitrary<unknown> {
  if (s.const !== undefined) return fc.constant(s.const);
  if (Array.isArray(s.enum)) return fc.constantFrom(...s.enum);
  const alts = s.anyOf ?? s.oneOf;
  if (Array.isArray(alts)) return fc.oneof(...alts.map((a: Json) => gen(a, key, route)));
  if (Array.isArray(s.type)) return fc.oneof(...s.type.map((t: string) => gen({ ...s, type: t }, key, route)));
  const hinted = key !== undefined ? (ROUTE_HINTS[route]?.[key] ?? HINTS[key]) : undefined;
  const closed = key !== undefined ? CLOSED[route]?.[key] : undefined;
  const own = (base: fc.Arbitrary<unknown>): fc.Arbitrary<unknown> => {
    if (closed) {
      const fit = closed.filter((x) => takes(s, x));
      return fit.length ? fc.constantFrom(...fit) : base;
    }
    const fit = (hinted ?? []).filter((x) => takes(s, x));
    return fit.length ? fc.oneof({ arbitrary: fc.constantFrom(...fit), weight: 4 }, { arbitrary: base, weight: 1 }) : base;
  };
  switch (s.type) {
    case "string":
      /* A pattern is drawn from (a data URL), not filtered for: a filter a random string never passes never ends. */
      return own(
        typeof s.pattern === "string"
          ? fc.stringMatching(new RegExp(s.pattern), { maxLength: 40 }).filter((x) => takes(s, x))
          : fc
              .string({ minLength: s.minLength ?? 0, maxLength: Math.max(Math.min(s.maxLength ?? 12, 12), s.minLength ?? 0) })
              .filter((x) => takes(s, x)),
      );
    case "integer":
      return own(fc.integer({ min: Math.max(s.minimum ?? -5, -5), max: Math.min(s.maximum ?? 50, 50) }));
    case "number":
      return own(fc.oneof(fc.integer({ min: -5, max: 500 }), fc.double({ noNaN: true, noDefaultInfinity: true })));
    case "boolean":
      return own(fc.boolean());
    case "null":
      return fc.constant(null);
    case "array":
      return own(fc.array(gen(s.items ?? {}, key, route), { maxLength: 3 }));
    case "object":
      return own(objectOf(s, route));
    default:
      return own(anyJson);
  }
}

function objectOf(s: Json, route: string): fc.Arbitrary<Json> {
  const props = (s.properties ?? {}) as Record<string, Json>;
  const keys = Object.keys(props);
  if (!keys.length) {
    if (s.additionalProperties === false) return fc.constant({});
    return fc.dictionary(fc.constantFrom("a", "theme", "zoom"), anyJson, { maxKeys: 2 });
  }
  return fc.record(Object.fromEntries(keys.map((k) => [k, gen(props[k]!, k, route)])), {
    requiredKeys: (s.required ?? []).filter((k: string) => keys.includes(k)),
  }) as fc.Arbitrary<Json>;
}

/* -- bending a body off its schema -------------------------------------------------------------- */

/** Fields that name what must already be there, by route: left out, a body is answered 404 or 400. */
const NAMES_A_THING: Record<string, string[]> = {
  "POST /__board/components/delete": ["name"],
  "POST /__board/from-template": ["template"],
  "POST /__board/rename": ["name"],
  "POST /__board/duplicate": ["name"],
  "POST /__board/delete": ["name"],
  "POST /__board/retitle": ["name"],
  "POST /__board/task": ["name"],
  "POST /__board/task/log": ["name"],
  "POST /__board/event": ["name"],
  "POST /__board/event/occurrence": ["name"],
  "POST /__board/table": ["name"],
  "POST /__board/quiz": ["name"],
  "POST /__board/task/plan": ["name"],
  "POST /__board/project": ["name"],
  "POST /__board/project/rename": ["name"],
  "POST /__board/task/parent": ["name"],
  "POST /__board/task/blocked-by": ["name"],
  "POST /__board/task/take": ["name"],
  "POST /__board/task/back": ["name"],
  "POST /__board/turn": ["name"],
  "POST /__board/rmdir": ["name"],
  "POST /__board/mvdir": ["name"],
  "POST /__board/trash/restore": ["id"],
  "POST /__board/trash/delete": ["id"],
  "POST /__board/tags/apply": ["name"],
  "POST /__board/views/rename": ["id"],
  "POST /__board/views/remove": ["id"],
};

/** Fields that are a date or a time, by route: one that does not read is refused. */
const DATES: Record<string, string[]> = {
  "POST /__board/task": ["due", "start"],
  "POST /__board/event": ["start", "end", "until"],
  "POST /__board/event/occurrence": ["date", "start", "end"],
  "POST /__board/task/plan": ["week", "day"],
  "POST /__board/project": ["target"],
  "POST /__board/project/create": ["target"],
};
const NOT_DAYS = ["2026-02-30", "2026-13-01", "next tuesday", "12/10/2026", "2026-12-10T25:00", "2026-W54", "W50"];

/** A request: its query (beside the vault's) and its body, or the raw text sent as one. */
interface Sent {
  query: Record<string, string>;
  body: Json;
  raw?: string;
}

type Bend = Sent &
  (
    | { kind: "valid" }
    | { kind: "wrong-type" | "missing" | "names-nothing" | "bad-date" | "huge"; field: string; plain: Sent }
    | { kind: "not-json"; plain: Sent }
    | { kind: "extra"; plain: Sent }
  );

/** A value of another type than `s` takes, made from `was` where it can be: `[was]`, which a coercion reads back as `was`. */
function otherType(s: Json, was: unknown): fc.Arbitrary<unknown> {
  const tries = [
    [was],
    was !== null && typeof was === "object" ? JSON.stringify(was) : String(was),
    1,
    0,
    true,
    false,
    {},
    [],
    null,
    "1",
    [1],
  ];
  const fit = tries.filter((x) => !takes(s, x));
  return fit.length ? fc.constantFrom(...fit) : fc.constant(undefined);
}

/** Values a query parameter is drawn from, by route: a name and a kind that go together. */
const QUERY_HINTS: Record<string, Record<string, string>[]> = {
  "POST /__board/patch": [{ name: "b" }],
  "POST /__board/put": [
    { name: "Notes/a", kind: "note" },
    { name: "b", kind: "board" },
    { name: "q", kind: "quiz" },
    { name: "t", kind: "table" },
  ],
  "POST /__board/asset": [{ name: "b" }],
  "POST /__board/upload": [{ name: "Notes/a", kind: "note" }, { name: "b" }],
  "POST /__board/assets/sweep": [{ name: "b" }],
};

/** The query a route is sent: its hints, or what its parameters' schemas take. */
function queryArb(route: string): fc.Arbitrary<Record<string, string>> {
  const params = queryOf(route);
  if (!params.length) return fc.constant({});
  const hinted = QUERY_HINTS[route];
  const generated = fc.record(
    Object.fromEntries(params.map((p) => [p.name, gen(p.schema, p.name, route).map(String) as fc.Arbitrary<string>])),
    { requiredKeys: params.filter((p) => p.required).map((p) => p.name) },
  ) as fc.Arbitrary<Record<string, string>>;
  return hinted ? fc.oneof({ arbitrary: fc.constantFrom(...hinted), weight: 4 }, { arbitrary: generated, weight: 1 }) : generated;
}

function bends(route: string, schema: Json | null): fc.Arbitrary<Bend> {
  const sent: fc.Arbitrary<Sent> = fc
    .tuple(queryArb(route), schema ? objectOf(schema, route) : fc.constant({}))
    .map(([query, body]) => ({ query, body }));
  const props = schema ? Object.keys(schema.properties ?? {}) : [];
  const required = schema ? ((schema.required ?? []) as string[]).filter((k) => props.includes(k)) : [];
  const refs = NAMES_A_THING[route] ?? [];
  const queryNames = queryOf(route).some((p) => p.name === "name");
  const dates = DATES[route] ?? [];
  const strings = props.filter((k) => takes(schema!.properties[k], "x"));
  const out: { arbitrary: fc.Arbitrary<Bend>; weight: number }[] = [
    { arbitrary: sent.map((x) => ({ ...x, kind: "valid" as const })), weight: 4 },
  ];
  if (!schema) return fc.oneof(...out);
  out.push(
    {
      arbitrary: fc
        .tuple(sent, fc.constantFrom("{", "[]", "null", '"text"', "42", "{'a': 1}"))
        .map(([x, raw]) => ({ ...x, raw, kind: "not-json" as const, plain: x })),
      weight: 1,
    },
    {
      arbitrary: fc
        .tuple(
          sent,
          fc.dictionary(fc.constantFrom("zzz", "__proto_", "extra", "Name", "BASE"), anyJson, { minKeys: 1, maxKeys: 2 }),
        )
        .map(([x, more]) => ({ query: x.query, body: { ...more, ...x.body }, kind: "extra" as const, plain: x })),
      weight: 2,
    },
  );
  if (props.length)
    out.push({
      arbitrary: fc
        .tuple(sent, fc.constantFrom(...props))
        .chain(([x, field]) =>
          otherType(schema.properties[field], x.body[field] ?? HINTS[field]?.[0] ?? "x").map((v) => ({
            query: x.query,
            body: { ...x.body, [field]: v },
            kind: "wrong-type" as const,
            field,
            plain: x,
          })),
        )
        .filter((x) => x.body[x.field] !== undefined),
      weight: 4,
    });
  if (required.length)
    out.push({
      arbitrary: fc.tuple(sent, fc.constantFrom(...required)).map(([x, field]) => {
        const { [field]: _, ...rest } = x.body;
        return { query: x.query, body: rest, kind: "missing" as const, field, plain: x };
      }),
      weight: 2,
    });
  if (refs.length || queryNames)
    out.push({
      arbitrary: fc
        .tuple(
          sent,
          fc.constantFrom(...refs, ...(queryNames ? ["?name"] : [])),
          fc.constantFrom("", "Nope/nothing-here", "no-such-id0"),
        )
        .map(([x, field, v]) =>
          field === "?name"
            ? { query: { ...x.query, name: v }, body: x.body, kind: "names-nothing" as const, field, plain: x }
            : { query: x.query, body: { ...x.body, [field]: v }, kind: "names-nothing" as const, field, plain: x },
        ),
      weight: 2,
    });
  if (dates.length)
    out.push({
      arbitrary: fc
        .tuple(sent, fc.constantFrom(...dates), fc.constantFrom(...NOT_DAYS))
        .map(([x, field, v]) => ({
          query: x.query,
          body: { ...x.body, [field]: v },
          kind: "bad-date" as const,
          field,
          plain: x,
        }))
        /* An `until` sent with `repeat: null` ends a repeat the same write removes: it is not read. */
        .filter((x) => !(x.field === "until" && x.body.repeat === null)),
      weight: 2,
    });
  if (strings.length)
    out.push({
      arbitrary: fc.tuple(sent, fc.constantFrom(...strings)).map(([x, field]) => ({
        query: x.query,
        body: { ...x.body, [field]: "x".repeat(3 * 1024 * 1024) },
        kind: "huge" as const,
        field,
        plain: x,
      })),
      weight: 1,
    });
  return fc.oneof(...out);
}

/* -- the routes this property runs, and the ones it leaves out ---------------------------------- */

const LEFT_OUT: Record<string, string> = {
  "POST /__board/file":
    "its body is an attachment's bytes, not JSON: there is no schema to generate from or bend; its refusals are a type (415) and a size (413), held by test/server/files-specific.test.ts",
  "POST /__board/chat/block":
    "answers only a chat's own MCP server, by its `X-AnyDag-Chat` header during a running turn: any other caller is a 403 before the body is read",
  "POST /__board/chat/access":
    "answers only a chat's own MCP server, by its `X-AnyDag-Chat` header during a running turn: any other caller is a 403 before the body is read",
};

const RUN = [
  "POST /__board/templates/starters",
  "POST /__board/task/number",
  "POST /__board/trash/empty",
  "POST /__board/assets/sweep",
  "POST /api/sync/unlink",
  "POST /api/sync/now",
];
/** The routes with no body: only R1, with none and with `{}`. */
const NO_BODY = new Set(RUN);

/* -- one case ----------------------------------------------------------------------------------- */

const said = (a: Answer): string => (typeof a.body === "string" ? a.body : String(a.body.error ?? a.body.message ?? ""));

const comparable = (s: Server): Record<string, string> => comparableBytes(s.env.root);

const target = (at: string, query: Record<string, string>): string => {
  const q = new URLSearchParams(query).toString();
  return q ? `${at}?${q}` : at;
};

/** F-45: the routes that answer a 400 their row does not list, for a body that is not a JSON object. */
const UNLISTED_400 = new Set([
  "POST /__board/trash/restore",
  "POST /__board/trash/delete",
  "POST /__board/components/delete",
  "POST /api/calendars/read",
  "POST /api/calendars/remove",
]);

async function send(s: Server, method: string, at: string, x: Sent): Promise<Answer> {
  try {
    return await s.call(method, target(at, x.query), x.raw ?? x.body);
  } catch (e) {
    /* F-45: `answers.setup.ts` throws on the 400 the row does not list, and the answer is lost with
       it; it is put back as the 400 it was, so the rest of the case is held. */
    const route = `${method} ${at}`;
    if (UNLISTED_400.has(route) && String((e as Error).message).includes(`does not list 400 for ${route}`))
      return { status: 400, body: { error: "(F-45: a 400 the document does not list)" } } as Answer;
    throw e;
  }
}

/** A 502 or 503: a server this one reaches did not answer, or none is set. */
const elsewhere = (status: number): boolean => status === 502 || status === 503;

/** F-44: the fields that name a thing, which a route reads as text before it reads the body's type. */
const NAMING = new Set(["name", "id", "template"]);

/** A refusal in words, and not a byte of the vault written. */
function refused(what: string, a: Answer, before: Record<string, string>, s: Server) {
  expect(a.status, `${what}: answered ${a.status} ${JSON.stringify(a.body).slice(0, 300)}`).toBeGreaterThanOrEqual(400);
  expect(said(a).trim().length, `${what}: refused with no words`).toBeGreaterThan(0);
  expect(vaultBytes(s.env.root), `${what}: refused (${a.status}) and wrote`).toEqual(before);
}

async function one(route: string, b: Bend): Promise<void> {
  const [method, at] = route.split(" ") as [string, string];
  const s = await seeded();
  const twins: Server[] = [];
  /* The same request with the bend undone, on a server of its own. */
  const unbent = async (x: Sent): Promise<{ a: Answer; s: Server }> => {
    const t = await seeded();
    twins.push(t);
    return { a: await send(t, method, at, x), s: t };
  };
  try {
    const before = vaultBytes(s.env.root);
    const a = await send(s, method, at, b);
    const what = `${route} ${b.kind}${"field" in b ? ` \`${b.field}\`` : ""} ${JSON.stringify(b.query)} ${
      b.raw ?? JSON.stringify(b.body).slice(0, 300)
    }`;
    if (elsewhere(a.status)) return refused(what, a, before, s);
    expect(a.status, `${what} → ${JSON.stringify(a.body).slice(0, 300)}`).toBeLessThan(500);
    switch (b.kind) {
      case "valid":
      case "huge":
        if (a.status >= 400) refused(what, a, before, s);
        return;
      case "wrong-type":
      case "missing":
      case "not-json": {
        /* F-43: a field of the wrong type is read as text, or dropped, and the body is answered as the
           one it then is — taken, or refused for what it now says. Held: never a 5xx (above), and a
           refusal in words with no byte written. */
        if (b.kind === "wrong-type") {
          if (a.status >= 400) refused(what, a, before, s);
          return;
        }
        refused(what, a, before, s);
        if (a.status === 400) return;
        /* F-44: a name left out, or of the wrong type, is read as text and not found. Held: a 404 in
           words, with no byte written. */
        if (b.kind === "missing" && NAMING.has(b.field) && a.status === 404) return;
        /* Another refusal is the route's for a field it reads before this one — a document that is not
           there — and the same request unbent is refused alike. */
        const plain = await unbent(b.plain);
        expect(`${plain.a.status} ${said(plain.a)}`, `${what}: refused ${a.status}, not 400, and unbent it is not`).toBe(
          `${a.status} ${said(a)}`,
        );
        return;
      }
      case "names-nothing":
      case "bad-date":
        refused(what, a, before, s);
        return;
      case "extra": {
        const plain = await unbent(b.plain);
        expect(a.status, `${what}: with a field the schema does not name, against ${plain.a.status} without`).toBe(
          plain.a.status,
        );
        expect(comparable(s), `${what}: a field the schema does not name changed what was written`).toEqual(comparable(plain.s));
        return;
      }
    }
  } finally {
    await s.close();
    for (const t of twins) await t.close();
  }
}

/* -- the property ------------------------------------------------------------------------------- */

/** F-46: a vault opened or made at a path too long for the disk. */
const tooLong = (route: string, b: Bend): boolean =>
  (route === "POST /api/vaults/open" || route === "POST /api/vaults/create") && b.kind === "huge";

/** F-47: a folder made where a file is, or a name that runs through one (`f.pdf/x`). */
const throughAFile = (route: string, b: Bend): boolean => {
  /* Read as F-43 reads them: `["f.pdf"]` is `f.pdf`. */
  const values = Object.values(b.body).map((v) =>
    typeof v === "string" ? v : Array.isArray(v) && v.every((x) => typeof x === "string") ? v.join(",") : "",
  );
  if (route === "POST /__board/mkdir" && values.includes("f.pdf")) return true;
  return (
    [
      "POST /__board/mkdir",
      "POST /__board/mvdir",
      "POST /__board/create",
      "POST /__board/rename",
      "POST /__board/duplicate",
    ].includes(route) && values.some((v) => v.startsWith("f.pdf/"))
  );
};

/** Routes a finding keeps out of the run below, each held in its own test. */
const HELD: Record<string, string> = {};

const WITH_BODY = (() => {
  const all: [string, Json][] = [];
  for (const route of (
    [
      "PUT /api/settings",
      "PUT /api/vault/settings",
      "PUT /api/tabs",
      "PUT /api/graph-view",
      "POST /__board/components/delete",
      "POST /__board/llm/test",
      "POST /__board/generate",
      "POST /api/practice",
      "PUT /api/practice",
      "POST /api/vaults/open",
      "POST /api/vaults/create",
      "POST /api/vaults/close",
      "POST /__board/transfer",
      "POST /__board/from-template",
      "POST /__board/patch",
      "POST /__board/put",
      "POST /__board/create",
      "POST /__board/rename",
      "POST /__board/duplicate",
      "POST /__board/delete",
      "POST /__board/retitle",
      "POST /__board/task",
      "POST /__board/task/log",
      "POST /__board/event",
      "POST /__board/event/occurrence",
      "POST /__board/table",
      "POST /__board/quiz",
      "POST /__board/diagnostics",
      "POST /__board/task/plan",
      "POST /__board/project",
      "POST /__board/project/create",
      "POST /__board/project/rename",
      "POST /__board/task/parent",
      "POST /__board/task/blocked-by",
      "POST /__board/task/take",
      "POST /__board/task/back",
      "POST /__board/task/hand",
      "POST /__board/turn",
      "POST /__board/mkdir",
      "POST /__board/rmdir",
      "POST /__board/mvdir",
      "POST /__board/trash/restore",
      "POST /__board/trash/delete",
      "POST /__board/asset",
      "POST /__board/upload",
      "POST /__board/tags/apply",
      "POST /__board/tags/rename",
      "POST /__board/tags/delete",
      "POST /__board/tags/color",
      "POST /__board/views/keep",
      "POST /__board/views/rename",
      "POST /__board/views/remove",
      "POST /api/calendars/add",
      "POST /api/calendars/read",
      "POST /api/calendars/remove",
      "POST /api/calendars/kept",
      "POST /__board/event/keep",
      "POST /__board/event/kept",
      "POST /__board/chat",
      "POST /__board/chat/rename",
      "POST /__board/chat/delete",
      "POST /__board/chat/turn",
      "POST /__board/chat/stop",
      "POST /__board/chat/approve",
      "POST /__board/chat/grant",
      "POST /__board/chat/undo",
      "POST /__board/chat/redo",
      "POST /api/sync/pair",
      "POST /api/sync/link",
      "POST /api/sync/devices/revoke",
      "PUT /api/telemetry",
      "POST /api/telemetry/events",
      "POST /api/feedback",
    ] as const
  ).filter((r) => !(r in HELD))) {
    const schema = bodySchema(route);
    if (!schema) throw new Error(`${route} has no JSON body in the document`);
    all.push([route, schema]);
  }
  return all;
})();

describe("PR18: routes refuse, and never coerce", () => {
  it("names every write route of the document: run, or left out with why", () => {
    namesEveryWrite([...RUN, ...WITH_BODY.map(([r]) => r), ...Object.keys(HELD)], LEFT_OUT);
  });

  for (const route of NO_BODY) {
    it(`${route}: it reads no body, and never answers a 5xx`, async () => {
      await fc.assert(
        fc.asyncProperty(bends(route, null), (b) => one(route, b)),
        { numRuns: 2 },
      );
    });
  }

  for (const [route, schema] of WITH_BODY) {
    it(
      `${route}: a body off its schema is refused in words, and writes nothing`,
      async () => {
        /* A fresh server a case, about 15 ms: a twentieth of the run count each (5 a route in the gate,
           500 in the nightly). */
        await fc.assert(
          fc.asyncProperty(bends(route, schema), (b) => {
            /* F-46 and F-47, held in their findings below. */
            fc.pre(!tooLong(route, b) && !throughAFile(route, b));
            return one(route, b);
          }),
          { numRuns: runs(0.05) },
        );
      },
      LIMIT,
    );
  }
});

/* -- findings ----------------------------------------------------------------------------------- */

describe("findings", () => {
  /** A 500 is logged with its stack: kept out of the run's output, and the log put back after. */
  const quiet = async (fn: () => Promise<void>) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await fn();
    } finally {
      log.mockRestore();
    }
  };

  const post = async (
    at: string,
    body: unknown,
  ): Promise<{ a: Answer; bytes: Record<string, string>; before: Record<string, string> }> => {
    const s = await seeded();
    try {
      const before = vaultBytes(s.env.root);
      const a = await s.call("POST", at, body as Json);
      return { a, before, bytes: vaultBytes(s.env.root) };
    } finally {
      await s.close();
    }
  };

  finding("F-43", 910, "a field of the wrong type is refused, not read as text and written with", async () => {
    /* `name: false` makes `false.md`; `to: []` renames the note to Untitled; `name: ["Notes/a"]` is read
       as `Notes/a` and renames it. */
    for (const [at, body] of [
      ["/__board/create", { name: false, kind: "note", text: "x" }],
      ["/__board/rename", { name: "Notes/a", kind: "note", to: [] }],
      ["/__board/rename", { name: ["Notes/a"], kind: "note", to: "Notes/z" }],
      ["/__board/mkdir", { name: false }],
    ] as const) {
      const { a, before, bytes } = await post(at, body);
      expect(a.status, `${at} ${JSON.stringify(body)}`).toBe(400);
      expect(bytes, `${at} ${JSON.stringify(body)} wrote`).toEqual(before);
    }
  });

  finding(
    "F-44",
    911,
    "a name left out, or of the wrong type, is a 400 that says so, not a 404 for `` or `[object Object]`",
    async () => {
      for (const [at, body] of [
        ["/__board/delete", { kind: "board" }],
        ["/__board/task/log", { name: {}, text: "x" }],
        ["/__board/components/delete", {}],
      ] as const) {
        const { a } = await post(at, body);
        expect(`${a.status} ${JSON.stringify(a.body)}`, `${at} ${JSON.stringify(body)}`).toMatch(/^400 /);
      }
    },
  );

  finding("F-45", 912, "a body that is not a JSON object is answered with a status its route's row lists", async () => {
    for (const route of UNLISTED_400) {
      const s = await seeded();
      try {
        /* `answers.setup.ts` throws when the answer is not one the row lists. */
        const a = await s.call("POST", route.split(" ")[1]!, "{");
        expect(a.status).toBe(400);
      } finally {
        await s.close();
      }
    }
  });

  finding("F-46", 913, "opening or making a vault at a path too long for the disk is refused in words, not a 500", () =>
    quiet(async () => {
      const long = path.join(OUTSIDE, "x".repeat(300));
      for (const [at, body] of [
        ["/api/vaults/open", { path: long }],
        ["/api/vaults/create", { parent: long, name: "made" }],
      ] as const) {
        const { a } = await post(at, body);
        expect(a.status, `${at} → ${JSON.stringify(a.body)}`).toBeLessThan(500);
      }
    }),
  );

  finding("F-47", 914, "a folder made where a file is, or a name through a file, is refused in words, not a 500", () =>
    quiet(async () => {
      for (const [at, body] of [
        ["/__board/mkdir", { name: "f.pdf" }],
        ["/__board/mkdir", { name: "f.pdf/x" }],
        ["/__board/mvdir", { name: "Notes", to: "f.pdf/x" }],
        ["/__board/create", { name: "f.pdf/x", kind: "note", text: "x" }],
        ["/__board/rename", { name: "Notes/a", kind: "note", to: "f.pdf/x" }],
      ] as const) {
        const { a, before, bytes } = await post(at, body);
        expect(a.status, `${at} ${JSON.stringify(body)} → ${JSON.stringify(a.body)}`).toBeLessThan(500);
        expect(bytes, `${at} ${JSON.stringify(body)} wrote`).toEqual(before);
      }
    }),
  );
});
