import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { weekHolding } from "../src/note/week";

/**
 * Inbox (#725, decisions T4.0 and T5.0): the place of its own — the tasks in state Inbox, the four
 * answers on the row in hand, and the one form for an empty place. A task lands where it was made:
 * from anywhere in Inbox, in This week in Todo and this week, in a project in its Backlog.
 *
 * Each test writes its notes into a folder named for it, because the suite runs wide over one
 * `boards/` and Inbox lists every task in the vault.
 */

let folder = "";
let dir = "";
let problems: string[] = [];
const made: string[] = [];

test.beforeEach(({ page }, info) => {
  folder = `e2e-inbox-${info.testId}`;
  dir = path.join(BOARDS, folder);
  fs.mkdirSync(dir, { recursive: true });
  problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
});

test.afterEach(() => {
  if (folder) fs.rmSync(dir, { recursive: true, force: true });
  for (const f of made.splice(0)) fs.rmSync(f, { force: true });
  folder = "";
  expect(problems, "console output").toEqual([]);
});

const noteFile = (leaf: string) => path.join(dir, `${leaf}.note.md`);
const read = (leaf: string) => fs.readFileSync(noteFile(leaf), "utf8");

function write(leaf: string, title: string, lines: string[] = []): string {
  fs.writeFileSync(noteFile(leaf), `---\ntitle: ${JSON.stringify(title)}\n${lines.map((l) => `${l}\n`).join("")}---\n`);
  return `${folder}/${leaf}`;
}

const day = (offset: number): string => {
  const at = new Date();
  at.setDate(at.getDate() + offset);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
};

async function idOf(page: Page, name: string): Promise<string> {
  let id: string | undefined;
  await expect
    .poll(async () => {
      id = ((await (await page.request.get("/__board/list")).json()) as { ids: Record<string, string> }).ids[name];
      return id;
    })
    .toBeTruthy();
  return id!;
}

const thisWeek = () => weekHolding(day(0), 1);

async function inboxPage(page: Page, expectRow: string) {
  await page.goto("/?inbox=1");
  await expect(page.locator(`[data-dag-task-row="${expectRow}"]`)).toBeVisible({ timeout: 15_000 });
}

test("Inbox lists the captured tasks and each answer leaves the row with an Undo where it was", async ({ page }) => {
  const captured = write("captured", "Ask Sara about the venue", ["kind: task", "state: inbox"]);
  const other = write("other", "Try the export on a large vault", ["kind: task", "state: inbox"]);
  const elsewhere = write("todo", "Write the copy", ["kind: task", "state: todo"]);
  const later = write("backlog", "Record the demo", ["kind: task", "state: backlog"]);
  await inboxPage(page, captured);

  /* The place says what it is, and how much it holds; nothing in another state is here. */
  const header = page.locator("[data-dag-pageheader]");
  await expect(header).toContainText("Inbox");
  await expect(page.locator("[data-dag-tasks-count]")).toHaveText("2 to decide");
  await expect(page.locator(`[data-dag-task-row="${other}"]`)).toBeVisible();
  await expect(page.locator(`[data-dag-task-row="${elsewhere}"]`)).toHaveCount(0);
  await expect(page.locator(`[data-dag-task-row="${later}"]`)).toHaveCount(0);

  const row = page.locator(`[data-dag-task-row="${captured}"]`);
  const answer = (which: string) => row.locator(`[data-dag-task-answer="${which}"]`);
  /* Every answer, and its Undo, is one write: a plan. Nothing goes through `/__board/task`. */
  let writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "POST") return;
    const at = new URL(r.url()).pathname;
    if (at === "/__board/task" || at === "/__board/task/plan") writes.push(at);
  });
  const undo = async () => {
    const toast = page.locator(`[data-dag-task-toast="${captured}"]`);
    await expect(toast).toBeVisible();
    await toast.locator("[data-dag-task-undo]").click();
    await expect.poll(() => read("captured")).toContain("\nstate: inbox\n");
    await expect(row).toBeVisible();
  };

  /* This week: Todo, and this week's label, in one write. */
  writes = [];
  await row.hover();
  await answer("this-week").click();
  await expect.poll(() => read("captured")).toContain(`\nstate: todo\nweek: ${thisWeek()}\n`);
  expect(writes).toEqual(["/__board/task/plan"]);
  /* The count is what is still to decide, though the row keeps its place for its Undo. */
  await expect(page.locator("[data-dag-tasks-count]")).toHaveText("1 to decide");
  /* The row stays where it was with its Undo until the toast goes. */
  await expect(row).toBeVisible();
  await undo();
  expect(writes).toEqual(["/__board/task/plan", "/__board/task/plan"]);
  expect(read("captured")).not.toContain("\nweek:");

  /* Todo: next, and no week — a captured task is not planned, in one write. */
  writes = [];
  await row.hover();
  await answer("todo").click();
  await expect.poll(() => read("captured")).toContain("\nstate: todo\n");
  expect(read("captured")).not.toContain("\nweek:");
  expect(writes).toEqual(["/__board/task/plan"]);
  await undo();

  await row.hover();
  await answer("backlog").click();
  await expect.poll(() => read("captured")).toContain("\nstate: backlog\n");
  await undo();

  await row.hover();
  await answer("cancel").click();
  await expect.poll(() => read("captured")).toContain("\nstate: cancelled\n");
  await undo();
});

