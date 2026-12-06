import fs from "node:fs";
import path from "node:path";

import { BOARDS, openSearch } from "./boards";
import { lineWord } from "./fileline";
import { expect, test, type Page } from "./fixture";
import { filterTasks, openTaskFilter, shutTaskFilter, tasksLayout } from "./header";
import { pageMore } from "./more";
import { openSidebar } from "./sidebar";
import { plusWeeks, weekHolding } from "../src/note/week";

/**
 * Tasks. A task is a note whose frontmatter says `kind: task` (#716), and every
 * check here reads the **file**, because the whole of the feature is which two lines of it change.
 *
 * Each test writes its notes into a folder named for its test id, because the suite runs eight wide
 * over one `boards/` and the Tasks page lists every task in the vault: its filter, narrowed to that
 * folder, is how a test sees only its own.
 */

let folder = "";
let dir = "";
let problems: string[] = [];
/* A check that asks the server for a refusal makes Chromium print its 4xx; name that line here
   rather than letting it fail the console check. */
let expected: RegExp[] = [];
const made: string[] = [];

test.beforeEach(({ page }, info) => {
  folder = `e2e-task-${info.testId}`;
  dir = path.join(BOARDS, folder);
  fs.mkdirSync(dir, { recursive: true });
  problems = [];
  expected = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
});

test.afterEach(() => {
  /* Only the folder this test made, and only when it knows which: a cleanup matching an empty name
     would be every file in the vault (`CLAUDE.md`, *Things that will bite*). */
  if (folder) fs.rmSync(dir, { recursive: true, force: true });
  for (const f of made.splice(0)) fs.rmSync(f, { force: true });
  folder = "";
  expect(
    problems.filter((p) => !expected.some((r) => r.test(p))),
    "console output",
  ).toEqual([]);
});

const noteFile = (leaf: string) => path.join(dir, `${leaf}.note.md`);
const read = (leaf: string) => fs.readFileSync(noteFile(leaf), "utf8");

function write(leaf: string, title: string, lines: string[] = [], body = "What it is about.\n"): string {
  fs.writeFileSync(noteFile(leaf), `---\ntitle: ${JSON.stringify(title)}\n${lines.map((l) => `${l}\n`).join("")}---\n${body}`);
  return `${folder}/${leaf}`;
}

const day = (offset: number): string => {
  const at = new Date();
  at.setDate(at.getDate() + offset);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
};

async function ready(page: Page) {
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

/** Lock this browser before the page loads, the way `lock.spec.ts` does. */
async function lockFirst(page: Page) {
  await page.addInitScript(() => localStorage.setItem("dag:locked", "1"));
}

/** The Tasks page, narrowed to this test's folder, once its rows have arrived. */
async function tasksPage(page: Page, expectRow: string) {
  await page.goto("/?tasks=1");
  await filterTasks(page, folder);
  await expect(page.locator(`[data-dag-task-row="${expectRow}"], [data-dag-task-card="${expectRow}"]`)).toBeVisible({
    timeout: 15_000,
  });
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

test("a note of kind task is on the Tasks page, in its group, and one click on its mark checks it off", {
  tag: "@smoke",
}, async ({ page }) => {
  const late = write("late", "Send the invoice", ["kind: task", "state: todo", `due: ${day(-2)}`]);
  const doing = write("doing", "Ship the pricing page", ["kind: task", "state: in-progress", `due: ${day(1)}`]);
  const soon = write("soon", "Water the plants", ["kind: task", "state: todo", `due: ${day(0)}`]);
  const finished = write("finished", "Redraw the favicon", ["kind: task", "state: done", `due: ${day(-5)}`]);
  const plain = write("plain", "Meeting notes");
  await tasksPage(page, late);

  await expect(page.locator(`[data-dag-tasks-group="in-progress"] [data-dag-task-row="${doing}"]`)).toBeVisible();
  const row = page.locator(`[data-dag-tasks-group="todo"] [data-dag-task-row="${late}"]`);
  await expect(row).toContainText("Send the invoice");
  /* Past its date and not done, so its date says so; today's is marked too. */
  await expect(row.locator("[data-dag-task-due]")).toHaveAttribute("data-overdue", "");
  /* And says it in words, not only in its hue (#664): the row needs the person. */
  await expect(row.locator("[data-dag-task-due]")).toHaveText(/^Overdue, /);
  await expect(row).toHaveAttribute("data-needs", "");
  await expect(page.locator(`[data-dag-task-row="${soon}"] [data-dag-task-due]`)).toHaveAttribute("data-today", "");
  /* The count line says how many the filter leaves of the page's tasks, and how many of those are
     late (the vault holds the other tests' tasks too, so the total is whatever it is). */
  await expect(page.locator("[data-dag-tasks-count]")).toHaveText(/^4 of \d+ tasks, 1 overdue$/);
  /* Done and Cancelled fold to their headings in All tasks (#723): open Done to read a finished row.
     Its date carries no emphasis. */
  await expect(page.locator(`[data-dag-task-row="${finished}"]`)).toHaveCount(0);
  await page.locator('[data-dag-tasks-twisty="done"]').click();
  await expect(page.locator(`[data-dag-task-row="${finished}"] [data-dag-task-due]`)).toBeVisible();
  await expect(page.locator(`[data-dag-task-row="${finished}"] [data-dag-task-due]`)).not.toHaveAttribute("data-overdue", "");
  /* A plain note is not a task. */
  await expect(page.locator(`[data-dag-task-row="${plain}"]`)).toHaveCount(0);

  /* One click on the mark is done, and writes that one line — and the log's line for it, at the end (#717). */
  await row.locator("[data-dag-task-status]").click();
  await expect
    .poll(() => read("late"))
    .toMatch(
      new RegExp(
        `^---\\ntitle: "Send the invoice"\\nkind: task\\nnumber: \\d+\\nstate: done\\ndue: ${day(-2)}\\n---\\nWhat it is about\\.\\n\\n## Log\\n- \\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} {2}Todo to Done\\n$`,
      ),
    );
  /* The row stays where it was, done, until the toast goes — so Undo is where it happened. */
  await expect(row).toHaveAttribute("data-done", "");
  const toast = page.locator(`[data-dag-task-toast="${late}"]`);
  await expect(toast).toContainText("Send the invoice");
  await toast.locator("[data-dag-task-undo]").click();
  await expect.poll(() => read("late")).toContain("\nstate: todo\n");
  await expect(row).not.toHaveAttribute("data-done", "");

  /* The other statuses are in the row's menu, by a right-click. */
  await row.click({ button: "right", position: { x: 200, y: 10 } });
  await page.locator('[data-dag-task-menu-status="in-progress"]').click();
  await expect.poll(() => read("late")).toContain("\nstate: in-progress\n");
  await expect(page.locator(`[data-dag-tasks-group="in-progress"] [data-dag-task-row="${late}"]`)).toBeVisible();

  /* And by the key each one shows: 3 is Todo, after Inbox and Backlog. The row's `⋯` is there under the pointer. */
  await page.locator(`[data-dag-task-row="${late}"]`).hover();
  await page.locator(`[data-dag-task-more="${late}"]`).click();
  await expect(page.locator(`[data-dag-task-menu="${late}"]`)).toBeVisible();
  await page.keyboard.press("3");
  await expect.poll(() => read("late")).toContain("\nstate: todo\n");
  await expect(page.locator(`[data-dag-task-menu="${late}"]`)).toHaveCount(0);
});

test("a board card carries its priority, check items and due date, and the Order under Display orders each column", async ({
  page,
}) => {
  /* The order is a preference that follows the person: kept in this page (see the list's test). */
  await page.route("**/api/settings", (route) =>
    route.request().method() === "PUT" ? route.fulfill({ status: 200, body: "{}" }) : route.continue(),
  );
  const a = write("a", "Alpha", ["kind: task", "state: todo", "priority: low", `due: ${day(2)}`], "- [x] one\n- [ ] two\n");
  const b = write("b", "Bravo", ["kind: task", "state: todo", "priority: urgent"]);
  await tasksPage(page, a);
  await tasksLayout(page, "board");
  const card = page.locator(`[data-dag-task-card="${a}"]`);
  await expect(card.locator("[data-dag-task-priority]")).toHaveAttribute("data-dag-task-priority", "low");
  await expect(card.locator("[data-dag-task-items]")).toHaveAttribute("data-dag-task-items", "1/2");
  await expect(card.locator(".dag-tasks__card-due")).not.toBeEmpty();
  const column = () =>
    page
      .locator('[data-dag-tasks-column="todo"] [data-dag-task-card]')
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-dag-task-card")));
  /* By due date, soonest first and the undated last, until the Order row under Display says priority. */
  await expect.poll(column).toEqual([a, b]);
  await page.locator("[data-dag-tasks-display-button]").click();
  await page.locator("[data-dag-tasks-order-button]").click();
  await page.locator('[data-dag-tasks-order="priority"]').click();
  await page.keyboard.press("Escape");
  await expect.poll(column).toEqual([b, a]);
  await tasksLayout(page, "list");
});

test("a group's + presets the New task row to that status, and the pills write their lines into the new file", async ({
  page,
}, info) => {
  const anchor = write("anchor", "Something to wait for", ["kind: task", "state: todo"]);
  await tasksPage(page, anchor);
  const title = `Quick ${info.testId}`;
  /* A new task is a plain \`.md\` in the vault's Tasks folder, called its title verbatim (decisions 7 and 14, #716). */
  const file = path.join(BOARDS, "Tasks", `${title}.md`);
  made.push(file);
  await page.locator('[data-dag-tasks-group-add="in-progress"]').click();
  const box = page.locator('[data-dag-task-add="in-progress"]');
  await expect(box).toBeFocused();
  await expect(page.locator('[data-dag-task-new-status="in-progress"]')).toBeVisible();

  await page.locator("[data-dag-task-new-priority]").click();
  await page.locator('[data-dag-task-menu-priority="urgent"]').click();
  await page.locator("[data-dag-task-new-due]").click();
  await page.locator('[data-dag-task-menu-due="tomorrow"]').click();
  await box.fill(title);
  await box.press("Enter");
  await expect
    .poll(() => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : ""))
    .toMatch(
      new RegExp(
        `^---\\nkind: task\\nnumber: \\d+\\nstate: in-progress\\npriority: urgent\\ndue: ${day(1)}\\nid: [0-9a-z]{10}\\n---\\n$`,
      ),
    );
  /* The box is empty for the next one, the pills as they were, and the page is where it was. */
  await expect(box).toHaveValue("");
  await expect(page.locator('[data-dag-task-new-priority="urgent"]')).toBeVisible();
  await expect(page).toHaveURL(/tasks=1/);
});

test("the New task row: N puts the caret in it, Enter makes the task and tints it where it lands, Escape clears, and whitespace does nothing", async ({
  page,
}) => {
  const anchor = write("anchor", "Something to wait for", ["kind: task", "state: todo"]);
  await tasksPage(page, anchor);
  const row = page.locator('[data-dag-task-add-row="inbox"]');
  const box = page.locator('[data-dag-task-add="inbox"]');
  await expect(box).toHaveAttribute("placeholder", "New task");
  await expect(box).toHaveAttribute("aria-label", "New task in Inbox: type a title and press Enter");

  /* The `+` is inside the row's label, so pressing it focuses the box it belongs to. */
  await row.locator("svg").click();
  await expect(box).toBeFocused();
  /* Escape leaves it, and N comes back to it. */
  await box.press("Escape");
  await expect(box).not.toBeFocused();
  await page.keyboard.press("n");
  await expect(box).toBeFocused();

  /* Whitespace alone is not a title. */
  await box.fill("   ");
  await box.press("Enter");
  await expect(box).toHaveValue("   ");

  const leaf = `quick-add-${Date.now()}`;
  const file = path.join(BOARDS, "Tasks", `${leaf}.md`);
  made.push(file);
  /* The page was narrowed to this test's folder; a quick add makes at the top level, so widen it. */
  await filterTasks(page, "");
  await box.fill(leaf);
  await box.press("Enter");
  await expect
    .poll(() => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : ""))
    .toMatch(/^---\nkind: task\nnumber: \d+\nstate: inbox\nid: [0-9a-z]{10}\n---\n$/);
  await expect(box).toHaveValue("");
  await expect(box).toBeFocused();
  await expect(page.locator(`[data-dag-tasks-group="inbox"] [data-dag-task-row="Tasks/${leaf}"]`)).toBeVisible();

  /* Escape clears what is in the box and makes nothing. */
  const escaped = `escaped-${Date.now()}`;
  await box.fill(escaped);
  await box.press("Escape");
  await expect(box).toHaveValue("");
  expect(fs.existsSync(path.join(BOARDS, "Tasks", `${escaped}.md`))).toBe(false);
});

