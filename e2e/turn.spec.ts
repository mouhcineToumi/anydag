import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { filterTasks } from "./header";
import { pageMore } from "./more";
import { openSidebar } from "./sidebar";

/**
 * *Turn into* (#721): a note, a task, an event and a project become each other in one step, from the
 * page's `⋯`, a sidebar row's menu and a Tasks row's menu, and the notice's Undo puts every file back.
 * Each check reads the **file**: the feature is which line of it changes, and that nothing else does.
 *
 * A folder per test, named for its id, as `tasks.spec.ts` does: the suite runs wide over one vault.
 */

let folder = "";
let dir = "";
let problems: string[] = [];

test.beforeEach(({ page }, info) => {
  folder = `e2e-turn-${info.testId}`;
  dir = path.join(BOARDS, folder);
  fs.mkdirSync(dir, { recursive: true });
  problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
});

test.afterEach(() => {
  /* Only the folder this test made, and only when it knows which: an empty name would be the vault. */
  if (folder) fs.rmSync(dir, { recursive: true, force: true });
  folder = "";
  expect(problems, "console output").toEqual([]);
});

const file = (leaf: string) => path.join(dir, `${leaf}.note.md`);
const read = (leaf: string) => fs.readFileSync(file(leaf), "utf8");
function write(leaf: string, text: string): string {
  fs.writeFileSync(file(leaf), text);
  return `${folder}/${leaf}`;
}

