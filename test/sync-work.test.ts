import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SyncLinked, SyncStatus } from "@/sync/types";
import {
  forgetWork,
  neverBegan,
  recoverySaved,
  restoreWork,
  seenWork,
  startLink,
  subscribeWork,
  watched,
  workNow,
  type SyncWork,
} from "@/sync/work";
import { pinVault } from "@/vault/current";

/**
 * The link that outlives Settings (#678): what the page holds of it while it runs and after, and what
 * it writes down for a page load. `fetch` and `sessionStorage` are stubbed and taken back, since the
 * suite shares modules between files.
 */

const status: SyncStatus = {
  vault: "v",
  linked: true,
  state: "idle",
  reason: null,
  server: "https://s",
  remote: "v",
  device: "d",
  pending: 0,
  conflicts: [],
  last: "2026-01-01T00:00:00Z",
};

let store: Record<string, string> = {};
let sent: unknown[] = [];
let answer: (r: { status: number; body: unknown }) => void = () => undefined;

const kept = () => store["dag:sync-work"] ?? null;

/** The work once it has left `running`. */
function ended(): Promise<SyncWork> {
  return new Promise((resolve) => {
    const look = () => {
      const w = workNow();
      if (!w || w.phase === "running") return false;
      resolve(w);
      return true;
    };
    if (look()) return;
    const stop = subscribeWork(() => {
      if (look()) stop();
    });
  });
}

const linked = (more: Partial<SyncLinked> = {}): { status: number; body: SyncLinked } => ({
  status: 200,
  body: { status, vault: "v", ...more },
});

beforeEach(() => {
  store = {};
  sent = [];
  pinVault("v");
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  });
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Promise<Response>((resolve) => {
      answer = (r) => resolve(new Response(JSON.stringify(r.body), { status: r.status }));
    });
  });
  forgetWork();
});

afterEach(() => {
  forgetWork();
  pinVault(null);
  vi.unstubAllGlobals();
});

describe("a link that outlives Settings", () => {
  it("runs one at a time, and writes down its kind and vault but never a secret", () => {
    startLink({ mode: "upload", passphrase: "correct horse" });
    expect(workNow()).toMatchObject({ mode: "upload", phase: "running", key: "Passphrase" });
    expect(kept()).toBe(JSON.stringify({ mode: "upload", vault: "v" }));
    startLink({ mode: "merge", remote: "r", recovery: "AB12" });
    expect(sent).toEqual([{ mode: "upload", passphrase: "correct horse" }]);
  });

  it("writes a download down under the remote's id, which the vault is about to take", () => {
    startLink({ mode: "download", remote: "r", recovery: "AB12-CD34" });
    expect(workNow()).toMatchObject({ key: "Recovery code", remote: "r" });
    expect(kept()).toBe(JSON.stringify({ mode: "download", vault: "r" }));
  });

  it("holds an upload's recovery code until it is typed back, and says the end when no pane saw it", async () => {
    startLink({ mode: "upload", passphrase: "correct horse" });
    answer(linked({ recovery: "AB12-CD34" }));
    expect(await ended()).toMatchObject({ phase: "done", recovery: "AB12-CD34", unsaid: true });
    /* The record stays, so a reload can say the code went with the page. */
    expect(kept()).not.toBeNull();
    startLink({ mode: "upload", passphrase: "another one" });
    expect(sent).toHaveLength(1);
    seenWork();
    expect(workNow()).toMatchObject({ unsaid: false, recovery: "AB12-CD34" });
    recoverySaved();
    expect(workNow()).toBeNull();
    expect(kept()).toBeNull();
  });

  it("keeps a refusal's sentence, and lets another try start", async () => {
    startLink({ mode: "download", remote: "v", passphrase: "wrong" });
    answer({ status: 400, body: { error: "That passphrase does not open it.", code: "key" } });
    expect(await ended()).toMatchObject({ phase: "failed", linked: false, problem: "That passphrase does not open it." });
    expect(kept()).toBeNull();
    startLink({ mode: "download", remote: "v", passphrase: "right" });
    expect(workNow()?.phase).toBe("running");
  });

  it("calls a first run that stopped short a failure of a link that was made", async () => {
    startLink({ mode: "upload", passphrase: "correct horse" });
    answer(linked({ recovery: "AB12", status: { ...status, state: "offline", last: null } }));
    expect(await ended()).toMatchObject({
      phase: "failed",
      linked: true,
      problem: "server unreachable.",
      recovery: "AB12",
    });
  });
});

describe("what a page load finds", () => {
  it("says once that an upload's recovery code went with the page", () => {
    store["dag:sync-work"] = JSON.stringify({ mode: "upload", vault: "v" });
    restoreWork();
    expect(workNow()).toMatchObject({ phase: "lost", unsaid: true });
    expect(kept()).toBeNull();
    seenWork();
    expect(workNow()).toBeNull();
  });

  it("watches a download onto this vault to the end its status says", () => {
    store["dag:sync-work"] = JSON.stringify({ mode: "download", vault: "v" });
    restoreWork();
    expect(workNow()).toMatchObject({ mode: "download", phase: "running", watching: true });
    watched({ ...status, state: "syncing", last: null });
    expect(workNow()?.phase).toBe("running");
    watched(status);
    expect(workNow()).toMatchObject({ phase: "done", unsaid: true, watching: false });
    expect(kept()).toBeNull();
  });

  it("gives up on a link that never began", () => {
    store["dag:sync-work"] = JSON.stringify({ mode: "merge", vault: "v" });
    restoreWork();
    neverBegan();
    expect(workNow()).toMatchObject({ phase: "failed", linked: false, problem: "it did not start." });
  });

  it("leaves another vault's record for its own page, and reads nonsense as nothing", () => {
    store["dag:sync-work"] = JSON.stringify({ mode: "download", vault: "elsewhere" });
    restoreWork();
    expect(workNow()).toBeNull();
    expect(kept()).not.toBeNull();
    store["dag:sync-work"] = "not json";
    restoreWork();
    expect(workNow()).toBeNull();
  });
});
