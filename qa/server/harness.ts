/**
 * The local server in-process, on a fresh temp vault: what `test/server/*.test.ts` builds, packed for
 * the QA sequences. Every request goes through the real routes, the token gate and the store.
 */
import "../../test/server/sqlite-shim";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { makeEnv, readText, sweepTemps, write, type Env } from "../../test/server/helpers";

/** A listed task, as `/__board/list` says it. */
export interface ListedTask {
  number: number;
  parent?: number;
  blockedBy?: number;
}

/**
 * The fields of a route's answer these tests read. Every one is optional: an answer has the ones its
 * route gives, and a refusal only `error`. A body that is not JSON is its text.
 */
interface Reply {
  error?: string;
  message?: string;
  tasks?: Record<string, ListedTask>;
  events?: Record<string, unknown>;
  trash?: { id: string };
  days?: { events: { name: string }[] }[];
}

export interface Answer {
  status: number;
  body: Reply | string;
}

export interface Server {
  env: Env;
  /** The app itself, for an MCP server over it (`inProcess` in `server/mcp/backend.ts`). */
  app: ReturnType<typeof createApp>;
  /** Any method, with a JSON body, raw bytes, or none. */
  call(method: string, at: string, body?: unknown, bytes?: Uint8Array): Promise<Answer>;
  get(at: string): Promise<{ status: number; body: Reply }>;
  post(at: string, body: unknown): Promise<Answer>;
  text(name: string): string | null;
  write(name: string, text: string): void;
  close(): Promise<void>;
}

/**
 * The environment of a session that can reach nothing outside this process: no PATH and no home, so
 * no Claude Code, OpenCode or Codex is found and no model is asked; no relay for feedback and no
 * address for logs. The `cloud` switch is on, so the routes it carries are served, as in the
 * committed OpenAPI document. For the properties that send every write route generated bodies.
 */
export const BARE: NodeJS.ProcessEnv = {
  PATH: "",
  HOME: "/nonexistent-home",
  ANYDAG_CLOUD: "on",
  ANYDAG_FEEDBACK_URL: "off",
  ANYDAG_LOGS_URL: "off",
};

/** `env`: the session's environment, this process's when left out — `BARE` reaches nothing outside. */
export function server(opts: { env?: NodeJS.ProcessEnv } = {}): Server {
  const env = makeEnv();
  const session = new Session(env.home, env.vault, "test", opts.env);
  const app = createApp({ session, token: "t", page: null });
  const headers = { "content-type": "application/json", "x-anydag-token": "t", host: "127.0.0.1" };
  const url = (at: string) => `http://127.0.0.1${at}${at.includes("?") ? "&" : "?"}vault=${env.vault.id}`;
  const answer = async (res: Response): Promise<Answer> => {
    const raw = await res.text();
    try {
      return { status: res.status, body: JSON.parse(raw) as Reply };
    } catch {
      return { status: res.status, body: raw };
    }
  };
  /* A read the tests make of a route that answers JSON; anything else reads as an empty answer. */
  const read = async (res: Response) => {
    const { status, body } = await answer(res);
    return { status, body: typeof body === "string" ? {} : body };
  };
  const call = async (method: string, at: string, body?: unknown, bytes?: Uint8Array): Promise<Answer> => {
    const init: RequestInit = { method, headers };
    if (bytes) init.headers = { ...headers, "content-type": "application/octet-stream" };
    if (bytes) init.body = bytes as unknown as BodyInit;
    else if (body !== undefined) init.body = typeof body === "string" ? body : JSON.stringify(body);
    return answer(await app.request(url(at), init));
  };
  return {
    env,
    app,
    call,
    get: async (at) => read(await app.request(url(at), { headers })),
    post: async (at, body) => answer(await app.request(url(at), { method: "POST", headers, body: JSON.stringify(body) })),
    text: (name) => {
      try {
        return readText(env.root, name.endsWith(".md") ? name : `${name}.md`);
      } catch {
        return null;
      }
    },
    write: (name, text) => write(env.root, name.endsWith(".md") ? name : `${name}.md`, text),
    close: async () => {
      await env.cleanup();
      sweepTemps();
    },
  };
}
