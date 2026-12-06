import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { detailsToggle, lineWord } from "./fileline";
import { expect, test, type Page } from "./fixture";
import { filterTasks, openTaskFilter, shutTaskFilter } from "./header";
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
  /* How far along it is, on its property line, leads to them. */
  await lineWord(page, "progress").click();
  await page.locator('[data-dag-projectbar-menu="progress"] [data-dag-projectbar-progress-row="tasks"]').click();
  await expect(page).toHaveURL(new RegExp(`tasks=1&project=${id}`));
  await expect(page.locator(`[data-dag-task-row="${inside}"]`)).toBeVisible();
  await expect(page.locator(`[data-dag-task-row="${far}"]`)).toBeVisible();
  await expect(page.locator(`[data-dag-task-row="${beside}"]`)).toHaveCount(0);
  /* Filtered to it, a row need not name the project it is in. */
  await expect(page.locator(`[data-dag-task-row="${inside}"] [data-dag-project-chip]`)).toHaveCount(0);

  /* Typed in a project, it lands in its Backlog, carrying the project's line (T4.0). */
  const title = `Book ${info.testId}`;
  made.push(path.join(BOARDS, "Tasks", `${title}.md`));
  const box = page.locator('[data-dag-task-add="backlog"]');
  await box.fill(title);
  await box.press("Enter");
  await expect
    .poll(() => (fs.existsSync(made[0]!) ? fs.readFileSync(made[0]!, "utf8") : ""))
    .toMatch(
      new RegExp(`^---\\nkind: task\\nnumber: \\d+\\nstate: backlog\\nproject: ${called}\\n(id: [0-9a-z]{10}\\n)?---\\n$`),
    );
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

test("a task typed after Filter → Project, on All tasks, lands in that project's Backlog", async ({ page }, info) => {
  const project = write("launch", called, ["kind: project", "state: active"]);
  await page.goto("/?tasks=1");
  await expect(page.locator("[data-dag-task-new]")).toBeVisible({ timeout: 15_000 });
  await openTaskFilter(page);
  await page.locator("[data-dag-tasks-filter-button]").click();
  await page.locator('[data-dag-tasks-filter-field="project"]').click();
  await page.locator(`[data-dag-tasks-filter-value="project:${project}"]`).click();
  await shutTaskFilter(page);
  const box = page.locator('[data-dag-task-add="backlog"]');
  await expect(box).toBeVisible();
  const title = `Filtered ${info.testId}`;
  const file = path.join(BOARDS, "Tasks", `${title}.md`);
  made.push(file);
  await box.fill(title);
  await box.press("Enter");
  await expect
    .poll(() => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : ""))
    .toContain(`\nstate: backlog\nproject: ${called}\n`);
});

test("a cold load of one project's tasks lands a task in its Backlog", async ({ page }, info) => {
  const project = write("launch", called, ["kind: project", "state: active"]);
  const id = await idOf(page, project);
  await page.goto(`/?tasks=1&project=${id}`);
  const box = page.locator('[data-dag-task-add="backlog"]');
  await expect(box).toBeVisible({ timeout: 15_000 });
  const title = `Cold ${info.testId}`;
  const file = path.join(BOARDS, "Tasks", `${title}.md`);
  made.push(file);
  await box.fill(title);
  await box.press("Enter");
  await expect
    .poll(() => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : ""))
    .toContain(`\nstate: backlog\nproject: ${called}\n`);
});

/* ---- Projects, and a project's page (#728) -------------------------------- */

const rows = (page: Page) => page.locator("[data-dag-projectpage]");
const taskRow = (page: Page, name: string) => rows(page).locator(`[data-dag-task-row="${name}"]`);
const group = (page: Page, milestone: string) => rows(page).locator(`[data-dag-milestone="${milestone}"]`);

/** A task of this test's project, in this test's folder. */
const member = (leaf: string, title: string, state: string, milestone?: string): string =>
  write(leaf, title, ["kind: task", `state: ${state}`, `project: ${called}`, ...(milestone ? [`milestone: ${milestone}`] : [])]);

async function openProject(page: Page, name: string) {
  await page.goto(`/?note=${name}`);
  await ready(page);
  await expect(rows(page)).toBeVisible();
}

