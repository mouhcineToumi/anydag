/** The MCP server over its in-memory transport, on a real vault: every tool is a route call. */
import "./sqlite-shim";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { inProcess } from "../../server/mcp/backend";
import { buildMcp } from "../../server/mcp/server";
import { TOOLS } from "../../server/mcp/tools";
import { writePrefs } from "../../server/routes/prefs";
import { BOARD, makeEnv, sweepTemps, write, type Env } from "./helpers";

let env: Env;
let session: Session;
let clients: Client[] = [];
const temps: string[] = [];
/** A board with no `title:`, so it is filed under the name asked for (decision 14). */
const PLAIN = "```md {#one}\nhi\n```\n";

async function connect(readOnly = false, fetchImpl?: typeof fetch): Promise<Client> {
  const backend = inProcess(createApp({ session, token: "t", page: null, ...(fetchImpl ? { fetch: fetchImpl } : {}) }), "t");
  const server = await buildMcp(backend, { readOnly });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  clients.push(client);
  return client;
}

/** Call a tool; the data it returned, or the error text if it refused. */
async function call(c: Client, name: string, args: Record<string, unknown> = {}): Promise<{ data?: any; error?: string }> {
  const res: any = await c.callTool({ name, arguments: args });
  const text = res.content[0].text as string;
  if (res.isError) return { error: text };
  return { data: JSON.parse(text) };
}

beforeEach(() => {
  env = makeEnv();
  session = new Session(env.home, env.vault, "test");
});
afterEach(async () => {
  for (const c of clients) await c.close();
  clients = [];
  await env.cleanup();
  for (const t of temps.splice(0)) fs.rmSync(t, { recursive: true, force: true });
  sweepTemps();
});