test("the New task dialog makes a task with a description, keeps itself open for the next one, and Create and open opens it", async ({
  page,
}, info) => {
  const anchor = write("anchor", "Something to wait for", ["kind: task", "state: todo"]);
  await tasksPage(page, anchor);
  const first = `Dialog ${info.testId}`;
  const second = `Opened ${info.testId}`;
  for (const t of [first, second]) made.push(path.join(BOARDS, "Tasks", `${t}.md`));

  /* C opens it, the caret in the title. */
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("c");
  const dialog = page.locator("[data-dag-task-dialog]");
  const title = page.locator("[data-dag-task-dialog-title]");
  await expect(title).toBeFocused();
  await title.fill(first);
  await page.locator("[data-dag-task-dialog-description]").fill("Why it matters.\n\n- [ ] one step");
  await page.locator("[data-dag-task-dialog-priority]").click();
  await page.keyboard.press("2");
  await expect(page.locator('[data-dag-task-dialog-priority="high"]')).toBeVisible();
  await page.locator("[data-dag-task-dialog-keep]").check();
  await title.press("Enter");
  await expect
    .poll(() =>
      fs.existsSync(path.join(BOARDS, "Tasks", `${first}.md`))
        ? fs.readFileSync(path.join(BOARDS, "Tasks", `${first}.md`), "utf8")
        : "",
    )
    .toMatch(
      /^---\nkind: task\nnumber: \d+\nstate: inbox\npriority: high\nid: [0-9a-z]{10}\n---\nWhy it matters\.\n\n- \[ \] one step\n$/,
    );
  /* Kept open: the title and description are clean, the pills as they were. */
  await expect(title).toHaveValue("");
  await expect(page.locator("[data-dag-task-dialog-description]")).toHaveValue("");
  await expect(page.locator('[data-dag-task-dialog-priority="high"]')).toBeVisible();

  /* *Create and open* opens it as a press on its row does: beside the list (#727). */
  await title.fill(second);
  await page.locator("[data-dag-task-dialog-open]").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("[data-dag-taskbeside]")).toBeVisible();
  await expect(page).toHaveURL(/tasks=1/);
  await expect(page.locator("[data-dag-taskbeside] [data-dag-fileline-priority]")).toHaveAttribute(
    "data-dag-fileline-priority",
    "high",
  );
});

