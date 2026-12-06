/**
 * The write routes of the local server, as its OpenAPI document lists them, and what the route
 * properties (PR14, PR18, PR19) share: the bytes of a vault, read whole, and the rule that each
 * property names every write route — in its run, or left out with why.
 */
import fs from "node:fs";
import path from "node:path";

import { expect } from "vitest";

import { BOARD, PDF, QUIZ, TABLE } from "../../test/server/helpers";
import { BARE, server, type Server } from "./harness";

type Json = Record<string, any>;

const DOC = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../../docs/api/local.openapi.json"), "utf8")) as Json;

/** Every operation of the document that is not a read: `POST /__board/patch`, `PUT /api/settings`. */
const WRITES: readonly string[] = Object.entries(DOC.paths as Json)
  .flatMap(([at, ops]) =>
    Object.keys(ops as Json)
      .filter((m) => ["post", "put", "patch", "delete"].includes(m))
      .map((m) => `${m.toUpperCase()} ${at}`),
  )
  .sort();

const operation = (route: string): Json => {
  const [method, at] = route.split(" ") as [string, string];
  return DOC.paths[at][method.toLowerCase()] as Json;
};

/** A schema with every `$ref` to the document's components put in its place. */
function resolved(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(resolved);
  if (!s || typeof s !== "object") return s;
  const o = s as Json;
  if (typeof o.$ref === "string") {
    const name = o.$ref.split("/").pop()!;
    return resolved(DOC.components.schemas[name]);
  }
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, resolved(v)]));
}

/** The JSON body a write route reads, as its row says it, or `null` for one that reads none (or bytes). */
export function bodySchema(route: string): Json | null {
  const s = operation(route).requestBody?.content?.["application/json"]?.schema;
  return s ? (resolved(s) as Json) : null;
}

/** The query parameters a write route reads, beside the vault's: each one's name, whether it must be sent, and its schema. */
export function queryOf(route: string): { name: string; required: boolean; schema: Json }[] {
  const [, at] = route.split(" ") as [string, string];
  const params = [...((DOC.paths[at] as Json).parameters ?? []), ...(operation(route).parameters ?? [])] as Json[];
  return params
    .filter((p) => p.in === "query" && p.name !== "vault")
    .map((p) => ({ name: p.name as string, required: !!p.required, schema: resolved(p.schema) as Json }));
}

/** Every file under `root`, by its path from there, and its bytes as a string: what "no byte written" compares. */
export function vaultBytes(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walk(abs);
      else out[path.relative(root, abs).split(path.sep).join("/")] = fs.readFileSync(abs).toString("latin1");
    }
  };
  walk(root);
  return out;
}

/**
 * The property's rule over the routes: every write route of the document is either in `covered` or
 * in `out` with the reason it is left out, and none is in both. A route added to the server fails
 * this until a property takes it or says why it does not.
 */
export function namesEveryWrite(covered: Iterable<string>, out: Record<string, string>): void {
  const run = [...new Set(covered)].sort();
  for (const r of run) expect(WRITES, `${r} is not a write route of the document`).toContain(r);
  for (const [r, why] of Object.entries(out)) {
    expect(WRITES, `${r} is not a write route of the document`).toContain(r);
    expect(why.trim().length, `${r} is left out without saying why`).toBeGreaterThan(20);
    expect(run, `${r} is both run and left out`).not.toContain(r);
  }
  expect([...run, ...Object.keys(out)].sort()).toEqual(WRITES);
}

/* -- the vault the properties of a route's body start from (PR18, PR19) ------------------------- */

const TASK = "---\ntitle: Ship it\nkind: task\nnumber: 1\nstate: todo\nproject: Launch\n---\nThe task.\n";
const OTHER = "---\ntitle: Other\nkind: task\nnumber: 2\nstate: todo\n---\n";
const PROJECT = "---\ntitle: Launch\nkind: project\nstate: active\nmilestones: [Alpha, Beta]\n---\nThe goal.\n";
export const NOTE = "---\ntitle: Notes\ntags: [web]\n---\n# Notes\n\nA paragraph.\n";
const SERIES =
  "---\ntitle: Weekly review\nkind: event\nstart: 2026-12-04T17:30+09:00\nend: 2026-12-04T18:00+09:00\nwhere: Room 4\nrepeat: weekly\nuntil: 2027-03-26\n---\nAgenda.\n";
const EVENT = "---\ntitle: Standup\nkind: event\nstart: 2026-12-09T09:00+00:00\nend: 2026-12-09T09:15+00:00\n---\n";
const TEMPLATE = "---\ntitle: Meeting\n---\n# {{title}}\n\nNotes.\n";
const VIEWS = '{\n  "v1": {\n    "name": "Mine",\n    "layout": "list"\n  }\n}\n';