test("Projects lists each project with its state, target and progress, from the sidebar's row, and opens it", async ({
  page,
}) => {
  const project = write("launch", called, ["kind: project", "state: active", "target: 2099-01-02"]);
  member("one", "Collect the list", "done");
  member("two", "Write the invitation", "todo");
  await page.goto("/");
  await expect(page.locator("[data-dag-welcome]")).toBeVisible();
  await openSidebar(page);
  const place = page.locator('[data-dag-sidebar-task-place="projects"]');
  await place.click();
  await expect(page).toHaveURL(/tasks=projects/);
  await expect(place).toHaveAttribute("aria-current", "page");
  await expect(page.locator('[data-dag-sidebar-place="tasks"]')).not.toHaveAttribute("aria-current", "page");

  const row = page.locator(`[data-dag-project-row="${project}"]`);
  await expect(row).toContainText("Active");
  await expect(row.locator("[data-dag-project-target]")).toHaveAttribute("data-dag-project-target", "2099-01-02");
  await expect(row.locator("[data-dag-project-progress]")).toHaveText("1 of 2 done");
  await expect(row.locator("[data-dag-project-bar]")).toHaveAttribute("data-dag-project-bar", "1/2");

  /* The keyboard walks to it and opens it. */
  await row.locator("button").focus();
  await page.keyboard.press("Enter");
  await expect(rows(page)).toHaveAttribute("data-dag-projectpage", project);
});

/* #859: a target date or a milestone's date that has passed says *Overdue* the way a task list does:
   heavy and `dangerText`, in every theme. A date still ahead stays quiet. */