describe("tools/list", () => {
  it("lists exactly the tool table, and none of the hosted-only ones", async () => {
    const c = await connect();
    const names = (await c.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual(TOOLS.map((t) => t.name).sort());
    expect(names).toEqual(
      expect.arrayContaining([
        "board_read",
        "note_create",
        "vault_list",
        "vault_open",
        "vault_create",
        "vault_close",
        "board_transfer",
        "table_edit",
        "file_upload",
        "feedback",
        "trash_list",
        "trash_restore",
        "trash_delete",
        "trash_empty",
      ]),
    );
    for (const gone of [
      "board_share",
      "board_shares",
      "share_read",
      "share_file",
      "share_image",
      "workspace_list",
      "workspace_create",
      "workspace_rename",
      "workspace_delete",
    ]) {
      expect(names).not.toContain(gone);
    }
    expect(new Set(names).size).toBe(names.length);
  });

  it("marks write tools as not read-only", async () => {
    const c = await connect();
    const tools = (await c.listTools()).tools;
    expect(tools.find((t) => t.name === "board_read")?.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((t) => t.name === "board_write")?.annotations?.readOnlyHint).toBe(false);
  });
});

describe("documents", () => {
  it("makes, reads, writes, renames and deletes a board", async () => {
    const c = await connect();
    const made = (await call(c, "board_create", { name: "plan", text: PLAIN })).data;
    expect(made.name).toBe("plan");
    const read = (await call(c, "board_read", { name: "plan" })).data;
    expect(read.text).toContain("```md");
    expect(read.id).toBe(made.id);

    const wrote = (await call(c, "board_write", { name: "plan", text: read.text + "\nmore\n", base: read.base })).data;
    expect(wrote.base).not.toBe(read.base);
    const stale = await call(c, "board_write", { name: "plan", text: "x", base: read.base });
    expect(stale.error).toMatch(/changed underneath/);
    expect(stale.error).toContain(wrote.base);

    const moved = (await call(c, "board_rename", { name: "plan", to: "work/plan" })).data;
    expect(moved.name).toBe("work/plan");
    expect(moved.id).toBe(made.id);
    expect((await call(c, "board_list")).data.boards).toContain("work/plan");
    await call(c, "board_delete", { name: "work/plan" });
    expect((await call(c, "board_list")).data.boards).toEqual([]);
  });

  it("makes, reads, patches and deletes a note, and links to it by deep link", async () => {
    const c = await connect();
    const vaultId = env.vault.id;
    const made = (await call(c, "note_create", { title: "Meeting notes", text: "# Hi\n" })).data;
    expect(made.url).toBe(`anydag://open?vault=${vaultId}&note=${encodeURIComponent(made.name)}`);
    const read = (await call(c, "note_read", { name: made.name })).data;
    expect(read.text).toContain("# Hi");
    expect(read.url).toBe(made.url);
    await call(c, "note_write", { name: made.name, text: "# Changed\n", base: read.base });
    expect((await call(c, "note_read", { name: made.name })).data.text).toContain("# Changed");
    await call(c, "note_delete", { name: made.name });
    expect((await call(c, "note_list")).data.notes).toEqual([]);
  });

  // #401: a fresh body with no frontmatter, as an agent writes one, keeps the document's id.
  it("a `*_write` of a text with no `id:` keeps the document's id, and answers the base of what landed", async () => {
    const c = await connect();
    const fresh: Record<string, string> = {
      board: '```sketch {#s}\nbox a "A"\n```\n',
      note: "# Fresh\n",
      quiz: "## Three? {#q3}\n- [x] y\n- [ ] n\n",
      table: "## Deals {#deals}\n\n| Name {#name} |\n| --- |\n| Beta {#rbeta} |\n",
    };
    for (const kind of ["board", "note", "quiz", "table"]) {
      const made = (await call(c, `${kind}_create`, { name: `doc-${kind}` })).data;
      expect(made.id).toMatch(/^[0-9a-z]{10}$/);
      const read = (await call(c, `${kind}_read`, { name: made.name })).data;
      const wrote = await call(c, `${kind}_write`, { name: made.name, text: fresh[kind], base: read.base });
      expect(wrote.error).toBeUndefined();
      const after = (await call(c, `${kind}_read`, { name: made.name })).data;
      expect(after.text).toMatch(new RegExp(`^---\\nid: ${made.id}\\n---\\n`));
      expect(after.id).toBe(made.id);
      expect(wrote.data.base).toBe(after.base);
    }
  });

  it("percent-encodes a name with spaces and slashes in its deep link", async () => {
    const c = await connect();
    const made = (await call(c, "note_create", { name: "a folder/with space", text: "x\n" })).data;
    expect(made.url).toContain("note=a%20folder%2Fwith%20space");
  });

  it("turns a route's 404 into a tool error carrying its message", async () => {
    const c = await connect();
    const gone = await call(c, "board_read", { name: "nope" });
    expect(gone.error).toContain("no board `nope`");
  });

  it("task_create makes a task, task_set changes it, task_list finds it", async () => {
    const c = await connect();
    const t = (await call(c, "task_create", { title: "Ship it", due: "2026-12-01" })).data;
    /* In the vault's tasks folder, with the vault's first number; made from anywhere, in Inbox (T4.0). */
    expect(t.name).toBe("Tasks/Ship it");
    expect(t.task).toEqual({ state: "inbox", number: 1, due: "2026-12-01" });
    await call(c, "task_set", { name: t.name, state: "done" });
    const list = (await call(c, "task_list", { state: "done" })).data.tasks;
    expect(list).toEqual([expect.objectContaining({ name: t.name, number: 1, state: "done", due: "2026-12-01" })]);
    expect((await call(c, "task_list", { number: "#1" })).data.tasks.map((x: any) => x.name)).toEqual([t.name]);
    expect((await call(c, "task_list", { number: 2 })).data.tasks).toEqual([]);
    expect((await call(c, "task_list", { number: "one" })).error).toBeDefined();
  });

  it("task_create lands where it was made: Inbox from anywhere, a project's Backlog in it (T4.0)", async () => {
    const c = await connect();
    const project = (await call(c, "project_create", { title: "Launch" })).data;
    expect(project.name).toBe("Tasks/Launch");
    const inProject = (await call(c, "task_create", { title: "Write the copy", project: "Launch" })).data;
    expect(inProject.task).toMatchObject({ state: "backlog" });
    const text = (await call(c, "note_read", { name: inProject.name })).data.text as string;
    expect(text).toContain("project: Launch");
    const anywhere = (await call(c, "task_create", { title: "Call the printer" })).data;
    expect(anywhere.task).toMatchObject({ state: "inbox" });
    /* A state sent is the state written, whatever the place. */
    const asked = (await call(c, "task_create", { title: "Send it", project: "Launch", state: "todo" })).data;
    expect(asked.task).toMatchObject({ state: "todo" });
  });

  it("sets each of the seven states and reads it back, and hands a task to an agent (#716)", async () => {
    const c = await connect();
    const t = (await call(c, "task_create", { title: "Seven", state: "inbox", who: "codex" })).data;
    expect(t.task).toEqual({ state: "inbox", number: 1, who: "codex" });
    for (const state of ["inbox", "backlog", "todo", "in-progress", "in-review", "done", "cancelled"]) {
      await call(c, "task_set", { name: t.name, state });
      const [row] = (await call(c, "task_list")).data.tasks;
      expect(row).toMatchObject({ name: t.name, state, number: 1, who: "codex" });
    }
    await call(c, "task_set", { name: t.name, who: "none" });
    expect((await call(c, "task_list")).data.tasks[0].who).toBeNull();
    /* `task: false` takes the kind line alone out; `task: true` brings the task back as it was. */
    await call(c, "task_set", { name: t.name, task: false });
    const text = (await call(c, "note_read", { name: t.name })).data.text as string;
    expect(text).not.toContain("kind:");
    expect(text).toContain("\nnumber: 1\n");
    expect(text).toContain("\nstate: cancelled\n");
    expect((await call(c, "task_list")).data.tasks).toEqual([]);
    await call(c, "task_set", { name: t.name, task: true });
    expect((await call(c, "task_list")).data.tasks[0]).toMatchObject({ state: "cancelled", number: 1 });
    expect((await call(c, "task_set", { name: t.name, task: false, state: "todo" })).error).toBeDefined();
  });

  it("task_parent and task_blocked_by set and clear the two lines, and task_list works them out (#718)", async () => {
    const c = await connect();
    const parent = (await call(c, "task_create", { title: "Interview customers" })).data;
    const a = (await call(c, "task_create", { title: "Book the calls" })).data;
    const b = (await call(c, "task_create", { title: "Write up what was heard" })).data;
    await call(c, "task_parent", { name: a.name, parent: 1 });
    expect((await call(c, "task_parent", { name: b.name, parent: "#1" })).data.task).toMatchObject({ number: 3, parent: 1 });
    expect((await call(c, "task_blocked_by", { name: b.name, by: 2 })).data.task).toMatchObject({ blockedBy: 2 });
    const row = async (name: string) => (await call(c, "task_list")).data.tasks.find((t: any) => t.name === name);
    expect(await row(parent.name)).toMatchObject({
      parent: null,
      blocked_by: null,
      subtasks: { done: 0, total: 2 },
      blocked: false,
    });
    expect(await row(b.name)).toMatchObject({ parent: 1, blocked_by: 2, blocked: true });
    await call(c, "task_set", { name: a.name, state: "done" });
    expect(await row(parent.name)).toMatchObject({ subtasks: { done: 1, total: 2 } });
    expect(await row(b.name)).toMatchObject({ blocked_by: 2, blocked: false });
    /* A loop is refused in words that name it. */
    expect((await call(c, "task_parent", { name: parent.name, parent: 3 })).error).toContain(
      "#1 cannot be a sub-task of #3: #3 is a sub-task of #1.",
    );
    expect((await call(c, "task_blocked_by", { name: b.name, by: "soon" })).error).toBeDefined();
    await call(c, "task_parent", { name: b.name, parent: "none" });
    await call(c, "task_blocked_by", { name: b.name, by: "none" });
    const text = (await call(c, "note_read", { name: b.name })).data.text as string;
    expect(text).not.toMatch(/parent:|blocked-by:/);
  });

  it("turn_into turns a note, a task, an event and a project into each other, the kind alone (#721)", async () => {
    const c = await connect();
    const t = (await call(c, "task_create", { title: "Interview customers" })).data;
    const sub = (await call(c, "task_create", { title: "Call Ana" })).data;
    await call(c, "task_parent", { name: sub.name, parent: 1 });
    const read = async (name: string) => (await call(c, "note_read", { name })).data.text as string;
    const was = await read(t.name);
    expect((await call(c, "turn_into", { name: t.name, to: "note" })).data).toMatchObject({
      from: "task",
      to: "note",
      number: null,
    });
    expect(await read(t.name)).toBe(was.replace("kind: task\n", ""));
    expect((await call(c, "turn_into", { name: t.name, to: "task" })).data).toMatchObject({ from: "note", number: 1 });
    expect(await read(t.name)).toBe(was);
    /* A task that grew: its sub-task is the project's task now. */
    const grown = (await call(c, "turn_into", { name: t.name, to: "project" })).data;
    expect(grown.files).toEqual([t.name, sub.name]);
    expect((await call(c, "project_read", { project: t.name })).data.tasks).toEqual([
      expect.objectContaining({ name: sub.name }),
    ]);
    expect((await call(c, "turn_into", { name: t.name, to: "chore" })).error).toBeDefined();
  });

  it("makes a plain note a task with the next number, and never gives one twice", async () => {
    const c = await connect();
    await call(c, "task_create", { title: "First" });
    const note = (await call(c, "note_create", { title: "Plain" })).data;
    await call(c, "task_set", { name: note.name, state: "todo" });
    const rows = (await call(c, "task_list")).data.tasks;
    expect(rows.map((r: any) => r.number).sort()).toEqual([1, 2]);
  });

  it("task_plan sets and clears a week and a day, task_week lists the week, task_list says both (#720)", async () => {
    writePrefs(session, "app", { "dag:time-zone": "UTC" });
    const c = await connect();
    const t = (await call(c, "task_create", { title: "Plan it", state: "todo" })).data;
    const now = (await call(c, "task_week")).data;
    expect(now.week).toBe(now.this_week);
    const planned = (await call(c, "task_plan", { name: t.name, day: "today" })).data;
    expect(planned.task).toMatchObject({ week: now.this_week, day: now.today });
    expect((await call(c, "task_week")).data.tasks).toEqual([
      expect.objectContaining({ name: t.name, number: 1, day: now.today, today: true, carried: null }),
    ]);
    expect((await call(c, "task_list")).data.tasks[0]).toMatchObject({ week: now.this_week, day: now.today });
    const next = (await call(c, "task_plan", { name: t.name, week: "next" })).data.task;
    expect(next.day).toBeUndefined();
    expect((await call(c, "task_week", { week: "next" })).data.tasks.map((x: any) => x.name)).toEqual([t.name]);
    const off = (await call(c, "task_plan", { name: t.name, week: "none" })).data.task;
    expect(off.week).toBeUndefined();
    /* A state sent with the week is the same write (#726). */
    await call(c, "task_plan", { name: t.name, week: "this" });
    const parked = (await call(c, "task_plan", { name: t.name, week: "none", state: "backlog" })).data.task;
    expect(parked).toMatchObject({ state: "backlog" });
    expect(parked.week).toBeUndefined();
    expect((await call(c, "note_read", { name: t.name })).data.text).toMatch(
      /Planned for the week of [^\n]+\n- [^\n]+ {2}Todo to Backlog\n$/,
    );
    expect((await call(c, "task_plan", { name: t.name })).error).toBeDefined();
    expect((await call(c, "task_plan", { name: t.name, week: "soon" })).error).toBeDefined();
  });

  it("task_log adds the agent's line as the file's last, exactly as a person's would be (#717)", async () => {
    const c = await connect();
    const t = (await call(c, "task_create", { title: "Interview", state: "todo" })).data;
    const read = async () => (await call(c, "note_read", { name: t.name })).data.text as string;
    await call(c, "task_set", { name: t.name, state: "in-progress" });
    const before = await read();
    const got = (await call(c, "task_log", { name: t.name, text: "Two calls done.\nBoth stopped at the CSV step." })).data;
    expect(got.entry.text).toBe("Two calls done. Both stopped at the CSV step.");
    const after = await read();
    expect(after.startsWith(before)).toBe(true);
    expect(after.slice(before.length)).toBe(`- ${got.entry.at}  Two calls done. Both stopped at the CSV step.\n`);
    expect(after).toMatch(/\n## Log\n- \d{4}-\d{2}-\d{2} \d{2}:\d{2} {2}Todo to In progress\n- /);
    expect((await call(c, "task_log", { name: t.name, text: " \n " })).error).toBeDefined();
    const note = (await call(c, "note_create", { title: "Plain" })).data;
    expect((await call(c, "task_log", { name: note.name, text: "x" })).error).toMatch(/not a task/);
    /* Read only, it refuses as every writing tool does. */
    const ro = await connect(true);
    expect((await call(ro, "task_log", { name: t.name, text: "x" })).error).toBeDefined();
  });

  it("task_create and task_set take a priority, task_list says it, and none takes the line out", async () => {
    const c = await connect();
    const t = (await call(c, "task_create", { title: "Fix the leak", priority: "urgent" })).data;
    expect(t.task).toEqual({ state: "inbox", number: 1, priority: "urgent" });
    const text = async () => (await call(c, "note_read", { name: t.name })).data.text as string;
    expect(await text()).toContain("\npriority: urgent\n");
    let list = (await call(c, "task_list")).data.tasks;
    expect(list).toEqual([expect.objectContaining({ name: t.name, priority: "urgent" })]);

    await call(c, "task_set", { name: t.name, priority: "low" });
    expect(await text()).toContain("\npriority: low\n");
    await call(c, "task_set", { name: t.name, priority: "none" });
    expect(await text()).not.toContain("priority:");
    list = (await call(c, "task_list")).data.tasks;
    expect(list[0].priority).toBeNull();

    expect((await call(c, "task_set", { name: t.name, priority: "p1" })).error).toBeDefined();
    await call(c, "task_set", { name: t.name, priority: "high" });
    await call(c, "task_set", { name: t.name, task: false });
    expect(await text()).not.toMatch(/kind:/);
    expect(await text()).toContain("\npriority: high\n");
  });
});

describe("projects (#719)", () => {
  it("project_create, project_set, project_list and project_read: a kind with a state, a target and milestones", async () => {
    const c = await connect();
    const made = (await call(c, "project_create", { title: "Launch", target: "2026-12-01", goal: "Ship it." })).data;
    expect(made.name).toBe("Tasks/Launch");
    expect(made.project).toEqual({ state: "planned", target: "2026-12-01" });
    expect((await call(c, "project_create", { title: "launch" })).error).toContain("A project is called launch already");
    await call(c, "project_set", { project: "launch", state: "active", milestones: ["Beta, 2026-10-01"] });
    const listed = (await call(c, "project_list")).data.projects;
    expect(listed).toEqual([
      expect.objectContaining({
        name: "Tasks/Launch",
        title: "Launch",
        state: "active",
        target: "2026-12-01",
        milestones: [{ name: "Beta", date: "2026-10-01" }],
        progress: { done: 0, total: 0 },
        problems: [],
      }),
    ]);
    expect((await call(c, "project_set", { project: "Launch" })).error).toBeDefined();
  });

  it("a task joins by its line, wherever it is, and the progress counts no cancelled task", async () => {
    const c = await connect();
    await call(c, "project_create", { title: "Launch", milestones: ["Beta"] });
    const a = (await call(c, "task_create", { title: "One", project: "launch", milestone: "Beta" })).data;
    expect(a.problem).toBeNull();
    const b = (await call(c, "task_create", { title: "Two", folder: "far/away", project: "Launch", milestone: "Gamma" })).data;
    expect(b.problem).toBe("Launch has no milestone called Gamma.");
    const d = (await call(c, "task_create", { title: "Three", state: "done" })).data;
    await call(c, "task_set", { name: d.name, project: "Launch" });
    const e = (await call(c, "task_create", { title: "Four", state: "cancelled", project: "Launch" })).data;
    expect((await call(c, "task_create", { title: "Five", project: "Nothing" })).error).toContain("no project `Nothing`");

    const read = (await call(c, "project_read", { project: "Launch" })).data;
    expect(read.tasks.map((t: any) => t.name).sort()).toEqual([a.name, b.name, d.name, e.name].sort());
    expect(read.progress).toMatchObject({ total: 3, done: 1 });
    expect(read.problems).toEqual(["A task names the milestone Gamma, which Launch does not have."]);
    expect((await call(c, "project_list")).data.projects[0].progress).toEqual({ done: 1, total: 3 });
    expect((await call(c, "task_list", { project: "launch" })).data.tasks.map((t: any) => t.name).sort()).toEqual(
      [a.name, b.name, d.name, e.name].sort(),
    );
    await call(c, "task_set", { name: d.name, project: "none" });
    expect((await call(c, "project_read", { project: "Launch" })).data.progress).toMatchObject({ total: 2, done: 0 });
  });

  it("project_rename rewrites the line in each task, and refuses a name another has", async () => {
    const c = await connect();
    await call(c, "project_create", { title: "Launch" });
    await call(c, "project_create", { title: "Other" });
    const a = (await call(c, "task_create", { title: "One", folder: "x/y", project: "Launch" })).data;
    expect((await call(c, "project_rename", { project: "Launch", to: "other" })).error).toContain(
      "A project is called other already",
    );
    const renamed = (await call(c, "project_rename", { project: "Launch", to: "Liftoff" })).data;
    expect(renamed.rejoined).toMatchObject({ from: "Launch", to: "Liftoff", missed: [] });
    expect(renamed.rejoined.files).toEqual([{ name: a.name, kind: "note" }]);
    const note = (await call(c, "note_read", { name: a.name })).data;
    expect(note.text).toContain("project: Liftoff\n");
    expect((await call(c, "project_read", { project: "Liftoff" })).data.tasks.map((t: any) => t.name)).toEqual([a.name]);
  });
});

describe("templates", () => {
  it("template_list, template_starters and note_from_template go through the routes", async () => {
    const c = await connect();
    expect((await call(c, "template_list")).data).toEqual({ folder: null, configured: false, templates: [] });
    expect(fs.existsSync(path.join(env.root, "Templates"))).toBe(false);

    const starters = (await call(c, "template_starters")).data;
    expect(starters.created).toHaveLength(3);
    const list = (await call(c, "template_list")).data;
    expect(list.templates.map((t: any) => t.name)).toEqual(["Templates/ADR", "Templates/Daily", "Templates/Meeting"]);

    const made = (await call(c, "note_from_template", { template: "Templates/ADR", title: "Use SQLite" })).data;
    expect(made.name).toBe("Use SQLite");
    const text = (await call(c, "note_read", { name: made.name })).data.text as string;
    expect(text).toContain("# Use SQLite");
    expect(text).not.toContain("{{");

    expect((await call(c, "note_from_template", { template: "Notes/none" })).error).toContain("no template");
  });

  it("makes nothing when the server is read only", async () => {
    const c = await connect(true);
    expect((await call(c, "template_starters")).error).toBeDefined();
    expect((await call(c, "note_from_template", { template: "Templates/ADR" })).error).toBeDefined();
    expect(fs.existsSync(path.join(env.root, "Templates"))).toBe(false);
  });
});

describe("feedback", () => {
  it("says so when this app has nowhere to send it", async () => {
    session = new Session(env.home, env.vault, "test", {});
    const c = await connect();
    expect((await call(c, "feedback", { kind: "bug", text: "x" })).error).toContain("feedback not available");
  });

  it("sends through the route: the text, the boards named, a file, and answers the issue", async () => {
    const recorded = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "fixtures", "feedback.json"), "utf8"));
    fs.writeFileSync(path.join(env.root, "plan.board.md"), PLAIN);
    session = new Session(env.home, env.vault, "test", { ANYDAG_FEEDBACK_URL: "https://relay.test" });
    let form: FormData | null = null;
    const relay = (async (_: RequestInfo | URL, init?: RequestInit) => {
      form = init?.body as FormData;
      return Response.json(recorded.post, { status: 201 });
    }) as typeof fetch;
    const c = await connect(false, relay);
    const got = await call(c, "feedback", {
      kind: "idea",
      text: "Let me pin a board",
      boards: ["plan"],
      files: [{ filename: "notes.txt", data: Buffer.from("hello").toString("base64") }],
    });
    expect(got.data).toEqual(recorded.post);
    const sent = form as unknown as FormData;
    expect(sent.get("kind")).toBe("idea");
    expect(JSON.parse(String(sent.get("boards")))).toEqual([{ name: "plan.board.md", text: PLAIN }]);
    const file = sent.get("files") as File;
    expect([file.name, file.type, await file.text()]).toEqual(["notes.txt", "text/plain", "hello"]);
    expect((await call(await connect(true, relay), "feedback", { kind: "bug", text: "x" })).error).toContain("--read-only");
  });
});