/**
 * A document of every kind and what refers to them: two tasks (one in a project), a series and an
 * event, a board, a quiz, a table, a component, a template, an attachment and a kept view.
 */
export const SEED: Record<string, string | Buffer> = {
  "Notes/a.md": NOTE,
  "Tasks/t.md": TASK,
  "Tasks/u.md": OTHER,
  "Events/e.md": SERIES,
  "Events/one.md": EVENT,
  "Projects/Launch.md": PROJECT,
  "b.board.md": BOARD,
  "q.quiz.md": QUIZ,
  "t.table.md": TABLE,
  "components/c.board.md": BOARD,
  "Templates/Meeting.md": TEMPLATE,
  "f.pdf": PDF,
  ".anydag/views.json": VIEWS,
};

/** A fresh server on `SEED`, in a session that reaches nothing outside this process (`BARE`). */
export async function seeded(): Promise<Server> {
  const s = server({ env: BARE });
  for (const [file, data] of Object.entries(SEED)) {
    const abs = path.join(s.env.root, ...file.split("/"));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, data);
  }
  /* One read first: what it settles (the listing, the index) is not what a refusal must leave alone. */
  await s.get("/__board/list");
  return s;
}

/**
 * The vault's bytes as two servers making the same writes can agree on them: the vault's own id, a
 * trash entry's, a minted document's, attachment's and row's id, a minute, and the second a pasted
 * picture is named after, a chat's id, put in words. Two
 * registries are left out: `.anydag/tags.json`, a tag's colour — a tag nobody registered is drawn in
 * the default hue its name hashes to, the hue it is registered with — and `.anydag/tasks.json`, the
 * highest number given, which only rises (I1 of `tasks-model.test.ts` holds it).
 */
const REGISTRIES = new Set([".anydag/vault.json", ".anydag/tags.json", ".anydag/tasks.json"]);

export function comparable(root: string): Record<string, string> {
  const bytes = vaultBytes(root);
  /* A trash entry is named by what it holds — its name and kind, and its place among the entries
     holding the same — not by its id, which each server draws. */
  const entries = Object.keys(bytes)
    .map((f) => /^\.anydag\/trash\/([^/]+)\/entry\.json$/.exec(f)?.[1])
    .filter((id): id is string => !!id)
    .map((id) => {
      const e = JSON.parse(bytes[`.anydag/trash/${id}/entry.json`]!) as Json;
      return { id, label: `${e.kind}:${e.name}`, deleted: String(e.deleted), holds: JSON.stringify(e.holds ?? null) };
    })
    /* Two entries of one name deleted in one second are told apart by what each holds. */
    .sort((x, y) => x.deleted.localeCompare(y.deleted) || x.label.localeCompare(y.label) || x.holds.localeCompare(y.holds));
  const seen = new Map<string, number>();
  const named = new Map<string, string>();
  for (const e of entries) {
    const n = seen.get(e.label) ?? 0;
    seen.set(e.label, n + 1);
    named.set(e.id, `${e.label}#${n}`);
  }
  const out: Record<string, string> = {};
  for (const [file, data] of Object.entries(bytes)) {
    if (REGISTRIES.has(file)) continue;
    let at = file
      .replace(/^\.anydag\/trash\/([^/]+)\//, (_, id: string) => `.anydag/trash/${named.get(id) ?? "<id>"}/`)
      /* An attachment's record is named by its id; it is named here by the file it is the record of. */
      .replace(/^\.anydag\/files\/[a-z0-9]{10}\.json$/, () => `.anydag/files/<${String((JSON.parse(data) as Json).path)}>.json`)
      .replace(/\b\d{14}( \d+)?\b/g, "<stamp>")
      .replace(/^\.anydag\/chats\/[a-z0-9]{18}\//, ".anydag/chats/<chat>/");
    /* Two pictures pasted in one second are numbered, in another second not: both are a stamp, kept apart. */
    for (let n = 2; at in out; n++) at = `${at.replace(/#\d+$/, "")}#${n}`;
    out[at] = data
      .replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?Z)?(?=\s|"|$)/gm, "<time>")
      .replace(/\b\d{14}( \d+)?\b/g, "<stamp>")
      .replace(/\b[a-z0-9]{10}\b/g, "<id>")
      .replace(/\b[a-z0-9]{18}\b/g, "<chat>")
      .replace(/\{#[a-z0-9]{6}\}/g, "{#<id>}");
  }
  return out;
}