test("a refused create keeps the title, and the lock's pill is what says why", async ({ page }) => {
  const anchor = write("anchor", "Something to wait for", ["kind: task", "state: todo"]);
  const leaf = `locked-${Date.now()}`;
  const file = path.join(BOARDS, "Tasks", `${leaf}.md`);
  await lockFirst(page);
  await tasksPage(page, anchor);
  const box = page.locator('[data-dag-task-add="inbox"]');
  await box.fill(leaf);
  await box.press("Enter");

  /* The top bar's pill shakes — its Unlock is beside it — and no second notice opens. */
  const pill = page.locator("[data-dag-readonly-pill]");
  await expect(pill).toHaveAttribute("data-dag-readonly-shake", "");
  await expect(page.locator("[data-dag-readonly-unlock]")).toBeVisible();
  await expect(box).toHaveValue(leaf);
  expect(fs.existsSync(file)).toBe(false);

  /* Unlocking from the pill makes the title that was kept. */
  await page.locator("[data-dag-readonly-unlock]").click();
  await expect(page.locator("[data-dag-readonly]")).toHaveCount(0);
  made.push(file);
  await box.focus();
  await box.press("Enter");
  await expect.poll(() => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "")).toMatch(/\nstate: inbox\n/);
  await expect(box).toHaveValue("");

  /* A server refusal is the capture's toast (#850): *Not made: <title>. <why>* with *Try again*, and
     the title stays in the row to be changed and retried. */
  await page.route(/\/__board\/create(?:\?|$)/, (route) =>
    route.fulfill({
      status: 400,
      contentType: "application/json",
      body: JSON.stringify({ error: "The vault is read only." }),
    }),
  );
  expected.push(/status of 400/);
  await box.fill("A refused title");
  await box.press("Enter");
  const problem = page.locator("[data-dag-caught-refused]");
  await expect(problem).toHaveAttribute("role", "alert");
  await expect(problem).toContainText("Not made: A refused title. The vault is read only.");
  await expect(problem.locator("[data-dag-caught-retry]")).toBeVisible();
  await expect(page.locator("[data-dag-task-add-problem]")).toHaveCount(0);
  await expect(box).toHaveValue("A refused title");
  /* Try again makes it once the server will. */
  await page.unroute(/\/__board\/create(?:\?|$)/);
  const refused = path.join(BOARDS, "Tasks", "A refused title.md");
  expect(fs.existsSync(refused)).toBe(false);
  await problem.locator("[data-dag-caught-retry]").click();
  await expect(problem).toHaveCount(0);
  await expect.poll(() => fs.existsSync(refused)).toBe(true);
  made.push(refused);
  await expect(box).toHaveValue("");
});

test("a task's own page sets its state and its date through the note's save, gives it its number, logs the change, and Turn into a note makes it a note", async ({
  page,
}) => {
  const name = write("own", "Plan the launch", ["kind: task", "state: todo"], "The launch plan.\n\n- [ ] book the room\n");
  await page.goto(`/?note=${name}`);
  await ready(page);
  const bar = page.locator("[data-dag-taskbar]");
  await expect(bar).toHaveAttribute("data-dag-taskbar", "todo");

  /* The state is a menu in the panel; the mark beside the title is the same checkbox as a row's. The
     first change gives a task written by hand its number, on the line under its kind (#716). */
  await expect(bar.locator("[data-dag-taskbar-number]")).toHaveCount(0);
  await bar.locator("[data-dag-taskbar-status]").click();
  await page.locator('[data-dag-task-menu-status="in-progress"]').click();
  /* Once the save has landed, the log's line is added at the end, and nothing else moves (#717). */
  await expect
    .poll(() => read("own"))
    .toMatch(
      /^---\ntitle: "Plan the launch"\nkind: task\nnumber: \d+\nstate: in-progress\n---\nThe launch plan\.\n\n- \[ \] book the room\n\n## Log\n- \d{4}-\d{2}-\d{2} \d{2}:\d{2} {2}Todo to In progress\n$/,
    );
  const number = /\nnumber: (\d+)\n/.exec(read("own"))![1]!;
  const log = read("own").slice(read("own").indexOf("\n## Log\n"));
  /* The page adopts the line like any outside write: a row of the log under the text, never the
     editor's (#727). */
  await expect(page.locator("[data-dag-tasklog-line]").last()).toContainText("Todo to In progress");
  await expect(page.locator(".bn-editor")).not.toContainText("Todo to In progress");
  await expect(bar.locator("[data-dag-taskbar-number]")).toHaveText(`#${number}`);
  await bar.locator("[data-dag-taskbar-due]").fill(day(3));
  await expect.poll(() => read("own")).toContain(`\nstate: in-progress\ndue: ${day(3)}\n---\n`);
  await page.locator("[data-dag-taskbar-clear-due]").click();
  await expect.poll(() => read("own")).not.toContain("due:");
  /* A date is no line in the log. */
  expect(read("own").endsWith(log)).toBe(true);

  /* The way back is the top bar's `⋯`, *Turn into a note* (#721), not a word among the values. It
     takes the kind line alone: the rest stays, unread, for the way back (T3.4). */
  await pageMore(page, "data-dag-taskbar-untask");
  await expect
    .poll(() => read("own"))
    .toBe(
      `---\ntitle: "Plan the launch"\nnumber: ${number}\nstate: in-progress\n---\nThe launch plan.\n\n- [ ] book the room\n${log}`,
    );
  await expect(bar).toHaveCount(0);
  /* And the top bar's `⋯` offers the way back, *Turn into a task*, to the state and the number it
     had: the kind line goes back where it was, so the file is the same, byte for byte (#721). */
  await pageMore(page, "data-dag-note-make-task");
  await expect
    .poll(() => read("own"))
    .toBe(
      `---\ntitle: "Plan the launch"\nkind: task\nnumber: ${number}\nstate: in-progress\n---\nThe launch plan.\n\n- [ ] book the room\n${log}`,
    );
  await expect(page.locator('[data-dag-taskbar="in-progress"]')).toBeVisible();
  await page.locator(".dag-note-view__mark [data-dag-task-status]").click();
  await expect.poll(() => read("own")).toContain(`\nkind: task\nnumber: ${number}\nstate: done\n---\n`);
  await expect.poll(() => read("own")).toMatch(/\n- \d{4}-\d{2}-\d{2} \d{2}:\d{2} {2}In progress to Done\n$/);
  /* Every line above it is as it was. */
  expect(read("own")).toContain(log);
});

test("a week and a day: carried over and left this week are read, never written, overdue says its date, and the page plans both", async ({
  page,
}) => {
  /* Weeks start on Monday until Settings says otherwise; today is this machine's, as `day` is. */
  const thisWeek = weekHolding(day(0), 1);
  const carried = write("carried", "Reply to beta feedback", ["kind: task", "state: todo", `week: ${plusWeeks(thisWeek, -2)}`]);
  const late = write("late", "Fix the export", ["kind: task", "state: todo", `due: ${day(-3)}`]);
  /* A pick from yesterday, in this week's plan: left this week today. */
  const left = write("left", "Send the release note", ["kind: task", "state: todo", `week: ${thisWeek}`, `day: ${day(-1)}`]);
  const before = { carried: read("carried"), left: read("left") };
  await tasksPage(page, carried);

  await expect(page.locator(`[data-dag-task-row="${carried}"] [data-dag-task-plan]`)).toHaveAttribute(
    "data-dag-task-plan",
    "carried",
  );
  await expect(page.locator(`[data-dag-task-row="${carried}"] [data-dag-task-plan]`)).toHaveText("Carried 2 weeks");
  await expect(page.locator(`[data-dag-task-row="${left}"] [data-dag-task-plan]`)).toHaveText("Left this week");
  await expect(page.locator(`[data-dag-task-row="${late}"] [data-dag-task-due]`)).toHaveText(/^Overdue, /);
  /* Worked out from the lines and today: neither file was written. */
  expect(read("carried")).toBe(before.carried);
  expect(read("left")).toBe(before.left);

  /* The task's page: the week from its menu, then today as its day, then no week, which is no day. */
  await page.goto(`/?note=${late}`);
  await ready(page);
  const bar = page.locator("[data-dag-taskbar]");
  await bar.locator("[data-dag-taskbar-week]").click();
  await page.locator('[data-dag-task-menu-week="this"]').click();
  await expect.poll(() => read("late")).toContain(`\nweek: ${thisWeek}\n---\n`);
  await bar.locator("[data-dag-taskbar-day]").click();
  await page.locator('[data-dag-task-menu-day="today"]').click();
  await expect.poll(() => read("late")).toContain(`\nweek: ${thisWeek}\nday: ${day(0)}\n---\n`);
  await expect(bar.locator("[data-dag-taskbar-plan]")).toHaveText("Today");
  await bar.locator("[data-dag-taskbar-week]").click();
  await page.locator('[data-dag-task-menu-week="none"]').click();
  await expect.poll(() => read("late")).not.toMatch(/\n(week|day):/);
  /* The log says the week came and went (#717), and nothing for the day picked inside it. */
  await expect
    .poll(() => read("late"))
    .toMatch(
      /\n## Log\n- [\d-]+ [\d:]+ {2}Planned for the week of [^\n]+\n- [\d-]+ [\d:]+ {2}Taken out of the week of [^\n]+\n$/,
    );
});