describe("--read-only", () => {
  it("allows a read and refuses a write, naming the flag", async () => {
    await env.vault.create("plan", "board", BOARD);
    const c = await connect(true);
    expect((await call(c, "board_read", { name: "plan" })).data.name).toBe("plan");
    const refused = await call(c, "board_create", { name: "x", text: BOARD });
    expect(refused.error).toContain("--read-only");
    expect(await env.vault.read("x", "board")).toBeNull();
  });

  it("every tool marked write is refused", async () => {
    const c = await connect(true);
    for (const t of TOOLS.filter((t) => t.write)) {
      const res: any = await c.callTool({ name: t.name, arguments: {} });
      // Either the flag, or (for an empty argument list) the schema, speaks first — never a write.
      expect(res.isError, t.name).toBe(true);
    }
    const res: any = await c.callTool({ name: "board_mkdir", arguments: { name: "nope" } });
    expect(res.content[0].text).toContain("--read-only");
    expect((await env.vault.tree()).folders).toEqual([]);
  });
});

describe("vaults", () => {
  it("lists, creates, opens and closes vaults without ever deleting a folder", async () => {
    const c = await connect();
    const listed = (await call(c, "vault_list")).data;
    expect(listed.vaults.map((v: any) => v.id)).toContain(env.vault.id);

    const parent = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-mcp-"));
    temps.push(parent);
    const made = (await call(c, "vault_create", { parent, name: "second" })).data.vault;
    expect(fs.existsSync(path.join(parent, "second", ".anydag", "vault.json"))).toBe(true);
    expect((await call(c, "vault_list")).data.vaults.filter((v: any) => v.open)).toHaveLength(2);

    await call(c, "vault_close", { id: made.id });
    expect(fs.existsSync(path.join(parent, "second"))).toBe(true);
    expect((await call(c, "vault_list")).data.vaults.find((v: any) => v.id === made.id).open).toBe(false);

    const reopened = (await call(c, "vault_open", { path: path.join(parent, "second") })).data.vault;
    expect(reopened.id).toBe(made.id);
    expect((await call(c, "vault_open", { path: path.join(parent, "nonexistent") })).error).toMatch(/not a folder/);
  });

  it("moves a document between vaults with board_transfer, keeping its id", async () => {
    const c = await connect();
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-mcp-"));
    temps.push(parent);
    const other = (await call(c, "vault_create", { parent, name: "other" })).data.vault;
    // vault_create made `other` the default; the first vault is addressed by id.
    const made = (await call(c, "note_create", { name: "plan", text: "hi\n", vault: env.vault.id })).data;
    const moved = (await call(c, "board_transfer", { name: made.name, kind: "note", to: other.id, vault: env.vault.id })).data;
    expect(moved.id).toBe(made.id);
    expect(moved.url).toBe(`anydag://open?vault=${other.id}&note=${encodeURIComponent(moved.name)}`);
    expect((await call(c, "note_list", { vault: env.vault.id })).data.notes).toEqual([]);
    expect((await call(c, "note_list", { vault: other.id })).data.notes).toEqual([moved.name]);
    expect((await call(c, "note_list", { vault: "nosuch" })).error).toContain("not open");
  });
});

