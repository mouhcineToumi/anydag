import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VAULT_STAMP, storageKey } from "@/settings/prefs";
import { onSettingsUnread, pull, readSettingsAgain, settingsUnread, settingsUnreadSeen } from "@/settings/sync";

/**
 * Opening a vault writes no byte of it (#675): with the settings' sync on, a vault that has no saved
 * copy of its preferences used to be given one on the first open — the defaults, stamped 0, in
 * `.anydag/settings.json` — because the page pushed this browser's copy wherever none was saved. It
 * pushes the vault's half now only once this browser has chosen something in that vault.
 */

const store = new Map<string, string>();
const writes: string[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  store.clear();
  writes.length = 0;
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  });
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "PUT") writes.push(url);
    /* Neither half was ever saved: the app's home has no settings, and the vault none. */
    return new Response(JSON.stringify({ settings: null }), { headers: { "content-type": "application/json" } });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("pulling the settings into a vault with none saved", () => {
  it("writes nothing to the vault when this browser has chosen nothing in it", async () => {
    await pull();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(writes).not.toContain("/api/vault/settings");
  });

  it("keeps what this browser did choose there, by writing it", async () => {
    store.set(storageKey(VAULT_STAMP), String(Date.now()));
    await pull();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(writes).toContain("/api/vault/settings");
  });
});

/**
 * A first read that fails is said once (#851): the app opens on this browser's copy, as it always did,
 * and `settingsUnread` is what `Shell`'s toast reads. A browser that never said it before a retry
 * answered has nothing to say.
 */
describe("pulling the settings when the saved copy cannot be read", () => {
  const answering = (ok: boolean) =>
    vi.stubGlobal("fetch", async () =>
      ok
        ? new Response(JSON.stringify({ settings: null }), { headers: { "content-type": "application/json" } })
        : new Response(JSON.stringify({ error: "unreadable" }), { status: 500 }),
    );

  it("says so once, and the app still opens on this browser's copy", async () => {
    answering(false);
    let told = 0;
    const off = onSettingsUnread(() => told++);
    await pull();
    expect(settingsUnread()).toBe(true);
    expect(told).toBeGreaterThan(0);
    settingsUnreadSeen();
    expect(settingsUnread()).toBe(false);
    off();
  });

  it("says nothing when the saved copy was read", async () => {
    answering(true);
    await pull();
    expect(settingsUnread()).toBe(false);
  });

  it("is still unread, and does not reload, when Try again is answered by the same failure", async () => {
    answering(false);
    const reload = vi.fn();
    vi.stubGlobal("location", { reload });
    expect(await readSettingsAgain()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("loads the page again with the saved copy once Try again is answered", async () => {
    answering(true);
    const reload = vi.fn();
    vi.stubGlobal("location", { reload });
    expect(await readSettingsAgain()).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });
});
