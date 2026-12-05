import { describe, expect, it } from "vitest";

import {
  endedWords,
  firstRun,
  hrefForPath,
  normaliseRecovery,
  passphraseProblem,
  rowLine,
  sameRecovery,
  statusTone,
  statusWords,
  workingWords,
  type Ended,
} from "@/sync/status";
import type { SyncStatus } from "@/sync/types";

const base: SyncStatus = {
  vault: "v",
  linked: true,
  state: "idle",
  reason: null,
  server: "https://s",
  remote: "r",
  device: "d",
  pending: 0,
  conflicts: [],
  last: null,
};

describe("statusWords", () => {
  it("says what the state is", () => {
    expect(statusWords(null)).toBe("Not synced");
    expect(statusWords({ ...base, linked: false, state: "unlinked" })).toBe("Not synced");
    expect(statusWords(base)).toBe("Synced");
    expect(statusWords({ ...base, state: "syncing" })).toBe("Syncing…");
    expect(statusWords({ ...base, state: "offline" })).toBe("Offline");
    expect(statusWords({ ...base, state: "paused", reason: "out of quota" })).toBe("Paused: out of quota");
    expect(statusWords({ ...base, pending: 1 })).toBe("1 change waiting");
    expect(statusWords({ ...base, pending: 3 })).toBe("3 changes waiting");
  });
  it("puts conflicts first", () => {
    expect(statusWords({ ...base, pending: 2, conflicts: ["a.md"] })).toBe("1 conflict");
    expect(statusWords({ ...base, conflicts: ["a.md", "b.md"] })).toBe("2 conflicts");
  });
  it("tones", () => {
    expect(statusTone(base)).toBe("ok");
    expect(statusTone({ ...base, state: "syncing" })).toBe("busy");
    expect(statusTone({ ...base, conflicts: ["a"] })).toBe("warn");
    expect(statusTone({ ...base, state: "offline" })).toBe("warn");
  });
});

describe("a link on its way", () => {
  it("says which kind, and the count once there is one", () => {
    expect(workingWords("upload")).toBe("Uploading…");
    expect(workingWords("upload", { done: 12, total: 28 })).toBe("Uploading… 12 of 28");
    expect(workingWords("download", null)).toBe("Downloading…");
    expect(workingWords("merge", { done: 0, total: 3 })).toBe("Merging… 0 of 3");
  });

  it("is the sidebar's row from its first moment, and so is a code still owed", () => {
    const unlinked: SyncStatus = { ...base, linked: false, state: "unlinked" };
    const running = { mode: "upload" as const, phase: "running", recovery: null };
    expect(rowLine(unlinked, null)).toBeNull();
    expect(rowLine(null, running)).toMatchObject({ words: "Uploading…", tone: "busy", mark: "busy", work: "upload" });
    expect(rowLine({ ...base, state: "syncing", progress: { done: 1, total: 4 } }, running)?.words).toBe("Uploading… 1 of 4");
    expect(rowLine(base, { ...running, phase: "done", recovery: "AB12" })).toMatchObject({
      words: "Save the recovery code",
      tone: "warn",
      work: "code",
    });
    expect(rowLine(base, { ...running, phase: "done" })).toMatchObject({ words: "Synced", tone: "ok", mark: "cloud" });
    expect(rowLine({ ...base, pending: 2 }, null)).toMatchObject({ tone: "warn", mark: "cloud" });
    expect(rowLine({ ...base, state: "offline" }, null)).toMatchObject({ mark: "alert", state: "offline" });
  });

  it("reads the end of its first run off the status", () => {
    expect(firstRun({ ...base, linked: false, state: "unlinked" })).toBeNull();
    expect(firstRun({ ...base, state: "syncing" })).toBeNull();
    /* Idle before anything ran is not an end. */
    expect(firstRun(base)).toBeNull();
    expect(firstRun({ ...base, last: "2026-01-01T00:00:00Z" })).toEqual({ why: null });
    expect(firstRun({ ...base, state: "offline" })).toEqual({ why: "server unreachable." });
    expect(firstRun({ ...base, state: "paused", reason: "out of quota" })).toEqual({ why: "out of quota" });
    expect(firstRun({ ...base, state: "error", reason: null })).toEqual({ why: "it stopped." });
  });

  it("says how it ended", () => {
    const end: Ended = { mode: "upload", linked: true, problem: null, owesCode: false, conflicts: 0 };
    expect(endedWords(end)).toBe("Upload finished.");
    expect(endedWords({ ...end, owesCode: true })).toBe("Upload finished. Save the recovery code.");
    expect(endedWords({ ...end, mode: "download" })).toBe("Download finished.");
    expect(endedWords({ ...end, mode: "merge", conflicts: 1 })).toBe("Merge finished, with 1 conflict copy.");
    expect(endedWords({ ...end, mode: "merge", conflicts: 2 })).toBe("Merge finished, with 2 conflict copies.");
    /* Refused before the link was made, and linked with a first run that stopped short. */
    expect(endedWords({ ...end, linked: false, problem: "that passphrase does not open it" })).toBe(
      "Upload failed: that passphrase does not open it.",
    );
    expect(endedWords({ ...end, mode: "download", problem: "out of quota." })).toBe("Download not finished: out of quota.");
    /* One line in a toast: the code still owed is the button's to say. */
    expect(endedWords({ ...end, problem: "it stopped.", owesCode: true })).toBe("Upload not finished: it stopped.");
  });
});

describe("the recovery code", () => {
  it("compares upper case without spaces or dashes", () => {
    expect(normaliseRecovery("ab12-cd 34")).toBe("AB12CD34");
    expect(sameRecovery("ab12 cd34", "AB12-CD34")).toBe(true);
    expect(sameRecovery("AB12", "AB13")).toBe(false);
    expect(sameRecovery("", "")).toBe(false);
  });
});

describe("the passphrase", () => {
  it("wants eight and a match", () => {
    expect(passphraseProblem("short", "short")).not.toBeNull();
    expect(passphraseProblem("longenough", "different1")).not.toBeNull();
    expect(passphraseProblem("longenough", "longenough")).toBeNull();
  });
});

describe("hrefForPath", () => {
  it("opens a path as what its name says", () => {
    expect(hrefForPath("a/b.board.md")).toBe("?board=a%2Fb");
    expect(hrefForPath("n.note.md")).toBe("?note=n");
    expect(hrefForPath("plain (conflict).md")).toBe("?note=plain%20(conflict)");
    expect(hrefForPath("q.quiz.md")).toBe("?quiz=q");
    expect(hrefForPath("t.table.md")).toBe("?table=t");
    expect(hrefForPath("attachments/x.pdf")).toBe("?file=attachments%2Fx.pdf");
  });
});