describe("the rest of the table", () => {
  it("edits a table by id, reads a dsl sheet, and answers whoami", async () => {
    const c = await connect();
    await call(c, "table_create", { title: "Deals" });
    const t = (await call(c, "table_list")).data.tables[0];
    const added = (await call(c, "table_edit", { name: t, ops: [{ op: "addTab", name: "Q3" }] })).data;
    expect(added.changed).toBe(true);
    expect((await call(c, "table_get", { name: t })).data.tabs).toHaveLength(1);

    expect((await call(c, "dsl_reference")).data).toBeTruthy();
    const me = (await call(c, "whoami")).data;
    expect(me.vaults[0].id).toBe(env.vault.id);
    expect(me.read_only).toBe(false);
  });
});

describe("tags (#327)", () => {
  it("tag_list answers the tag list, and the list, read and task tools report a document's tags", async () => {
    fs.writeFileSync(path.join(env.root, "plan.md"), "---\ntags: [meeting]\n---\nbody\n");
    fs.writeFileSync(path.join(env.root, "chore.md"), "---\nkind: task\nstate: todo\ntags: [meeting, ops]\n---\n");
    fs.writeFileSync(path.join(env.root, "arch.board.md"), "---\ntags: [design]\n---\n\n```md {#one}\nhi\n```\n");
    const c = await connect(true);
    const list = await call(c, "tag_list");
    expect(list.data.tags.map((t: any) => [t.name, t.count])).toEqual([
      ["design", 1],
      ["meeting", 2],
      ["ops", 1],
    ]);
    const one = await call(c, "tag_list", { tag: "Meeting" });
    expect(one.data.docs.map((d: any) => d.name)).toEqual(["chore", "plan"]);
    expect((await call(c, "note_list")).data.tags).toEqual({ plan: ["meeting"], chore: ["meeting", "ops"] });
    expect((await call(c, "board_list")).data.tags).toEqual({ arch: ["design"] });
    expect((await call(c, "note_read", { name: "plan" })).data.tags).toEqual(["meeting"]);
    expect((await call(c, "task_list")).data.tasks[0].tags).toEqual(["meeting", "ops"]);
  });
});