test("a task's page: its properties beside the text, what links here, its project line, the panel folded, and the steps through the list", async ({
  page,
}, info) => {
  write("step-a", "Alpha step", ["kind: task", "state: todo", `due: ${day(1)}`]);
  const b = write("step-b", "Beta step", ["kind: task", "state: todo", `due: ${day(2)}`], "Why.\n\n- [x] one\n- [ ] two\n");
  fs.mkdirSync(path.join(dir, "proj"), { recursive: true });
  const project = `${folder}/proj/launch`;
  /* A project's name is the vault's to hold once (#719): this test's is its own. */
  const called = `Launch ${info.testId}`;
  fs.writeFileSync(path.join(dir, "proj", "launch.note.md"), `---\ntitle: "${called}"\nkind: project\nstate: active\n---\n`);
  const id = await idOf(page, b);
  write("linker", "Plans", [], `See [Beta](dag:${id}).\n`);

  /* From the Tasks page, so the steps are the order it drew: Alpha, then Beta. */
  await tasksPage(page, b);
  /* A press opens it beside the list (#727); its corner's *Open as a page* opens its page, in a tab. */
  await page.locator(`[data-dag-task-open="${b}"]`).click();
  await page.locator("[data-dag-taskbeside-page]").click();
  await ready(page);
  await expect(page.locator("[data-dag-taskstep-at]")).toHaveText("2 of 2");
  const panel = page.locator("[data-dag-details]");
  await expect(panel.locator('[data-dag-taskbar-items="1/2"]')).toContainText("1 of 2");
  await expect(panel.locator("[data-dag-taskbar-distance]")).toHaveText("2 days left");
  await expect(panel.locator("[data-dag-linked-from-row]")).toContainText("Plans", { timeout: 15_000 });

  /* Folded, remembered, and back: the property line under the title stays either way (#679). */
  await expect(lineWord(page, "status")).toBeVisible();
  await page.locator("[data-dag-taskpanel-toggle]").click();
  await expect(panel).toHaveCount(0);
  await expect(lineWord(page, "status")).toHaveAttribute("data-dag-fileline-status", "todo");
  await page.locator("[data-dag-taskpanel-toggle]").click();
  await expect(panel).toBeVisible();

  /* The step before is Alpha. */
  await page.locator("[data-dag-taskstep-prev]").click();
  await expect(page.locator("[data-dag-taskstep-at]")).toHaveText("1 of 2");
  await expect(page).toHaveURL(/step-a/);

  /* A project is a line (#719): choosing one writes `project:`, and the file stays where it is. */
  await page.locator("[data-dag-taskbar-project]").click();
  await page.locator(`[data-dag-task-menu-project="${project}"]`).click();
  await expect.poll(() => read("step-a")).toContain(`\nstate: todo\ndue: ${day(1)}\nproject: ${called}\n`);
  expect(fs.existsSync(path.join(dir, "proj", "step-a.note.md"))).toBe(false);
  await expect(page).toHaveURL(/step-a/);
  await expect(page.locator("[data-dag-taskbar-project]")).toHaveAttribute("data-dag-taskbar-project", project);
  /* The line put the task in a project, and its log says so (#717). */
  await expect
    .poll(() => read("step-a"))
    .toMatch(new RegExp(`\\n## Log\\n- \\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} {2}Moved to ${called}\\n$`));
});

test("a priority is set from the row's mark, from its menu's keys and from the task's page, and a plain note keeps it unread", async ({
  page,
}) => {
  const name = write("pri", "Fix the leak", ["kind: task", "state: todo"]);
  await tasksPage(page, name);
  const row = page.locator(`[data-dag-task-row="${name}"]`);
  const mark = row.locator("[data-dag-task-priority]");
  await expect(mark).toHaveAttribute("data-dag-task-priority", "none");

  await mark.click();
  await page.locator('[data-dag-task-menu-priority="high"]').click();
  await expect.poll(() => read("pri")).toContain("\nstate: todo\npriority: high\n---\n");
  await expect(mark).toHaveAttribute("data-dag-task-priority", "high");

  /* The menu's keys: 1 is Urgent, 0 is none. */
  await mark.click();
  await page.keyboard.press("1");
  await expect.poll(() => read("pri")).toContain("\npriority: urgent\n");
  await mark.click();
  await page.keyboard.press("0");
  await expect.poll(() => read("pri")).not.toContain("priority:");
  await expect(mark).toHaveAttribute("data-dag-task-priority", "none");

  /* The task's own page: the same menu, through the note's save. */
  await page.goto(`/?note=${name}`);
  await ready(page);
  await page.locator("[data-dag-taskbar-priority]").click();
  await page.locator('[data-dag-task-menu-priority="low"]').click();
  await expect
    .poll(() => read("pri"))
    .toMatch(/^---\ntitle: "Fix the leak"\nkind: task\nnumber: \d+\nstate: todo\npriority: low\n---\nWhat it is about\.\n$/);
  await expect(page.locator("[data-dag-taskbar-priority]")).toHaveAttribute("data-dag-taskbar-priority", "low");

  /* Turn into a note takes the kind line alone: the priority stays with the state, unread, for the way back. */
  await pageMore(page, "data-dag-taskbar-untask");
  await expect
    .poll(() => read("pri"))
    .toMatch(/^---\ntitle: "Fix the leak"\nnumber: \d+\nstate: todo\npriority: low\n---\nWhat it is about\.\n$/);
  await expect(page.locator("[data-dag-taskbar]")).toHaveCount(0);
});