test("the row's keys answer too: W for this week, and S with Todo, Backlog or Cancelled", async ({ page }) => {
  const captured = write("keys", "Call the printer", ["kind: task", "state: inbox"]);
  await inboxPage(page, captured);
  const title = page.locator(`[data-dag-task-open="${captured}"]`);
  const undo = async () => {
    const toast = page.locator(`[data-dag-task-toast="${captured}"]`);
    await expect(toast).toBeVisible();
    await toast.locator("[data-dag-task-undo]").click();
    await expect.poll(() => read("keys")).toContain("\nstate: inbox\n");
  };

  await title.focus();
  await page.keyboard.press("w");
  await expect.poll(() => read("keys")).toContain(`\nstate: todo\nweek: ${thisWeek()}\n`);
  await undo();

  await title.focus();
  await page.keyboard.press("s");
  await expect(page.locator(`[data-dag-task-menu="${captured}"]`)).toBeVisible();
  await page.keyboard.press("3");
  await expect.poll(() => read("keys")).toContain("\nstate: todo\n");
  await undo();

  await title.focus();
  await page.keyboard.press("s");
  await page.keyboard.press("2");
  await expect.poll(() => read("keys")).toContain("\nstate: backlog\n");
  await undo();

  await title.focus();
  await page.keyboard.press("s");
  await page.keyboard.press("7");
  await expect.poll(() => read("keys")).toContain("\nstate: cancelled\n");
  await undo();
  /* Undo puts it back where it was, so its four answers are still there. */
  await expect(page.locator(`[data-dag-task-row="${captured}"] [data-dag-task-answers]`)).toHaveCount(1);
});

test("a task made in a project is in that project's Backlog, and not in Inbox", async ({ page }, info) => {
  const projectTitle = `Launch ${info.testId}`;
  const project = write("project", projectTitle, ["kind: project", "state: active"]);
  const unrelated = write("inbox", "Something captured", ["kind: task", "state: inbox"]);
  const id = await idOf(page, project);

  await page.goto(`/?tasks=1&project=${id}`);
  const title = `Book the room ${info.testId}`;
  const file = path.join(BOARDS, "Tasks", `${title}.md`);
  made.push(file);
  const box = page.locator('[data-dag-task-add="backlog"]');
  await box.fill(title);
  await box.press("Enter");
  await expect
    .poll(() => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : ""))
    .toMatch(
      new RegExp(`^---\\nkind: task\\nnumber: \\d+\\nstate: backlog\\nproject: ${projectTitle}\\n(id: [0-9a-z]{10}\\n)?---\\n$`),
    );

  /* Not in Inbox, even though Inbox lists the other captured task. */
  await inboxPage(page, unrelated);
  await expect(page.locator(`[data-dag-task-row="Tasks/${title}"]`)).toHaveCount(0);
});

test("a state from the S menu that is not an answer keeps the week", async ({ page }) => {
  const week = thisWeek();
  const captured = write("keep", "Call the printer", ["kind: task", "state: inbox", `week: ${week}`]);
  await inboxPage(page, captured);
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "POST") return;
    const at = new URL(r.url()).pathname;
    if (at === "/__board/task" || at === "/__board/task/plan") writes.push(at);
  });
  await page.locator(`[data-dag-task-open="${captured}"]`).focus();
  await page.keyboard.press("s");
  await page.keyboard.press("4");
  await expect.poll(() => read("keep")).toContain("\nstate: in-progress\n");
  expect(read("keep")).toContain(`\nweek: ${week}\n`);
  expect(writes).toEqual(["/__board/task"]);
  const toast = page.locator(`[data-dag-task-toast="${captured}"]`);
  await toast.locator("[data-dag-task-undo]").click();
  await expect.poll(() => read("keep")).toContain("\nstate: inbox\n");
  expect(read("keep")).toContain(`\nweek: ${week}\n`);
});

test("a locked Inbox keeps its date under the pointer, and on a phone", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("dag:locked", "1"));
  const captured = write("locked", "Ask about the venue", ["kind: task", "state: inbox", "due: 2026-12-20"]);
  await inboxPage(page, captured);
  const row = page.locator(`[data-dag-task-row="${captured}"]`);
  await row.hover();
  await expect(row.locator("[data-dag-task-answers]")).toHaveCount(0);
  await expect(row.locator('[data-dag-task-slot="date"]')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(row.locator('[data-dag-task-slot="date"]')).toBeVisible();
});

test("at a phone's width the four answers show without a hover, on a second line, and the count stays", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const captured = write("phone", "Ask about the venue", ["kind: task", "state: inbox"]);
  await inboxPage(page, captured);
  await expect(page.locator("[data-dag-tasks-count]")).toBeVisible();
  const row = page.locator(`[data-dag-task-row="${captured}"]`);
  await expect(row.locator("[data-dag-task-answers]")).toBeVisible();
  await expect(row.locator('[data-dag-task-slot="date"]')).toBeHidden();
  /* The answers' box takes the row's whole second line. */
  expect(await row.locator(".dag-listrow__facts").evaluate((el) => getComputedStyle(el).flexBasis)).toBe("100%");
  await row.locator('[data-dag-task-answer="todo"]').click();
  await expect.poll(() => read("phone")).toContain("\nstate: todo\n");
});