describe("filtering by tag over MCP (#327)", () => {
  it("task_list and event_list take a `tag`, any case, or `none`", async () => {
    fs.writeFileSync(path.join(env.root, "a.md"), "---\nkind: task\nstate: todo\ntags: [Pricing, q4]\n---\n");
    fs.writeFileSync(path.join(env.root, "b.md"), "---\nkind: task\nstate: done\ntags: [q4]\n---\n");
    fs.writeFileSync(path.join(env.root, "c.md"), "---\nkind: task\nstate: todo\n---\n");
    fs.writeFileSync(path.join(env.root, "d.md"), "---\nstart: 2026-10-03\ntags: [pricing]\n---\n");
    fs.writeFileSync(path.join(env.root, "e.md"), "---\nstart: 2026-10-04\n---\n");
    const c = await connect(true);
    const tasks = async (args: Record<string, unknown>) => (await call(c, "task_list", args)).data.tasks.map((t: any) => t.name);
    expect(await tasks({ tag: "pricing" })).toEqual(["a"]);
    expect((await tasks({ tag: "Q4" })).sort()).toEqual(["a", "b"]);
    expect(await tasks({ tag: "none" })).toEqual(["c"]);
    expect(await tasks({ tag: "q4", state: "done" })).toEqual(["b"]);
    const events = async (args: Record<string, unknown>) =>
      (await call(c, "event_list", args)).data.events.map((e: any) => e.name);
    expect(await events({ tag: "PRICING" })).toEqual(["d"]);
    expect(await events({ tag: "none" })).toEqual(["e"]);
    expect(await events({ tag: "q4" })).toEqual([]);
  });

  it("search takes a `tag`, and with no words lists what carries it", async () => {
    fs.writeFileSync(path.join(env.root, "a.md"), "---\ntitle: Plan\ntags: [Pricing]\n---\nSeat prices.\n");
    fs.writeFileSync(path.join(env.root, "b.md"), "---\ntitle: Other\n---\nSeat counts.\n");
    const c = await connect(true);
    const both = (await call(c, "search", { q: "seat" })).data.hits.map((h: any) => h.name);
    expect(both.sort()).toEqual(["a", "b"]);
    const one = await call(c, "search", { q: "seat", tag: "pricing" });
    expect(one.data.hits.map((h: any) => h.name)).toEqual(["a"]);
    const all = await call(c, "search", { q: "", tag: "PRICING" });
    expect(all.data.docs.map((d: any) => [d.name, d.kind])).toEqual([["a", "note"]]);
  });
});