test("the list's Order, Display and Filter, the keys, and the bar that changes every selected task", async ({ page }) => {
  /* The display is a preference that follows the person: kept in this page, so another test's list
     running beside this one is not regrouped under it. */
  await page.route("**/api/settings", (route) =>
    route.request().method() === "PUT" ? route.fulfill({ status: 200, body: "{}" }) : route.continue(),
  );
  const a = write("a", "Alpha", ["kind: task", "state: todo", "priority: low", `due: ${day(3)}`]);
  const b = write("b", "Bravo", ["kind: task", "state: todo", "priority: urgent"]);
  const c = write("c", "Charlie", ["kind: task", "state: todo", `due: ${day(1)}`]);
  await tasksPage(page, a);
  const order = () =>
    page
      .locator('[data-dag-tasks-group="todo"] [data-dag-task-row]')
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-dag-task-row")));

  /* Grouped by status and ordered by due date, soonest first, until somebody says otherwise. */
  await expect.poll(order).toEqual([c, a, b]);
  /* The order is a row of Display (#668), opening the same menu it opened as a button of its own. */
  await page.locator("[data-dag-tasks-display-button]").click();
  await page.locator("[data-dag-tasks-order-button]").click();
  await page.locator('[data-dag-tasks-order="priority"]').click();
  await expect.poll(order).toEqual([b, a, c]);
  await page.locator('[data-dag-tasks-order-dir="last"]').click();
  await expect.poll(order).toEqual([a, b, c]);
  await page.locator('[data-dag-tasks-order="title"]').click();
  await expect.poll(order).toEqual([a, b, c]);
  await page.keyboard.press("Escape");

  /* Display: grouped by priority, and a column switched off. */
  await page.locator("[data-dag-tasks-display-button]").click();
  await page.locator('[data-dag-tasks-group-by="priority"]').click();
  await page.locator('[data-dag-tasks-column-toggle="items"]').click();
  await page.keyboard.press("Escape");
  await expect(page.locator(`[data-dag-tasks-group="urgent"] [data-dag-task-row="${b}"]`)).toBeVisible();
  await expect(page.locator(`[data-dag-tasks-group="none"] [data-dag-task-row="${c}"]`)).toBeVisible();
  await expect(page.locator("[data-dag-tasks]")).toHaveAttribute("data-hide-items", "");
  await page.locator("[data-dag-tasks-display-button]").click();
  await page.locator('[data-dag-tasks-group-by="status"]').click();
  await page.locator('[data-dag-tasks-column-toggle="items"]').click();
  await page.keyboard.press("Escape");

  /* Filter: a field, a value with its count, a chip that clears it — all inside the header's Filter card. */
  await openTaskFilter(page);
  await page.locator("[data-dag-tasks-filter-button]").click();
  await page.locator('[data-dag-tasks-filter-field="priority"]').click();
  await page.locator('[data-dag-tasks-filter-value="priority:urgent"]').click();
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-dag-tasks-chip="priority"]')).toContainText("Urgent");
  await expect(page.locator(`[data-dag-task-row="${a}"]`)).toHaveCount(0);
  await expect(page.locator(`[data-dag-task-row="${b}"]`)).toBeVisible();
  await page.locator('[data-dag-tasks-chip-clear="priority"]').click();
  await expect(page.locator(`[data-dag-task-row="${a}"]`)).toBeVisible();
  await shutTaskFilter(page);

  /* The keys: X selects, J walks, and the bar's priority menu changes every selected task. */
  await page.locator(`[data-dag-task-open="${a}"]`).focus();
  await page.keyboard.press("x");
  await page.keyboard.press("j");
  await page.keyboard.press("x");
  await expect(page.locator(`[data-dag-task-row="${a}"]`)).toHaveAttribute("data-selected", "");
  await expect(page.locator(`[data-dag-task-row="${b}"]`)).toHaveAttribute("data-selected", "");
  await expect(page.locator("[data-dag-tasks-bulk-count]")).toHaveAttribute("data-dag-tasks-bulk-count", "2");
  await page.locator('[data-dag-tasks-bulk-action="priority"]').click();
  await page.keyboard.press("3");
  await expect.poll(() => read("a")).toContain("\npriority: medium\n");
  await expect.poll(() => read("b")).toContain("\npriority: medium\n");
  await page.locator("[data-dag-tasks-bulk-clear]").click();
  await expect(page.locator("[data-dag-tasks-bulk]")).toHaveCount(0);

  /* S then a number sets the state of the row with the focus (4 is In progress); Ctrl+Enter checks it
     off; D its date. */
  await page.locator(`[data-dag-task-open="${c}"]`).focus();
  await page.keyboard.press("s");
  await page.keyboard.press("4");
  await expect.poll(() => read("c")).toContain("\nstate: in-progress\n");
  await page.locator(`[data-dag-task-open="${c}"]`).focus();
  await page.keyboard.press("d");
  await page.locator('[data-dag-task-menu-due="today"]').click();
  await expect.poll(() => read("c")).toContain(`\ndue: ${day(0)}\n`);
  await page.locator(`[data-dag-task-open="${c}"]`).focus();
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => read("c")).toContain("\nstate: done\n");

  /* Ctrl-click selects without opening; Move to trash takes the file, and Undo brings it back. */
  await page.locator(`[data-dag-task-open="${a}"]`).click({ modifiers: ["Control"] });
  await expect(page).toHaveURL(/tasks=1/);
  await page.locator('[data-dag-tasks-bulk-action="trash"]').click();
  await expect.poll(() => fs.existsSync(noteFile("a"))).toBe(false);
  await page.locator("[data-dag-tasks-notice-undo]").click();
  await expect.poll(() => fs.existsSync(noteFile("a"))).toBe(true);
});

test("a row's states are each told by their own means, not by hue: a tick, an outline, a ring, words, a quiet name", async ({
  page,
}) => {
  const a = write("states-a", "Plan the offsite", ["kind: task", "state: todo", `due: ${day(4)}`]);
  const b = write("states-b", "Pay the venue", ["kind: task", "state: todo", `due: ${day(-3)}`]);
  const c = write("states-c", "Book the train", ["kind: task", "state: todo"]);
  const d = write("states-d", "Hire a band", ["kind: task", "state: cancelled"]);
  await tasksPage(page, a);
  const row = (name: string) => page.locator(`[data-dag-task-row="${name}"]`);
  const look = (name: string) =>
    row(name).evaluate((el) => {
      const s = getComputedStyle(el);
      const title = getComputedStyle(el.querySelector("[data-dag-task-open]")!);
      const date = el.querySelector("[data-dag-task-slot=date] > *");
      const tick = el.querySelector("[data-dag-listrow-tick]");
      return {
        shadow: s.boxShadow,
        fill: s.backgroundColor,
        weight: title.fontWeight,
        dateWeight: date ? getComputedStyle(date).fontWeight : "",
        line: title.textDecorationLine,
        tick: tick ? getComputedStyle(tick).color : "",
      };
    });
  const rest = await look(a);

  /* Needs you: the words *Overdue*, heavy, and nothing else in the row (#723) — the title stays
     regular, as every other title and date in the list does. */
  await expect(row(b).locator("[data-dag-task-due]")).toHaveText(/^Overdue, /);
  const late = await look(b);
  expect(Number(late.dateWeight)).toBeGreaterThan(Number(rest.dateWeight));
  expect(late.weight).toBe(rest.weight);

  /* Selected as one of several: a tick, a fill and an outline, with nothing else changed. Current
     is grey and weight; selected is the accent (#683), so the outline and the tick wear it. */
  const accent = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--dag-color-accent)";
    document.body.append(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  });
  await page.locator(`[data-dag-task-open="${a}"]`).click({ modifiers: ["Control"] });
  await expect(row(a).locator("[data-dag-listrow-tick]")).toBeVisible();
  const picked = await look(a);
  expect(picked.shadow).not.toBe("none");
  expect(picked.shadow).toContain(accent);
  expect(picked.tick).toBe(accent);
  expect(picked.fill).not.toBe(rest.fill);

  /* Focus from the keyboard: the one ring, on the row, inside it — and the selection still shows. */
  /* Ordered by due date, the overdue one is the row above. */
  await page.locator(`[data-dag-task-open="${a}"]`).focus();
  await page.keyboard.press("k");
  await expect(page.locator(`[data-dag-task-open="${b}"]`)).toBeFocused();
  const ringed = await look(b);
  expect(ringed.shadow).toContain("inset");
  expect(ringed.shadow).not.toBe(picked.shadow);
  await expect(row(a).locator("[data-dag-listrow-tick]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row(a)).not.toHaveAttribute("data-selected", "");

  /* Done: the name quiet, with no line through it. */
  await row(c).locator("[data-dag-task-status]").click();
  await expect(row(c)).toHaveAttribute("data-done", "");
  expect((await look(c)).line).toBe("none");

  /* Cancelled (#716) is finished as done is: quiet, no line through it, and its own mark (struck).
     All tasks folds it to its heading until it is opened (#723). */
  await page.locator('[data-dag-tasks-twisty="cancelled"]').click();
  await expect(row(d)).toHaveAttribute("data-done", "");
  await expect(row(d).locator("[data-dag-task-status]")).toHaveAttribute("data-dag-task-status", "cancelled");
  expect((await look(d)).line).toBe("none");
});

