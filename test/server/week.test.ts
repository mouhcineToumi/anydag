/**
 * A task's week and day over the routes (#720): `POST /__board/task/plan` sets and clears them under
 * the rule that keeps a day inside its week, and `GET /__board/week` lists a week with what is
 * carried into it — worked out, never written. Today is the vault's zone's; weeks start on the
 * person's *Weeks start on*.
 */
import "./sqlite-shim";
import fs from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { writePrefs } from "../../server/routes/prefs";
import { logOf } from "../../src/note/log";
import { todayIn } from "../../src/note/plan";
import { isoMonday, plusDays, plusWeeks, weekHolding } from "../../src/note/week";
import { makeEnv, readText, sweepTemps, write, type Env } from "./helpers";

let env: Env;
let session: Session;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  env = makeEnv();
  session = new Session(env.home, env.vault, "test");
  app = createApp({ session, token: "t", page: null });
  /* Today in UTC, so the test and the server agree on it. */
  writePrefs(session, "app", { "dag:time-zone": "UTC" });
});
afterEach(async () => {
  vi.useRealTimers();
  await env.cleanup();
  sweepTemps();
});

const headers = { "content-type": "application/json", "x-anydag-token": "t", host: "127.0.0.1" };
const url = (at: string) => `http://127.0.0.1${at}${at.includes("?") ? "&" : "?"}vault=${env.vault.id}`;
const get = (at: string) => app.request(url(at), { headers });
const post = (at: string, body: unknown) => app.request(url(at), { method: "POST", headers, body: JSON.stringify(body) });
const ok = async (res: Response | Promise<Response>) => {
  const r = await res;
  expect(r.status, await r.clone().text()).toBe(200);
  return r.json() as Promise<any>;
};

const today = () => todayIn("UTC");
const thisWeek = (start = 1) => weekHolding(today(), start);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** `2026-W49` as the log says it: `the week of 30 Nov 2026`, by its ISO Monday. */
const weekSaid = (week: string) => {
  const [y, m, d] = isoMonday(week).split("-").map(Number) as [number, number, number];
  return `the week of ${d} ${MONTHS[m - 1]} ${y}`;
};
/** What the task's log says, its words only: the stamps are the clock's. */
const logged = (name: string) => (logOf(readText(env.root, name)) ?? []).map((e) => e.text);
const front = (text: string) => text.slice(0, text.indexOf("\n## Log"));

/** Every file under the vault, with its bytes: what "writes nothing" is held to. */
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const at = path.join(dir, e.name);
      if (e.isDirectory()) walk(at);
      else out[path.relative(root, at)] = fs.readFileSync(at, "base64");
    }
  };
  walk(root);
  return out;
}