describe("changing tags over MCP (#327)", () => {
  it("tag_apply creates a tag the vault has never seen, registered as the app registers one", async () => {
    fs.writeFileSync(path.join(env.root, "plan.md"), "---\ntags: [meeting]\n---\nbody\n");
    const c = await connect();
    const got = await call(c, "tag_apply", { name: "plan", add: ["roadmap", "meeting"], hue: "spruce" });
    expect(got.data).toMatchObject({ tags: ["meeting", "roadmap"], created: ["roadmap"] });
    const list = (await call(c, "tag_list")).data.tags;
    expect(list.find((t: any) => t.name === "roadmap")).toMatchObject({ hue: "spruce", registered: true, count: 1 });
    expect(list.find((t: any) => t.name === "meeting")).toMatchObject({ registered: false });
  });

  it("the create tools take `tags`", async () => {
    const c = await connect();
    const note = await call(c, "note_create", { title: "Plan", tags: ["ops"] });
    expect(note.data.tags).toEqual(["ops"]);
    const task = await call(c, "task_create", { title: "Ship it", tags: ["ops", "q4"] });
    expect(task.data.tags).toEqual(["ops", "q4"]);
    const event = await call(c, "event_create", { title: "Offsite", start: "2026-10-03", tags: ["team"] });
    expect(event.data.tags).toEqual(["team"]);
    expect((await call(c, "task_list")).data.tasks[0].tags).toEqual(["ops", "q4"]);
  });

  it("tag_rename, tag_color and tag_delete — the last only with `confirm`", async () => {
    fs.writeFileSync(path.join(env.root, "plan.md"), "---\ntags: [old]\n---\nbody\n");
    const c = await connect();
    expect((await call(c, "tag_rename", { from: "old", to: "new" })).data).toMatchObject({ merged: false, missed: [] });
    expect((await call(c, "tag_color", { tag: "new", hue: "coral" })).data).toEqual({
      name: "new",
      hue: "coral",
      registered: true,
    });
    expect((await call(c, "tag_delete", { tag: "new" })).error).toMatch(/confirm/);
    expect((await call(c, "tag_delete", { tag: "new", confirm: "new" })).data).toMatchObject({ hue: "coral", missed: [] });
    expect(fs.readFileSync(path.join(env.root, "plan.md"), "utf8")).not.toContain("tags");
  });

  it("refuses every tag write when read only", async () => {
    const c = await connect(true);
    expect((await call(c, "tag_color", { tag: "x", hue: "coral" })).error).toMatch(/read-only/);
  });
});