test("All tasks puts what needs you first, and folds Done and Cancelled to a heading that says how many it holds", async ({
  page,
}) => {
  const back = write("all-back", "Read the draft", ["kind: task", "state: in-review"]);
  const doing = write("all-doing", "Ship the pricing page", ["kind: task", "state: in-progress"]);
  const next = write("all-next", "Write the copy", ["kind: task", "state: todo", `due: ${day(2)}`]);
  const late = write("all-late", "Send the invoice", ["kind: task", "state: todo", `due: ${day(-2)}`]);
  const done1 = write("all-done1", "Book the room", ["kind: task", "state: done"]);
  write("all-done2", "Pay the hosting", ["kind: task", "state: done"]);
  const gone = write("all-gone", "Hire a band", ["kind: task", "state: cancelled"]);
  await tasksPage(page, back);

  /* The states in the order that needs the person first (#723, T5.0). */
  await expect
    .poll(() =>
      page.locator("[data-dag-tasks-group]").evaluateAll((els) => els.map((e) => e.getAttribute("data-dag-tasks-group"))),
    )
    .toEqual(["in-review", "in-progress", "todo", "inbox", "backlog", "done", "cancelled"]);
  await expect(page.locator(`[data-dag-tasks-group="in-progress"] [data-dag-task-row="${doing}"]`)).toBeVisible();
  /* The overdue task is first in Todo. */
  await expect
    .poll(() =>
      page
        .locator('[data-dag-tasks-group="todo"] [data-dag-task-row]')
        .evaluateAll((els) => els.map((e) => e.getAttribute("data-dag-task-row"))),
    )
    .toEqual([late, next]);

  /* What came back says *Waiting for you*, heavy: it needs the person. */
  const waiting = page.locator(`[data-dag-task-row="${back}"] [data-dag-task-waiting]`);
  await expect(waiting).toHaveText("Waiting for you");
  await expect(page.locator(`[data-dag-task-row="${back}"]`)).toHaveAttribute("data-needs", "");
  expect(Number(await waiting.evaluate((el) => getComputedStyle(el).fontWeight))).toBeGreaterThanOrEqual(600);
  /* And nothing else is heavy: no title, and no date that has not passed. */
  const titles = await page
    .locator("[data-dag-task-open]")
    .evaluateAll((els) => els.map((e) => Number(getComputedStyle(e).fontWeight)));
  expect(Math.max(...titles)).toBeLessThan(600);
  expect(
    Number(
      await page.locator(`[data-dag-task-row="${next}"] [data-dag-task-due]`).evaluate((el) => getComputedStyle(el).fontWeight),
    ),
  ).toBeLessThan(600);

  /* Done and Cancelled are folded, each heading saying how many it holds. */
  const doneHead = page.locator('[data-dag-tasks-twisty="done"]');
  const goneHead = page.locator('[data-dag-tasks-twisty="cancelled"]');
  await expect(doneHead).toHaveAttribute("aria-expanded", "false");
  await expect(doneHead).toContainText("Done");
  await expect(doneHead.locator(".dag-tasks__n")).toHaveText("2");
  await expect(goneHead).toHaveAttribute("aria-expanded", "false");
  await expect(goneHead.locator(".dag-tasks__n")).toHaveText("1");
  await expect(page.locator(`[data-dag-task-row="${done1}"]`)).toHaveCount(0);

  /* The pointer opens and folds one. */
  await doneHead.click();
  await expect(doneHead).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(`[data-dag-tasks-group="done"] [data-dag-task-row="${done1}"]`)).toBeVisible();
  await doneHead.click();
  await expect(page.locator(`[data-dag-task-row="${done1}"]`)).toHaveCount(0);

  /* So does the keyboard, with the ring on the heading. */
  await goneHead.focus();
  await page.keyboard.press("Enter");
  await expect(goneHead).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(`[data-dag-tasks-group="cancelled"] [data-dag-task-row="${gone}"]`)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(goneHead).toHaveAttribute("aria-expanded", "false");
});

test("a row's three slots keep their place: every date starts at one x, an empty slot keeps its room, and 390px keeps the date", async ({
  page,
}) => {
  const a = write("slot-a", "Plan the offsite", ["kind: task", "state: todo", "priority: high", `due: ${day(4)}`]);
  const b = write("slot-b", "Pay the venue", ["kind: task", "number: 97231", "state: todo", `due: ${day(-3)}`]);
  const c = write("slot-c", "Read the contract", ["kind: task", "state: in-review"]);
  const d = write("slot-d", "Book the train", ["kind: task", "state: in-progress", "priority: low"]);
  await tasksPage(page, a);
  const names = [a, b, c, d];
  const left = (slot: string) =>
    Promise.all(
      names.map((n) =>
        page
          .locator(`[data-dag-task-row="${n}"] [data-dag-task-slot="${slot}"]`)
          .evaluate((el) => el.getBoundingClientRect().left),
      ),
    );
  /* The date slot starts at one x down the list, filled or empty, and so does the priority's. */
  for (const slot of ["project", "priority", "date"]) {
    const xs = await left(slot);
    expect(new Set(xs.map((x) => Math.round(x))).size, slot).toBe(1);
  }
  /* The words in it start at its left edge, so every date starts together. */
  const words = await Promise.all(
    [a, b].map((n) =>
      page.locator(`[data-dag-task-row="${n}"] [data-dag-task-due]`).evaluate((el) => el.getBoundingClientRect().left),
    ),
  );
  expect(Math.round(words[0]!)).toBe(Math.round(words[1]!));
  await expect(page.locator(`[data-dag-task-row="${a}"] [data-dag-task-slot="priority"]`)).toContainText("High");

  /* At 390px a row keeps its mark, its number, its title and its date; the project and priority go. */
  await page.setViewportSize({ width: 390, height: 800 });
  const row = page.locator(`[data-dag-task-row="${b}"]`);
  await expect(row.locator("[data-dag-task-status]")).toBeVisible();
  await expect(row.locator("[data-dag-task-number]")).toHaveText("#97231");
  await expect(row.locator("[data-dag-task-number]")).toBeVisible();
  await expect(row.locator("[data-dag-task-open]")).toBeVisible();
  await expect(row.locator("[data-dag-task-due]")).toBeVisible();
  await expect(row.locator("[data-dag-task-due]")).toBeInViewport({ ratio: 1 });
  await expect(row.locator('[data-dag-task-slot="priority"]')).toBeHidden();
  await expect(row.locator('[data-dag-task-slot="project"]')).toBeHidden();
});

