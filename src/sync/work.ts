import { useEffect, useSyncExternalStore } from "react";

import { loadVaults } from "@/vault/api";
import { currentVault, switchVault } from "@/vault/current";

import { SyncError, syncLink } from "./api";
import { firstRun, type LinkMode } from "./status";
import type { SyncLinked, SyncLinkRequest, SyncStatus } from "./types";
import { adoptSyncStatus } from "./useSyncStatus";

/**
 * **A link is long work, and it lives here rather than in Settings** (#678, decision 5.0): an upload,
 * a download or a merge starts from the Sync pane and belongs to the page, so closing Settings does
 * not stop it. The pane draws it while it is open, the sidebar's sync row shows it, and
 * `WorkNotice.tsx` says how it ended when nobody was looking. A moment of work — pairing, *Sync now*,
 * revoking a device, saving a key — stays in the component that asked.
 *
 * Three things are load-bearing:
 *
 * - **The secrets stay in the request.** A passphrase or a recovery code typed to link goes into
 *   `syncLink` and nowhere else, and the recovery code an upload answers is held in memory alone
 *   until it has been typed back.
 * - **A download and a merge take the page with them.** They give the vault the remote's id, so the
 *   server closes the vault this tab is in while the files are still on their way
 *   ({@link leaveGoneVault}). What the next page needs to go on watching — which kind of link, and
 *   onto which vault — is written in `sessionStorage`; the end is then read off the vault's status.
 * - **One link at a time**, and none while a recovery code is still owed.
 */

export interface SyncWork {
  mode: LinkMode;
  /** `lost`: the page was reloaded during an upload, and its recovery code with it. */
  phase: "running" | "done" | "failed" | "lost";
  /** What the person gave to open the key. */
  key: "Passphrase" | "Recovery code";
  /** The remote a download or a merge named. */
  remote: string | null;
  /** The link was made: a failure is then a first run that stopped short. */
  linked: boolean;
  problem: string | null;
  recovery: string | null;
  conflicts: number;
  /** It ended and nobody has seen how: the toast says it. */
  unsaid: boolean;
  /** Carried over a page load: its end is read off the vault's status. */
  watching: boolean;
}

/** What survives the page: never a secret. `vault` is the one the link ends in. */
interface Kept {
  mode: LinkMode;
  vault: string;
}

/** Where a link is written down for the next page load: this tab's alone, never a preference. */
export const SYNC_WORK = "dag:sync-work";
/** How long the server is given to open the vault under its new id before the page goes home. */
const REOPEN_TRIES = 40;
const REOPEN_MS = 250;
/** How long after an unanswered request it is called a failure: a page being left answers nothing. */
const UNANSWERED_MS = 1500;

let current: SyncWork | null = null;
let panes = 0;
let leaving = false;
const subscribers = new Set<() => void>();

function set(next: SyncWork | null): void {
  current = next;
  for (const s of [...subscribers]) s();
}

export const workNow = (): SyncWork | null => current;

export function subscribeWork(listen: () => void): () => void {
  subscribers.add(listen);
  return () => void subscribers.delete(listen);
}

export function useSyncWork(): SyncWork | null {
  return useSyncExternalStore(subscribeWork, workNow, () => null);
}

function read(): Kept | null {
  try {
    const got = JSON.parse(sessionStorage.getItem(SYNC_WORK) ?? "null") as Kept | null;
    return got && typeof got.mode === "string" && typeof got.vault === "string" ? got : null;
  } catch {
    return null;
  }
}

function keep(kept: Kept | null): void {
  try {
    if (kept) sessionStorage.setItem(SYNC_WORK, JSON.stringify(kept));
    else sessionStorage.removeItem(SYNC_WORK);
  } catch {
    /* Site data blocked: the link runs all the same; a page load only forgets to report it. */
  }
}

const fresh = (mode: LinkMode): SyncWork => ({
  mode,
  phase: "running",
  key: "Passphrase",
  remote: null,
  linked: false,
  problem: null,
  recovery: null,
  conflicts: 0,
  unsaid: false,
  watching: false,
});

/** Whether another link may start. */
const free = (): boolean => current === null || (current.phase !== "running" && current.recovery === null);

/** Start linking. Nothing happens while one is running or a recovery code is still owed. */
export function startLink(request: SyncLinkRequest): void {
  if (!free()) return;
  const join = request.mode === "upload" ? null : request;
  keep({ mode: request.mode, vault: join ? join.remote : currentVault() });
  set({
    ...fresh(request.mode),
    key: join?.recovery !== undefined ? "Recovery code" : "Passphrase",
    remote: join?.remote ?? null,
  });
  syncLink(request).then(answered, refused);
}