describe("other calendars (#738)", () => {
  const ICS = [
    "BEGIN:VCALENDAR",
    "X-WR-CALNAME:Work",
    "BEGIN:VEVENT",
    "UID:standup@work",
    "SUMMARY:Stand-up",
    "DTSTART:20261201T090000Z",
    "DTEND:20261201T091500Z",
    "RRULE:FREQ=WEEKLY;COUNT=3",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  it("calendar_list names them and answers no address; event_list adds their events as `outside`", async () => {
    session.calendars.addFile("Work", ICS);
    /* As if added by address: an address in the home that no tool may answer. */
    const file = path.join(env.homeDir, "calendars.json");
    const kept = JSON.parse(fs.readFileSync(file, "utf8"));
    kept.calendars[0].address = "https://cal.example/private/s3cr3t/basic.ics";
    fs.writeFileSync(file, JSON.stringify(kept));
    const c = await connect();
    const listed = await call(c, "calendar_list");
    expect(listed.data.calendars).toEqual([expect.objectContaining({ name: "Work", from: "address" })]);
    expect(JSON.stringify(listed)).not.toContain("s3cr3t");
    expect(JSON.stringify(listed)).not.toContain("cal.example");

    write(env.root, "review.md", "---\nstart: 2026-12-08T10:00:00Z\n---\n");
    const both = await call(c, "event_list", { since: "2026-12-01", until: "2026-12-10" });
    expect(both.data.events.map((e: any) => e.name)).toEqual(["review"]);
    expect(both.data.outside).toEqual([
      {
        calendar: "Work",
        uid: "standup@work",
        title: "Stand-up",
        start: "2026-12-01T09:00:00Z",
        end: "2026-12-01T09:15:00Z",
        all_day: false,
        where: null,
      },
      {
        calendar: "Work",
        uid: "standup@work",
        title: "Stand-up",
        start: "2026-12-08T09:00:00Z",
        end: "2026-12-08T09:15:00Z",
        all_day: false,
        where: null,
      },
    ]);
    expect((await call(c, "event_list", {})).data.outside).toBeUndefined();
    expect((await call(c, "event_list", { since: "2026-12-01", until: "2026-12-10", tag: "x" })).data.outside).toBeUndefined();
  });

  it("offers no tool that adds, reads or removes a calendar", async () => {
    const c = await connect();
    const names = (await c.listTools()).tools.map((t) => t.name);
    expect(names.filter((n) => n.startsWith("calendar"))).toEqual(["calendar_list", "calendar_range"]);
  });
});