test("the seven state marks, at a row's size and in one colour with the colour taken out, are each told from the other six", async ({
  page,
}) => {
  const name = write("marks", "Cut the release", ["kind: task", "state: todo"]);
  await tasksPage(page, name);
  /* The status menu draws all seven; copy them into one strip, every one in the same ink and greyscale,
     so nothing but the shape is left to tell them apart. */
  await page.locator(`[data-dag-task-row="${name}"]`).click({ button: "right", position: { x: 200, y: 10 } });
  const states = ["inbox", "backlog", "todo", "in-progress", "in-review", "done", "cancelled"];
  for (const s of states) await expect(page.locator(`[data-dag-task-menu-status="${s}"] .dag-task-glyph`)).toBeVisible();
  await page.evaluate((all) => {
    const strip = document.createElement("div");
    strip.id = "e2e-marks";
    strip.style.cssText =
      "position:fixed;top:8px;left:8px;z-index:99999;display:flex;gap:8px;padding:8px;background:var(--dag-color-paper);filter:grayscale(1)";
    for (const s of all) {
      const svg = document.querySelector(`[data-dag-task-menu-status="${s}"] .dag-task-glyph`)!.cloneNode(true) as SVGElement;
      svg.setAttribute("data-e2e-mark", s);
      svg.style.color = "var(--dag-color-ink)";
      strip.append(svg);
    }
    document.body.append(strip);
  }, states);
  await page.keyboard.press("Escape");
  const shots = await Promise.all(states.map((s) => page.locator(`[data-e2e-mark="${s}"]`).screenshot()));
  for (const s of shots) expect(s.length).toBeGreaterThan(0);
  expect(new Set(shots.map((b) => b.toString("base64"))).size).toBe(states.length);
});

test("the read-only view draws a task's state, date and who, and nothing to change them with", async ({ page }) => {
  const name = write("seen", "Review the draft", ["kind: task", "state: in-progress", `due: ${day(0)}`, "who: codex"]);
  await page.goto(`/?view=1&note=${name}`);
  await ready(page);
  await expect(page.locator('[data-dag-taskline="in-progress"]')).toContainText("Today");
  /* Who it is handed to (#716). */
  await expect(page.locator('[data-dag-taskline-who="codex"]')).toHaveText("for codex");
  await expect(page.locator("[data-dag-taskbar-status]")).toHaveCount(0);
});

test("a task's card on a board changes the task's file", async ({ page }) => {
  const name = write("carded", "Ship the pricing page", ["kind: task", "state: in-progress"]);
  const id = await idOf(page, name);
  const board = path.join(dir, "board.board.md");
  fs.writeFileSync(
    board,
    `---\ntitle: Launch\n---\n\n\`\`\`md {#t1 x=0 y=0 w=360}\n![Ship the pricing page](dag:${id})\n\`\`\`\n`,
  );
  await page.goto(`/?board=${folder}/board`);
  await ready(page);
  const card = page.locator(`[data-dag-embed="${id}"][data-dag-embed-kind="task"]`);
  await expect(card).toHaveAttribute("data-dag-embed-task", "in-progress");
  await card.locator("[data-dag-task-status]").click();
  await expect.poll(() => read("carded")).toContain("\nstate: done\n");
  await expect(card).toHaveAttribute("data-dag-embed-task", "done");
  /* The press was the button's: the board's own file is untouched, and nothing was selected. */
  expect(fs.readFileSync(board, "utf8")).toContain("```md {#t1 x=0 y=0 w=360}");
  await expect(page.locator("[data-dag-selected]")).toHaveCount(0);
});

test("a sidebar row dropped on the canvas places that task's card where it was let go", async ({ page }) => {
  const name = write("dropped", "Write the onboarding copy", ["kind: task", "state: todo"]);
  const id = await idOf(page, name);
  const board = path.join(dir, "board.board.md");
  fs.writeFileSync(board, "---\ntitle: Launch\n---\n\n```md {#intro x=0 y=0 w=320}\n# Launch\n```\n");
  await page.goto(`/?board=${folder}/board`);
  await ready(page);
  await openSidebar(page);
  /* The open board's folder is opened for it, so the row is there to take. */
  const row = page.locator(`[data-dag-sidebar-file="${name}"]`);
  await expect(row).toHaveAttribute("data-dag-sidebar-task", "todo");

  const from = (await row.boundingBox())!;
  const canvas = (await page.locator(".dag-viewport").boundingBox())!;
  await page.mouse.move(from.x + 30, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 70, from.y + 20, { steps: 4 });
  await page.mouse.move(canvas.x + canvas.width * 0.6, canvas.y + canvas.height * 0.6, { steps: 12 });
  await expect(page.locator(".dag-viewport[data-dag-drop-file]")).toBeVisible();
  await page.mouse.up();
  await expect.poll(() => fs.readFileSync(board, "utf8")).toContain(`![Write the onboarding copy](dag:${id})`);
  await expect(page.locator(`[data-dag-embed="${id}"][data-dag-embed-kind="task"]`)).toBeVisible();
  /* A card that only embeds a document opens no panel over itself. */
  await expect(page.locator("[data-dag-inspector]")).toHaveCount(0);
});

test("the sidebar counts open tasks, opens This week, and a row's menu makes a note a task", async ({ page }) => {
  write("counted", "Open one", ["kind: task", "state: todo"]);
  const plain = write("plainrow", "Just a note");
  await page.goto(`/?note=${plain}`);
  await ready(page);
  await openSidebar(page);
  await expect(page.locator("[data-dag-sidebar-tasks-open]")).toBeVisible();

  const row = page.locator(`[data-dag-sidebar-file="${plain}"]`);
  await expect(row).not.toHaveAttribute("data-dag-sidebar-task", /.+/);
  await row.click({ button: "right" });
  await page.locator('[data-dag-sidebar-menu-item="turn-task"]').click();
  /* A note made a task lands in Inbox, with the vault's next number (#716). */
  await expect.poll(() => read("plainrow")).toMatch(/\nkind: task\nnumber: \d+\nstate: inbox\n---\n/);
  await expect(row).toHaveAttribute("data-dag-sidebar-task", "inbox");

  /* The module opens on This week (#726), and the row of that place is the current one (#724). */
  await page.locator("[data-dag-sidebar-tasks]").click();
  await expect(page).toHaveURL(/tasks=week/);
  await expect(page.locator('[data-dag-sidebar-task-place="week"]')).toHaveAttribute("aria-current", "page");
  await expect(page.locator("[data-dag-sidebar-tasks]")).not.toHaveAttribute("aria-current", /.+/);
});

/** Make `leaf` a task through the route an agent's tool uses, and the number the vault gave it. */
async function numbered(page: Page, name: string): Promise<number> {
  const res = await page.request.post("/__board/task", { data: { name, kind: "task", state: "todo" } });
  expect(res.ok()).toBe(true);
  const { task } = (await res.json()) as { task: { number?: number } | null };
  expect(task?.number).toBeGreaterThan(0);
  return task!.number!;
}

test("#31 in a note opens the task carrying it, and the task's page lists the note under what links here", async ({ page }) => {
  const target = write("numbered", "Renew the certificate");
  const number = await numbered(page, target);
  /* The number went on the line under the kind, and the count went with it (#716). */
  expect(read("numbered")).toBe(
    `---\ntitle: "Renew the certificate"\nkind: task\nnumber: ${number}\nstate: todo\n---\nWhat it is about.\n`,
  );
  const linker = write("asks", "Ops log", [], `Blocked on #${number} until Friday.\n`);
  await page.goto(`/?note=${linker}`);
  await ready(page);

  const link = page.locator(`[data-dag-task-ref="${number}"]`).first();
  await expect(link).toHaveText(`#${number}`);
  await expect(link).toHaveAttribute("title", `#${number} Renew the certificate`);
  await link.click();
  await expect(page).toHaveURL(/numbered/);
  await ready(page);
  await expect(page.locator(`[data-dag-details] [data-dag-taskbar-number="${number}"]`)).toHaveText(`#${number}`);
  await expect(page.locator("[data-dag-details] [data-dag-linked-from-row]")).toContainText("Ops log", {
    timeout: 15_000,
  });
  /* Following it wrote nothing: the note still says `#31`, not an id. */
  expect(read("asks")).toBe(`---\ntitle: "Ops log"\n---\nBlocked on #${number} until Friday.\n`);
});

