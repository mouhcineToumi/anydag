import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { detailsToggle, lineWord } from "./fileline";
import { expect, test, type Page } from "./fixture";
import { filterTasks, openTaskFilter } from "./header";
import { openSidebar } from "./sidebar";

/**
 * Projects (#719). A project is a note that says `kind: project`, and a task is in it when its
 * `project:` line names it — wherever either file is. Every check here reads the **file**, because
 * the whole of the feature is which lines of a note change, and that no file moves.
 *
 * Each test works in a folder named for its test id, for `tasks.spec.ts`'s reason: the suite runs
 * eight wide over one `boards/`, and the Tasks page and the sidebar list the whole account. A
 * project's name is the vault's to hold once, so each test's project is called by its test id too.
 */

let folder = "";
let dir = "";
let called = "";
let problems: string[] = [];
/* Files a test made outside its folder — a task typed in goes in the vault's tasks folder. */
const made: string[] = [];

test.beforeEach(({ page }, info) => {
  folder = `e2e-project-${info.testId}`;
  dir = path.join(BOARDS, folder);
  called = `Launch ${info.testId}`;
  fs.mkdirSync(dir, { recursive: true });
  problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
});

test.afterEach(() => {
  /* Only the folder this test made, and only when it knows which (`CLAUDE.md`, *Things that will bite*). */
  if (folder) fs.rmSync(dir, { recursive: true, force: true });
  for (const f of made.splice(0)) fs.rmSync(f, { force: true });
  folder = "";
  expect(problems, "console output").toEqual([]);
});

const file = (leaf: string) => path.join(dir, `${leaf}.note.md`);
/* A note a test writes is \`.note.md\`; one the app makes is \`.md\` (decision 7) and is called its title (decision 14). */
const read = (leaf: string) => {
  for (const f of [path.join(dir, `${leaf}.md`), file(leaf)]) if (fs.existsSync(f)) return fs.readFileSync(f, "utf8");
  return "";
};

function write(leaf: string, title: string, lines: string[] = [], body = "What it is about.\n"): string {
  fs.mkdirSync(path.dirname(file(leaf)), { recursive: true });
  fs.writeFileSync(file(leaf), `---\ntitle: ${JSON.stringify(title)}\n${lines.map((l) => `${l}\n`).join("")}---\n${body}`);
  return `${folder}/${leaf}`;
}

