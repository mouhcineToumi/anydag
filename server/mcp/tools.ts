/**
 * The MCP tools. **Each tool calls
 * its route** through a `Backend`, with the body the page would send — so the rules are the routes',
 * not a copy. What a tool adds is only what a caller with no page needs: a deep link to open, a name
 * where a route answers an id, and a `confirm` where the page would have asked in a modal.
 *
 * Two naming facts: `vault` in a tool's arguments is the id of an open vault;
 * scopes are one `--read-only` flag, and a tool says whether it `write`s;
 * and nothing is shared or signed in to, so the share and account tools are gone. The one thing that
 * leaves the machine is `feedback`, and only when the person asked for it in their words.
 *
 * Plain Node, no `@/` aliases and no `Session`: this is imported by the parity test as the list of
 * tool names, and by `server.ts` to register them.
 */

import { z } from "zod";

import { HUE_ORDER, type Hue } from "../../src/dsl/ir";
import { eventOf, isDay } from "../../src/note/event";
import { cleanTitle } from "../../src/note/format";
import {
  PROJECT_STATES,
  joinProblem,
  memberOf,
  nameKey,
  progressOf,
  projectNames,
  projectProblems,
  type Joined,
  type Project,
} from "../../src/note/project";
import { type RelationFacts, relationFacts } from "../../src/note/relations";
import { tagKey, tagsOf } from "../../src/note/tags";
import {
  landingOf,
  PRIORITIES,
  STATES,
  dueOf,
  numberOf,
  stateRank,
  stateOf,
  type Task,
  type TaskState,
  taskOf,
  titleStem,
  whoOf,
  withTask,
} from "../../src/note/task";
import { eventText } from "../../src/note/event";
import { logText } from "../../src/note/log";
import { repeatOf, untilOf, withSeries } from "../../src/note/repeat";
import { occurrences } from "../../src/note/series";
import type { DayHolds, Mark, RangeAnswer, RangeEvent } from "../../src/calendar/range";
import { remindProblem, withRemind } from "../../src/note/remind";
import { matchKept, tieKey, tiesAsked, type KeptRow, type Tie } from "../../src/calendar/kept";
import type { Plan } from "../../src/note/plan";
import { plusWeeks } from "../../src/note/week";
import { joinOf, withJoin } from "../../src/note/project";
import { TURN_KINDS } from "../../src/note/turn";
import { FetchRefused, fetchFile, type Fetched } from "../fetch";
import { endsBeforeItStarts, placed, withTitle } from "../frontmatter";
import { grammar } from "../grammar";
import { extOf } from "../names";
import { MIME, megabytes } from "../uploads";
import type { Answer, Backend, CallOptions } from "./backend";
import { MAX_DATA_BYTES } from "./frame";

/* -- the shapes a tool and its server share ------------------------------------------------- */

/** A refusal in a tool's words. `server.ts` turns it into an MCP tool error. */
export class ToolError extends Error {}

/** A picture, which a model gets to look at as image content rather than as text. */
export class Picture {
  constructor(
    readonly data: Uint8Array,
    readonly mime: string,
  ) {}
}

export interface Kit {
  readOnly: boolean;
  /** Where the answers come from (`in-process`, or the app's port). */
  via: string;
  /** A route's JSON answer; a refusal is a `ToolError` carrying the route's own words. */
  api(method: string, route: string, o?: Call): Promise<any>;
  /** A route's bytes (a file), with the same refusals. */
  bytes(method: string, route: string, o?: Call): Promise<{ data: Uint8Array; mime: string }>;
  /** The deep link that opens a document, in `vault` or the default one. */
  url(name: string, kind: string, vault?: string): Promise<string>;
  /** Refuse by naming the flag — for a tool that only sometimes writes. */
  needWrite(what: string): void;
  /**
   * Set for an Assistant chat: no tool has this process fetch a URL. The fetch leaves the machine
   * from here, before any route is called, so the chat's guard never sees it and nobody approves
   * it — and an agent steered by a planted note could put what it read into the address (#9).
   */
  noFetch?: boolean;
}

interface Call extends Omit<CallOptions, "raw"> {
  vault?: string | undefined;
}

export interface Tool {
  name: string;
  description: string;
  /** Whether it changes anything. `--read-only` refuses every tool that does. */
  write: boolean;
  input: z.ZodRawShape;
  run(args: any, kit: Kit): Promise<unknown>;
}

const READ_ONLY_FLAG = "--read-only";

/** What a route said when it refused, as a sentence: its `error`, its `code`, and for a 409 the base it now has. */
function refusal(status: number, body: any): ToolError {
  const said = body && typeof body === "object" ? body : {};
  let text = String(said.error ?? (typeof body === "string" && body ? body : `refused (${status})`));
  if (said.code) text += ` (code: ${said.code})`;
  if (status === 409 && said.base) {
    text += ` — its base is now ${said.base}; read it again and redo the change against what is there`;
  }
  return new ToolError(text);
}

const decoder = new TextDecoder();