test("#31 typed into Search is the task carrying it, and Enter opens it", async ({ page }) => {
  const target = write("found", "Rotate the keys");
  const number = await numbered(page, target);
  const plain = write("start", "Somewhere to start");
  await page.goto(`/?note=${plain}`);
  await ready(page);
  await openSearch(page);
  const box = page.locator("[data-dag-search-input]");
  await box.fill(`#${number}`);
  await expect(page.locator(`[data-dag-search-numbered="${number}"] [data-dag-search-task="${target}"]`)).toContainText(
    "Rotate the keys",
  );
  await box.press("Enter");
  await expect(page).toHaveURL(/found/);
  await expect(page.locator(`[data-dag-taskbar-number="${number}"]`)).toBeVisible();

  /* A number no task carries says so, and opens nothing. */
  await openSearch(page);
  await box.fill("#999999999");
  await expect(page.locator("[data-dag-search-task-none]")).toContainText("No task is #999999999");
});

test("a sub-task and a blocker are picked from a row's menu, the parent counts and the row says Blocked by, and a loop is refused in words", async ({
  page,
}) => {
  /* The server says no to the loop below, and Chromium prints the 400 it answered. */
  expected = [/status of 400/];
  /* Its title is this test's own: the picker finds by title across the whole vault. */
  const title = `Interview customers ${folder}`;
  const parent = write("parent", title);
  const first = write("first", "Book the calls");
  const second = write("second", "Draft the questions");
  const waiter = write("waiter", "Write up what was heard");
  const blocker = write("blocker", "Hold the interviews");
  const [p, a] = [await numbered(page, parent), await numbered(page, first)];
  await numbered(page, second);
  await numbered(page, waiter);
  const x = await numbered(page, blocker);
  const parentText = read("parent");
  await tasksPage(page, parent);

  const relate = async (name: string, relation: "parent" | "blocked-by", typed: string) => {
    await page.locator(`[data-dag-task-row="${name}"]`).click({ button: "right", position: { x: 200, y: 10 } });
    await page.locator(`[data-dag-task-menu-relation="${relation}"]`).click();
    const field = page.locator("[data-dag-taskpick-field]");
    await expect(field).toBeFocused();
    await field.fill(typed);
  };
  const count = page.locator(`[data-dag-task-row="${parent}"] [data-dag-task-subtasks]`);

  /* By number: the row the number finds, clicked. */
  await relate(first, "parent", `#${p}`);
  await page.locator(`[data-dag-taskpick="${p}"]`).click();
  await expect(page.locator("[data-dag-taskpick-dialog]")).toHaveCount(0);
  await expect.poll(() => read("first")).toContain(`\nparent: ${p}\n`);
  await expect(count).toHaveText("0 of 1");
  /* By title: Enter takes the first task found. */
  await relate(second, "parent", title);
  await page.keyboard.press("Enter");
  await expect.poll(() => read("second")).toContain(`\nparent: ${p}\n`);
  await expect(count).toHaveText("0 of 2");

  /* The count follows the sub-tasks' states — a cancelled one counts in neither — and never writes the parent. */
  await page.locator(`[data-dag-task-row="${first}"] [data-dag-task-status]`).click();
  await expect(count).toHaveText("1 of 2");
  await page.locator(`[data-dag-task-row="${second}"]`).click({ button: "right", position: { x: 200, y: 10 } });
  await page.locator('[data-dag-task-menu-status="cancelled"]').click();
  await expect(count).toHaveText("1 of 1");
  expect(read("parent")).toBe(parentText);

  /* Blocked by, in words, until the blocker is finished — with no write to the blocked file. */
  await relate(waiter, "blocked-by", `${x}`);
  await page.locator(`[data-dag-taskpick="${x}"]`).click();
  const blocked = page.locator(`[data-dag-task-row="${waiter}"] [data-dag-task-blocked]`);
  await expect(blocked).toHaveText(`Blocked by #${x}`);
  const waiting = read("waiter");
  expect(waiting).toContain(`\nblocked-by: ${x}\n`);
  await page.locator(`[data-dag-task-row="${blocker}"] [data-dag-task-status]`).click();
  await expect(blocked).toHaveCount(0);
  expect(read("waiter")).toBe(waiting);

  /* A task cannot be its own parent through a chain: the picker says why, and stays up. */
  await relate(parent, "parent", `#${a}`);
  await page.locator(`[data-dag-taskpick="${a}"]`).click();
  await expect(page.locator("[data-dag-taskpick-problem]")).toHaveText(
    `#${p} cannot be a sub-task of #${a}: #${a} is a sub-task of #${p}.`,
  );
  expect(read("parent")).toBe(parentText);
  await page.keyboard.press("Escape");

  /* The parent trashed, the sub-task is still a task, and its page says the parent is gone. */
  expect((await page.request.post("/__board/delete", { data: { name: parent, kind: "note" } })).ok()).toBe(true);
  await page.goto(`/?note=${second}`);
  await ready(page);
  await expect(page.locator('[data-dag-taskbar-parent="gone"]').first()).toHaveText(
    `Its parent, #${p}, is gone: it was moved to the trash or is not in this vault.`,
  );
});

test("the seven states: each one is in the menu with its key, is written to the file, and reads back", async ({ page }) => {
  const name = write("seven", "Cut the release", ["kind: task", "state: inbox"]);
  await tasksPage(page, name);
  /* Done and Cancelled fold to their headings in All tasks (#723); open both, so a task that moves
     into either is a row the loop can press again. */
  await page.locator('[data-dag-tasks-twisty="done"]').click();
  await page.locator('[data-dag-tasks-twisty="cancelled"]').click();
  const states = ["inbox", "backlog", "todo", "in-progress", "in-review", "done", "cancelled"];
  const labels = ["Inbox", "Backlog", "Todo", "In progress", "In review", "Done", "Cancelled"];
  for (const [i, state] of states.entries()) {
    const row = page.locator(`[data-dag-task-row="${name}"]`);
    await row.click({ button: "right", position: { x: 200, y: 10 } });
    const item = page.locator(`[data-dag-task-menu-status="${state}"]`);
    await expect(item).toContainText(labels[i]!);
    await expect(item).toContainText(String(i + 1));
    await page.keyboard.press(String(i + 1));
    await expect.poll(() => read("seven")).toContain(`\nstate: ${state}\n`);
    await expect(page.locator(`[data-dag-task-row="${name}"] [data-dag-task-status]`)).toHaveAttribute(
      "data-dag-task-status",
      state,
    );
  }
  /* A state the app does not know reads as Inbox, and its line is left as it was. Written by hand, and
     read by a page that has no write of its own pending. */
  fs.writeFileSync(noteFile("seven"), read("seven").replace(/\nstate: cancelled\n/, "\nstate: someday\n"));
  await tasksPage(page, name);
  await expect(page.locator(`[data-dag-tasks-group="inbox"] [data-dag-task-row="${name}"]`)).toBeVisible({ timeout: 15_000 });
  expect(read("seven")).toContain("\nstate: someday\n");
});

test("a note with only a status is a note, and opening it writes nothing", async ({ page }) => {
  /* What a task was before #716: a plain note now, untouched, and on no Tasks page. */
  const old = write("old", "Pay the rent", ["status: todo", `due: ${day(1)}`]);
  const anchor = write("anchor", "Something to wait for", ["kind: task", "state: todo"]);
  const before = read("old");
  await tasksPage(page, anchor);
  await expect(page.locator(`[data-dag-task-row="${old}"]`)).toHaveCount(0);
  await page.goto(`/?note=${old}`);
  await ready(page);
  await expect(page.locator("[data-dag-taskbar]")).toHaveCount(0);
  expect(read("old")).toBe(before);
});
