/**
 * SM-SAVE's fake server (#834): one file — a note, a quiz or a table — behind a `fetch` whose every
 * answer is released when fast-check's scheduler says, so the order in which writes, reads, outside
 * writes and the change feed reach the page is the scheduler's to choose.
 *
 * It keeps the local server's contract for a text (`server/routes/docs.ts`): a `put` carries the sha1
 * it was edited from; a stale one is a 409 with the text that replaced it; a file that is not there
 * is a 404, for a `get` and for a `put` alike; every write the file takes goes out on the change feed
 * with its new sha1 (the page's own echo too), and a delete goes out with `null`. A create
 * (`/__board/create`, the event row's write) makes a file under a free name.
 *
 * **What it answers is drawn, not chosen by hand.** Each request takes the next answer off a list the
 * property generated: `ok` is the truthful answer (200, 409 or 404, whichever the file calls for);
 * `400`, `413` and `500` are refusals that change nothing; `drop` is a connection that fails before
 * the request arrives; `lost` is one whose request lands and whose answer never comes back. Once the
 * list runs out every answer is truthful — the server is healthy again.
 */
import { createHash } from "node:crypto";

import type fc from "fast-check";

export const ANSWERS = ["ok", "400", "413", "500", "drop", "lost"] as const;
export type AnswerKind = (typeof ANSWERS)[number];

const sha1 = (text: string) => createHash("sha1").update(text).digest("hex");

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** A request, as the server logs it: what was asked, and what it was answered. */
export interface Logged {
  op: string;
  answer: AnswerKind | "none";
  status: number | "dropped";
}

export class FakeServer {
  /** The file's text, or `null` once another writer deleted it. */
  text: string | null;
  /** Every text the file held when it went to the trash. */
  readonly trash: string[] = [];
  /** Files the event row made, by name. */
  readonly made = new Map<string, string>();
  readonly log: Logged[] = [];
  /** Set once the run is over: every answer from here is truthful. */
  healthy = false;
  /** The page's change-feed listener. */
  feed: (sha1: string | null) => void = () => undefined;

  constructor(
    private readonly s: fc.Scheduler,
    initial: string,
    private readonly answers: AnswerKind[],
  ) {
    this.text = initial;
  }

  get base(): string | null {
    return this.text === null ? null : sha1(this.text);
  }

  /** A change on the feed, delivered when the scheduler says. */
  private announce(sha: string | null): void {
    void this.s.schedule(Promise.resolve(), `feed ${sha?.slice(0, 6) ?? "delete"}`).then(() => this.feed(sha));
  }

  /** Another writer — a second tab, the CLI, an agent — rewrites the file. */
  outside(next: (text: string) => string): void {
    if (this.text === null) return;
    this.text = next(this.text);
    this.announce(this.base);
  }

  /** Another writer deletes the file, or renames it away from this name: to this page, it is gone. */
  remove(): void {
    if (this.text === null) return;
    this.trash.push(this.text);
    this.text = null;
    this.announce(null);
  }

  private next(): AnswerKind {
    return (this.healthy ? undefined : this.answers.shift()) ?? "ok";
  }

  /** The stub for `globalThis.fetch`. */
  readonly fetch = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input), "http://anydag.test");
    const op = url.pathname.replace("/__board/", "");
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    return this.s.schedule(Promise.resolve(), `${op} ${String(body.text ?? "").length}`).then(() => this.answer(op, body));
  };

  private answer(op: string, body: Record<string, unknown>): Response {
    const kind = this.next();
    const entry: Logged = { op, answer: kind, status: "dropped" };
    this.log.push(entry);
    if (kind === "drop") throw new TypeError("Failed to fetch");
    const refused = kind === "400" || kind === "413" || kind === "500";
    /* A read is never refused as a bad request: only the server failing, or the network, stops one. */
    const status = refused && (op !== "get" || kind === "500") ? Number(kind) : 0;
    const r = status ? json(status, { error: `refused with ${status}` }) : this.truthful(op, body);
    entry.status = r.status;
    if (kind === "lost") throw new TypeError("Failed to fetch");
    return r;
  }

  private truthful(op: string, body: Record<string, unknown>): Response {
    switch (op) {
      case "get":
        return this.text === null ? json(404, { error: "no such file" }) : json(200, { text: this.text, base: this.base });
      case "put": {
        if (this.text === null) return json(404, { error: "no such file" });
        if (body.base !== this.base) return json(409, { text: this.text, base: this.base });
        this.text = String(body.text);
        this.announce(this.base);
        return json(200, { base: this.base });
      }
      case "create": {
        const stem = String(body.name);
        let name = stem;
        for (let n = 2; this.made.has(name); n++) name = `${stem} ${n}`;
        this.made.set(name, String(body.text));
        return json(200, { name });
      }
      default:
        return json(404, { error: `no route ${op}` });
    }
  }
}