/** `home`, for a chat's MCP server: the vault a document link names when a tool named none. */
export function makeKit(backend: Backend, readOnly: boolean, home?: string, noFetch = false): Kit {
  const send = async (method: string, route: string, o: Call = {}, raw = false): Promise<Answer> => {
    const { vault, ...rest } = o;
    const got = await backend.call(method, route, { ...rest, query: { ...rest.query, vault }, raw });
    if (got.status >= 200 && got.status < 300) return got;
    let body: unknown = got.json;
    if (body === undefined && got.bytes) {
      const text = decoder.decode(got.bytes);
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    throw refusal(got.status, body);
  };
  const enc = encodeURIComponent;
  const kit: Kit = {
    readOnly,
    noFetch,
    via: backend.via,
    async api(method, route, o) {
      return (await send(method, route, o)).json;
    },
    async bytes(method, route, o) {
      const got = await send(method, route, o, true);
      return { data: got.bytes ?? new Uint8Array(), mime: (got.headers["content-type"] ?? "").split(";")[0]! };
    },
    async url(name, kind, vault) {
      let id = vault ?? home;
      if (!id) {
        const listed = await kit.api("GET", "/api/vaults");
        id = (listed.vaults as { id: string; default: boolean }[]).find((v) => v.default)?.id;
      }
      return `anydag://open?${id ? `vault=${enc(id)}&` : ""}${kind}=${enc(name)}`;
    },
    needWrite(what) {
      if (readOnly) throw new ToolError(`this server was started with ${READ_ONLY_FLAG}, so it cannot ${what}`);
    },
  };
  return kit;
}

/* -- small shared pieces --------------------------------------------------------------------- */

export const NOTE_VAULT = "`vault` is an open vault's id from `vault_list`; left out, the default one (the vault opened last).";
const vault = z.string().optional().describe("An open vault's id from `vault_list`; the default vault when left out.");
const KINDS = ["board", "note", "quiz", "table", "file"] as const;
const kindOf = z.enum(KINDS);
const PLURAL = { board: "boards", note: "notes", quiz: "quizzes", table: "tables" } as const;
const TEXT_CAP = 200_000;

const tool = <S extends z.ZodRawShape>(def: {
  name: string;
  description: string;
  write: boolean;
  input: S;
  run: (args: z.infer<z.ZodObject<S>>, kit: Kit) => Promise<unknown>;
}): Tool => def as Tool;

const withNote = (text: string): string => `${text.trim()}\n${NOTE_VAULT}`;

/** A new document's text: the one given, titled when a title is given; *Untitled* when neither says anything. */
function blank(kind: string, title: string | undefined, text: string, named: boolean): string {
  if (title) return withTitle(text, title, kind);
  return text || named ? text : withTitle("", "Untitled", kind);
}

const leafOf = (n: string) => n.slice(n.lastIndexOf("/") + 1);
const inFolder = (folder: string | undefined, leaf: string) =>
  folder && folder.replace(/^\/+|\/+$/g, "") ? `${folder.replace(/^\/+|\/+$/g, "")}/${leaf}` : leaf;

/** The first and last day an event touches, as written. */
/**
 * An event as `event_list` reports it: its times, whether it is all day, where and its reminder — `null` for none —
 * and how it repeats: `null`, or its rule, the last day it can fall on and the days it skips.
 */
const eventFields = (event: {
  start: string;
  end?: string;
  where?: string;
  repeat?: string;
  until?: string;
  skip?: string[];
  remind?: string;
}) => ({
  start: event.start,
  end: event.end ?? null,
  all_day: isDay(event.start),
  where: event.where ?? null,
  repeat: event.repeat ? { rule: event.repeat, until: event.until ?? null, skip: event.skip ?? [] } : null,
  remind: event.remind ?? null,
});

/** An occurrence as `event_list` reports it: `null` for no end. */
type Occurrence = { date: string; start: string; end: string | null };

/**
 * Whether an event touches `since`–`until`: by its own days, or — a series — by one of its occurrences,
 * found by a jump, never by walking from its start. For a series with both days given, its occurrences
 * there; `true` for any other event that is in; `false` for one that is not.
 */
function inRange(
  event: { start: string; end?: string; repeat?: string; until?: string; skip?: string[] },
  since: string | undefined,
  until: string | undefined,
  zone: string,
): Occurrence[] | boolean {
  if (!event.repeat) {
    const [first, last] = eventDays(event);
    return !((since && last < since) || (until && first > until));
  }
  if (!occurrences(event, since ?? "0001-01-01", until ?? "9999-12-31", zone, 1).length) return false;
  if (!since || !until) return true;
  return occurrences(event, since, until, zone).map((o) => ({ date: o.date, start: o.start, end: o.end ?? null }));
}

/** The body `event_set` sends: each field it was given, `"none"` as `null`, and a plain note made again with no times. */
function eventBody(name: string, given: Record<string, unknown>): Record<string, unknown> {
  const { start, end, where, repeat, until, skip, remind } = given;
  const body: Record<string, unknown> = { name };
  if (start === "none") Object.assign(body, { start: null, end: null });
  else if (start !== undefined) body.start = start;
  if (end !== undefined && start !== "none") body.end = end === "none" ? null : end;
  for (const [key, value] of Object.entries({ where, repeat, until, remind }))
    if (value !== undefined) body[key] = value === "none" ? null : value;
  if (skip !== undefined) body.skip = skip;
  return body;
}

/** The words a `repeat` may be, for a refusal to say. */
const REPEAT_WORDS = "`daily`, `weekdays`, `weekly`, `every N weeks`, `monthly` or `yearly`";

/** An answer's first day: its `end` is `null` for none, which `eventDays` would read as an end. */
const firstDay = (e: { start: string; end: string | null }): string => eventDays({ start: e.start, end: e.end ?? undefined })[0];

/**
 * The other calendars' occurrences that touch `since` to `until` (#738): read from the copies the app
 * keeps, named by their calendar, never by an address — the route answers none.
 */
async function outsideFor(kit: Kit, ask: { since?: string; until?: string; project?: string; tag?: string }) {
  const { since, until, project, tag } = ask;
  /* A project or a tag leaves them out: they are in none and carry none. */
  const inScope = (!project || project === "none") && (!tag || tag === "none");
  if (!since || !until || !inScope) return {};
  return { outside: until < since ? [] : await outsideEvents(kit, since, until) };
}

async function outsideEvents(kit: Kit, since: string, until: string) {
  const got = await kit.api("GET", `/api/calendars/events?from=${since}&to=${until}`);
  const names = new Map<string, string>((got.calendars as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  return (
    (got.events as { calendar: string; uid: string; title: string; start: string; end?: string; where?: string }[])
      .filter((e) => {
        const [first, last] = eventDays(e);
        return last >= since && first <= until;
      })
      /* Not `eventFields`: an occurrence of another calendar's repeat is no series here, and has no `repeat` to say (#736). */
      .map((e) => ({
        calendar: names.get(e.calendar) ?? null,
        uid: e.uid,
        title: e.title,
        start: e.start,
        end: e.end ?? null,
        all_day: isDay(e.start),
        where: e.where ?? null,
      }))
  );
}

/** How the outside event a kept event names stands (#739), as `event_list` says it: `null` for an event not kept from one. */
type KeptSaid = {
  calendar: string;
  uid: string;
  state: KeptRow["state"] | "absent" | "repeats";
  now: { start: string; end: string | null } | null;
} | null;

/**
 * Each kept event's tie (#739) and the outside entries a kept file stands for — one entry, not two:
 * `matchKept`, the calendar's own rule, over the ties `/api/calendars/kept` answers. It reads the copies
 * the app has and writes nothing.
 */
async function keptFor(
  kit: Kit,
  events: Record<string, any>,
  outside: readonly { calendar: string | null; uid: string; start: string; end: string | null }[],
): Promise<{ said(name: string): KeptSaid; hidden: Set<number> }> {
  const asked = tiesAsked(events);
  const answered: ({ from: string; uid: string } & Tie)[] = asked.length
    ? (await kit.api("POST", "/api/calendars/kept", { body: { kept: asked } })).kept
    : [];
  const ties = new Map(answered.map((t) => [tieKey(t), t as Tie]));
  const ones = outside.flatMap((o, i) =>
    o.calendar === null
      ? []
      : [{ calendar: o.calendar, uid: o.uid, start: o.start, ...(o.end ? { end: o.end } : {}), key: String(i) }],
  );
  const { rows, hidden } = matchKept(events, ones, ties);
  const said = (name: string): KeptSaid => {
    const e = events[name];
    if (!e?.from || !e.uid) return null;
    const row = rows.get(name);
    const tie = ties.get(tieKey({ from: e.from, uid: e.uid }));
    const state = row?.state ?? (tie?.state === "repeats" ? "repeats" : "absent");
    const now = row?.state === "moved" ? { start: row.now.start, end: row.now.end ?? null } : null;
    return { calendar: e.from, uid: e.uid, state, now };
  };
  return { said, hidden: new Set([...hidden].map(Number)) };
}

function eventDays(event: { start: string; end?: string }): [string, string] {
  const first = event.start.slice(0, 10);
  const end = event.end;
  if (end === undefined || endsBeforeItStarts(event)) return [first, first];
  let last = end.slice(0, 10);
  if (!isDay(end) && end.slice(11, 16) === "00:00" && last > first) {
    const d = new Date(`${last}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    last = d.toISOString().slice(0, 10);
  }
  return [first, last > first ? last : first];
}

/** Whether `task` is in the state and has the number `task_list` asked for, when it asked. */
const asked = (task: Task, state: TaskState | undefined, number: number | undefined): boolean =>
  (!state || task.state === state) && (number === undefined || task.number === number);

/** One row of `task_list`'s answer: every field there, `null` for one the task has none of. */
const taskRow = (
  name: string,
  task: Task,
  title: string | null,
  project: string | null,
  milestone: string | null,
  tags: readonly string[],
  related: RelationFacts = {},
) => ({
  name,
  number: task.number ?? null,
  title,
  state: task.state,
  priority: task.priority ?? null,
  due: task.due ?? null,
  start: task.start ?? null,
  who: task.who ?? null,
  week: task.week ?? null,
  day: task.day ?? null,
  project,
  milestone,
  tags,
  ...relationRow(task, related),
});

/** A `task_list` row's relations (#718): the two lines as written, and what they work out to now. */
const relationRow = (task: Task, related: RelationFacts) => ({
  parent: task.parent ?? null,
  blocked_by: task.blockedBy ?? null,
  subtasks: related.subtasks ?? null,
  blocked: related.blockedBy !== undefined,
});

/** `task_list`'s `number`: `31` or `#31`, or `undefined` for none asked; anything else is refused. */
function numberArg(number: number | string | undefined): number | undefined {
  if (number === undefined) return undefined;
  const n = numberOf(number);
  if (n === undefined) throw new ToolError(`\`${number}\` is not a task's number: write it 31 or #31`);
  return n;
}

/** The vault's projects as a listing has them: each name's notes (`projectNames`) and what each project is. */
interface Listed {
  projects: Record<string, Project>;
  titles: Record<string, string>;
  joins?: Record<string, Joined>;
}

/** The project note a listed document is in, by its `project:` line (#719), or `null`. */
const homeOf = (got: Listed, names: ReadonlyMap<string, readonly string[]>, name: string): string | null =>
  memberOf(got.joins?.[name], names) ?? null;

/**
 * A project named by its name or its note: the note, or `null` with `none` for `"none"` — the
 * documents in no project. A name no project has is refused, saying where to look.
 */
function projectArg(project: string, got: Listed): { only: string | null; none: boolean } {
  if (project === "none") return { only: null, none: true };
  const only = project in got.projects ? project : projectNames(got.projects, got.titles).get(nameKey(project))?.[0];
  if (!only) throw new ToolError(`no project \`${project}\` — \`project_list\` says which there are`);
  return { only, none: false };
}

/** Whether a document in the project note `home` (`null` for none) passes a `project` filter: any when none is asked. */
function projectFilter(project: string | undefined, got: Listed): (home: string | null) => boolean {
  if (!project) return () => true;
  const { only, none } = projectArg(project, got);
  return none ? (home) => home === null : (home) => home === only;
}

/** A task's project and milestone in a `/__board/task` body: each by its name, `"none"` taking it out. */
async function joinFields(
  project: string | undefined,
  milestone: string | undefined,
  listed: () => Promise<Listed>,
): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  if (project !== undefined) out.project = project === "none" ? null : projectLine(project, await listed());
  if (milestone !== undefined) out.milestone = milestone === "none" ? null : milestone;
  return out;
}

/** A task's project and milestone, as `task_create` and `task_set` take them: each by its name. */
const JOIN_INPUT = { project: z.string().optional(), milestone: z.string().optional() };

/** What a project named by its name or its note is called — its own spelling — for a `project:` line. */
function projectLine(project: string, got: Listed): string {
  const { only } = projectArg(project, got);
  return got.titles[only!] ?? leafOf(only!);
}

function pictureOf(data: Uint8Array, mime: string, path: string): Picture {
  const ext = path.includes(".") ? path.split(".").pop()!.toLowerCase() : "png";
  const fixed = { jpg: "image/jpeg", svg: "image/svg+xml" }[ext];
  return new Picture(data, mime.startsWith("image/") ? mime : (fixed ?? `image/${ext}`));
}

/* -- the seven things a document of any kind has ---------------------------------------------- */

/*
 * A listing a model can read: one folder of it, a page at a time.
 *
 * `quiz_list` answered every quiz with every folder beside it, and at 224 quizzes that was 102 KB —
 * over a client's limit for a tool's answer, so an agent could not read it at all. Every list tool
 * takes `folder` (everything under it, subfolders included — the project rule) and pages its names,
 * `limit` at a time from an opaque `cursor`, saying how many there are in all and where the next page
 * starts. The maps beside the names — titles, ids, tasks — are cut to the page.
 */
/** Enough to see a folder whole, little enough to read: about 45 KB of quizzes at the most. */
const LIMIT = 100;
const MAX_LIMIT = 500;

interface Page {
  names: string[];
  folders: string[];
  total: number;
  next_cursor: string | null;
}

/** The three arguments every list tool takes. */
const pageArgs = {
  folder: z.string().optional().describe("Only what is under this folder, subfolders included."),
  limit: z.number().int().default(LIMIT).describe(`How many at a time: ${LIMIT} unless said, at most ${MAX_LIMIT}.`),
  cursor: z.string().optional().describe("Where the page starts: a listing's `next_cursor`, as it came."),
};

const PAGE_NOTE =
  "`folder` narrows it to what is under that folder, subfolders included; it comes `limit` at a time (100, at most 500), and `next_cursor`, when there is more, is the `cursor` for the next page — `total` says how many there are in all.";

const under = (name: string, folder: string): boolean => name.startsWith(`${folder}/`);

/** The names under `folder` (all of them without one), `limit` from `cursor`, and the folders under it. */
function page(
  names: Iterable<string>,
  folders: Iterable<string>,
  opts: { folder?: string; limit?: number; cursor?: string } = {},
): Page {
  const where = (opts.folder ?? "").replace(/^\/+|\/+$/g, "");
  const size = opts.limit ?? LIMIT;
  if (!Number.isInteger(size) || size < 1 || size > MAX_LIMIT) throw new ToolError(`\`limit\` is from 1 to ${MAX_LIMIT}`);
  const start = opts.cursor ? Number(opts.cursor) : 0;
  if (!Number.isInteger(start) || start < 0 || (opts.cursor !== undefined && !/^\d+$/.test(opts.cursor))) {
    throw new ToolError("that `cursor` is not one a listing gave — pass `next_cursor` as it came");
  }
  const matching = [...names].filter((n) => !where || under(n, where));
  const shown = matching.slice(start, start + size);
  const end = start + shown.length;
  return {
    names: shown,
    folders: [...folders].filter((f) => !where || f === where || under(f, where)),
    total: matching.length,
    next_cursor: end < matching.length ? String(end) : null,
  };
}

async function docList(
  kit: Kit,
  kind: "board" | "note" | "quiz" | "table",
  v?: string,
  paging: { folder?: string; limit?: number; cursor?: string } = {},
) {
  const got = await kit.api("GET", "/__board/list", { vault: v });
  const shown = page(got[PLURAL[kind]] as string[], got.folders as string[], paging);
  const names = shown.names;
  const mine = new Set(names);
  const only = <T>(m: Record<string, T>) => Object.fromEntries(Object.entries(m ?? {}).filter(([n]) => mine.has(n)));
  const out: Record<string, unknown> = {
    [PLURAL[kind]]: names,
    folders: shown.folders,
    titles: only(got.titles),
    ids: only(got.ids),
    tags: only(got.tags),
    total: shown.total,
    next_cursor: shown.next_cursor,
  };
  if (kind === "note") {
    out.tasks = only(got.tasks);
    out.projects = only(got.projects);
    out.events = only(got.events);
    out.created = only(got.created);
  }
  if (kind === "quiz") out.questions = only(got.questions);
  return out;
}

async function docRead(kit: Kit, kind: string, name: string, v?: string) {
  const got = await kit.api("GET", "/__board/get", { vault: v, query: { name, kind } });
  return { ...got, ...(typeof got?.text === "string" ? { tags: tagsOf(got.text) } : {}), url: await kit.url(name, kind, v) };
}

async function docCreate(
  kit: Kit,
  kind: string,
  name: string,
  text: string,
  title: string | undefined,
  v?: string,
  tags?: string[],
) {
  kit.needWrite(`make a ${kind}`);
  const body = { name, text: blank(kind, title, text, !!name), kind };
  const got = await kit.api("POST", "/__board/create", { vault: v, body });
  if (!tags?.length) return { name: got.name, id: got.id, base: got.base, url: await kit.url(got.name, kind, v) };
  const now = await tagNew(kit, got.name, kind, tags, v);
  const read = await kit.api("GET", "/__board/get", { vault: v, query: { name: got.name, kind } });
  return { name: got.name, id: got.id, base: read.base, tags: now, url: await kit.url(got.name, kind, v) };
}

/** `tags` for a document just made: `/tags/apply`, which creates a tag the vault has never seen. */
async function tagNew(kit: Kit, name: string, kind: string, tags: string[] | undefined, v?: string): Promise<string[]> {
  if (!tags?.length) return [];
  const got = await kit.api("POST", "/__board/tags/apply", { vault: v, body: { name, kind, add: tags } });
  return got.tags as string[];
}

/** The `tags` a create tool takes. */
/** `tag` on a listing: one tag, any case, or `none` for the documents carrying none. */
const tagInput = z.string().optional().describe("Only what carries this tag, ignoring case — or `none` for what carries no tag.");
const tagged = (tag: string | undefined, tags: readonly string[] | undefined): boolean =>
  tag === undefined || (tag === "none" ? !tags?.length : !!tags?.some((t) => tagKey(t) === tagKey(tag)));

const tagsInput = z
  .array(z.string())
  .optional()
  .describe(
    "Tags for the new document — its frontmatter `tags:`; a tag the vault has never seen is created in its default colour",
  );

/** What every whole-text write tool says about the document's id (#401). */
const KEEPS_ID =
  "A text with no `id:` line in its frontmatter keeps the document's id: the server writes it back in, so every `dag:` reference still names it, and the text stored differs from yours by that line — take `base` from the answer rather than hashing what you sent.";

async function docWrite(kit: Kit, kind: string, name: string, text: string, base: string | undefined, v?: string) {
  kit.needWrite(`write a ${kind}`);
  const got = await kit.api("POST", "/__board/put", {
    vault: v,
    query: { name, kind },
    body: { text, ...(base !== undefined ? { base } : {}) },
  });
  return { name, base: got.base, url: await kit.url(name, kind, v) };
}

async function docMove(kit: Kit, kind: string, name: string, to: string, copy: boolean, v?: string) {
  kit.needWrite(`${copy ? "copy" : "rename"} a ${kind}`);
  const got = await kit.api("POST", copy ? "/__board/duplicate" : "/__board/rename", { vault: v, body: { name, to, kind } });
  return { name: got.name, id: got.id, url: await kit.url(got.name, kind, v) };
}

async function docDelete(kit: Kit, kind: string, name: string, v?: string) {
  kit.needWrite(`delete a ${kind}`);
  const got = await kit.api("POST", "/__board/delete", { vault: v, body: { name, kind } });
  return { name, kind, trash: got.trash };
}

async function docTitle(kit: Kit, kind: string, name: string, title: string, follow: boolean, v?: string) {
  kit.needWrite(`retitle a ${kind}`);
  const got = await kit.api("POST", "/__board/retitle", { vault: v, body: { name, kind, title, follow } });
  return { ...got, url: await kit.url(got.name, kind, v) };
}

/** Where a task made in `project` lands, unless a state was sent (T4.0): its Backlog, else Inbox. */
const taskLandingState = (project: string | undefined, asked: TaskState | undefined): TaskState =>
  asked ?? landingOf({ ...(project !== undefined ? { project } : {}) }).state;

/** The tools every text kind has, named `<kind>_…` and described for that kind. */
function kindTools(
  kind: "note" | "quiz" | "table",
  lines: {
    read: string;
    create: string;
    write: string;
    rename: string;
    duplicate: string;
    del: string;
    title: string;
    list: string;
  },
): Tool[] {
  const createArgs = { name: z.string().default(""), text: z.string().default(""), title: z.string().optional(), vault };
  return [
    tool({
      name: `${kind}_list`,
      description: withNote(`${lines.list}\n\n${PAGE_NOTE}`),
      write: false,
      input: { ...pageArgs, vault },
      run: ({ folder, limit, cursor, vault: v }, kit) => docList(kit, kind, v, { folder, limit, cursor }),
    }),
    tool({
      name: `${kind}_read`,
      description: withNote(lines.read),
      write: false,
      input: { name: z.string(), vault },
      run: ({ name, vault: v }, kit) => docRead(kit, kind, name, v),
    }),
    tool({
      name: `${kind}_create`,
      description: withNote(lines.create),
      write: true,
      input: kind === "note" ? { ...createArgs, tags: tagsInput } : createArgs,
      run: (
        { name, text, title, vault: v, ...more }: { name: string; text: string; title?: string; vault?: string; tags?: string[] },
        kit,
      ) => docCreate(kit, kind, name, text, title, v, more.tags),
    }),
    tool({
      name: `${kind}_write`,
      description: withNote(lines.write),
      write: true,
      input: { name: z.string(), text: z.string(), base: z.string().optional(), vault },
      run: ({ name, text, base, vault: v }, kit) => docWrite(kit, kind, name, text, base, v),
    }),
    tool({
      name: `${kind}_rename`,
      description: withNote(lines.rename),
      write: true,
      input: { name: z.string(), to: z.string(), vault },
      run: ({ name, to, vault: v }, kit) => docMove(kit, kind, name, to, false, v),
    }),
    tool({
      name: `${kind}_duplicate`,
      description: withNote(lines.duplicate),
      write: true,
      input: { name: z.string(), to: z.string(), vault },
      run: ({ name, to, vault: v }, kit) => docMove(kit, kind, name, to, true, v),
    }),
    tool({
      name: `${kind}_delete`,
      description: withNote(lines.del),
      write: true,
      input: { name: z.string(), vault },
      run: ({ name, vault: v }, kit) => docDelete(kit, kind, name, v),
    }),
    tool({
      name: `${kind}_title`,
      description: withNote(lines.title),
      write: true,
      input: { name: z.string(), title: z.string(), follow: z.boolean().default(false), vault },
      run: ({ name, title, follow, vault: v }, kit) => docTitle(kit, kind, name, title, follow, v),
    }),
  ];
}

/* -- the tools ------------------------------------------------------------------------------- */

const boardTools: Tool[] = [
  tool({
    name: "board_list",
    description: withNote(
      "Every board in a vault, and every folder — the empty ones included.\n\n" +
        "A board's name carries its folder: `reference/erd` is the board `erd` in `reference/`. `ids` maps each name to its permanent id, which a rename or a move does not change.\n\n" +
        PAGE_NOTE,
    ),
    write: false,
    input: { ...pageArgs, vault },
    run: ({ folder, limit, cursor, vault: v }, kit) => docList(kit, "board", v, { folder, limit, cursor }),
  }),
  tool({
    name: "board_read",
    description: withNote(
      "One board's whole text, with the `base` any write of it has to carry.\n\n" +
        "`base` is a sha1 of the file. Pass the one you read back to `board_write` or `board_patch`: a board has two writers — you and a person dragging a box — and a write against a version that has moved is refused rather than silently winning. `url` is a deep link the AnyDag app opens.",
    ),
    write: false,
    input: { name: z.string(), vault },
    run: ({ name, vault: v }, kit) => docRead(kit, "board", name, v),
  }),
  tool({
    name: "board_fences",
    description: withNote(
      "What items are on a board — each one's id, type, page and line — without its whole text. Read this before `board_read` on a board you only need one item of.",
    ),
    write: false,
    input: { name: z.string(), vault },
    run: ({ name, vault: v }, kit) => kit.api("GET", "/__board/fences", { vault: v, query: { name } }),
  }),
  tool({
    name: "board_diagnose",
    description: withNote(
      "What is wrong with a board's text, as stable codes with the line each is on.\n\n" +
        "`E_*` stops a diagram drawing and `W_*` does not; `EB_*` is the board file itself — the frontmatter, a fence line, an attribute — rather than the DSL inside it. **Branch on the code**: the message beside it is written for a person and may be reworded.\n\n" +
        "Give `text` to check a draft before `board_create`, with nothing read or written.\n\n" +
        "This is the parser's half only. What is wrong with the *drawing* — an edge through a card, two labels on one spot — is measured off a laid-out page; open the `url` in the app.",
    ),
    write: false,
    input: { name: z.string().default(""), text: z.string().optional(), vault },
    run: async ({ name, text, vault: v }, kit) => {
      if (text !== undefined) return draftCheck(kit, "board", name, text);
      if (!name) throw new ToolError("say which board: `name`, or `text` for a draft");
      return {
        ...(await kit.api("GET", "/__board/diagnostics", { vault: v, query: { name, kind: "board" } })),
        url: await kit.url(name, "board", v),
      };
    },
  }),
  tool({
    name: "board_create",
    description: withNote(
      "Make a board. The name is settled by the server and may not be the one asked for.\n\n" +
        "A name already taken is numbered rather than refused — `plan` becomes `plan-2` — so open the `name` that comes back rather than the one that went in. A `/` in the name puts the board in that folder, making it if it does not exist.",
    ),
    write: true,
    input: { name: z.string().default(""), text: z.string().default(""), vault },
    run: ({ name, text, vault: v }, kit) => docCreate(kit, "board", name || "board", text, undefined, v),
  }),
  tool({
    name: "board_write",
    description: withNote(
      "Replace a board's whole text. What to use when you are writing or rewriting a diagram.\n\n" +
        "Pass the `base` from `board_read`. Without one the write wins unconditionally, which will throw away an edit somebody made while you were thinking; with one, a board that moved underneath answers a conflict carrying the text that replaced it, and the right response is to read that, redo the change against it and write again.\n\n" +
        "Give every fence a `#id`. One you leave off is written for you — the id the item would have been numbered with — so the text that comes back may differ from the text you sent by exactly those ids; read `base` from the answer rather than hashing what you sent.\n\n" +
        KEEPS_ID,
    ),
    write: true,
    input: { name: z.string(), text: z.string(), base: z.string().optional(), vault },
    // Every item leaves carrying its id in the file, whatever the agent wrote — the stamp is the
    // grammar's, run here because `/put` is the undo path and never stamps.
    run: async ({ name, text, base, vault: v }, kit) => {
      kit.needWrite("write a board");
      return docWrite(kit, "board", name, await grammar.stamp(text), base, v);
    },
  }),
  tool({
    name: "board_patch",
    description: withNote(
      "Change part of a board, leaving the rest of the file byte for byte as it was.\n\n" +
        'An op is one of `{id, attrs}` · `{id, body}` · `{id, remove: true}` · `{insert: "<text>", after?: "<id>"}` · `{meta: {...}}` — the frontmatter. Use this rather than `board_write` when a person may be editing the same board: it rewrites one span, so their concurrent change to another item survives and the diff stays the size of the edit.\n\n' +
        "`attrs` merges; a key set to null is removed. A `remove` takes every link that named the item, or a card inside it, out of the board's `edges` fences in the same write.",
    ),
    write: true,
    input: { name: z.string(), ops: z.array(z.record(z.string(), z.unknown())), base: z.string().optional(), vault },
    run: async ({ name, ops, base, vault: v }, kit) => {
      kit.needWrite("patch a board");
      const got = await kit.api("POST", "/__board/patch", {
        vault: v,
        query: { name },
        body: { ops, ...(base !== undefined ? { base } : {}) },
      });
      return { name, base: got.base, text: got.text, url: await kit.url(name, "board", v) };
    },
  }),
  tool({
    name: "board_rename",
    description: withNote(
      "Rename or move a board. A `/` in `to` is the folder it moves into, assets and all.\n\nWithin one vault; `board_transfer` moves a board to another.",
    ),
    write: true,
    input: { name: z.string(), to: z.string(), vault },
    run: ({ name, to, vault: v }, kit) => docMove(kit, "board", name, to, false, v),
  }),
  tool({
    name: "board_duplicate",
    description: withNote("Copy a board. The copy's name is numbered if `to` is taken."),
    write: true,
    input: { name: z.string(), to: z.string(), vault },
    run: ({ name, to, vault: v }, kit) => docMove(kit, "board", name, to, true, v),
  }),
  tool({
    name: "board_delete",
    description: withNote(
      "Delete a board." +
        " It goes to the vault's trash, where `trash_restore` puts it back as it was — with its id, so every reference to it works again — for thirty days.",
    ),
    write: true,
    input: { name: z.string(), vault },
    run: async ({ name, vault: v }, kit) => {
      const got = await docDelete(kit, "board", name, v);
      return { name: got.name, trash: got.trash };
    },
  }),
  tool({
    name: "board_transfer",
    description:
      "Move a board, a note, a quiz, a table or an attachment — or with `folder`, a whole folder and everything in it — from one vault to another, with its id, so a reference to it keeps working.\n\n" +
      "`vault` is where it is now (left out, the default) and `to` the id of the open vault it goes to, both from `vault_list`. A name already taken there is numbered, so open the `name` that comes back; a folder already there is refused. The original is removed once the copy is made.",
    write: true,
    input: { name: z.string().default(""), to: z.string(), vault, kind: kindOf.default("board"), folder: z.string().optional() },
    run: async ({ name, to, vault: v, kind, folder }, kit) => {
      kit.needWrite("move a document between vaults");
      const body = folder !== undefined ? { folder, to } : { name, kind, to };
      const got = await kit.api("POST", "/__board/transfer", { vault: v, body });
      return folder !== undefined ? got : { ...got, vault: to, url: await kit.url(got.name, kind, to) };
    },
  }),
  tool({
    name: "board_mkdir",
    description: withNote(
      "Make a folder. Idempotent — a folder asked for twice is one folder, not `reference-2`.\n\nOnly needed for a folder with nothing in it yet: a board named `reference/erd` makes `reference/` on its own.",
    ),
    write: true,
    input: { name: z.string(), vault },
    run: ({ name, vault: v }, kit) => {
      kit.needWrite("make a folder");
      return kit.api("POST", "/__board/mkdir", { vault: v, body: { name } });
    },
  }),
  tool({
    name: "board_rmdir",
    description: withNote(
      "Remove a folder. An empty one goes on its own; one with anything in it is refused.\n\n" +
        "With `recursive`, everything in it goes too — every board, note, quiz, table, image and folder — into the trash as one entry, which `trash_restore` puts back whole. **Ask the person** first all the same, and pass `confirm` as the folder's path exactly: that is their answer. What went comes back, counted, with the trash entry.",
    ),
    write: true,
    input: { name: z.string(), recursive: z.boolean().default(false), confirm: z.string().optional(), vault },
    run: ({ name, recursive, confirm, vault: v }, kit) => {
      kit.needWrite("remove a folder");
      if (recursive && confirm !== name)
        throw new ToolError(`emptying \`${name}\` takes everything in it: ask the person, and pass \`confirm\` as \`${name}\``);
      return kit.api("POST", "/__board/rmdir", { vault: v, body: { name, recursive } });
    },
  }),
  tool({
    name: "board_mvdir",
    description: withNote(
      "Rename or move a folder with every board, note, image and folder in it, in one step.\n\n" +
        "`to` is the whole new path: `work` → `archive/work` moves it into `archive/`, and `work` → `done` renames it. A destination that already exists is refused, never numbered, and so is moving a folder into itself. To move one board, use `board_rename` with its new full name.",
    ),
    write: true,
    input: { name: z.string(), to: z.string(), vault },
    run: ({ name, to, vault: v }, kit) => {
      kit.needWrite("move a folder");
      return kit.api("POST", "/__board/mvdir", { vault: v, body: { name, to } });
    },
  }),
  tool({
    name: "board_title",
    description: withNote(
      "Call a board something: the `title:` line of its frontmatter, and no other byte.\n\n" +
        "The title is what a person knows it by — the sidebar's row, a reference's words. With `follow`, the file's name follows it (`Q3 plan` → `Q3 plan`, numbered if taken), as the sidebar's rename does; open the `name` that comes back. Its id never changes.",
    ),
    write: true,
    input: { name: z.string(), title: z.string(), follow: z.boolean().default(false), vault },
    run: ({ name, title, follow, vault: v }, kit) => docTitle(kit, "board", name, title, follow, v),
  }),
];

const noteTools = kindTools("note", {
  list: "Every note in a vault, with its title and id, and every folder.\n\n`tasks` says which notes are tasks (a `status:` and maybe a `due:` and a `start:`), `projects` which are projects (a `project:` and maybe a `hue:`), `events` which are events (`kind: event`, or a `start:` on a note that is no task, and maybe an `end:`, a `where:` and a `remind:`); `created` when each was made, in UTC.",
  read: "One note's whole text — Markdown with optional frontmatter — and the `base` a write of it must carry. A reference to another document is `[Title](dag:<id>)`; an embed `![Title](dag:<id>)`. A plain `[[wikilink]]` is followed by name and never rewritten.",
  create:
    "Make a note. The name is settled by the server — numbered if taken. With a `title` the file is named after it, in the folder `name` gives (`work/` puts it in `work`); with neither text nor title it starts *Untitled*, as New note does. Plain Markdown: headings, lists, checklists, tables, quotes, code, images.",
  write:
    "Replace a note's whole text.\n\nPass the `base` from `note_read`: a person may be typing in it, and a note that moved underneath answers a conflict naming its new base — read it again, redo the change, write again. Without one the write wins unconditionally.\n\n" +
    KEEPS_ID,
  rename: "Rename or move a note, its images with it. A `/` in `to` is the folder it moves into.",
  duplicate: "Copy a note. The copy is a new document with its own id.",
  del:
    "Delete a note." +
    " It goes to the vault's trash, where `trash_restore` puts it back as it was — with its id, so every reference to it works again — for thirty days.",
  title:
    "Call a note something: its frontmatter's `title:`, and no other byte. With `follow` the file's name follows the title, as the title field at the top of the note's page does.",
});

const quizTools = kindTools("quiz", {
  list: "Every quiz in a vault, with its title, id and how many questions it asks.",
  read: "One quiz's whole text, and the `base` a write of it must carry.\n\nA quiz is strict Markdown: a `##` heading per question, its options one checklist (`- [x]` right, `- [ ]` wrong), and one `>` quote explaining the answer. With no checklist, the closing quote is the answer: an open question, or a flashcard when the heading says `card` (`## What is MVCC? {#q1a2b3 card}`). An option may run over several lines — every line indented two spaces under it is its own, a fenced code block included — so a snippet goes in its option, not in the prompt. `quiz_questions` answers the same as data.",
  create:
    "Make a quiz. The name is settled by the server and may be numbered; with a `title` the file is named after it. Write the questions as `## Question?` then `- [x] right` / `- [ ] wrong` then `> why`, and check it with `quiz_check`. An option may hold a code block, indented two spaces under its `- [ ]` line. A question with no checklist and a `>` quote at its end is answered in words: the quote is its model answer, and the person says whether they had it.",
  write:
    "Replace a quiz's whole text, under the `base` from `quiz_read`. Keep every question's `{#id}`: what somebody answered is recorded against it. To change one question, add one, remove one or reorder them, `quiz_question_set`, `quiz_question_remove` and `quiz_question_move` send that question alone and leave every other byte as it is.\n\n" +
    KEEPS_ID,
  rename: "Rename or move a quiz. Its id, and so what was answered in it, go with it.",
  duplicate: "Copy a quiz. The copy is a new document: nothing answered in the original is in it.",
  del:
    "Delete a quiz." +
    " It goes to the vault's trash, where `trash_restore` puts it back as it was — with its id, so every reference to it works again — for thirty days.",
  title: "Call a quiz something: its frontmatter's `title:`. With `follow` the file's name follows.",
});

/** A draft checked with nothing read or written. */
function draftCheck(kit: Kit, kind: string, name: string, text: string) {
  return kit.api("POST", "/__board/diagnostics", { body: { text, kind, name } });
}

/** `POST /__board/quiz`: the ops, and what an agent needs back — not the whole text again. */
async function questionOps(kit: Kit, name: string, ops: Record<string, unknown>[], base: string | undefined, v?: string) {
  kit.needWrite("edit a quiz");
  const got = await kit.api("POST", "/__board/quiz", { vault: v, body: { name, ops, ...(base !== undefined ? { base } : {}) } });
  const ids: string[] = got.ids ?? [];
  const mine = new Set(ids);
  const problems = ((got.diagnostics ?? []) as any[]).filter((d) => mine.has(d.question) || d.severity === "error");
  return {
    name,
    id: ids[0] ?? null,
    changed: Boolean(got.changed),
    base: got.base,
    problems,
    url: await kit.url(name, "quiz", v),
  };
}

function at(op: Record<string, unknown>, before?: string, after?: string): Record<string, unknown> {
  if (before && after) throw new ToolError("`before` or `after`, not both");
  if (before) op.before = before;
  if (after) op.after = after;
  return op;
}

const quizMore: Tool[] = [
  tool({
    name: "quiz_question_set",
    description: withNote(
      "Write **one** question of a quiz and no other byte of it: add it, or replace the question with its `{#id}` — rather than sending the whole quiz to `quiz_write`.\n\n" +
        "`markdown` is the question as the file holds it, from its `##` heading: the prompt, the options as one checklist (an option may hold a code block, indented two spaces), and the `>` explanation — or, for a question answered in words, no checklist and a `>` model answer. It is written exactly as given. Its id is the heading's `{#id}`, or `id`; with neither it is a new question and one is minted. A new one goes at the end, or `before` or `after` the question named. Refused, with why, if it is not exactly one question a run could ask.\n\n" +
        "Pass `base` to refuse the write if the quiz moved since you read it; without one an edit that meets another writer's is redone on the text that beat it. Answers the question's `id`, the quiz's new `base`, and the `problems` the parser has with it.",
    ),
    write: true,
    input: {
      name: z.string(),
      markdown: z.string(),
      id: z.string().optional(),
      before: z.string().optional(),
      after: z.string().optional(),
      base: z.string().optional(),
      vault,
    },
    run: ({ name, markdown, id, before, after, base, vault: v }, kit) =>
      questionOps(kit, name, [at({ op: "set", markdown, ...(id ? { id } : {}) }, before, after)], base, v),
  }),
  tool({
    name: "quiz_question_remove",
    description: withNote(
      "Remove one question from a quiz by its `{#id}`, and the blank lines it leaves — no other byte changes. What was answered in it stays in the person's record, unasked.",
    ),
    write: true,
    input: { name: z.string(), id: z.string(), base: z.string().optional(), vault },
    run: ({ name, id, base, vault: v }, kit) => questionOps(kit, name, [{ op: "remove", id }], base, v),
  }),
  tool({
    name: "quiz_question_move",
    description: withNote(
      "Move one question of a quiz `before` or `after` another, by their `{#id}`s — or to the end with neither. Every question keeps its bytes; only the order changes.",
    ),
    write: true,
    input: {
      name: z.string(),
      id: z.string(),
      before: z.string().optional(),
      after: z.string().optional(),
      base: z.string().optional(),
      vault,
    },
    run: ({ name, id, before, after, base, vault: v }, kit) =>
      questionOps(kit, name, [at({ op: "move", id }, before, after)], base, v),
  }),
  tool({
    name: "quiz_check",
    description: withNote(
      "What the parser says about a quiz: how many questions, and every problem as a stable code with its line — `EQ_` for a question a run cannot ask, `WQ_` for one that still works. Give `text` to check a draft before `quiz_create`, with nothing read or written.",
    ),
    write: false,
    input: { name: z.string().default(""), text: z.string().optional(), vault },
    run: ({ name, text, vault: v }, kit) => {
      if (text !== undefined) return draftCheck(kit, "quiz", name, text);
      if (!name) throw new ToolError("say which quiz: `name`, or `text` for a draft");
      return kit.api("GET", "/__board/diagnostics", { vault: v, query: { name, kind: "quiz" } });
    },
  }),
  tool({
    name: "quiz_questions",
    description: withNote(
      "A quiz's questions as data — each one's `id`, prompt, options with `correct` marked, and the explanation — for running it in a conversation: ask, let the person answer, say whether they were right and why, and record it with `quiz_answer`. A question with `card: true` is a flashcard: give the prompt, let them think, then show `why` as the back and ask whether they had it.\n\n" +
        "A question's answers are recorded under its `id`. One without an id is given one here, as the page does before a run starts — which writes the quiz; under `--read-only` the ids stay `null` and those questions cannot be recorded.",
    ),
    // Writes only to mint ids, and not at all under --read-only, so it is a read as far as the flag goes.
    write: false,
    input: { name: z.string(), vault },
    run: async ({ name, vault: v }, kit) => {
      const got = await kit.api("GET", "/__board/get", { vault: v, query: { name, kind: "quiz" } });
      const parsed = await grammar.quiz(got.text, !kit.readOnly);
      if (parsed.changed) {
        await kit.api("POST", "/__board/put", {
          vault: v,
          query: { name, kind: "quiz" },
          body: { text: parsed.text, base: got.base },
        });
      }
      return {
        name,
        id: got.id,
        description: (parsed as any).description ?? "",
        questions: (parsed as any).questions,
        diagnostics: (parsed as any).diagnostics ?? [],
        url: await kit.url(name, "quiz", v),
      };
    },
  }),
  tool({
    name: "quiz_answer",
    description: withNote(
      'Record what the person answered: `answers` is `[{question: "<id>", correct: true|false}]`, in the order they were given.\n\n' +
        "**Only answers the person gave**, never ones you worked out: a wrong one puts the question into Mistakes, and in the `mistakes` run enough right in a row (`quiz_threshold`) take it out. A question is named by the `id` `quiz_questions` gave it.",
    ),
    write: true,
    input: {
      name: z.string(),
      answers: z.array(z.object({ question: z.string(), correct: z.boolean() })),
      run: z.enum(["quiz", "mistakes"]).default("quiz"),
      vault,
    },
    run: async ({ name, answers, run, vault: v }, kit) => {
      kit.needWrite("record answers");
      const got = await kit.api("GET", "/__board/get", { vault: v, query: { name, kind: "quiz" } });
      const events = answers.map((a) => ({ quiz: got.id, question: a.question, correct: a.correct, run }));
      return kit.api("POST", "/api/practice", { vault: v, body: { events } });
    },
  }),
  tool({
    name: "quiz_mistakes",
    description: withNote(
      "Every question still in Mistakes, in the order the Mistakes run asks them, each with the quiz it is from, its streak and how often it was got wrong — and `graduate`, how many right in a row take one out.",
    ),
    write: false,
    input: { vault },
    run: async ({ vault: v }, kit) => {
      const got = await kit.api("GET", "/api/practice", { vault: v });
      const listed = await kit.api("GET", "/__board/list", { vault: v });
      const byId = new Map(Object.entries(listed.ids as Record<string, string>).map(([n, i]) => [i, n]));
      return { ...got, pool: (got.pool ?? []).map((e: any) => ({ ...e, name: byId.get(e.quiz) ?? null })) };
    },
  }),
  tool({
    name: "quiz_threshold",
    description: withNote(
      "How many right answers in a row, in the Mistakes run, take a question out of Mistakes — or, with `graduate` (1 to 10), set it. The vault's, for every quiz in it.",
    ),
    // Only setting it writes; reading is allowed under --read-only.
    write: false,
    input: { graduate: z.number().int().optional(), vault },
    run: async ({ graduate, vault: v }, kit) => {
      if (graduate === undefined) return { graduate: (await kit.api("GET", "/api/practice", { vault: v })).graduate };
      kit.needWrite("change the quiz threshold");
      return kit.api("PUT", "/api/practice", { vault: v, body: { graduate } });
    },
  }),
];

const tableTools: Tool[] = [
  ...kindTools("table", {
    list: "Every table in a vault, with its title and id, and every folder.",
    read: "One table's whole text, and the `base` a write of it must carry.\n\nA table is Markdown: a `## Tab {#id}` heading per tab and a GFM pipe table under it. A header cell is a column, `Name {#id type}` with the type one of text, number, date, checkbox, select (`options=\"a,b\"`) or link; a row's first cell ends `{#id}`. `table_get` answers the same as data, and `table_edit` changes cells without writing the whole text.",
    create:
      "Make a table. The name is settled by the server and may be numbered; with a `title` the file is named after it. Every tab, column and row it holds is given an id if it has none, so it can be addressed by `table_edit` at once. With no text it has no tabs yet: add one with `table_edit`'s `addTab`, or write `## Tab` and a GFM table, or `importCsv`.",
    write:
      "Replace a table's whole text, under the `base` from `table_read`. Keep every `{#id}`: a reference, a sort, a filter and a card on a board name them. To change a few cells, rows or columns, `table_edit` is the smaller write and never loses a person's edit to another row.\n\n" +
      KEEPS_ID,
    rename: "Rename or move a table. Its id goes with it, so every card and reference to it still works.",
    duplicate: "Copy a table. The copy is a new document with its own id.",
    del:
      "Delete a table." +
      " It goes to the vault's trash, where `trash_restore` puts it back as it was — with its id, so every reference to it works again — for thirty days.",
    title: "Call a table something: its frontmatter's `title:`. With `follow` the file's name follows.",
  }),
  tool({
    name: "table_check",
    description: withNote(
      "What the parser says about a table: how many tabs and rows, and every problem as a stable code with its line — `ET_` for two things claiming one id, `WT_` for everything that still works: a cell its column cannot read, a row with no id, a sort naming a column that went. Give `text` to check a draft before `table_create`, with nothing read or written.",
    ),
    write: false,
    input: { name: z.string().default(""), text: z.string().optional(), vault },
    run: ({ name, text, vault: v }, kit) => {
      if (text !== undefined) return draftCheck(kit, "table", name, text);
      if (!name) throw new ToolError("say which table: `name`, or `text` for a draft");
      return kit.api("GET", "/__board/diagnostics", { vault: v, query: { name, kind: "table" } });
    },
  }),
  tool({
    name: "table_get",
    description: withNote(
      "A table as data: every tab with its columns (`id`, name, type, options) and rows, each row with its `id` and its cells by column id, twice — as written and as its type reads them.\n\n" +
        "The ids are what `table_edit` addresses. A tab, column or row with none is given one here — which writes the table; under `--read-only` those ids come back `null`. `tab` answers one tab; `view` gives each tab's rows as it shows them, filtered and in its sort order, where the default is every row in the file's order.",
    ),
    write: false,
    input: { name: z.string(), tab: z.string().optional(), view: z.boolean().default(false), vault },
    run: async ({ name, tab, view, vault: v }, kit) => ({
      ...(await kit.api("GET", "/__board/table", {
        vault: v,
        query: { name, tab, view: view ? 1 : undefined, stamp: kit.readOnly ? undefined : 1 },
      })),
      url: await kit.url(name, "table", v),
    }),
  }),
  tool({
    name: "table_edit",
    description: withNote(
      "Change a table's cells, rows, columns and tabs — `ops`, applied in order, each addressed by the ids `table_get` gives:\n\n" +
        '`{op: "cell", tab, row, column, value}` · `{op: "addRow", tab, values?: {column: value}, after?, before?, id?}` · `{op: "removeRow", tab, row}` · `{op: "moveRow", tab, row, before: row|null}` · `{op: "rowHeight", tab, row, h: px|null}` · `{op: "addColumn", tab, name, type?, options?, after?, id?, w?}` · `{op: "setColumn", tab, column, name?, type?, options?, w?}` · `{op: "removeColumn", tab, column}` · `{op: "moveColumn", tab, column, before: column|null}` · `{op: "addTab", name, after?, id?}` · `{op: "setTab", tab, name?, sort?, filter?}` · `{op: "removeTab", tab}` · `{op: "moveTab", tab, before: tab|null}` · `{op: "importCsv", name, csv}` (a new tab).\n\n' +
        "A value is the cell's text: a number, `YYYY-MM-DD`, `[x]`/`[ ]`, a select's option, or a link `[words](https://…)` / `[Title](dag:<id>)`. A sort is `amount:desc, name`; a filter `stage!=Lost; amount>=1000` (operators = != ~ !~ > >= < <=); `null` takes either off. An op naming something the table does not have refuses the whole list. Without `base` a list that meets somebody else's write is applied again to what they wrote; with one, it is refused. The ids it minted come back in `minted`.",
    ),
    write: true,
    input: { name: z.string(), ops: z.array(z.record(z.string(), z.unknown())), base: z.string().optional(), vault },
    run: async ({ name, ops, base, vault: v }, kit) => {
      kit.needWrite("edit a table");
      const got = await kit.api("POST", "/__board/table", {
        vault: v,
        body: { name, ops, ...(base !== undefined ? { base } : {}) },
      });
      return {
        name,
        base: got.base,
        changed: got.changed,
        minted: got.minted,
        diagnostics: got.diagnostics,
        url: await kit.url(name, "table", v),
      };
    },
  }),
];

const templateTools: Tool[] = [
  tool({
    name: "template_list",
    description: withNote(
      "The vault's note templates — the notes in its templates folder, which Settings names and which is `Templates` when that folder exists — each with its `name`, `title` and what it `makes`: a `note`, or a `task` or an `event` when its frontmatter carries a `kind: task` or a `start:`. `folder` is null when the vault has none, and then there are no templates; `template_starters` writes three (a meeting, a day, an ADR).\n\n" +
        "A template is an ordinary note: read it with `note_read`, change it with `note_write`. It is left out of `task_list`, `event_list` and the calendar even when it carries those lines.",
    ),
    write: false,
    input: { vault },
    run: ({ vault: v }, kit) => kit.api("GET", "/__board/templates", { vault: v }),
  }),
  tool({
    name: "note_from_template",
    description: withNote(
      "Make a note from a template: its frontmatter and text, with the variables filled in once — `{{title}}`, `{{date}}` (`YYYY-MM-DD`), `{{time}}` (`HH:mm`) and `{{date:FORMAT}}` (Moment's tokens: `YYYY MM DD dddd MMMM HH mm`, `[text]` kept as is) — in the person's time zone. Any other `{{…}}` is left as written. The note is a plain note afterwards: it does not remember the template.\n\n" +
        "`template` is a name from `template_list`. With a `title` the file is named after it, in `folder` if given; without one it starts *Untitled* (or takes the title its template's frontmatter fills in), and `{{title}}` reads *Untitled*. A template that says `kind: task` makes a task, with a number of its own, and one with a `start:` an event.",
    ),
    write: true,
    input: { template: z.string(), title: z.string().optional(), folder: z.string().optional(), vault },
    run: async ({ template, title, folder, vault: v }, kit) => {
      kit.needWrite("make a note from a template");
      const got = await kit.api("POST", "/__board/from-template", {
        vault: v,
        body: { template, ...(title !== undefined ? { title } : {}), ...(folder !== undefined ? { folder } : {}) },
      });
      return { name: got.name, id: got.id, base: got.base, url: await kit.url(got.name, "note", v) };
    },
  }),
  tool({
    name: "template_starters",
    description: withNote(
      "Write the three starter templates — Meeting, Daily and ADR — into the templates folder (`Templates` when the vault names none), making it if it is not there. **Only when the person asked for them**: opening a vault never makes the folder. A file that is already there is left as it is, and comes back under `skipped`.",
    ),
    write: true,
    input: { vault },
    run: ({ vault: v }, kit) => {
      kit.needWrite("add the starter templates");
      return kit.api("POST", "/__board/templates/starters", { vault: v, body: {} });
    },
  }),
];

/** A `week` and a `day` as `task_plan` takes them, said as the route reads them. `now` is read only for a word that needs it. */
function planAsked(week: string | undefined, day: string | undefined, now: { thisWeek: string; today: string } | null) {
  const out: { week?: string | null; day?: string | null } = {};
  if (week !== undefined)
    out.week = week === "none" ? null : week === "this" ? now!.thisWeek : week === "next" ? plusWeeks(now!.thisWeek, 1) : week;
  if (day !== undefined) out.day = day === "none" ? null : day === "today" ? now!.today : day;
  return out;
}

const taskTools: Tool[] = [
  tool({
    name: "task_list",
    description: withNote(
      "Every task — a note whose frontmatter says `kind: task` — with its `number` (`#31`, the vault's count; null until one is minted), title, `state`, priority (`urgent`, `high`, `medium`, `low`, or null for none), due date (a deadline), start date, `week` (the week it is planned for, `2026-W49`; null for none) and `day` (its pick inside that week; null for none — `task_plan` sets both, `task_week` lists a week), `who` (the agent it is handed to; null for the person's own) and the project it is in (its name, off the task's `project:` line) and the milestone it names, in the Tasks page's order: in progress, in review, todo, inbox, backlog, done, cancelled, each by due date then title. A task with a start and a due date spans the days between on the calendar. A note with only a `status:` line is not a task.\n\n" +
        "The seven states: `inbox` (captured, not yet decided), `backlog` (worth doing, not now), `todo` (next), `in-progress`, `in-review` (the work is back and waits for the person), `done`, `cancelled`.\n\n" +
        "`parent` is the number of the task it is a sub-task of and `blocked_by` the number of the task it waits on, each null for none; `subtasks` is a parent's count, `{done, total}` of its sub-tasks with a cancelled one counted in neither (null when it has none), and `blocked` is true while the task it waits on is listed and not finished.\n\n" +
        "`number` finds one task by its number (`31` or `#31`). `project` narrows to one project, named by its name or its note — wherever a task's file is — or `none` for the tasks in no project. `state` narrows to one state. `tag` narrows to the tasks carrying one tag, ignoring case — or `none` for those carrying none.",
    ),
    write: false,
    input: {
      number: z.union([z.number(), z.string()]).optional(),
      project: z.string().optional(),
      state: z.enum(STATES).optional(),
      tag: tagInput,
      vault,
    },
    run: async ({ number, project, state, tag, vault: v }, kit) => {
      const got = await kit.api("GET", "/__board/list", { vault: v });
      const names = projectNames(got.projects, got.titles);
      const inProject = projectFilter(project, got);
      const only = numberArg(number);
      const related = relationFacts(got.tasks);
      const tasks = [];
      for (const [name, task] of Object.entries<any>(got.tasks)) {
        const home = homeOf(got, names, name);
        if (!inProject(home) || !asked(task, state, only) || !tagged(tag, got.tags?.[name])) continue;
        const called = home === null ? null : (got.titles[home] ?? leafOf(home));
        const milestone = got.joins?.[name]?.milestone ?? null;
        tasks.push(taskRow(name, task, got.titles[name] ?? null, called, milestone, got.tags?.[name] ?? [], related.get(name)));
      }
      tasks.sort(
        (a, b) =>
          stateRank(a.state) - stateRank(b.state) ||
          (a.due ?? "9999").localeCompare(b.due ?? "9999") ||
          (a.title ?? a.name).toLowerCase().localeCompare((b.title ?? b.name).toLowerCase()),
      );
      return { tasks };
    },
  }),
  tool({
    name: "task_create",
    description: withNote(
      "Make a task: a note titled `title` that says `kind: task`, with the vault's next `number` and, if given, a `state` and a `priority` (`urgent`, `high`, `medium` or `low`), a `due` date and a `start` date (`YYYY-MM-DD` each) and `who`, the agent it is handed to (left out, it is the person's). **A task lands where it was made**: made with a `project`, it is in that project's `backlog`; made from anywhere else, it is in `inbox` — send `state` to decide it now. Its file is named after the title, in `folder` if given, else in the vault's tasks folder (`Tasks` unless Settings names another); where it is means nothing. `project` puts it in a project, by its name — a `project:` line — and `milestone` names one of that project's milestones. Its description is the note's body: write it with `note_write`. The answer says the number it was given, and `problem` says in words what is wrong with its project or milestone, if anything.",
    ),
    write: true,
    input: {
      title: z.string(),
      folder: z.string().optional(),
      state: z.enum(STATES).optional(),
      priority: z.enum(PRIORITIES).optional(),
      due: z.string().optional(),
      start: z.string().optional(),
      who: z.string().optional(),
      ...JOIN_INPUT,
      tags: tagsInput,
      vault,
    },
    run: async ({ title, folder, state: asked, priority, due, start, who, project, milestone, tags, vault: v }, kit) => {
      kit.needWrite("make a task");
      if (milestone !== undefined && project === undefined)
        throw new ToolError("`milestone` is one of a project's: send `project` too");
      for (const day of [due, start])
        if (day !== undefined && dueOf(day) === undefined) throw new ToolError(`\`${day}\` is not a date: write it YYYY-MM-DD`);
      if (who !== undefined && whoOf(who) === undefined)
        throw new ToolError("`who` names an agent: leave it out for the person's own");
      const state = taskLandingState(project, asked);
      const lines = {
        kind: "task" as const,
        state,
        ...(priority ? { priority } : {}),
        ...(due ? { due } : {}),
        ...(start ? { start } : {}),
        ...(who ? { who: whoOf(who)! } : {}),
      };
      const listed = await kit.api("GET", "/__board/list", { vault: v });
      let text = withTask(withTitle("", cleanTitle(title) ?? title, "note"), lines);
      if (project !== undefined) text = withJoin(text, { project: projectLine(project, listed), milestone: milestone ?? null });
      const into = folder ?? (listed.taskFolder as string | undefined) ?? "Tasks";
      const name = inFolder(into, titleStem(title) || "untitled");
      const got = await kit.api("POST", "/__board/create", { vault: v, body: { name, text, kind: "note" } });
      const tagged = await tagNew(kit, got.name, "note", tags, v);
      const made = taskOf(got.text as string);
      const problem = joinProblem(joinOf(got.text as string), projectNames(listed.projects, listed.titles), listed.projects);
      return {
        name: got.name,
        id: got.id,
        task: made ?? null,
        tags: tagged,
        problem: problem ?? null,
        url: await kit.url(got.name, "note", v),
      };
    },
  }),
  tool({
    name: "task_set",
    description: withNote(
      "Change a task's state, priority, due date, start date or who — or make a plain note a task by giving it a `state` (it is given the vault's next number). A task with no number yet is given one by any change.\n\n" +
        '`state` is one of `inbox`, `backlog`, `todo`, `in-progress`, `in-review`, `done`, `cancelled`. `task: false` makes it a plain note again, taking only the `kind:` line out: its state and the rest stay in the file, unread, so `task: true` brings it back as it was. `priority` is `urgent`, `high`, `medium` or `low`, or `"none"` to take it off. `due` and `start` are `YYYY-MM-DD`, or `"none"` to take that date off. `who` names the agent it is handed to, or `"none"` gives it back to the person. `project` puts it in a project by its name — a `project:` line; the file stays where it is — or `"none"` takes it out of any, and its milestone with it; `milestone` names one of the milestones of its project, or `"none"`. Only those lines of the note change. To send a task to Backlog and out of its week in one write, use `task_plan`.',
    ),
    write: true,
    input: {
      name: z.string(),
      task: z.boolean().optional(),
      state: z.enum(STATES).optional(),
      priority: z.enum([...PRIORITIES, "none"]).optional(),
      due: z.string().optional(),
      start: z.string().optional(),
      who: z.string().optional(),
      ...JOIN_INPUT,
      vault,
    },
    run: async ({ name, task, state, priority, due, start, who, project, milestone, vault: v }, kit) => {
      kit.needWrite("change a task");
      const body: Record<string, unknown> = { name };
      if (task === false) {
        if ([state, priority, due, start, who, project, milestone].some((x) => x !== undefined))
          throw new ToolError("`task: false` makes it a plain note: send nothing else with it");
        body.kind = null;
      } else if (task === true) body.kind = "task";
      if (state !== undefined) body.state = stateOf(state);
      if (due !== undefined) body.due = due === "none" ? null : due;
      if (start !== undefined) body.start = start === "none" ? null : start;
      if (priority !== undefined) body.priority = priority === "none" ? null : priority;
      if (who !== undefined) body.who = who === "none" ? null : who;
      Object.assign(body, await joinFields(project, milestone, () => kit.api("GET", "/__board/list", { vault: v })));
      if (Object.keys(body).length === 1)
        throw new ToolError(
          "say what to change: a `state`, a `priority`, a `due` date, a `start` date, `who`, a `project`, a `milestone`, `task`, or more than one",
        );
      return kit.api("POST", "/__board/task", { vault: v, body });
    },
  }),
  tool({
    name: "task_plan",
    description: withNote(
      "Plan a task (#720): set or clear its `week` — the week it is planned for — and its `day`, a pick for one day inside that week. A task has a day, not an hour: a thing with an hour is an event.\n\n" +
        '`week` is an ISO week label (`2026-W49`), `"this"` or `"next"`, or `"none"` to take it off (which takes the day off too). `day` is `YYYY-MM-DD`, `"today"`, or `"none"` to take the pick off; a day sets the week to the one that holds it, and a week that does not hold the task\'s day takes the day off. Weeks start on the day Settings says (*Weeks start on*); in a vault whose weeks start on Sunday or Saturday, `2026-W49` is the week that holds that ISO week\'s Monday. "Today" is in the vault\'s time zone.\n\n`state`, sent with them, is written in the same write: `state: "backlog"` with `week: "none"` sends a task to Backlog out of its week, and the log takes one line for it, the change of state — as it does for the way back, a state with the week it had. Only the `week:`, `day:` and `state:` lines change. A deadline is `task_set`\'s `due`.',
    ),
    write: true,
    input: {
      name: z.string(),
      week: z.string().optional(),
      day: z.string().optional(),
      state: z.enum(STATES).optional(),
      vault,
    },
    run: async ({ name, week, day, state, vault: v }, kit) => {
      kit.needWrite("plan a task");
      if (week === undefined && day === undefined) throw new ToolError("say what to plan: a `week`, a `day`, or both");
      const needNow = week === "this" || week === "next" || day === "today";
      const now = needNow ? await kit.api("GET", "/__board/week", { vault: v }) : null;
      const body = { name, ...planAsked(week, day, now), ...(state === undefined ? {} : { state: stateOf(state) }) };
      return kit.api("POST", "/__board/task/plan", { vault: v, body });
    },
  }),
  tool({
    name: "task_week",
    description: withNote(
      'A week\'s tasks (#720): every task planned for `week` (an ISO week label such as `2026-W49`, `"next"`, or left out for this week) and, for this week, every task carried into it — planned for a week that ended with it unfinished, or finished during this week (#726) — each with its `number`, title, `state`, `day` (its pick, or null), `due`, `done_on` (the day a done task was finished, off its log; null when none says) and what its plan says today: `carried` (how many weeks it has been carried; null when it is not), `left` (a pick from an earlier day this week, not finished), `today` (picked for today) and `overdue` (its due date has passed, not finished). Carried over is worked out from the `week:` line and today, never written: a carried task stays as it is until the person keeps it in this week (`task_plan` with `week: "this"`), sends it to Backlog (`task_plan` with `state: "backlog"` and `week: "none"`, one write) or cancels it (`task_set`). A task in Backlog is never carried. The answer says the days the week holds (`first`, `last`, by *Weeks start on*) and today, in the vault\'s time zone.',
    ),
    write: false,
    input: { week: z.string().optional(), vault },
    run: async ({ week, vault: v }, kit) => {
      let asked = week;
      if (week === "next") asked = plusWeeks((await kit.api("GET", "/__board/week", { vault: v })).thisWeek, 1);
      const got = await kit.api("GET", "/__board/week", { vault: v, query: asked && asked !== "this" ? { week: asked } : {} });
      const tasks = (got.tasks as PlanTaskIn[]).map(planTaskOut);
      return { week: got.week, first: got.first, last: got.last, this_week: got.thisWeek, today: got.today, tasks };
    },
  }),
  tool({
    name: "task_log",
    description: withNote(
      "Add a line to a task's log: say what you did, found or decided, in a sentence a person reads later — `Two calls done. Both stopped at the CSV step.`\n\n" +
        "The log is the last section of the task's file, `## Log`, one line for each entry, `- 2026-12-02 10:05  text`, stamped with the date and time in the vault's time zone. Your line is added at the end of the file, exactly as a line the person types there, and nothing else in the file changes; the first line makes the section. The app adds its own lines when the state, the project or `who` changes, so do not log those. Line breaks in `text` are folded into spaces. To change or take out an old line, edit the note's text.",
    ),
    write: true,
    input: { name: z.string(), text: z.string(), vault },
    run: ({ name, text, vault: v }, kit) => {
      kit.needWrite("add to a task's log");
      if (!logText(text)) throw new ToolError("say something: `text` is empty");
      return kit.api("POST", "/__board/task/log", { vault: v, body: { name, text } });
    },
  }),
];

/* -- how tasks know each other (#718) ----------------------------------------------------------- */

/** A tool's other task: `31`, `"#31"`, or `"none"` to take the line out. */
function otherArg(raw: number | string, what: string): number | null {
  if (raw === "none") return null;
  const n = numberOf(raw);
  if (n === undefined) throw new ToolError(`\`${raw}\` is not a task's number: write it 31 or #31, or "none" for ${what}`);
  return n;
}

const relationTools: Tool[] = [
  tool({
    name: "task_parent",
    description: withNote(
      "Make a task a sub-task of another — its `parent:` line, the other task's number — or `parent: \"none\"` to take it out from under one. A sub-task is a task of its own, with its own number, state and dates; its parent's count (`subtasks` in `task_list`) is worked out from its sub-tasks' states and never written. A task cannot be its own parent, directly or through a chain of any length: that is refused with a sentence naming the chain. Only that line of the note changes; a task with no number yet is given one.",
    ),
    write: true,
    input: { name: z.string(), parent: z.union([z.number(), z.string()]), vault },
    run: ({ name, parent, vault: v }, kit) => {
      kit.needWrite("change a task");
      return kit.api("POST", "/__board/task/parent", { vault: v, body: { name, parent: otherArg(parent, "no parent") } });
    },
  }),
  tool({
    name: "task_blocked_by",
    description: withNote(
      'Say which task a task waits on — its `blocked-by:` line, the other task\'s number — or `by: "none"` for none. The task reads as blocked (`blocked` in `task_list`) while that task is listed and not finished; nothing is written when it finishes or is cancelled. A task cannot be blocked by itself, directly or through a chain of any length: that is refused with a sentence naming the chain. Only that line of the note changes; a task with no number yet is given one.',
    ),
    write: true,
    input: { name: z.string(), by: z.union([z.number(), z.string()]), vault },
    run: ({ name, by, vault: v }, kit) => {
      kit.needWrite("change a task");
      return kit.api("POST", "/__board/task/blocked-by", { vault: v, body: { name, by: otherArg(by, "none") } });
    },
  }),
];

/** *Turn into* (#721): one tool from any kind to any other. */
const turnTools: Tool[] = [
  tool({
    name: "turn_into",
    description: withNote(
      'Turn a note into `"note"`, `"task"`, `"event"` or `"project"` in one step, from any of the four. Only its `kind:` line changes — rewritten where it is, or taken out — and every other line stays, unread while it means nothing, so turning it back restores it exactly: a task turned into a note and back is the same file with the same number. Beside the kind, what the new kind needs and the file lacks is filled in: a task gets the vault\'s next number if it never had one and a state if it has no `state:` line (inbox, or todo from an event); an event made a task takes the day the event starts (and that day\'s week); a task made an event starts on its `day`, else its `due` date, else today, at the next whole hour, for an hour (a start the file already has on that day is kept); a note made a project with no state is active, and its name must be no other project\'s; a task made a project takes its sub-tasks with it — each one\'s `parent:` line becomes the project\'s `project:` line, and no file moves. The answer says what it was (`from`), what it is now, and `files`, every note written.',
    ),
    write: true,
    input: { name: z.string(), to: z.enum(TURN_KINDS), vault },
    run: async ({ name, to, vault: v }, kit) => {
      kit.needWrite("change a note's kind");
      const got = (await kit.api("POST", "/__board/turn", { vault: v, body: { name, to } })) as {
        from: string;
        to: string;
        task: Task | null;
        files: { name: string }[];
        missed: string[];
      };
      return {
        name,
        from: got.from,
        to: got.to,
        number: got.task?.number ?? null,
        files: got.files.map((f) => f.name),
        missed: got.missed,
      };
    },
  }),
];

/** A task of a week's plan as a route answers it (`/__board/week`, `/__board/calendar`). */
interface PlanTaskIn {
  name: string;
  title: string;
  task: Task;
  plan: Plan;
}

/** A task of a week's plan as `task_week` and `calendar_range` report it. */
const planTaskOut = ({ name, title, task, plan }: PlanTaskIn) => ({
  name,
  number: task.number ?? null,
  title,
  state: task.state,
  day: task.day ?? null,
  due: task.due ?? null,
  done_on: task.doneOn ?? null,
  carried: plan.carried ?? null,
  left: plan.left === true,
  today: plan.today === true,
  overdue: plan.overdue === true,
});

/** An event of `/__board/calendar`'s answer as `calendar_range` reports it: where it is from, by name. */
const rangeEventOut = (e: RangeEvent) => ({
  name: e.outside ? null : e.name,
  title: e.title,
  start: e.event.start,
  end: e.event.end ?? null,
  all_day: e.allDay,
  where: e.event.where ?? null,
  from: e.outside ? e.outside.calendar : "vault",
  occurrence: e.occurrence ?? null,
  kept: e.kept ? keptRowOut(e.kept) : null,
});

/** A kept event's row (#739) as `calendar_range` reports it: its calendar, how it stands, and a moved one's time now — the time it is listed at. */
const keptRowOut = (k: KeptRow) => ({
  calendar: k.calendar,
  state: k.state,
  now: k.state === "moved" ? { start: k.now.start, end: k.now.end ?? null } : null,
});

/** A mark of `/__board/calendar`'s answer as `calendar_range` reports it. */
function markOut(m: Mark) {
  const base = {
    kind: m.kind,
    name: m.kind === "event" && m.item.outside ? null : m.name,
    title: m.title,
    first: m.first,
    last: m.last,
  };
  switch (m.kind) {
    case "deadline":
      return { ...base, number: m.task.number ?? null, state: m.task.state, due: m.due, overdue: m.overdue };
    case "start":
      return { ...base, number: m.task.number ?? null, state: m.task.state };
    case "milestone":
      return { ...base, project: m.title, milestone: m.milestone };
    case "target":
      return { ...base, project: m.title };
    case "event":
      return { ...base, ...rangeEventOut(m.item) };
    default:
      return assertNever(m);
  }
}

function assertNever(x: never): never {
  throw new ToolError(`not a mark: ${JSON.stringify(x)}`);
}

/** `/__board/calendar`'s answer as `calendar_range` reports it: snake case, and no file's inner fields. */
function rangeOut(got: RangeAnswer) {
  const day = (d: DayHolds) => ({
    day: d.day,
    marks: d.marks.map(markOut),
    events: d.events.map(rangeEventOut),
    tasks: d.tasks.map(planTaskOut),
    notes: d.notes,
  });
  return {
    range: got.range,
    first: got.first,
    last: got.last,
    today: got.today,
    week_start: got.weekStart,
    time_zone: got.zone,
    days: got.days.map(day),
    ...(got.week
      ? {
          week: {
            week: got.week.week,
            first: got.week.first,
            last: got.week.last,
            no_day: got.week.noDay.map(planTaskOut),
            planned: got.week.planned,
            done: got.week.done,
            waiting_in_todo: got.week.waiting,
          },
        }
      : {}),
    ...(got.next ? { next_week: { ...got.next, marks: got.next.marks.map(markOut) } } : {}),
    ...(got.weeks ? { weeks: got.weeks.map((w) => ({ ...w, done: w.done ?? null })) } : {}),
  };
}

/* The calendar's answer for a range (#740): its own tool, beside the events'. */
const rangeTools: Tool[] = [
  tool({
    name: "calendar_range",
    description: withNote(
      "What a day, a week or a month holds — the calendar's own answer (#740), the same the Calendar page and the week's plan read. `range` is `day`, `week` (the default) or `month`; `date` is a day in it (`YYYY-MM-DD`, or left out for today); `week_start` is the day weeks start on (`0` Sunday to `6` Saturday; left out, the person's *Weeks start on*).\n\n" +
        "Each day lists, in this order: its `marks` — what is fixed: a task's `deadline` (its `due`, `overdue` once passed and not finished, spanning from the task's start when it has one), a task's `start` with no due date, a project's `milestone` or `target` (with the `project`'s name), and an `event` that lasts all day; a mark across several days is listed on each with its `first` and `last` — then its `events` by the time they start, each saying where it is `from` (`vault`, or another calendar's name; one from another calendar has no `name` and cannot be changed), an occurrence of a series with its `occurrence` date, and `kept` for an event kept from another calendar (#739) whose calendar is here — `same`, `moved` (listed at the outside event's time `now`, the file keeping its own until `event_follow`) or `gone`; the outside entry it was kept from is not listed again; then the `tasks` picked for it (a finished one stays on its day; one not finished leaves its day once the day has passed, for the week's `no_day`); and `notes`, how many notes were made on it (`count`) and their `list`. A note is never one of the plans.\n\n" +
        "A day and a week add `week`, the week's side: its tasks with no day yet (`no_day`: no pick, carried in from a week that ended, or a pick already past and not finished), how many of its tasks are `planned` (all but cancelled) and `done`, and how many tasks wait in Todo for a week (`waiting_in_todo`); and `next_week`: how many tasks are planned for it and its marks. A month's days hold only marks, events and notes — never a picked task — and `weeks` says each week's count (`planned`, and `done` for this week and past ones; `when` is `past`, `this` or `coming`). Every day is read in the vault's time zone (`time_zone`); nothing is written.",
    ),
    write: false,
    input: {
      range: z.enum(["day", "week", "month"]).optional(),
      date: z.string().optional(),
      week_start: z.number().int().min(0).max(6).optional(),
      vault,
    },
    run: async ({ range, date, week_start, vault: v }, kit) => {
      if (date !== undefined && date !== "today" && dueOf(date) === undefined)
        throw new ToolError(`\`${date}\` is not a date: write it YYYY-MM-DD`);
      const query: Record<string, string> = {};
      if (range) query.range = range;
      if (date) query.date = date;
      if (week_start !== undefined) query.weekStart = String(week_start);
      return rangeOut(await kit.api("GET", "/__board/calendar", { vault: v, query }));
    },
  }),
];

const eventTools: Tool[] = [
  tool({
    name: "event_list",
    description: withNote(
      "Every event — a note that says `kind: event`, or has a `start:` and is no task or project — soonest first, with its title, `start`, `end`, whether it is `all_day`, `where` it is, how it `repeat`s, how long before it the app reminds (`remind`), and the project it is in. An event across days is one entry, and so is an event that repeats: one file is the series.\n\n" +
        "A date is all day, and an all-day `end` is the last day, inclusive; a time carries its offset, and a timed `end` is the moment it stops — with none, it lasts an hour. `time_zone` is the one a time with no offset is written in. `since` and `until` (`YYYY-MM-DD`, both inclusive) keep the events that touch those days, reading a time's day as it is written. `project` narrows to one project, by its name or its note — an event is in one when its `project:` line names it — or `none` for no project. `tag` narrows to the events carrying one tag, ignoring case, or `none` for those carrying none. The description is the note's body: read it with `note_read`.\n\n" +
        "`repeat` is `null`, or the series: its `rule` (`daily`, `weekdays`, `weekly`, `every N weeks`, `monthly`, `yearly`), the last day it can fall on, `until` (included, `null` for never), and the days it `skip`s. Its first occurrence is `start`, and every occurrence keeps that wall-clock time in the vault's time zone; `monthly` on a day a month lacks falls on the month's last day, and `yearly` on 29 February on 28 February. A series is listed when one of its occurrences touches `since`–`until`, and with both given its `occurrences` there are listed too (at most 1,100), each with its `date` — the day to name in `event_set`'s `date`.\n\n" +
        "With both `since` and `until`, `outside` lists the events of the person's other calendars on those days too (`calendar_list` names them), each occurrence of its own repeats on its own — worked out from its calendar's rule, never a series here: `{calendar, uid, title, start, end, all_day, where}`. They are not files and cannot be changed here: read from the last copy the app has, which may be a few minutes old. They are in no project and carry no tags, so `project` or `tag` (but `none`) leaves them out. `event_keep` keeps one in the vault.\n\n" +
        "`kept` is `null`, or — an event kept from another calendar (`from:` and `uid:` lines) — how that outside event stands: `{calendar, uid, state, now}`. `state` is `same`; `moved`, with `now` its new `{start, end}` (the file keeps its own time until `event_follow` moves it); `gone` from its calendar (the file stays); `absent`, no calendar of that name added on this machine (the file is a plain event); or `repeats`. An outside entry a kept event stands for is left out of `outside`: one entry, not two.",
    ),
    write: false,
    input: {
      since: z.string().optional(),
      until: z.string().optional(),
      project: z.string().optional(),
      tag: tagInput,
      vault,
    },
    run: async ({ since, until, project, tag, vault: v }, kit) => {
      for (const day of [since, until])
        if (day !== undefined && dueOf(day) === undefined) throw new ToolError(`\`${day}\` is not a date: write it YYYY-MM-DD`);
      const got = await kit.api("GET", "/__board/list", { vault: v });
      const zone = await zoneOf(kit, v);
      const names = projectNames(got.projects, got.titles);
      const inProject = projectFilter(project, got);
      const events: (ReturnType<typeof eventFields> & {
        name: string;
        title: string | null;
        occurrences?: Occurrence[];
        project: string | null;
        tags: string[];
        url: string;
      })[] = [];
      for (const [name, event] of Object.entries<any>(got.events)) {
        const home = homeOf(got, names, name);
        if (!inProject(home) || !tagged(tag, got.tags?.[name])) continue;
        const range = inRange(event, since, until, zone);
        if (!range) continue;
        const within = range === true ? undefined : range;
        events.push({
          name,
          title: got.titles[name] ?? null,
          ...eventFields(event),
          ...(within ? { occurrences: within } : {}),
          project: home === null ? null : (got.titles[home] ?? leafOf(home)),
          tags: got.tags?.[name] ?? [],
          url: await kit.url(name, "note", v),
        });
      }
      const soonest = (e: (typeof events)[number]) => e.occurrences?.[0] ?? e;
      events.sort(
        (a, b) =>
          firstDay(soonest(a)).localeCompare(firstDay(soonest(b))) ||
          soonest(a).start.localeCompare(soonest(b).start) ||
          (a.title ?? a.name).localeCompare(b.title ?? b.name),
      );
      /* A kept event says how its outside event stands, and an outside entry a kept file stands for is
         left out: one entry, not two (#739). */
      const near = await outsideFor(kit, { since, until, project, tag });
      const kept = await keptFor(kit, got.events, near.outside ?? []);
      const tied = events.map((e) => ({ ...e, kept: kept.said(e.name) }));
      const outside = near.outside?.filter((_, i) => !kept.hidden.has(i));
      return { events: tied, ...(outside ? { outside } : {}), time_zone: zone };
    },
  }),
  tool({
    name: "calendar_list",
    description:
      "The person's other calendars — ones they added in Settings by the address another calendar app publishes, or from a file — by name: `{id, name, from, read, problem}`. `read` is when the copy the app draws was read, and `problem`, when not null, why the last read failed (the copy stays). **Never an address**: it is the person's secret, kept on this machine, and no tool answers or takes one; adding, reading again and removing a calendar are the person's, in Settings. Their events are in `event_list`'s `outside`.",
    write: false,
    input: {},
    run: async (_, kit) => {
      const got = await kit.api("GET", "/api/calendars");
      return {
        calendars: (
          got.calendars as { id: string; name: string; from: string; read: string | null; problem: string | null }[]
        ).map((c) => ({ id: c.id, name: c.name, from: c.from, read: c.read, problem: c.problem })),
      };
    },
  }),
  tool({
    name: "event_create",
    description: withNote(
      "Make an event: a note titled `title` that says `kind: event`, with a `start:`, an `end:` and, if given, `where:` it is.\n\n" +
        "All day is a date — `start: 2026-10-12`, `end: 2026-10-14` is three days, one event across them. A time is `2026-10-03T09:00`, **read in the vault's time zone** (`whoami` says which) — so write the wall-clock time they asked for and no offset; one with an offset, `+02:00` or `Z`, is the moment it names. Its `end` is the moment it stops; a time with no `end` is given one an hour on, and a date with none is that one day. `where` is an address, kept as written, or a link (`https://…`), which the page opens. `repeat` makes it a series, one file: `daily`, `weekdays`, `weekly`, `every N weeks`, `monthly` or `yearly`, its first occurrence `start`; `until` (`YYYY-MM-DD`, included) is the last day it can fall on. `remind` is how long before its start — each occurrence's — the app reminds, while it is open: a number and `m`, `h` or `d` (`30m`, `1h`, `1d`), and an all-day event's start is the start of its day. Its file is named after the title, in `folder` if given; `project` puts it in a project, by its name — a `project:` line, wherever the file is. Its description is the note's body: write it with `note_write`. Without a `project`, the file is byte for byte what the page's New event writes for the same title, times and place.",
    ),
    write: true,
    input: {
      title: z.string(),
      start: z.string(),
      end: z.string().optional(),
      where: z.string().optional(),
      remind: z.string().optional(),
      folder: z.string().optional(),
      /* A series (#736): its rule and the last day it can fall on. */
      repeat: z.string().optional(),
      until: z.string().optional(),
      project: z.string().optional(),
      tags: tagsInput,
      vault,
    },
    run: async ({ title, start, end, where, remind, repeat, until, folder, project, tags, vault: v }, kit) => {
      kit.needWrite("make an event");
      const problem = remind === undefined ? undefined : remindProblem(remind);
      if (problem) throw new ToolError(problem);
      const zone = await zoneOf(kit, v);
      const change: { start: string; end?: string } = { start: "" };
      try {
        change.start = placed("start", start, zone);
        if (end !== undefined) change.end = placed("end", end, zone);
      } catch (e) {
        throw new ToolError((e as Error).message);
      }
      if (change.end !== undefined && isDay(change.end) !== isDay(change.start)) {
        throw new ToolError("an all-day event ends on a date, and a timed one at a time: send `end` in `start`'s form");
      }
      const rule = repeat === undefined ? undefined : repeatOf(repeat);
      if (repeat !== undefined && !rule) throw new ToolError(`\`${repeat}\` is not a repeat: write ${REPEAT_WORDS}`);
      const last = until === undefined ? undefined : untilOf(until);
      if (until !== undefined && !last) throw new ToolError(`\`${until}\` is not a date: write \`until\` YYYY-MM-DD`);
      if (last && !rule) throw new ToolError("`until` is when a series stops: give it a `repeat` as well");
      /* The page's writer (`eventText`), with the vault's zone for the hour an end-less time is given;
         a series' lines after it (#736). */
      let text = withSeries(eventText({ title, start: change.start, end: change.end, where }, "", zone), {
        ...(rule ? { repeat: rule } : {}),
        ...(last ? { until: last } : {}),
      });
      if (project !== undefined)
        text = withJoin(text, { project: projectLine(project, await kit.api("GET", "/__board/list", { vault: v })) });
      /* A reminder is its own line, after the event's (`withRemind`, #737). */
      if (remind !== undefined) text = withRemind(text, remind);
      const event = eventOf(text)!;
      if (endsBeforeItStarts(event))
        throw new ToolError(`\`${change.end}\` is before \`${change.start}\`: an event ends after it starts`);
      const name = inFolder(folder, titleStem(title) || "untitled");
      const got = await kit.api("POST", "/__board/create", { vault: v, body: { name, text, kind: "note" } });
      const tagged = await tagNew(kit, got.name, "note", tags, v);
      return { name: got.name, id: got.id, event, tags: tagged, url: await kit.url(got.name, "note", v) };
    },
  }),
  tool({
    name: "event_set",
    description: withNote(
      "Move an event, say where it is or when it reminds, or make a plain note one by giving it a `start`.\n\n" +
        '`start`, `end`, `where` and `remind` are what `event_create` takes — a time with no offset is in the vault\'s time zone — and `end: "none"` takes the end off, `where: "none"` the place, `remind: "none"` the reminder, and `start: "none"` makes it a plain note again, taking out its times and its `kind: event` line (its place stays in the file, unread). A plain note given a `start` is written `kind: event` too. Only those lines change. A task is refused: its dates are `task_set`\'s `start` and `due`.\n\n' +
        '**An event that repeats needs `scope`.** `scope: "all"` changes the series\' one file, and every occurrence follows. `scope: "this"` with `date` (`YYYY-MM-DD`, the occurrence\'s, as `event_list` names it) changes that occurrence alone: it becomes a note of its own — the series\' fields without `repeat`, `until` and `skip`, at the `start`, `end` and `where` sent (any left out are the occurrence\'s own) — and the series skips that date. `repeat` (`daily`, `weekdays`, `weekly`, `every N weeks`, `monthly`, `yearly`, or `"none"` to make it one event again), `until` (`YYYY-MM-DD`, included, or `"none"`) and `skip` (the dates it does not happen; `[]` for none) are the series\' own lines.',
    ),
    write: true,
    input: {
      name: z.string(),
      start: z.string().optional(),
      end: z.string().optional(),
      where: z.string().optional(),
      remind: z.string().optional(),
      /* Asked of a series (#736): which occurrences a change is to. */
      scope: z.enum(["this", "all"]).optional(),
      date: z.string().optional(),
      repeat: z.string().optional(),
      until: z.string().optional(),
      skip: z.array(z.string()).optional(),
      vault,
    },
    run: async ({ name, start, end, where, repeat, until, skip, remind, scope, date, vault: v }, kit) => {
      kit.needWrite("change an event");
      const body = eventBody(name, { start, end, where, repeat, until, skip, remind });
      if (Object.keys(body).length === 1)
        throw new ToolError(
          "say what to change: a `start`, an `end`, `where`, `repeat`, `until`, `skip`, `remind`, or more than one",
        );
      /* A series asks which: the one occurrence on `date`, or the series' file (#736). */
      const read = await kit.api("GET", "/__board/get", { vault: v, query: { name, kind: "note" } });
      const series = typeof read?.text === "string" ? eventOf(read.text)?.repeat : undefined;
      if (!series) {
        if (scope === "this") throw new ToolError(`\`${name}\` does not repeat: leave \`scope\` out`);
        return kit.api("POST", "/__board/event", { vault: v, body });
      }
      if (!scope)
        throw new ToolError(
          `\`${name}\` repeats (${series}): say \`scope: "this"\` with the occurrence's \`date\` to change that one alone, or \`scope: "all"\` to change the series`,
        );
      if (scope === "all") return kit.api("POST", "/__board/event", { vault: v, body: { ...body, base: read.base } });
      if (!date)
        throw new ToolError('`scope: "this"` changes one occurrence: say which, as its `date` (`YYYY-MM-DD`, from `event_list`)');
      if (start === "none" || repeat !== undefined || until !== undefined || skip !== undefined || remind !== undefined)
        throw new ToolError(
          '`repeat`, `until`, `skip` and `remind` are the series\', and `start: "none"` would end it: send them with `scope: "all"`',
        );
      const { name: _, ...change } = body;
      return kit.api("POST", "/__board/event/occurrence", { vault: v, body: { name, date, ...change, base: read.base } });
    },
  }),
  tool({
    name: "event_keep",
    description: withNote(
      "Keep an event of another calendar in the vault (#739): a note of its own, `kind: event`, at the outside event's time and place, with `from:` — the calendar's name, never its address — and `uid:`, the outside event's id. Notes on it go in its body (`note_write`). The calendar and `event_list` show one entry for the two.\n\n" +
        "`calendar` is its name or id (`calendar_list`) and `uid` the event's (`event_list`'s `outside`). For an event that repeats, `start` says which occurrence, as `outside` lists it. The note is named after the event's title, in `folder` if given. Kept already, the note that keeps it is answered with `made: false` and nothing is written. When the outside event moves later, the note keeps its time until `event_follow`; a refresh of the calendar never writes to the vault.",
    ),
    write: true,
    input: {
      calendar: z.string(),
      uid: z.string(),
      start: z.string().optional(),
      folder: z.string().optional(),
      vault,
    },
    run: async ({ calendar, uid, start, folder, vault: v }, kit) => {
      kit.needWrite("keep an event");
      const listed = (await kit.api("GET", "/api/calendars")).calendars as { id: string; name: string }[];
      const found = listed.find((c) => c.id === calendar) ?? listed.find((c) => c.name === calendar);
      if (!found)
        throw new ToolError(`no calendar called \`${calendar}\` is added on this machine: \`calendar_list\` names them`);
      const got = await kit.api("POST", "/__board/event/keep", {
        vault: v,
        body: { calendar: found.id, uid, ...(start !== undefined ? { start } : {}), ...(folder !== undefined ? { folder } : {}) },
      });
      return { ...got, url: await kit.url(got.name, "note", v) };
    },
  }),
  tool({
    name: "event_follow",
    description: withNote(
      "Move a kept event to its outside event's new time — the offer the calendar makes when `event_list` says `kept.state` is `moved` (#739). Its `start:` and `end:` become the outside event's, written in the vault's time zone, and nothing else changes. `base` is the sha1 `note_read` gave; left out, the note is read now. A stale one is refused and nothing is written. Refused when the outside event is gone, repeats, or its calendar is not added here; `changed: false` when the times already agree.",
    ),
    write: true,
    input: { name: z.string(), base: z.string().optional(), vault },
    run: async ({ name, base, vault: v }, kit) => {
      kit.needWrite("move a kept event");
      const at = base ?? (await kit.api("GET", "/__board/get", { vault: v, query: { name, kind: "note" } })).base;
      return kit.api("POST", "/__board/event/kept", { vault: v, body: { name, base: at } });
    },
  }),
];

/** The zone a time with no offset is read in: the vault's choice, else this machine's. */
async function zoneOf(kit: Kit, v?: string): Promise<string> {
  const me = await kit.api("GET", "/api/auth/me", { vault: v });
  return (me.zone as string | null) ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
}

const projectTools: Tool[] = [
  tool({
    name: "project_list",
    description: withNote(
      "Every project — a note whose frontmatter says `kind: project` — with its note (`name`), what it is called (`title`, its name: a task joins it by a `project:` line naming it), its `state` (`planned`, `active`, `paused`, `done`, `cancelled`), its `target` date, its `milestones`, its progress off its tasks' states (`done` of `total`; a cancelled task is not counted), and what is wrong with it in words (`problems`). Read one with its tasks with `project_read`.",
    ),
    write: false,
    input: { vault },
    run: async ({ vault: v }, kit) => {
      const got = await kit.api("GET", "/__board/list", { vault: v });
      const names = projectNames(got.projects, got.titles);
      const states = new Map<string, TaskState[]>();
      const taskJoins: Record<string, Joined> = {};
      for (const [name, task] of Object.entries<any>(got.tasks)) {
        const join = got.joins?.[name] as Joined | undefined;
        const home = memberOf(join, names);
        if (!home) continue;
        taskJoins[name] = join!;
        states.set(home, [...(states.get(home) ?? []), task.state]);
      }
      const out = [];
      for (const name of Object.keys(got.projects).sort()) {
        const p = got.projects[name] as Project;
        const { total, done } = progressOf(states.get(name) ?? []);
        out.push({
          name,
          title: got.titles[name] ?? leafOf(name),
          state: p.state,
          target: p.target ?? null,
          milestones: p.milestones ?? [],
          progress: { done, total },
          problems: projectProblems(name, names, got.projects, got.titles, taskJoins),
          url: await kit.url(name, "note", v),
        });
      }
      return { projects: out };
    },
  }),
  tool({
    name: "project_read",
    description: withNote(
      "One project, named by its name or its note: what its file says, its progress (how many of its tasks are in each state, and `done` of `total`, a cancelled task not counted), every task whose `project:` line names it — wherever its file is — with the milestone each names, and what is wrong with it in words: another project with its name, a milestone a task names that it does not have. Its goal is the note's body: read it with `note_read`.",
    ),
    write: false,
    input: { project: z.string(), vault },
    run: ({ project, vault: v }, kit) => kit.api("GET", "/__board/project", { vault: v, query: { name: project } }),
  }),
  tool({
    name: "project_create",
    description: withNote(
      "Make a project: a note titled `title` that says `kind: project`, with a `state` (`planned` unless given), a `target` date (`YYYY-MM-DD`) and `milestones` (each `Name, YYYY-MM-DD` or a name), and `goal`, its goal in words, as the body. Its file goes in `folder`, else the vault's tasks folder; where it is means nothing. Its name is its title, and no other project may have it. A task joins it with `task_set`'s `project`.",
    ),
    write: true,
    input: {
      title: z.string(),
      state: z.enum(PROJECT_STATES).optional(),
      target: z.string().optional(),
      milestones: z.array(z.string()).optional(),
      goal: z.string().optional(),
      folder: z.string().optional(),
      vault,
    },
    run: async ({ title, state, target, milestones, goal, folder, vault: v }, kit) => {
      kit.needWrite("make a project");
      const body: Record<string, unknown> = { title };
      for (const [k, x] of Object.entries({ state, target, milestones, goal, folder })) if (x !== undefined) body[k] = x;
      const made = await kit.api("POST", "/__board/project/create", { vault: v, body });
      return { ...made, url: await kit.url(made.name, "note", v) };
    },
  }),
  tool({
    name: "project_set",
    description: withNote(
      'Change a project\'s state, target date or milestones, named by its name or its note — or make a plain note a project by giving it a `state`.\n\n`state` is `planned`, `active`, `paused`, `done` or `cancelled`; `"none"` makes it a plain note again, taking only the `kind:` line out. `target` is `YYYY-MM-DD`, or `"none"`. `milestones` replaces the list, each `Name, YYYY-MM-DD` or a name; `[]` takes it out. Only those lines change. To rename a project, use `project_rename`.',
    ),
    write: true,
    input: {
      project: z.string(),
      state: z.enum([...PROJECT_STATES, "none"]).optional(),
      target: z.string().optional(),
      milestones: z.array(z.string()).optional(),
      vault,
    },
    run: async ({ project, state, target, milestones, vault: v }, kit) => {
      kit.needWrite("change a project");
      const got = await kit.api("GET", "/__board/list", { vault: v });
      // A plain note being made a project is named as itself: the route decides whether it can be.
      const note =
        project in got.projects ? project : (projectNames(got.projects, got.titles).get(nameKey(project))?.[0] ?? project);
      const body: Record<string, unknown> = { name: note };
      if (state === "none") {
        if (target !== undefined || milestones !== undefined)
          throw new ToolError('`state: "none"` makes it a plain note: send nothing else with it');
        body.kind = null;
      } else if (state !== undefined) body.state = state;
      if (target !== undefined) body.target = target === "none" ? null : target;
      if (milestones !== undefined) body.milestones = milestones;
      if (Object.keys(body).length === 1)
        throw new ToolError("say what to change: a `state`, a `target`, `milestones`, or more than one");
      return kit.api("POST", "/__board/project", { vault: v, body });
    },
  }),
  tool({
    name: "project_rename",
    description: withNote(
      "Rename a project, named by its name or its note, to `to` — a name no other project has: its title, its file when the file is called it, and the `project:` line in every task that names it, wherever the task is. Each task is written under its own sha1, so one changed meanwhile keeps its change; `rejoined.missed` lists any that kept changing, which still name the old name: `task_set` with `project` finishes each.",
    ),
    write: true,
    input: { project: z.string(), to: z.string(), vault },
    run: ({ project, to, vault: v }, kit) => {
      kit.needWrite("rename a project");
      return kit.api("POST", "/__board/project/rename", { vault: v, body: { name: project, to } });
    },
  }),
];

const tagTools: Tool[] = [
  tool({
    name: "tag_list",
    description: withNote(
      "Every tag in the vault — each one a document carries in its frontmatter `tags:`, and each one registered in the vault's tag list — with its `hue` (one of the ten theme hues), whether it is `registered` (when not, the hue is the default its name hashes to), how many documents carry it (`count`; `0` is unused) and the `kinds` that do. Templates are not counted.\n\n" +
        "With `tag`, also the documents carrying it, as `docs`: each one's `name`, `kind` and `title`. Tags are compared ignoring case.",
    ),
    write: false,
    input: { tag: z.string().optional(), vault },
    run: ({ tag, vault: v }, kit) => kit.api("GET", "/__board/tags", { vault: v, query: tag === undefined ? {} : { tag } }),
  }),
  tool({
    name: "tag_apply",
    description: withNote(
      "Add tags to one document and take tags off it — a note, a task, an event, a board, a quiz or a table, its frontmatter `tags:` and no other byte. A tag is letters, digits, `_`, `-` and `/`, with a letter among them; a leading `#` is dropped, and case is ignored when comparing.\n\n" +
        "A tag the vault has never seen is **created**: registered in the vault's tag list with `hue` (one of the ten) or the default its name hashes to, as typing a new name in the app creates one. `created` says which were. To recolour a tag that exists, use `tag_color`.",
    ),
    write: true,
    input: {
      name: z.string(),
      kind: z.enum(["board", "note", "quiz", "table"]).default("note"),
      add: z.array(z.string()).optional(),
      remove: z.array(z.string()).optional(),
      hue: z.enum(HUE_ORDER as [Hue, ...Hue[]]).optional(),
      vault,
    },
    run: ({ name, kind, add, remove, hue, vault: v }, kit) => {
      kit.needWrite("change a document's tags");
      return kit.api("POST", "/__board/tags/apply", { vault: v, body: { name, kind, add, remove, ...(hue ? { hue } : {}) } });
    },
  }),
  tool({
    name: "tag_rename",
    description: withNote(
      "Rename a tag in every document that carries it, templates included — or, onto a tag that already exists, merge the two, which leaves each document one entry (`merged` says so). **A merge cannot be told apart afterwards: ask the person first.** The tag keeps its colour.\n\n" +
        "Each document is an ordinary write under its own base. One that kept changing is listed in `missed` and still carries the old tag; nothing is rolled back. Calling it again with the same `from` and `to` finishes the rest.",
    ),
    write: true,
    input: { from: z.string(), to: z.string(), vault },
    run: ({ from, to, vault: v }, kit) => {
      kit.needWrite("rename a tag");
      return kit.api("POST", "/__board/tags/rename", { vault: v, body: { from, to } });
    },
  }),
  tool({
    name: "tag_delete",
    description: withNote(
      "Take a tag off every document that carries it, and out of the vault's tag list. Each document keeps everything else. **Only when the person asked, and pass `confirm` as the tag's name** — `tag_list` with `tag` says which documents carry it.\n\n" +
        "A document that kept changing is listed in `missed` and still carries the tag, which then stays listed; calling it again finishes the rest. The answer's `hue` is the colour it had, for `tag_color` to put back.",
    ),
    write: true,
    input: { tag: z.string(), confirm: z.string().default(""), vault },
    run: ({ tag, confirm, vault: v }, kit) => {
      kit.needWrite("delete a tag");
      if (confirm.replace(/^#/, "").toLowerCase() !== tag.replace(/^#/, "").toLowerCase())
        throw new ToolError(
          `deleting \`${tag}\` takes it off every document: ask the person, and pass \`confirm\` as \`${tag}\``,
        );
      return kit.api("POST", "/__board/tags/delete", { vault: v, body: { tag } });
    },
  }),
  tool({
    name: "tag_color",
    description: withNote(
      "Set a tag's colour: one of the ten theme hues, which registers the tag in the vault's tag list — or `null` for the default its name hashes to, keeping it registered. Only `tag_delete` takes a tag off the list.",
    ),
    write: true,
    input: { tag: z.string(), hue: z.enum(HUE_ORDER as [Hue, ...Hue[]]).nullable(), vault },
    run: ({ tag, hue, vault: v }, kit) => {
      kit.needWrite("recolour a tag");
      return kit.api("POST", "/__board/tags/color", { vault: v, body: { tag, hue } });
    },
  }),
];

const findTools: Tool[] = [
  tool({
    name: "search",
    description: withNote(
      "Every place the words appear in the vault's boards, notes and quizzes, ranked — the page's own search. Every word must appear, every word is a prefix, a long word forgives a typo. A hit names its document and the `part` — an item id, a `^anchor` or `L<line>` — and its snippet marks the matched words with `**`.\n\n" +
        "`tag` keeps only the hits in documents carrying that tag, ignoring case; with a `tag` and an empty `q`, the answer's `docs` is every document carrying it, by title.",
    ),
    write: false,
    input: { q: z.string(), limit: z.number().int().optional(), tag: z.string().optional(), vault },
    run: ({ q, limit, tag, vault: v }, kit) => kit.api("GET", "/__board/search", { vault: v, query: { q, limit, tag } }),
  }),
  tool({
    name: "refs",
    description: withNote(
      "What refers to what. With a `name`: that document's references out, and its backlinks — every document that links to it or embeds it. With none: every document's references.\n\n" +
        "A reference is `[Title](dag:<id>)` in a note or on a board, an embed `![Title](dag:<id>)`; it names an id, so renaming or moving the target breaks nothing.",
    ),
    write: false,
    input: { name: z.string().optional(), kind: kindOf.default("board"), vault },
    run: async ({ name, kind, vault: v }, kit) => {
      if (name === undefined) return kit.api("GET", "/__board/index", { vault: v });
      return kit.api("GET", "/__board/refs", { vault: v, query: { name, kind } });
    },
  }),
  tool({
    name: "resolve",
    description: withNote("What a permanent id names — the `<id>` in `dag:<id>` — as `{id, name, kind}`."),
    write: false,
    input: { id: z.string(), vault },
    run: ({ id, vault: v }, kit) => kit.api("GET", "/__board/resolve", { vault: v, query: { id } }),
  }),
];

/**
 * A file fetched from `url` by the server, under `fetch.ts`'s rules and this vault's size limit
 * — or the bytes `data` already carries. Exactly one of the two.
 */
async function bytesFrom(
  kit: Kit,
  v: string | undefined,
  data: string | undefined,
  url: string | undefined,
): Promise<Fetched | null> {
  if (url !== undefined && kit.noFetch) throw new ToolError("a chat fetches nothing by URL: pass the bytes as `data`");
  if ((data === undefined) === (url === undefined)) throw new ToolError("give exactly one of `data` and `url`");
  if (url === undefined) return null;
  const limits = ((await kit.api("GET", "/__board/files", { vault: v })) as { limits: { maxBytes: number } }).limits;
  try {
    return await fetchFile(url, { maxBytes: limits.maxBytes });
  } catch (e) {
    if (e instanceof FetchRefused) throw new ToolError(e.message);
    throw e;
  }
}

/** The extension a content type names, for a fetched file whose URL has none. */
function extFor(type: string): string | undefined {
  return Object.entries(MIME).find(([, m]) => m === type)?.[0];
}

/** What `image_add` says about `url`, which a chat's copy of it leaves out (`server/mcp/chat.ts`). */
export const IMAGE_BY_URL =
  " — or, instead, `url`: an `https://` address the server fetches the picture from, so its bytes never pass through you. An address on this machine or a private network is refused";

const imageTools: Tool[] = [
  tool({
    name: "image_add",
    description: withNote(
      `Keep a picture in the vault. \`data\` is a \`data:image/…;base64,…\` URL, or plain base64 with \`mime\` saying what it is (\`image/png\`), for a picture of up to about ${megabytes(MAX_DATA_BYTES)}${IMAGE_BY_URL}.\n\n` +
        "It is stored as an attachment in the vault's attachments folder and referred to as `dag:<id>`. On a **board** it is placed too — an `image` item appended at `x`/`y` and `w` wide, on `page` — and the answer names the item. On a **note** or a **quiz** nothing is written: put `![what it shows](<src>)` where it belongs with `note_write`, using the `src` that comes back.",
    ),
    write: true,
    input: {
      name: z.string(),
      data: z.string().optional(),
      url: z.string().optional(),
      kind: z.enum(["board", "note", "quiz", "table"]).default("board"),
      mime: z.string().optional(),
      x: z.number().optional(),
      y: z.number().optional(),
      w: z.number().optional(),
      page: z.string().optional(),
      vault,
    },
    run: async ({ name, data, url, kind, mime, x, y, w, page, vault: v }, kit) => {
      kit.needWrite("add a picture");
      const got0 = await bytesFrom(kit, v, data, url);
      let dataUrl: string;
      if (got0) {
        const type = got0.contentType.startsWith("image/") ? got0.contentType : (mime ?? "");
        if (!type.startsWith("image/"))
          throw new ToolError(
            `\`${url}\` is not a picture (${got0.contentType || "no type given"}); say what it is with \`mime\`, or keep it with \`file_upload\``,
          );
        dataUrl = `data:${type};base64,${got0.data.toString("base64")}`;
      } else dataUrl = data!.startsWith("data:") ? data! : `data:${mime ?? "image/png"};base64,${data}`;
      if (kind !== "board") {
        const got = await kit.api("POST", "/__board/upload", { vault: v, query: { name, kind }, body: { dataUrl } });
        return { name, kind, ...got };
      }
      const body: Record<string, unknown> = { dataUrl };
      for (const [k, val] of Object.entries({ x, y, w, page })) if (val !== undefined) body[k] = val;
      const got = await kit.api("POST", "/__board/asset", { vault: v, query: { name }, body });
      return { name, kind, ...got, url: await kit.url(name, "board", v) };
    },
  }),
  tool({
    name: "image_get",
    description: withNote(
      "Look at a picture a board or a note keeps. `path` is the `src` exactly as the text writes it: `dag:<id>` for a picture kept as an attachment, or a path under a `<name>.assets/` folder — relative to the document `name` names, or to the top of the vault without one.",
    ),
    write: false,
    input: { path: z.string(), name: z.string().optional(), vault },
    run: async ({ path, name, vault: v }, kit) => {
      if (path.startsWith("dag:")) {
        const got = await kit.bytes("GET", "/__board/file", { vault: v, query: { id: path.slice(4) } });
        return pictureOf(got.data, got.mime, path);
      }
      let rel = path;
      if (name !== undefined) {
        const parts = [...name.split("/").slice(0, -1), ...path.split("/")];
        const out: string[] = [];
        for (const p of parts) {
          if (p === "..") out.pop();
          else if (p !== "." && p !== "") out.push(p);
        }
        rel = out.join("/");
        if (path.split("/").filter((p) => p === "..").length > name.split("/").length - 1)
          throw new ToolError("that `src` climbs out of the vault");
      }
      const got = await kit.bytes("GET", `/__board/assets/${rel.split("/").map(encodeURIComponent).join("/")}`, { vault: v });
      return pictureOf(got.data, got.mime, rel);
    },
  }),
  tool({
    name: "image_unused",
    description: withNote(
      "The pictures kept beside a board (in its `.assets/` folder) that no document's text names any more, and their size — what Settings' *Unused images* counts. Nothing is removed.",
    ),
    write: false,
    input: { name: z.string(), vault },
    run: ({ name, vault: v }, kit) => kit.api("GET", "/__board/assets/unused", { vault: v, query: { name } }),
  }),
  tool({
    name: "image_sweep",
    description: withNote(
      "Remove the pictures beside a board that no document's text names — `image_unused`'s list. A picture an undo would bring back is one of these, so only when the person asked.",
    ),
    write: true,
    input: { name: z.string(), vault },
    run: ({ name, vault: v }, kit) => {
      kit.needWrite("remove pictures");
      return kit.api("POST", "/__board/assets/sweep", { vault: v, query: { name } });
    },
  }),
];

const fileTools: Tool[] = [
  tool({
    name: "file_upload",
    description: withNote(
      `Keep a file — a PDF, a picture, a document, a sheet, slides, audio, video, an archive — as an attachment, listed with the boards and notes. \`data\` is its bytes as base64 (a \`data:…;base64,…\` URL is taken too), for a file of up to about ${megabytes(MAX_DATA_BYTES)}; past that, give \`url\` instead — an \`https://\` address the server fetches it from, so its bytes never pass through you (an address on this machine or a private network is refused). \`filename\` is what it is called, extension and all (\`Q3 Report.pdf\`), which is what decides its type — with a \`url\` it defaults to the address's last segment; \`folder\` is where it goes, \`""\` the top. What this vault accepts is \`file_list\`'s \`limits\`; anything else is refused, with why.\n\n` +
        'Refer to it from a note with `![Q3 Report.pdf](dag:<id>)` — drawn: a picture inline, anything else as a card — or `[Q3 Report.pdf](dag:<id>)`, a link; on a board a picture is an `image` fence with `src="dag:<id>"`. The `id` comes back, and `sha256`, the checksum of the bytes that arrived.',
    ),
    write: true,
    input: {
      filename: z.string().optional(),
      data: z.string().optional(),
      url: z.string().optional(),
      folder: z.string().default(""),
      title: z.string().optional(),
      vault,
    },
    run: async ({ filename, data, url, folder, title, vault: v }, kit) => {
      kit.needWrite("upload a file");
      const fetched = await bytesFrom(kit, v, data, url);
      let bytes: Buffer;
      let name = filename;
      if (fetched) {
        bytes = fetched.data;
        if (!name) {
          name = fetched.filename;
          const ext = extFor(fetched.contentType);
          if (ext && !/\.[A-Za-z0-9]{1,12}$/.test(name)) name = `${name || "download"}.${ext}`;
        }
        if (!name) throw new ToolError("the address names no file; say what it is called with `filename`");
      } else {
        if (!name) throw new ToolError("`filename` is what the file is called, extension and all");
        const raw = data!.startsWith("data:") && data!.includes(",") ? data!.split(",", 2)[1]! : data!;
        if (!/^[A-Za-z0-9+/\s]*={0,2}$/.test(raw)) throw new ToolError("`data` is not base64");
        bytes = Buffer.from(raw, "base64");
      }
      const got = await kit.api("POST", "/__board/file", { vault: v, query: { name, folder, title }, bytes });
      return { ...got, url: await kit.url(got.name, "file", v) };
    },
  }),
  tool({
    name: "file_list",
    description: withNote(
      "Every attachment — `{files: [{name, id, title, ext, mime, bytes}], limits: {maxBytes, types}}` — and what this vault accepts: the largest file, and the extensions.\n\n" +
        PAGE_NOTE,
    ),
    write: false,
    input: { ...pageArgs, vault },
    run: async ({ folder, limit, cursor, vault: v }, kit) => {
      const got = await kit.api("GET", "/__board/files", { vault: v });
      const byName = new Map((got.files as { name: string }[]).map((f) => [f.name, f]));
      const shown = page(byName.keys(), [], { folder, limit, cursor });
      return {
        files: shown.names.map((n) => byName.get(n)),
        limits: got.limits,
        total: shown.total,
        next_cursor: shown.next_cursor,
      };
    },
  }),
  tool({
    name: "file_get",
    description: withNote(
      "Look at an attachment, by `name` or by `id`: **a picture comes back as an image**, a text file (`.txt`, `.md`, `.csv`, `.json`) as its words, and anything else as what it is and the `url` the app opens it at — a PDF's pages and a spreadsheet's cells are not read here.",
    ),
    write: false,
    input: { name: z.string().optional(), id: z.string().optional(), vault },
    run: async ({ name, id, vault: v }, kit) => {
      if (!name && !id) throw new ToolError("name the file, or give its id");
      const listed = await kit.api("GET", "/__board/files", { vault: v });
      const info = (listed.files as any[]).find((f) => (name ? f.name === name : f.id === id));
      if (!info) throw new ToolError(`no file \`${name || id}\``);
      const got = await kit.bytes("GET", "/__board/file", { vault: v, query: { name: info.name } });
      if (got.mime.startsWith("image/") && !got.mime.includes("svg")) return pictureOf(got.data, got.mime, info.name);
      const out: Record<string, unknown> = {
        name: info.name,
        id: info.id,
        title: info.title,
        mime: got.mime,
        bytes: info.bytes,
        url: await kit.url(info.name, "file", v),
      };
      if (got.mime.startsWith("text/") || ["json", "md", "csv", "txt", "log", "tsv"].includes(info.ext)) {
        out.text = decoder.decode(got.data.slice(0, TEXT_CAP));
        out.truncated = got.data.length > TEXT_CAP;
      }
      return out;
    },
  }),
  tool({
    name: "file_rename",
    description: withNote(
      "Move or rename an attachment: `to` is its whole new name, folders and all — its extension is always its own, so `work/final` is `work/final.pdf`. Its id, and every reference to it, survive. To change only what it is called, `file_title`.",
    ),
    write: true,
    input: { name: z.string(), to: z.string(), vault },
    run: ({ name, to, vault: v }, kit) => docMove(kit, "file", name, to, false, v),
  }),
  tool({
    name: "file_duplicate",
    description: withNote("Copy an attachment: a new file, with an id of its own, called what the original is."),
    write: true,
    input: { name: z.string(), vault },
    run: ({ name, vault: v }, kit) => docMove(kit, "file", name, name, true, v),
  }),
  tool({
    name: "file_title",
    description: withNote(
      "Call an attachment something — what every list and card shows (`Q3 Report.pdf`). With `follow`, its file name follows the title, keeping its extension; open the `name` back.",
    ),
    write: true,
    input: { name: z.string(), title: z.string(), follow: z.boolean().default(true), vault },
    run: ({ name, title, follow, vault: v }, kit) => docTitle(kit, "file", name, title, follow, v),
  }),
  tool({
    name: "file_delete",
    description: withNote(
      "Delete an attachment: it goes to the trash, and `trash_restore` brings it back under its id. **`confirm` must be its name**, because until then every document that uses it shows it as missing — the answer lists those, and so does `refs` with the file's `name` before you ask. Only when the person asked.",
    ),
    write: true,
    input: { name: z.string(), confirm: z.string().default(""), vault },
    run: async ({ name, confirm, vault: v }, kit) => {
      kit.needWrite("delete a file");
      if (confirm !== name)
        throw new ToolError(`to delete \`${name}\`, pass \`confirm\` as its name; \`refs\` says what uses it first`);
      // A file that is not there is the delete's own 404 to say, below.
      const refs = await kit.api("GET", "/__board/refs", { vault: v, query: { name, kind: "file" } }).catch(() => null);
      const used = ((refs?.backlinks ?? []) as any[]).map((d) => ({ name: d.name, kind: d.kind, title: d.title ?? null }));
      const got = await docDelete(kit, "file", name, v);
      return { name, kind: "file", was_used_in: used, trash: got.trash };
    },
  }),
  tool({
    name: "component_delete",
    description: withNote(
      "Delete one of the person's saved components — the `saved` list `library` answers. Keeping one is `board_create` with a name under `components/`.",
    ),
    write: true,
    input: { name: z.string(), vault },
    run: ({ name, vault: v }, kit) => {
      kit.needWrite("delete a component");
      return kit.api("POST", "/__board/components/delete", { vault: v, body: { name } });
    },
  }),
];

/**
 * Which model a generation asks when the call names none: the person's choice (`dag:ai` in the app's
 * settings, #191), and — for a person whose app has not carried it over yet — the vault's old `llm`.
 */
async function llmChoice(kit: Kit, vault: string | undefined): Promise<Record<string, any>> {
  const app = ((await kit.api("GET", "/api/settings")).settings ?? {}) as Record<string, unknown>;
  try {
    const ai = typeof app["dag:ai"] === "string" ? JSON.parse(app["dag:ai"]) : null;
    if (ai?.llm && typeof ai.llm === "object") return ai.llm;
  } catch {
    /* A hand-edited value that is not JSON: as if there were none. */
  }
  const mine = (await kit.api("GET", "/api/vault/settings", { vault })).settings?.settings ?? {};
  return mine.llm && typeof mine.llm === "object" ? mine.llm : {};
}

/** A bundle with `change` merged in: a key set to null goes, and `settings` — the card's object — is merged a group at a time. */
function merged(held: Record<string, any> | null, change: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = { ...(held ?? {}) };
  for (const [key, value] of Object.entries(change)) {
    if (value === null) delete out[key];
    else if (key === "settings" && value && typeof value === "object" && out[key] && typeof out[key] === "object") {
      const groups = { ...out[key] };
      for (const [group, fields] of Object.entries<any>(value)) {
        groups[group] =
          fields && typeof fields === "object" && groups[group] && typeof groups[group] === "object"
            ? { ...groups[group], ...fields }
            : fields;
      }
      out[key] = groups;
    } else out[key] = value;
  }
  return out;
}

const grammarTools: Tool[] = [
  tool({
    name: "dsl_reference",
    description:
      "A cheat sheet. **With no `type` this lists the names**; pass one to get the text.\n\n" +
      "`common` is the statements every type shares and `edges` is the fence that joins two items; the rest are named for their type — `arch`, `erd`, `flow`, `state`, `activity`, `class`, `usecase`, `c4`, `sequence`, `mindmap`, `timeline`, `gitgraph`, `sketch`, `chart`.\n\n" +
      "Read `common` plus the one for your type before writing a fence body. These are the files that live beside the parsers, so they cannot be out of date with what the grammar accepts.",
    write: false,
    input: { type: z.string().optional() },
    run: ({ type }, kit) => kit.api("GET", "/__board/dsl", { query: { type } }),
  }),
  tool({
    name: "library",
    description: withNote(
      "Ready-made pieces, rendered as the text they become — plus this vault's saved ones.\n\n" +
        "Five layers: an **atom** is one statement, a **molecule** a container with something in it, a **pattern** several of those wired together, a **diagram** a whole board item, a **stack** several items. `type` narrows to one dialect, `id` fetches one blueprint, and `q` searches.\n\n" +
        '**Objects** are pictures to illustrate with — a person, a house, a book, a truck: one `sketch` `figure` each, a picture with its caption under it, about 1,700 of them. They are not listed unless `q` finds them (`q="truck"`); `objects` in the answer says how many there are and on which shelves.\n\n' +
        "Reach for one before writing from the cheat sheet, and prefer a *saved* component whose name matches what the person asked for — it is their own vocabulary.",
    ),
    write: false,
    input: { type: z.string().optional(), id: z.string().optional(), q: z.string().optional(), vault },
    run: ({ type, id, q, vault: v }, kit) => kit.api("GET", "/__board/library", { vault: v, query: { type, id, q } }),
  }),
  tool({
    name: "icons",
    description:
      "What `icon=` may say. About 4,500 names, so narrow with `q` rather than reading it all.\n\n" +
      "`mode` is how a name draws and is not inferable from its spelling: `brand` is the vendor's own colours on a neutral tile, `mono` a silhouette that takes the node's hue, `concept` a Lucide glyph. A truncated answer says so — compare `total` against `returned`.\n\n" +
      "The pictures are here too: every Unicode emoji, as `emoji:<name>` (`emoji:house`, `emoji:delivery-truck`) — in its own colours, or `mono:emoji:<name>` in the node's hue. A `sketch` `figure` draws one big with a caption under it; any card's `icon=` may wear one. `q=\"emoji:\"` narrows to them.",
    write: false,
    input: { q: z.string().optional(), mode: z.enum(["brand", "mono", "concept"]).optional() },
    run: ({ q, mode }, kit) => kit.api("GET", "/__board/icons", { query: { q, mode } }),
  }),
  tool({
    name: "llm",
    description:
      "Which model providers this machine could ask to draw, their models, and why one cannot — what `generate` may be pointed at. Never a key.\n\n" +
      "`fresh: true` asks every provider again instead of answering from the minute a yes is remembered for — after somebody signed in. `test` names one provider and makes one short call to it, so the answer says whether a model really answered (`ok`, `model`, `ms`) or why it did not; it spends a few tokens of the person's own key, so only when asked.",
    write: false,
    input: { fresh: z.boolean().optional(), test: z.string().optional() },
    run: ({ fresh, test }, kit) =>
      test
        ? kit.api("POST", "/__board/llm/test", { body: { provider: test } })
        : kit.api("GET", "/__board/llm", { query: { fresh: fresh ? "1" : undefined } }),
  }),
  tool({
    name: "generate",
    description: withNote(
      "Ask the model the person configured to draw a diagram — a prompt card's Generate. **It writes nothing**: the answer's `draft` is one checked fence, which you place with `board_patch` (`{insert: …}`) or use to replace an item's body.\n\n" +
        "`as_type` asks for a diagram type. With `source` — an item's body — it is a rewrite of that diagram rather than a new one, and `from_type` says its type. Provider, model and how hard it thinks are the person's settings unless given; `llm` lists what there is. It spends the person's own key, so only when asked — you can usually write the DSL yourself.\n\n" +
        "`kind: \"flashcards\"` asks for flashcards instead (`count` of them, 10 unless given, 30 at most): `prompt` is the topic — or, with `source` holding a note's text, what to focus on, and may then be empty. The answer's `cards` have each been read by the quiz parser as a flashcard; each one's `markdown` goes into a quiz with `quiz_question_set`, one at a time. Show the person the cards and add only the ones they keep.",
    ),
    // It writes no file, but it spends the person's money; --read-only is about files, so it is allowed.
    write: false,
    input: {
      prompt: z.string(),
      kind: z.enum(["diagram", "flashcards"]).optional(),
      count: z.number().int().optional(),
      as_type: z.string().optional(),
      source: z.string().optional(),
      from_type: z.string().optional(),
      provider: z.string().optional(),
      model: z.string().optional(),
      reasoning: z.string().optional(),
      vault,
    },
    run: async ({ prompt, kind, count, as_type, source, from_type, provider, model, reasoning, vault: v }, kit) => {
      const chosen = await llmChoice(kit, v);
      const body: Record<string, unknown> = { prompt };
      for (const [k, val] of Object.entries({
        kind,
        count,
        as: as_type,
        source,
        from: from_type,
        provider: provider ?? chosen.provider,
        model: model ?? chosen.model,
        reasoning: reasoning ?? chosen.reasoning,
      })) {
        if (val !== undefined) body[k] = val;
      }
      return kit.api("POST", "/__board/generate", { vault: v, body });
    },
  }),
];

const appTools: Tool[] = [
  tool({
    name: "feedback",
    description:
      "Send the person's bug report or idea to AnyDag's maintainers: it becomes a **public** GitHub issue in `mouhcineToumi/anydag`. **Only when the person asked you to send feedback, in their words** — never on your own initiative, and never to report your own trouble with a tool.\n\n" +
      "`kind` is `bug` or `idea`; `text` is what happened or what they would like, in their words. `boards` and `notes` are names whose **whole text** is attached — only the ones they said to attach. `files` are up to five pictures, videos, PDFs or text files, each `{filename, data}` (base64) or `{filename, url}`; 10 MB in all. The app's version, system and arch go with it, and nothing else. Tell the person exactly what will be sent before you call this. The answer is the issue's `url`; a refusal says why, and nothing was sent.",
    write: true,
    input: {
      kind: z.enum(["bug", "idea"]),
      text: z.string(),
      boards: z.array(z.string()).default([]),
      notes: z.array(z.string()).default([]),
      files: z.array(z.object({ filename: z.string(), data: z.string().optional(), url: z.string().optional() })).default([]),
      vault,
    },
    run: async ({ kind, text, boards, notes, files, vault: v }, kit) => {
      kit.needWrite("send feedback");
      const sent: { name: string; type: string; data: string }[] = [];
      for (const f of files as { filename: string; data?: string; url?: string }[]) {
        const fetched = await bytesFrom(kit, v, f.data, f.url);
        const type = fetched?.contentType || MIME[extOf(f.filename)] || "application/octet-stream";
        const data = fetched ? Buffer.from(fetched.data).toString("base64") : f.data!;
        sent.push({ name: f.filename, type, data });
      }
      return kit.api("POST", "/api/feedback", { vault: v, body: { kind, text, boards, notes, files: sent } });
    },
  }),
  tool({
    name: "settings",
    description:
      "The person's preferences — or, with `set`, a change to them. **Only when they asked.**\n\n" +
      "`vault` level: the vault's own `settings.json` — `settings` (the settings card: `problems`, `paste`, `export`) and `dag:favourites`; travels with the vault's folder. `app` level: the person's, the same in every vault — `dag:theme`, `dag:ai` (a JSON string: `{llm: {provider, model, reasoning}, assistant: {provider, model}, features: {ai, prompts, rewrite, flashcards, assistant}}` — which model a prompt card and a new Assistant chat use, and which AI features the page draws, `ai` being the master switch), how the window is laid out (`dag:library`, `dag:sidebar`, `dag:inspector-w` and the like) and `dag:time-zone`, the IANA zone times are read and written in. `set` merges keys into what is stored (`settings` a group at a time); a key set to null is removed. " +
      NOTE_VAULT,
    // Only a `set` writes; reading is allowed under --read-only.
    write: false,
    input: { level: z.enum(["vault", "app"]).default("vault"), set: z.record(z.string(), z.unknown()).optional(), vault },
    run: async ({ level, set, vault: v }, kit) => {
      const route = level === "app" ? "/api/settings" : "/api/vault/settings";
      const held = (await kit.api("GET", route, { vault: v })).settings as Record<string, any> | null;
      if (set === undefined) return { level, settings: held };
      kit.needWrite("change settings");
      const put = await kit.api("PUT", route, { vault: v, body: { settings: merged(held, set) } });
      return { level, ...put };
    },
  }),
  tool({
    name: "whoami",
    description:
      "What is answering: the AnyDag version, the vaults open (and which is the default, and so what a call with no `vault` is about), the time zone times are read in, whether this server is `read_only`, and whether it runs inside the app or on its own. There is no account: this is one person's machine.",
    write: false,
    input: {},
    run: async (_, kit) => {
      const health = await kit.api("GET", "/api/health");
      const listed = await kit.api("GET", "/api/vaults");
      const me = await kit.api("GET", "/api/auth/me");
      return {
        server: { version: health.version, via: kit.via },
        read_only: kit.readOnly,
        time_zone: me.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC",
        vaults: (listed.vaults as any[])
          .filter((v) => v.open)
          .map((v) => ({ id: v.id, name: v.name, path: v.path, default: v.default })),
      };
    },
  }),
  tool({
    name: "vault_list",
    description:
      "Every vault this machine knows — a folder opened as a vault — newest first: `{id, name, path, open, default, missing}`. `open` ones are being served; `default` is the one a call with no `vault` is about; `missing` ones are on the list but their folder is gone. Every other tool's `vault` is an `id` from here.",
    write: false,
    input: {},
    run: (_, kit) => kit.api("GET", "/api/vaults"),
  }),
  tool({
    name: "vault_open",
    description:
      "Open a folder as a vault, or bring one already open to the front (it becomes the default). Nothing is written but `.anydag/vault.json`; an existing `.obsidian/` is never touched. A folder inside a vault, or holding one, is refused. Returns the vault's `id`.",
    write: true,
    input: { path: z.string() },
    run: ({ path }, kit) => {
      kit.needWrite("open a vault");
      return kit.api("POST", "/api/vaults/open", { body: { path } });
    },
  }),
  tool({
    name: "vault_create",
    description:
      "Make a folder called `name` inside `parent` and open it as a vault. Refused when something is already there. Returns the vault's `id`.",
    write: true,
    input: { parent: z.string(), name: z.string() },
    run: ({ parent, name }, kit) => {
      kit.needWrite("create a vault");
      return kit.api("POST", "/api/vaults/create", { body: { parent, name } });
    },
  }),
  tool({
    name: "vault_close",
    description:
      "Stop serving a vault. **Its folder is never deleted**; it stays on the recent list unless `forget` takes it off.",
    write: false,
    input: { id: z.string(), forget: z.boolean().default(false) },
    run: ({ id, forget }, kit) => kit.api("POST", "/api/vaults/close", { body: { id, forget } }),
  }),
];

/** The trash: what a delete moved aside, put back or deleted for good. */
const trashTools: Tool[] = [
  tool({
    name: "trash_list",
    description:
      "What is in the vault's trash, newest first: every file and folder deleted, each with its `id` (what `trash_restore` and `trash_delete` take), the `name` it had, its `kind`, when it was `deleted` and when it `expires` — gone for good — and for a folder what it `holds`. `days` is how long a thing stays.",
    write: false,
    input: { vault },
    run: ({ vault: v }, kit) => kit.api("GET", "/__board/trash", { vault: v }),
  }),
  tool({
    name: "trash_restore",
    description:
      "Put something back from the trash, where it was, with its id — so every reference to it works again. A name taken since is numbered: open the `name` that comes back. `id` is an entry's from `trash_list`.",
    write: true,
    input: { id: z.string(), vault },
    run: async ({ id, vault: v }, kit) => {
      kit.needWrite("restore from the trash");
      const got = await kit.api("POST", "/__board/trash/restore", { vault: v, body: { id } });
      if (got.kind === "folder") return got;
      return { ...got, url: await kit.url(got.name, got.kind, v) };
    },
  }),
  tool({
    name: "trash_delete",
    description:
      "Delete one thing in the trash **for good** — there is no way back from this. **Ask the person first**, and pass `confirm` as the entry's `name` exactly, from `trash_list`: that is their answer.",
    write: true,
    input: { id: z.string(), confirm: z.string(), vault },
    run: async ({ id, confirm, vault: v }, kit) => {
      kit.needWrite("delete from the trash");
      const held = await kit.api("GET", "/__board/trash", { vault: v });
      const entry = (held.entries as any[]).find((e) => e.id === id);
      if (!entry) throw new ToolError(`nothing in the trash is \`${id}\` — \`trash_list\` says what is`);
      if (confirm !== entry.name)
        throw new ToolError(
          `deleting \`${entry.name}\` for good cannot be undone: ask the person, and pass \`confirm\` as \`${entry.name}\``,
        );
      return kit.api("POST", "/__board/trash/delete", { vault: v, body: { id } });
    },
  }),
  tool({
    name: "trash_empty",
    description:
      "Delete **everything** in the trash for good — there is no way back from this. **Ask the person first**, and pass `confirm` as `empty the trash`: that is their answer. What went comes back as `ids`.",
    write: true,
    input: { confirm: z.string(), vault },
    run: ({ confirm, vault: v }, kit) => {
      kit.needWrite("empty the trash");
      if (confirm !== "empty the trash")
        throw new ToolError("emptying the trash cannot be undone: ask the person, and pass `confirm` as `empty the trash`");
      return kit.api("POST", "/__board/trash/empty", { vault: v });
    },
  }),
];

/**
 * Sync: what the vault's link says, and a sync now. Pairing and linking are not
 * tools — a passphrase is the person's, typed by them in Settings or a terminal.
 */
const syncTools: Tool[] = [
  tool({
    name: "sync_status",
    description:
      "Whether this vault syncs to a sync server, and how it is going: `state` (`idle`, `syncing`, `offline`, `paused` or `error`, with a `reason` for the last two, or `unlinked`), the `server`, the `remote` vault, this `device`, how many changes are `pending`, the `conflicts` copies written here, and the `last` time a pull and a push both finished. Linking is the person's to do, in Settings → Sync: it takes their passphrase.",
    write: false,
    input: { vault },
    run: ({ vault: v }, kit) => kit.api("GET", "/api/sync", { vault: v }),
  }),
  tool({
    name: "sync_now",
    description:
      "Pull what changed on the sync server and push what changed here, now — rather than waiting for the next change or poll — and answer the status once both finished. Changes files in the vault when another device changed them. Refused when the vault is not linked.",
    write: true,
    input: { vault },
    run: ({ vault: v }, kit) => {
      kit.needWrite("sync now");
      return kit.api("POST", "/api/sync/now", { vault: v });
    },
  }),
];

/**
 * Every tool, in the order the server lists them, the whole surface — the parity test reads the
 * names from here. What the MCP server *registers* is `listTools`'s, which the `cloud` switch
 * (`server/features.ts`) cuts to what the build carries.
 */
export const TOOLS: Tool[] = [
  ...boardTools,
  ...noteTools,
  ...templateTools,
  ...quizTools,
  ...quizMore,
  ...tableTools,
  ...taskTools,
  ...relationTools,
  ...turnTools,
  ...eventTools,
  ...rangeTools,
  ...projectTools,
  ...tagTools,
  ...findTools,
  ...imageTools,
  ...fileTools,
  ...trashTools,
  ...syncTools,
  ...grammarTools,
  ...appTools,
];

/**
 * The tools that exist only when the build's `cloud` switch is on (`server/features.ts`): the ones
 * that reach an AnyDag server. `TOOLS` above stays the whole surface — the parity test and the
 * skill's check hold it — and `listTools` is what the MCP server registers, asked of the server the
 * tools run against (`GET /api/health`), so a client can never see a tool whose route is not there.
 */
const CLOUD = new Set(["sync_status", "sync_now", "feedback"]);

/** The tools to register: all of them, or only the ones the switch leaves. */
export function listTools(cloud: boolean): Tool[] {
  return cloud ? TOOLS : TOOLS.filter((t) => !CLOUD.has(t.name));
}