async function ready(page: Page) {
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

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

test("a note's menu makes it a project; its bar writes the state and counts the tasks that name it, wherever they are", async ({
  page,
}) => {
  const project = write("launch", called);
  write("copy", "Write the launch copy", ["kind: task", "state: done", `project: ${called}`]);
  write("far/away/ask", "Interview five customers", ["kind: task", "state: in-progress", `project: ${called}`]);
  write("dropped", "Print flyers", ["kind: task", "state: cancelled", `project: ${called}`]);
  /* Beside the project's note and in no project: a folder means nothing. */
  write("beside", "Something unrelated", ["kind: task", "state: todo"]);
  await page.goto(`/?note=${project}`);
  await ready(page);
  await openSidebar(page);
  await expect(lineWord(page, "project-state")).toHaveCount(0);

  const row = page.locator(`[data-dag-sidebar-file="${project}"]`);
  await row.click({ button: "right" });
  await page.locator('[data-dag-sidebar-menu-item="turn-project"]').click();
  await expect.poll(() => read("launch")).toMatch(/\nkind: project\nstate: active\n(id: [0-9a-z]{10}\n)?---\n/);

  /* Three name it; the cancelled one is not counted toward how far along it is: the property line says
     how far, and Details how many in each state. */
  const state = lineWord(page, "project-state");
  await expect(state).toHaveAttribute("data-dag-fileline-project-state", "active");
  await expect(lineWord(page, "progress")).toHaveAttribute("data-dag-fileline-progress", "1/2");
  await expect(lineWord(page, "progress")).toHaveText("1 of 2 done");
  await detailsToggle(page).click();
  const details = page.locator("[data-dag-details]");
  await expect(details.locator("[data-dag-projectbar-counts]")).toHaveAttribute("data-dag-projectbar-counts", "3");
  await expect(details.locator("[data-dag-projectbar-progress]")).toHaveAttribute("data-dag-projectbar-progress", "1/2");

  await state.click();
  await page.locator('[data-dag-projectbar-menu] [data-dag-projectbar-state="paused"]').click();
  await expect.poll(() => read("launch")).toContain("\nkind: project\nstate: paused\n");
  await expect(state).toHaveAttribute("data-dag-fileline-project-state", "paused");
  /* Not a byte of a task changed, and none moved. */
  expect(read("far/away/ask")).toContain(`\nproject: ${called}\n`);

  /* The top bar's `⋯` turns a project into any other kind (#721). */
  await page.locator("[data-dag-page-more]").click();
  await expect(page.locator('[data-dag-page-more-item="turn-task"]')).toBeVisible();
  await expect(page.locator('[data-dag-page-more-item="turn-project"]')).toHaveCount(0);
  await page.keyboard.press("Escape");
});

test("a task's page writes its project line, and says what is wrong with it in words; so does the project", async ({ page }) => {
  const project = write("launch", called, ["kind: project", "state: active", "milestones:", "  - Beta, 2026-10-01"]);
  const task = write("deep/in/here/copy", "Write the launch copy", ["kind: task", "state: todo"]);
  await page.goto(`/?note=${task}`);
  await ready(page);

  await page.locator("[data-dag-taskbar-project]").click();
  await page.locator(`[data-dag-task-menu-project="${project}"]`).click();
  await expect.poll(() => read("deep/in/here/copy")).toContain(`\nstate: todo\nproject: ${called}\n`);
  await expect(page.locator("[data-dag-taskbar-project]")).toHaveAttribute("data-dag-taskbar-project", project);
  /* The file stayed where it was. */
  expect(fs.existsSync(file("deep/in/here/copy"))).toBe(true);
  await expect(page.locator("[data-dag-taskbar-project-problem]")).toHaveCount(0);

  /* A milestone its project lacks, written by hand: said on the task, and on the project. */
  fs.writeFileSync(
    file("deep/in/here/copy"),
    read("deep/in/here/copy").replace(`project: ${called}\n`, `project: ${called}\nmilestone: Gamma\n`),
  );
  await expect(page.locator("[data-dag-taskbar-project-problem]")).toHaveText(`${called} has no milestone called Gamma.`);
  await page.goto(`/?note=${project}`);
  await ready(page);
  await detailsToggle(page).click();
  await expect(page.locator("[data-dag-details] [data-dag-projectbar-problem]")).toHaveText(
    `A task names the milestone Gamma, which ${called} does not have.`,
  );

  /* No project takes the line out, and its milestone with it. */
  await page.goto(`/?note=${task}`);
  await ready(page);
  await page.locator("[data-dag-taskbar-project]").click();
  await page.locator('[data-dag-task-menu-project=""]').click();
  await expect.poll(() => read("deep/in/here/copy")).not.toContain("project:");
  expect(read("deep/in/here/copy")).not.toContain("milestone:");
});

test("Open tasks shows the tasks that name the project, wherever they are, and one typed in there carries its line", async ({
  page,
}, info) => {
  const project = write("proj/launch", called, ["kind: project", "state: active"]);
  const inside = write("proj/copy", "Write the launch copy", ["kind: task", "state: todo", `project: ${called}`]);
  const far = write("elsewhere/ask", "Interview five customers", ["kind: task", "state: in-progress", `project: ${called}`]);
  const beside = write("proj/other", "Something unrelated", ["kind: task", "state: todo"]);
  const id = await idOf(page, project);

  await page.goto(`/?note=${project}`);
  await ready(page);
  /* How far along it is, on its property line, opens them. */
  await lineWord(page, "progress").click();
  await expect(page).toHaveURL(new RegExp(`tasks=1&project=${id}`));
  await expect(page.locator(`[data-dag-task-row="${inside}"]`)).toBeVisible();
  await expect(page.locator(`[data-dag-task-row="${far}"]`)).toBeVisible();
  await expect(page.locator(`[data-dag-task-row="${beside}"]`)).toHaveCount(0);
  /* Filtered to it, a row need not name the project it is in. */
  await expect(page.locator(`[data-dag-task-row="${inside}"] [data-dag-project-chip]`)).toHaveCount(0);

  /* Typed in, it goes where every task goes, carrying the project's line. */
  const title = `Book ${info.testId}`;
  made.push(path.join(BOARDS, "Tasks", `${title}.md`));
  const box = page.locator('[data-dag-task-add="todo"]');
  await box.fill(title);
  await box.press("Enter");
  await expect
    .poll(() => (fs.existsSync(made[0]!) ? fs.readFileSync(made[0]!, "utf8") : ""))
    .toMatch(new RegExp(`^---\\nkind: task\\nnumber: \\d+\\nstate: todo\\nproject: ${called}\\n(id: [0-9a-z]{10}\\n)?---\\n$`));
  await expect(page.locator(`[data-dag-task-row="Tasks/${title}"]`)).toBeVisible();

  /* Every project: a row names its project with a chip, and one in none has none. */
  await openTaskFilter(page);
  await page.locator('[data-dag-tasks-chip-clear="project"]').click();
  await expect(page).not.toHaveURL(/project=/);
  await filterTasks(page, folder);
  await expect(page.locator(`[data-dag-task-row="${far}"] [data-dag-project-chip]`)).toHaveAttribute(
    "data-dag-project-chip",
    called,
  );
  await expect(page.locator(`[data-dag-task-row="${beside}"] [data-dag-project-chip]`)).toHaveCount(0);
});

test("Turn into a note takes a project's kind line out, and nothing else", async ({ page }) => {
  const project = write("launch", called, ["kind: project", "state: done"], "Why.\n");
  await page.goto(`/?note=${project}`);
  await ready(page);
  await openSidebar(page);
  await expect(lineWord(page, "project-state")).toHaveAttribute("data-dag-fileline-project-state", "done");

  await page.locator(`[data-dag-sidebar-file="${project}"]`).click({ button: "right" });
  await page.locator('[data-dag-sidebar-menu-item="turn-note"]').click();
  await expect.poll(() => read("launch")).toBe(`---\ntitle: ${JSON.stringify(called)}\nstate: done\n---\nWhy.\n`);
  await expect(lineWord(page, "project-state")).toHaveCount(0);
});

test("a project's card on a board says so, and its read-only page draws its state", async ({ page }) => {
  const project = write("launch", called, ["kind: project", "state: paused", "target: 2026-12-01"]);
  const id = await idOf(page, project);
  fs.writeFileSync(
    path.join(dir, "board.board.md"),
    `---\ntitle: Launch board\n---\n\n\`\`\`md {#p1 x=0 y=0 w=360}\n![Launch](dag:${id})\n\`\`\`\n`,
  );
  await page.goto(`/?board=${folder}/board`);
  await ready(page);
  const card = page.locator(`[data-dag-embed="${id}"][data-dag-embed-kind="project"]`);
  await expect(card).toContainText("Project · Paused");

  await page.goto(`/?view=1&note=${project}`);
  await ready(page);
  await expect(page.locator('[data-dag-projectline="paused"]')).toContainText("Target 2026-12-01");
  await expect(page.locator("[data-dag-projectbar-state]")).toHaveCount(0);
  await expect(page.locator("[data-dag-fileline]")).toHaveCount(0);
});