async function ready(page: Page) {
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

const TASK =
  '---\ntitle: "Interview customers"\nkind: task\nnumber: 9031\nstate: in-progress\npriority: high\n---\nFive calls about the export.\n';

test("the page's More menu turns a task into a note and back, the same file byte for byte, and Undo puts it back", {
  tag: "@smoke",
}, async ({ page }) => {
  const name = write("own", TASK);
  await page.goto(`/?note=${name}`);
  await ready(page);
  await expect(page.locator("[data-dag-taskbar]")).toHaveAttribute("data-dag-taskbar", "in-progress");

  /* Into a note: the kind line alone goes, and the notice says so. */
  await pageMore(page, 'data-dag-page-more-item="turn-note"');
  await expect.poll(() => read("own")).toBe(TASK.replace("kind: task\n", ""));
  await expect(page.locator("[data-dag-taskbar]")).toHaveCount(0);
  await expect(page.locator('[data-dag-turn-notice="note"]')).toContainText("Turned into a note");

  /* And back: the same bytes, with the same number. */
  await pageMore(page, 'data-dag-page-more-item="turn-task"');
  await expect.poll(() => read("own")).toBe(TASK);
  await expect(page.locator("[data-dag-taskbar-number]")).toHaveText("#9031");

  /* Into an event, and Undo: a version of the file, so it is the task again, exactly. */
  await pageMore(page, 'data-dag-page-more-item="turn-event"');
  await expect.poll(() => read("own")).toMatch(/\nkind: event\n[^]*\nstart: \d{4}-\d{2}-\d{2}T\d{2}:00[+-]\d{2}:\d{2}\nend: /);
  await page.locator('[data-dag-turn-notice="event"] [data-dag-turn-undo]').click();
  await expect.poll(() => read("own")).toBe(TASK);
  await expect(page.locator("[data-dag-taskbar]")).toHaveAttribute("data-dag-taskbar", "in-progress");
});

test("a sidebar row turns a task with two sub-tasks into a project with two tasks, no file moves, and one Undo puts all three back", async ({
  page,
}) => {
  const grow = write("grow", '---\ntitle: "Launch 9040"\nkind: task\nnumber: 9040\nstate: todo\n---\nShip it.\n');
  fs.mkdirSync(path.join(dir, "a"), { recursive: true });
  const one = "---\ntitle: One\nkind: task\nnumber: 9041\nstate: todo\nparent: 9040\n---\n";
  const two = "---\ntitle: Two\nkind: task\nnumber: 9042\nstate: done\nparent: 9040\n---\n";
  write("a/one", one);
  write("two", two);
  const before = read("grow");
  await page.goto(`/?note=${grow}`);
  await ready(page);
  await openSidebar(page);
  const row = page.locator(`[data-dag-sidebar-file="${grow}"]`);
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.click({ button: "right" });
  await page.locator('[data-dag-sidebar-menu-item="turn-project"]').click();

  await expect.poll(() => read("grow")).toBe(before.replace("kind: task", "kind: project"));
  await expect.poll(() => read("a/one")).toBe(one.replace("parent: 9040\n", "project: Launch 9040\n"));
  expect(read("two")).toBe(two.replace("parent: 9040\n", "project: Launch 9040\n"));
  await expect(page.locator(".dag-note-view [data-dag-fileline-progress]")).toHaveAttribute("data-dag-fileline-progress", "1/2");
  await expect(page.locator('[data-dag-turn-notice="project"]')).toContainText("with 2 sub-tasks");

  await page.locator('[data-dag-turn-notice="project"] [data-dag-turn-undo]').click();
  await expect.poll(() => read("grow")).toBe(before);
  expect(read("a/one")).toBe(one);
  expect(read("two")).toBe(two);
});

test("a Tasks row's menu turns a task with a day into an event on that day", async ({ page }) => {
  const name = write("planned", '---\ntitle: "Call the bank"\nkind: task\nnumber: 9050\nstate: todo\nday: 2031-03-12\n---\n');
  await page.goto("/?tasks=1");
  await filterTasks(page, folder);
  const row = page.locator(`[data-dag-task-row="${name}"]`);
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.click({ button: "right", position: { x: 200, y: 10 } });
  await page.locator('[data-dag-task-menu-turn="event"]').click();
  await expect.poll(() => read("planned")).toMatch(/\nkind: event\n[^]*\nstart: 2031-03-12T\d{2}:00[+-]\d{2}:\d{2}\n/);
  /* It leaves the Tasks page: it is an event now. */
  await expect(row).toHaveCount(0);
});

test("a note whose properties do not read is not turned, from the More menu or a sidebar row, and the notice says how to fix it (#815)", async ({
  page,
}) => {
  const BROKEN = "---\ntitle: Budget: Q1\n---\nNumbers for the first quarter.\n";
  const name = write("budget", BROKEN);
  await page.goto(`/?note=${name}`);
  await ready(page);

  /* The More menu: refused in words, no Undo, and not a byte written. */
  await pageMore(page, 'data-dag-page-more-item="turn-task"');
  const refused = page.locator('[data-dag-turn-notice="refused"]');
  await expect(refused).toContainText(
    'Not turned into a task: its properties do not read at line 2. Write it “title: "Budget: Q1"”.',
  );
  await expect(page.locator("[data-dag-turn-undo]")).toHaveCount(0);
  await expect(page.locator('[data-dag-turn-notice="task"]')).toHaveCount(0);
  expect(read("budget")).toBe(BROKEN);

  /* A sidebar row's menu reaches the same refusal. */
  await openSidebar(page);
  const row = page.locator(`[data-dag-sidebar-file="${name}"]`);
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.click({ button: "right" });
  await page.locator('[data-dag-sidebar-menu-item="turn-project"]').click();
  await expect(refused).toContainText("Not turned into a project: its properties do not read at line 2.");
  await expect(page.locator('[data-dag-turn-notice="project"]')).toHaveCount(0);
  expect(read("budget")).toBe(BROKEN);
  /* The refused requests are the browser's own console lines; nothing else is. */
  problems = problems.filter((p) => !/status of 400/.test(p));
});

test("Turn into a note on a task whose body opens with a `---` pair says `kind: note`, and the page still draws the pair's lines (#822)", async ({
  page,
}) => {
  /* The kind is the block's only line: taken out, the block would go and the body's pair would be the frontmatter. */
  const RULED = "---\nkind: task\n---\n---\nkey: value\n---\nText under the rules.\n";
  const name = write("ruled", RULED);
  await page.goto(`/?note=${name}`);
  await ready(page);
  const editor = page.locator(".bn-editor");
  await expect(editor).toContainText("key: value");

  await pageMore(page, 'data-dag-page-more-item="turn-note"');
  await expect.poll(() => read("ruled")).toBe(RULED.replace("kind: task", "kind: note"));
  await expect(page.locator("[data-dag-taskbar]")).toHaveCount(0);
  await expect(page.locator('[data-dag-turn-notice="note"]')).toContainText("Turned into a note");
  await expect(editor).toContainText("key: value");
  await expect(editor).toContainText("Text under the rules.");
});

test("a project the app made, turned into a note and back from the More menu, is the same file byte for byte (#824)", async ({
  page,
}) => {
  /* As `projectText` writes one: its kind line above its state, and no number for a kind line to go back above. */
  const MADE = '---\ntitle: "Launch 9060"\nkind: project\nstate: planned\ntarget: 2031-01-01\n---\nGoal\n';
  const name = write("made", MADE);
  await page.goto(`/?note=${name}`);
  await ready(page);

  await pageMore(page, 'data-dag-page-more-item="turn-note"');
  await expect.poll(() => read("made")).toBe(MADE.replace("kind: project", "kind: note"));
  await expect(page.locator('[data-dag-turn-notice="note"]')).toContainText("Turned into a note");

  await pageMore(page, 'data-dag-page-more-item="turn-project"');
  await expect.poll(() => read("made")).toBe(MADE);
  await expect(page.locator('[data-dag-turn-notice="project"]')).toContainText("Turned into a project");
});