function answered(got: SyncLinked): void {
  if (leaving || current?.phase !== "running") return;
  /* A download or a merge onto another id whose `vault-gone` this page never heard: go there now,
     and let that page read the end. */
  if (current.mode !== "upload" && got.vault !== currentVault()) {
    leaving = true;
    switchVault(got.vault);
    return;
  }
  adoptSyncStatus(got.status);
  finish({
    linked: true,
    problem: firstRun(got.status)?.why ?? null,
    recovery: got.recovery ?? null,
    conflicts: got.status.conflicts.length,
  });
}

function refused(e: unknown): void {
  if (leaving || current?.phase !== "running") return;
  const fail = () => {
    if (leaving || current?.phase !== "running") return;
    finish({ linked: false, problem: e instanceof SyncError ? e.message : "It could not be done. Try again." });
  };
  /* No answer at all is also what a page being left gets: wait, so a reload keeps what it kept. */
  if (e instanceof SyncError && e.status === 0) setTimeout(fail, UNANSWERED_MS);
  else fail();
}

function finish(end: { linked: boolean; problem: string | null; recovery?: string | null; conflicts?: number }): void {
  if (!current) return;
  const recovery = end.recovery ?? null;
  /* While a code is owed the record stays, so a reload can say it was lost. */
  if (recovery === null) keep(null);
  set({
    ...current,
    phase: end.problem === null ? "done" : "failed",
    linked: end.linked,
    problem: end.problem,
    recovery,
    conflicts: end.conflicts ?? 0,
    unsaid: panes === 0,
    watching: false,
  });
}

/** For a link carried over a page load: the end, once the status says there is one. */
export function watched(status: SyncStatus): void {
  if (!current?.watching) return;
  const end = firstRun(status);
  if (end) finish({ linked: true, problem: end.why, conflicts: status.conflicts.length });
}

/** The watched link never began: the vault is still not linked. */
export function neverBegan(): void {
  if (current?.watching) finish({ linked: false, problem: "it did not start." });
}

/**
 * What a page load finds of a link the last page left: a download or a merge onto this vault is
 * watched to its end; an upload's recovery code went with the page, and that is said once.
 */
export function restoreWork(): void {
  const kept = read();
  if (current || !kept) return;
  if (kept.mode === "upload") {
    keep(null);
    set({ ...fresh("upload"), phase: "lost", unsaid: true });
    return;
  }
  if (kept.vault !== currentVault()) return;
  set({ ...fresh(kept.mode), remote: kept.vault, linked: true, watching: true });
}

/**
 * The vault this tab is in is gone. When it is a download or a merge that took its id, the page goes
 * to the vault under its new one, once the server serves it; otherwise home, as before.
 */
export async function leaveGoneVault(): Promise<void> {
  if (leaving) return;
  const kept = read();
  if (!kept || kept.mode === "upload" || kept.vault === currentVault()) {
    switchVault("");
    return;
  }
  leaving = true;
  for (let i = 0; i < REOPEN_TRIES; i++) {
    const vaults = await loadVaults();
    if (vaults?.some((v) => v.id === kept.vault && v.open)) {
      switchVault(kept.vault);
      return;
    }
    await new Promise((r) => setTimeout(r, REOPEN_MS));
  }
  keep(null);
  switchVault("");
}

/** The end has been seen: the toast goes. What is still owed — a recovery code — stays. */
export function seenWork(): void {
  if (current && current.phase !== "running" && current.unsaid) {
    set(current.phase === "lost" ? null : { ...current, unsaid: false });
  }
}

/** The recovery code has been typed back: it is forgotten, here too. */
export function recoverySaved(): void {
  keep(null);
  set(null);
}

/**
 * Held by the Sync pane while it is drawn: a link that ends in front of somebody needs no toast, and
 * opening the pane is seeing how one ended.
 */
export function useWatchingWork(): void {
  const work = useSyncWork();
  useEffect(() => {
    panes += 1;
    return () => {
      panes -= 1;
    };
  }, []);
  useEffect(() => {
    if (work?.unsaid) seenWork();
  }, [work]);
}

/** For the tests: the module as a page load finds it. */
export function forgetWork(): void {
  leaving = false;
  panes = 0;
  set(null);
}