const tokenColour = (page: Page, variable: string) =>
  page.evaluate((v) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${v})`;
    document.body.append(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, variable);

for (const theme of ["paper", "paper-dark", "neutral", "neutral-dark"]) {
  test(`an overdue target on Projects and an overdue milestone are heavy and dangerText · ${theme}`, async ({ page }) => {
    const late = write("late", `Late ${called}`, ["kind: project", "state: active", "target: 2020-01-02"]);
    const ahead = write("ahead", `Ahead ${called}`, ["kind: project", "state: active", "target: 2099-01-02"]);
    write("launch", called, [
      "kind: project",
      "state: active",
      "target: 2099-01-02",
      "milestones:",
      "  - Past, 2020-01-05",
      "  - Future, 2099-01-05",
    ]);
    member("one", "Past work", "todo", "Past");
    member("two", "Future work", "todo", "Future");

    const danger = await (async () => {
      await page.goto(`/?theme=${theme}&tasks=projects`);
      await expect(page.locator(`[data-dag-project-row="${late}"]`)).toBeVisible({ timeout: 10_000 });
      return tokenColour(page, "--dag-color-dangerText");
    })();
    const weight = (el: import("@playwright/test").Locator) => el.evaluate((e) => Number(getComputedStyle(e).fontWeight));
    const colour = (el: import("@playwright/test").Locator) => el.evaluate((e) => getComputedStyle(e).color);

    const target = page.locator(`[data-dag-project-row="${late}"] [data-dag-project-target]`);
    await expect(target).toContainText("Overdue");
    await expect(target).toHaveAttribute("data-overdue", "");
    expect(await weight(target)).toBeGreaterThanOrEqual(600);
    expect(await colour(target)).toBe(danger);
    const quiet = page.locator(`[data-dag-project-row="${ahead}"] [data-dag-project-target]`);
    await expect(quiet).not.toContainText("Overdue");
    await expect(quiet).not.toHaveAttribute("data-overdue", "");
    expect(await weight(quiet)).toBeLessThan(600);
    expect(await colour(quiet)).toBe(await tokenColour(page, "--dag-color-slate"));

    await page.goto(`/?theme=${theme}&note=${folder}/launch`);
    await ready(page);
    const past = group(page, "Past").locator("[data-dag-milestone-date]");
    await expect(past).toContainText("Overdue");
    await expect(past).toHaveAttribute("data-overdue", "");
    expect(await weight(past)).toBeGreaterThanOrEqual(600);
    expect(await colour(past)).toBe(danger);
    const future = group(page, "Future").locator("[data-dag-milestone-date]");
    await expect(future).not.toContainText("Overdue");
    expect(await weight(future)).toBeLessThan(600);
    expect(await colour(future)).toBe(await tokenColour(page, "--dag-color-slate"));
  });
}

test("New project makes a project's note with the state and target asked, and opens its page", async ({ page }, info) => {
  const title = `New ${info.testId}`;
  const at = path.join(BOARDS, "Tasks", `${title}.md`);
  made.push(at);
  await page.goto("/?tasks=projects");
  await expect(page.locator("[data-dag-projects]")).toBeVisible();
  await expect(page.locator("[data-dag-projects-new]")).toBeVisible();
  await page.keyboard.press("c");
  const dialog = page.locator("[data-dag-project-dialog]");
  await dialog.locator("[data-dag-project-dialog-title]").fill(title);
  await dialog.locator("[data-dag-project-dialog-state]").click();
  await page.locator('[data-dag-project-dialog-menu="state"] [data-dag-projectbar-state="active"]').click();
  /* A menu the dialog opens is over it, where the pointer reaches it. */
  await dialog.locator("[data-dag-project-dialog-target]").click();
  await page.locator('[data-dag-project-dialog-menu="target"] [data-dag-task-menu-due="week"]').click();
  await expect(dialog.locator("[data-dag-project-dialog-target]")).toHaveAttribute(
    "data-dag-project-dialog-target",
    /^\d{4}-\d{2}-\d{2}$/,
  );
  const target = await dialog.locator("[data-dag-project-dialog-target]").getAttribute("data-dag-project-dialog-target");
  await dialog.locator("[data-dag-project-dialog-create]").click();
  await expect(rows(page)).toHaveAttribute("data-dag-projectpage", `Tasks/${title}`);
  const text = fs.readFileSync(at, "utf8");
  expect(text).toContain(`\nkind: project\nstate: active\ntarget: ${target}\n`);
  expect(text).not.toContain("colour");
  expect(text).not.toContain("hue:");
  await expect(rows(page).locator("[data-dag-projectpage-empty]")).toBeVisible();
});

test("a project's goal is edited where it is read, and the rows under it are no part of the file", async ({ page }, info) => {
  const project = write("launch", called, ["kind: project", "state: active"], "Open the beta.\n");
  member("one", "Collect the waiting list", "todo");
  await openProject(page, project);
  await expect(taskRow(page, `${folder}/one`)).toBeVisible();

  const editor = page.locator(".dag-note-view__editor");
  await editor.getByText("Open the beta.").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Then say so.");
  await expect.poll(() => read("launch")).toContain("Open the beta. Then say so.");
  expect(read("launch")).not.toContain("Collect the waiting list");

  /* A title typed under the rows lands in the project's Backlog, with its line (T4.0). */
  const title = `Book ${info.testId}`;
  const at = path.join(BOARDS, "Tasks", `${title}.md`);
  made.push(at);
  const box = rows(page).locator('[data-dag-task-add="backlog"]');
  await box.fill(title);
  await box.press("Enter");
  await expect
    .poll(() => (fs.existsSync(at) ? fs.readFileSync(at, "utf8") : ""))
    .toMatch(
      new RegExp(`^---\\nkind: task\\nnumber: \\d+\\nstate: backlog\\nproject: ${called}\\n(id: [0-9a-z]{10}\\n)?---\\n$`),
    );
  await expect(taskRow(page, `Tasks/${title}`)).toBeVisible();
  await expect(lineWord(page, "progress")).toHaveAttribute("data-dag-fileline-progress", "0/2");
  expect(read("launch")).not.toContain(title);
});

test("a task finished on the page moves the progress without a reload, and its milestone folds and says what it holds", async ({
  page,
}) => {
  const project = write("launch", called, ["kind: project", "state: active", "milestones:", "  - Beta, 2099-01-05"]);
  member("done", "Collect the list", "done", "Beta");
  const last = member("last", "Fix the form", "todo", "Beta");
  const loose = member("loose", "Pick a date", "backlog");
  await openProject(page, project);
  const beta = group(page, "Beta");
  await expect(beta.locator("[data-dag-milestone-holds]")).toHaveText("1 of 2");
  await expect(group(page, "").locator(`[data-dag-task-row="${loose}"]`)).toBeVisible();
  await page.evaluate(() => Object.assign(window, { stayed: true }));

  await taskRow(page, last).locator("[data-dag-task-status]").click();
  await expect.poll(() => read("last")).toContain("\nstate: done\n");
  await expect(lineWord(page, "progress")).toHaveText("2 of 3 done");
  /* It folds once the toast that can undo the check has gone. */
  await expect(beta).toHaveAttribute("data-dag-milestone-folded", "", { timeout: 20_000 });
  await expect(beta.locator("[data-dag-milestone-holds]")).toHaveText("2 tasks");
  await expect(taskRow(page, last)).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);

  /* The heading opens it by the keyboard, and Display stops it folding by itself. */
  const twisty = beta.locator("[data-dag-milestone-twisty]");
  await twisty.focus();
  await page.keyboard.press("Enter");
  await expect(taskRow(page, last)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(taskRow(page, last)).toHaveCount(0);
  await page.locator("[data-dag-tasks-display-button]").click();
  const fold = page.locator("[data-dag-project-display] [data-dag-project-fold]");
  await fold.click();
  await expect(taskRow(page, last)).toBeVisible();
  await fold.click();
  await expect(taskRow(page, last)).toHaveCount(0);
});

test("the state, the target date and the milestones changed from the page are lines of the project's file", async ({ page }) => {
  const project = write("launch", called, ["kind: project", "state: planned"]);
  const task = member("copy", "Write the copy", "todo");
  await openProject(page, project);

  await lineWord(page, "project-state").click();
  await page.locator('[data-dag-projectbar-menu="state"] [data-dag-projectbar-state="active"]').click();
  await expect.poll(() => read("launch")).toContain("\nstate: active\n");
  await lineWord(page, "target").click();
  await page.locator('[data-dag-projectbar-menu="target"] [data-dag-task-menu-due="tomorrow"]').click();
  await expect.poll(() => read("launch")).toMatch(/\ntarget: \d{4}-\d{2}-\d{2}\n/);

  /* A milestone made from the foot of the rows, by the keyboard alone. */
  await rows(page).locator("[data-dag-milestone-add]").focus();
  await page.keyboard.press("Enter");
  const dialog = page.locator("[data-dag-milestone-dialog]");
  await expect(dialog.locator("[data-dag-milestone-name]")).toBeFocused();
  await page.keyboard.type("Beta");
  await dialog.locator("[data-dag-milestone-day]").fill("2099-01-05");
  await dialog.locator("[data-dag-milestone-save]").click();
  await expect.poll(() => read("launch")).toContain("\nmilestones:\n  - Beta, 2099-01-05\n");

  /* The task is put under it from its own menu, with S. */
  await taskRow(page, task).locator(".dag-tasks__title").focus();
  await page.keyboard.press("s");
  await page.locator('[data-dag-task-menu-milestone="Beta"]').click();
  await expect.poll(() => read("copy")).toContain("\nmilestone: Beta\n");
  await expect(group(page, "Beta").locator(`[data-dag-task-row="${task}"]`)).toBeVisible();

  /* Renamed from its heading's ⋯: the project's line, and the line of each task that named it. */
  await group(page, "Beta").locator("[data-dag-milestone-more]").click();
  await page.locator('[data-dag-milestone-menu] [data-dag-milestone-row="edit"]').click();
  await dialog.locator("[data-dag-milestone-name]").fill("Open beta");
  await dialog.locator("[data-dag-milestone-save]").click();
  await expect.poll(() => read("launch")).toContain("\n  - Open beta, 2099-01-05\n");
  await expect.poll(() => read("copy")).toContain("\nmilestone: Open beta\n");

  /* Removed, the task is in no milestone; Undo puts both back. */
  await group(page, "Open beta").locator("[data-dag-milestone-more]").click();
  await page.locator('[data-dag-milestone-menu] [data-dag-milestone-row="remove"]').click();
  await expect.poll(() => read("launch")).not.toContain("milestones:");
  await expect.poll(() => read("copy")).not.toContain("milestone:");
  await page.locator("[data-dag-tasks-notice-undo]").click();
  await expect.poll(() => read("launch")).toContain("\n  - Open beta, 2099-01-05\n");
  await expect.poll(() => read("copy")).toContain("\nmilestone: Open beta\n");
});

test("forty tasks are one page with one scroll, and the page fits a phone", async ({ page }) => {
  const project = write("launch", called, ["kind: project", "state: active", "target: 2099-01-02"]);
  const names = Array.from({ length: 40 }, (_, i) => member(`t${String(i).padStart(2, "0")}`, `Chore ${i}`, "todo"));
  await openProject(page, project);
  await expect(rows(page).locator("[data-dag-task-row]")).toHaveCount(names.length);
  /* The one scroller is the note's page: nothing among the rows scrolls on its own. */
  const nested = await rows(page).evaluate(
    (el) => [el, ...el.querySelectorAll("*")].filter((n) => /(auto|scroll)/.test(getComputedStyle(n).overflowY)).length,
  );
  expect(nested).toBe(0);
  const last = rows(page).locator('[data-dag-task-add="backlog"]');
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();

  /* J walks the rows from the page, and N goes to the New task row. */
  await page.keyboard.press("n");
  await expect(last).toBeFocused();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(taskRow(page, names[0]!)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.goto("/?tasks=projects");
  await expect(page.locator(`[data-dag-project-row="${project}"] [data-dag-project-progress]`)).toHaveText("0 of 40 done");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("a task open beside All tasks is not carried onto Projects", async ({ page }) => {
  const task = write("alone", `Water the plants ${folder}`, ["kind: task", "state: todo"]);
  await page.goto("/?tasks=1");
  await openSidebar(page);
  /* The list settles as the files are listed, and a row can move under a press (`task-beside.spec.ts`). */
  await expect(async () => {
    await page.locator(`[data-dag-task-open="${task}"]`).click();
    await expect(page.locator("[data-dag-taskbeside]")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
  await expect(detailsToggle(page)).toBeEnabled();
  await page.locator('[data-dag-sidebar-task-place="projects"]').click();
  await expect(page.locator('[data-dag-tasks-place="projects"]')).toBeVisible();
  await expect(page.locator("[data-dag-taskbeside]")).toHaveCount(0);
  await expect(detailsToggle(page)).toBeDisabled();
});