describe("POST /__board/task/plan", () => {
  it("sets a week, picks a day inside it, and takes both off", async () => {
    write(env.root, "t.md", "---\nkind: task\nnumber: 1\nstate: todo\n---\nbody\n");
    const week = thisWeek();
    expect((await ok(post("/__board/task/plan", { name: "t", week }))).task).toMatchObject({ week });
    expect(front(readText(env.root, "t.md"))).toBe(`---\nkind: task\nnumber: 1\nstate: todo\nweek: ${week}\n---\nbody\n`);
    expect(readText(env.root, "t.md")).toMatch(/\n## Log\n- \d{4}-\d\d-\d\d \d\d:\d\d {2}Planned for the week of .+\n$/);
    const picked = (await ok(post("/__board/task/plan", { name: "t", day: today() }))).task;
    expect(picked).toMatchObject({ week, day: today() });
    expect(((await ok(get("/__board/list"))) as any).tasks.t).toMatchObject({ week, day: today() });
    /* No week, no day. */
    const off = (await ok(post("/__board/task/plan", { name: "t", week: null }))).task;
    expect(off.week).toBeUndefined();
    expect(off.day).toBeUndefined();
    expect(front(readText(env.root, "t.md"))).toBe("---\nkind: task\nnumber: 1\nstate: todo\n---\nbody\n");
    /* The log says the week came and went, and nothing for the pick inside it (#717). */
    expect(logged("t.md")).toEqual([`Planned for ${weekSaid(week)}`, `Taken out of ${weekSaid(week)}`]);
  });

  it("writes a state with the week in one write and one log line (#725)", async () => {
    write(env.root, "t.md", "---\nkind: task\nnumber: 1\nstate: inbox\n---\n");
    const week = thisWeek();
    const got = (await ok(post("/__board/task/plan", { name: "t", state: "todo", week }))).task;
    expect(got).toMatchObject({ state: "todo", week });
    expect(readText(env.root, "t.md")).toContain(`state: todo\nweek: ${week}\n`);
    /* The answer is one line: the state's, not a second *Planned for* for the same click. */
    expect(logged("t.md")).toEqual(["Inbox to Todo"]);
    /* The way back is one line too. */
    const back = (await ok(post("/__board/task/plan", { name: "t", state: "inbox", week: null }))).task;
    expect(back).toMatchObject({ state: "inbox" });
    expect(back.week).toBeUndefined();
    expect(logged("t.md")).toEqual(["Inbox to Todo", "Todo to Inbox"]);
  });

  it("a day sets the week that holds it, by the person's week start; moving the week takes the day off", async () => {
    writePrefs(session, "app", { "dag:time-zone": "UTC", "dag:week-start": "0" });
    write(env.root, "t.md", "---\nkind: task\nstate: todo\n---\n");
    /* Sunday 6 December 2026 opens ISO week 50's Sunday-week. */
    expect((await ok(post("/__board/task/plan", { name: "t", day: "2026-12-06" }))).task).toMatchObject({
      week: "2026-W50",
      day: "2026-12-06",
    });
    const moved = (await ok(post("/__board/task/plan", { name: "t", week: "2026-W51" }))).task;
    expect(moved).toMatchObject({ week: "2026-W51" });
    expect(moved.day).toBeUndefined();
    expect(logged("t.md")).toEqual(["Planned for the week of 7 Dec 2026", "Moved to the week of 14 Dec 2026"]);
  });

  it("reads a CRLF file with a byte-order mark, and the store writes it as every write is written (#649)", async () => {
    write(env.root, "t.md", "\uFEFF---\r\nkind: task\r\nstate: todo\r\n---\r\nbody\r\n");
    await ok(post("/__board/task/plan", { name: "t", week: "2026-W49" }));
    /* `withTask` keeps the CRLF and the mark (test/plan.test.ts); the store's write is LF with none. */
    expect(front(readText(env.root, "t.md"))).toBe("---\nkind: task\nstate: todo\nweek: 2026-W49\n---\nbody\n");
  });

  it("refuses what does not read, a plain note, and nothing to do — and writes nothing", async () => {
    write(env.root, "t.md", "---\nkind: task\nstate: todo\n---\n");
    write(env.root, "n.md", "# N\n");
    const before = snapshot(env.root);
    expect((await post("/__board/task/plan", { name: "t", week: "next" })).status).toBe(400);
    expect((await post("/__board/task/plan", { name: "t", day: "2026-02-30" })).status).toBe(400);
    expect((await post("/__board/task/plan", { name: "t", week: "2026-W50", day: "2026-12-04" })).status).toBe(400);
    expect((await post("/__board/task/plan", { name: "t" })).status).toBe(400);
    expect((await post("/__board/task/plan", { name: "n", week: "2026-W49" })).status).toBe(400);
    expect((await post("/__board/task/plan", { name: "gone", week: "2026-W49" })).status).toBe(404);
    expect(snapshot(env.root)).toEqual(before);
  });
});

describe("GET /__board/week", () => {
  it("lists this week with what is carried into it, worked out and never written", async () => {
    const week = thisWeek();
    const yesterday = plusDays(today(), -1);
    write(env.root, "carried.md", `---\nkind: task\nstate: todo\nweek: ${plusWeeks(week, -2)}\n---\n`);
    write(env.root, "now.md", `---\nkind: task\nstate: todo\nweek: ${week}\n---\n`);
    write(env.root, "next.md", `---\nkind: task\nstate: todo\nweek: ${plusWeeks(week, 1)}\n---\n`);
    write(env.root, "done.md", `---\nkind: task\nstate: done\nweek: ${plusWeeks(week, -1)}\n---\n`);
    /* A pick from yesterday — when yesterday is in this week — reads as left this week. */
    const leftDay = weekHolding(yesterday, 1) === week ? yesterday : null;
    if (leftDay) write(env.root, "left.md", `---\nkind: task\nstate: todo\nweek: ${week}\nday: ${leftDay}\n---\n`);
    const before = snapshot(env.root);
    const got = await ok(get("/__board/week"));
    expect(got).toMatchObject({ week, thisWeek: week, today: today(), weekStart: 1 });
    const names = got.tasks.map((x: any) => x.name);
    expect(names[0]).toBe("carried");
    expect(names).toContain("now");
    expect(names).not.toContain("next");
    expect(names).not.toContain("done");
    expect(got.tasks[0].plan).toEqual({ carried: 2 });
    if (leftDay) expect(got.tasks.find((x: any) => x.name === "left").plan).toEqual({ left: true });
    expect(snapshot(env.root)).toEqual(before);
    expect((await ok(get(`/__board/week?week=${plusWeeks(week, 1)}`))).tasks.map((x: any) => x.name)).toEqual(["next"]);
    expect((await get("/__board/week?week=soon")).status).toBe(400);
  });

  it("keeps a carried task finished this week in it, with the day its log says (#726)", async () => {
    /* A Wednesday noon, held: the day written to the log and the day asked about are one. */
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    const week = thisWeek();
    write(env.root, "t.md", `---\nkind: task\nstate: todo\nweek: ${plusWeeks(week, -1)}\n---\n`);
    await ok(post("/__board/task", { name: "t", state: "done" }));
    const got = await ok(get("/__board/week"));
    expect(got.tasks.map((x: any) => x.name)).toEqual(["t"]);
    expect(got.tasks[0].task).toMatchObject({ state: "done", doneOn: today() });
    expect(((await ok(get("/__board/list"))) as any).tasks.t.doneOn).toBe(today());
  });

  it("logs a carried task kept in this week as moved to it (#726)", async () => {
    const week = thisWeek();
    write(env.root, "t.md", `---\nkind: task\nstate: todo\nweek: ${plusWeeks(week, -1)}\n---\n`);
    await ok(post("/__board/task/plan", { name: "t", week }));
    expect(logged("t.md")).toEqual([`Moved to ${weekSaid(week)}`]);
  });

  it("sends a carried task to Backlog and brings it back, each one write and one line (#726)", async () => {
    const week = thisWeek();
    const last = plusWeeks(week, -1);
    write(env.root, "t.md", `---\nkind: task\nstate: todo\nweek: ${last}\n---\n`);
    const sent = await ok(post("/__board/task/plan", { name: "t", state: "backlog", week: null }));
    expect(sent.task).toMatchObject({ state: "backlog" });
    expect(sent.task.week).toBeUndefined();
    expect(logged("t.md")).toEqual(["Todo to Backlog"]);
    const back = await ok(post("/__board/task/plan", { name: "t", state: "todo", week: last }));
    expect(back.task).toMatchObject({ state: "todo", week: last });
    expect(logged("t.md")).toEqual(["Todo to Backlog", "Backlog to Todo"]);
  });

  it("writes nothing for a state that does not read, or one sent with no week and no day", async () => {
    write(env.root, "t.md", "---\nkind: task\nstate: todo\nweek: 2026-W49\n---\n");
    const before = snapshot(env.root);
    for (const body of [{ week: null, state: "later" }, { week: null, state: null }, { state: "backlog" }])
      expect((await post("/__board/task/plan", { name: "t", ...body })).status, JSON.stringify(body)).toBe(400);
    expect(snapshot(env.root)).toEqual(before);
  });

  it("carries no task in Backlog, whoever put it there (#726)", async () => {
    const week = thisWeek();
    write(env.root, "t.md", `---\nkind: task\nstate: todo\nweek: ${plusWeeks(week, -1)}\n---\n`);
    await ok(post("/__board/task", { name: "t", state: "backlog" }));
    expect((await ok(get("/__board/week"))).tasks).toEqual([]);
    expect(readText(env.root, "t.md")).toContain(`\nweek: ${plusWeeks(week, -1)}\n`);
  });

  it("says the days a week holds by the person's week start, and loses no week when it changes", async () => {
    write(env.root, "t.md", "---\nkind: task\nstate: todo\nweek: 2026-W49\n---\n");
    for (const [start, first] of [
      ["1", "2026-11-30"],
      ["0", "2026-11-29"],
      ["6", "2026-11-28"],
    ] as const) {
      writePrefs(session, "app", { "dag:time-zone": "UTC", "dag:week-start": start });
      const got = await ok(get("/__board/week?week=2026-W49"));
      expect(got.first).toBe(first);
      expect(got.tasks.map((x: any) => x.name)).toEqual(["t"]);
    }
  });
});
