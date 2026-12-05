import type { SyncLinkRequest, SyncProgress, SyncStatus } from "./types";

/**
 * What a linked vault's state is called, in words. No React and no DOM,
 * so `test/sync-page.test.ts` holds the wording and the recovery code's comparison.
 */

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The short line for the sidebar's foot and the tab's headline. A vault not linked says so. */
export function statusWords(s: SyncStatus | null): string {
  if (!s || !s.linked) return "Not synced";
  if (s.conflicts.length > 0) return plural(s.conflicts.length, "conflict");
  switch (s.state) {
    case "syncing":
      return "Syncing…";
    case "offline":
      return "Offline";
    case "paused":
      return s.reason ? `Paused: ${s.reason}` : "Paused";
    case "error":
      return s.reason ? `Error: ${s.reason}` : "Error";
    case "unlinked":
      return "Not synced";
    case "idle":
      return s.pending > 0 ? `${plural(s.pending, "change")} waiting` : "Synced";
  }
}

/** Which of three looks the sidebar's mark wears. */
export function statusTone(s: SyncStatus | null): "ok" | "busy" | "warn" {
  if (!s || !s.linked) return "ok";
  if (s.state === "syncing") return "busy";
  if (s.state === "idle" && s.conflicts.length === 0 && s.pending === 0) return "ok";
  return "warn";
}

/** The three ways a vault is linked, each of which is long work (#678). */
export type LinkMode = SyncLinkRequest["mode"];

const WORKING: Record<LinkMode, string> = { upload: "Uploading…", download: "Downloading…", merge: "Merging…" };
const NOUN: Record<LinkMode, string> = { upload: "Upload", download: "Download", merge: "Merge" };

/** What a link still running says, in the pane and the sidebar's row: the count, once there is one. */
export function workingWords(mode: LinkMode, progress?: SyncProgress | null): string {
  return progress ? `${WORKING[mode]} ${progress.done} of ${progress.total}` : WORKING[mode];
}

/** What the sidebar's sync row draws. */
export interface RowLine {
  words: string;
  state: SyncStatus["state"];
  tone: "ok" | "busy" | "warn";
  mark: "busy" | "cloud" | "alert";
  /** The link in flight, or the recovery code still owed. */
  work?: LinkMode | "code";
}

/**
 * The sidebar's sync row, or `null` for none: a vault that is linked, and from its first moment a
 * link on its way, linked or not, or a recovery code still owed (#678) — the row is how they are
 * found once Settings is closed.
 */
export function rowLine(
  status: SyncStatus | null,
  work: { mode: LinkMode; phase: string; recovery: string | null } | null,
): RowLine | null {
  if (work?.phase === "running")
    return {
      words: workingWords(work.mode, status?.progress),
      state: "syncing",
      tone: "busy",
      mark: "busy",
      work: work.mode,
    };
  if (work && work.recovery !== null)
    return { words: "Save the recovery code", state: status?.state ?? "idle", tone: "warn", mark: "alert", work: "code" };
  if (!status?.linked) return null;
  const quiet = status.state === "idle" && status.conflicts.length === 0;
  const mark = status.state === "syncing" ? "busy" : quiet ? "cloud" : "alert";
  return { words: statusWords(status), state: status.state, tone: statusTone(status), mark };
}

/**
 * Whether a link's first run is over, read off the vault's status: `null` while it runs or has not
 * begun, else how it ended. A run that stopped short is not the end of the link — the loop tries
 * again — but it is the end of what the person was waiting for.
 */
export function firstRun(s: SyncStatus): { why: string | null } | null {
  switch (s.state) {
    case "unlinked":
    case "syncing":
      return null;
    case "idle":
      return s.last === null ? null : { why: null };
    case "offline":
      return { why: "server unreachable." };
    case "paused":
    case "error":
      return { why: s.reason ?? "it stopped." };
  }
}

/** How a link ended, as far as the notice needs to say it. */
export interface Ended {
  mode: LinkMode;
  /** The link was made: its files may still be on their way. */
  linked: boolean;
  /** Why it failed, or stopped short; `null` when it finished. */
  problem: string | null;
  /** An upload's recovery code is still to be saved. */
  owesCode: boolean;
  /** Conflict copies a merge or a download left. */
  conflicts: number;
}

/** The one line the toast says. A failure leads with what did not happen (decision 5.0). */
export function endedWords(e: Ended): string {
  const noun = NOUN[e.mode];
  const code = e.owesCode ? " Save the recovery code." : "";
  /* A toast is one line, so a failure is its own words alone: a code still owed is what its button says. */
  if (e.problem !== null) return `${noun} ${e.linked ? "not finished" : "failed"}: ${sentence(e.problem)}`;
  if (e.conflicts > 0) return `${noun} finished, with ${plural(e.conflicts, "conflict copy", "conflict copies")}.${code}`;
  return `${noun} finished.${code}`;
}

/** What a page says that was reloaded while an upload ran: the code was in that page's memory alone. */
export const CODE_LOST = "Recovery code not shown: the page reloaded. The passphrase still works.";

function sentence(text: string): string {
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}

/** A recovery code as it is compared: upper case, no spaces, no dashes. */
export function normaliseRecovery(code: string): string {
  return code.replace(/[\s-]+/g, "").toUpperCase();
}

export function sameRecovery(a: string, b: string): boolean {
  const x = normaliseRecovery(a);
  return x.length > 0 && x === normaliseRecovery(b);
}

const MIN_PASSPHRASE = 8;

/** The sentence refusing a passphrase pair, or `null` when it will do. */
export function passphraseProblem(a: string, b: string): string | null {
  if (a.length < MIN_PASSPHRASE) return `Use at least ${MIN_PASSPHRASE} characters.`;
  if (a !== b) return "The two passphrases differ.";
  return null;
}

/** The address that opens a vault-relative path, by what its name says it is. */
export function hrefForPath(rel: string): string {
  const q = (k: string, v: string) => `?${k}=${encodeURIComponent(v)}`;
  const strip = (suffix: string) => rel.slice(0, -suffix.length);
  if (rel.endsWith(".board.md")) return q("board", strip(".board.md"));
  if (rel.endsWith(".quiz.md")) return q("quiz", strip(".quiz.md"));
  if (rel.endsWith(".table.md")) return q("table", strip(".table.md"));
  if (rel.endsWith(".note.md")) return q("note", strip(".note.md"));
  if (rel.endsWith(".md")) return q("note", strip(".md"));
  return q("file", rel);
}
