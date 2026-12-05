import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { auditContrast } from "./contrast";
import { expect, test, type Locator, type Page } from "./fixture";
import { openSidebar } from "./sidebar";
import { plusDays, plusWeeks, weekDays, weekHolding } from "../src/note/week";

/**
 * *This week* (#726): the first place of the Tasks module, its four bands, the answers a carried row
 * offers, and planning in place with *Pull from Todo*.
 *
 * **Every test is in a vault of its own** (`graph.spec.ts`'s way): the page lists the whole vault and
 * has no filter, and its header counts it, so another worker's task would be one of this test's.
 *
 * **The page's clock is fixed on a day of the real week**, a Monday unless the test says another. A
 * line of a task's log is the server's to write, from its own clock, and the day a task was finished
 * is read off that line: a page pinned to another year would be asked about a week the server never
 * wrote in.
 */

const now = new Date();
const REAL = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
/* Weeks start on Monday until Settings says otherwise. */
const WEEK = weekHolding(REAL, 1);
const LAST = plusWeeks(WEEK, -1);
const MONDAY = weekDays(WEEK, 1).first;
const TUESDAY = plusDays(MONDAY, 1);

let id = "";
let root = "";
let made: string[] = [];
let parents: string[] = [];
let problems: string[] = [];

test.beforeEach(({ page }, info) => {
  id = info.testId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(-10);
  made = [];
  parents = [];
  problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
});

test.afterEach(async ({ page }) => {
  /* Off the page first: closing the vault a tab is in sends it elsewhere (`vaults.spec.ts`). */
  await page.goto("about:blank").catch(() => undefined);
  for (const v of made) await page.request.post("/api/vaults/close", { data: { id: v, forget: true } }).catch(() => undefined);
  /* Only the temp folders this test made, each named in full. */
  for (const p of parents)
    if (p.startsWith(os.tmpdir()) && p.length > os.tmpdir().length + 1) fs.rmSync(p, { recursive: true, force: true });
  expect(problems, "console output").toEqual([]);
});

const file = (name: string) => path.join(root, `${name}.md`);
const read = (name: string) => fs.readFileSync(file(name), "utf8");

const task = (title: string, lines: string[]) =>
  `---\ntitle: ${JSON.stringify(title)}\nkind: task\n${lines.map((l) => `${l}\n`).join("")}---\n`;

/** A vault of the test's own holding these tasks, and the suite's put back as the one a bare `/` opens. */
async function vault(page: Page, files: Record<string, string>): Promise<string> {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-week-"));
  parents.push(parent);
  const r = await page.request.post("/api/vaults/create", { data: { parent, name: `week${id}` } });
  expect(r.ok(), await r.text()).toBe(true);
  const v = ((await r.json()) as { vault: { id: string; path: string } }).vault;
  made.push(v.id);
  root = v.path;
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(file(name), text);
  await page.request.post("/api/vaults/open", { data: { path: BOARDS } });
  return v.id;
}

/** This week on `day`, with these tasks, once the page has them. */
async function weekPage(page: Page, files: Record<string, string>, day = MONDAY) {
  const ws = await vault(page, files);
  await page.clock.setFixedTime(new Date(`${day}T12:00:00`));
  await page.goto(`/?tasks=week&vault=${ws}`);
  await expect(page.locator('[data-dag-tasks="week"]')).toBeVisible({ timeout: 15_000 });
  /* The count is drawn once the list has arrived. */
  await expect(count(page)).toBeVisible({ timeout: 15_000 });
  return ws;
}

const band = (page: Page, name: string) => page.locator(`[data-dag-week-band="${name}"]`);
const rowIn = (page: Page, name: string, task: string) => band(page, name).locator(`[data-dag-task-row="${task}"]`);
const count = (page: Page) => page.locator("[data-dag-week-count]");
const logged = (name: string) => read(name).split("## Log\n")[1] ?? "";

async function rowMenu(page: Page, row: Locator, entry: string) {
  await row.hover();
  await row.locator("[data-dag-task-more]").click();
  await page.locator(`[data-dag-task-menu] [data-dag-week-menu="${entry}"]`).click();
}

test("on a Monday, two unfinished tasks of last week are first, each saying how long, and Keep moves one and logs it", {
  tag: "@smoke",
}, async ({ page }) => {
  await weekPage(page, {
    printer: task("Order the printer", ["state: todo", `week: ${LAST}`]),
    invoice: task("Send the invoice", ["state: in-progress", `week: ${LAST}`]),
    planned: task("Draft the page", ["state: todo", `week: ${WEEK}`]),
  });

  /* First on the page, above Today. */
  await expect(page.locator("[data-dag-week-band]").first()).toHaveAttribute("data-dag-week-band", "carried");
  await expect(band(page, "carried").locator("[data-dag-task-row]")).toHaveCount(2);
  for (const name of ["printer", "invoice"])
    await expect(rowIn(page, "carried", name).locator("[data-dag-task-plan]")).toHaveText("Carried from last week");
  await expect(rowIn(page, "left", "planned")).toBeVisible();
  await expect(count(page)).toHaveText("0 of 3 done");
  /* Read, never written. */
  expect(read("printer")).not.toContain("## Log");

  await rowIn(page, "carried", "printer").locator('[data-dag-week-answer="keep"]').click();
  await expect(rowIn(page, "left", "printer")).toBeVisible();
  await expect.poll(() => read("printer")).toContain(`\nweek: ${WEEK}\n`);
  await expect.poll(() => logged("printer")).toMatch(/^- [\d-]+ [\d:]+ {2}Moved to the week of \d+ \w{3} \d{4}\n$/);
  await expect(band(page, "carried").locator("[data-dag-task-row]")).toHaveCount(1);
});

test("a carried row sent to Backlog or cancelled leaves the week, each answer a line of its log with an Undo", async ({
  page,
}) => {
  await weekPage(page, {
    printer: task("Order the printer", ["state: todo", `week: ${LAST}`]),
    invoice: task("Send the invoice", ["state: todo", `week: ${LAST}`]),
  });

  await rowIn(page, "carried", "printer").locator('[data-dag-week-answer="backlog"]').click();
  await expect.poll(() => read("printer")).toContain("\nstate: backlog\n");
  await expect.poll(() => read("printer")).not.toMatch(/\nweek:/);
  /* One answer, one line: the state, and no second one for the week. */
  await expect.poll(() => logged("printer")).toMatch(/^- [\d-]+ [\d:]+ {2}Todo to Backlog\n$/);
  await expect(page.locator('[data-dag-task-row="printer"]')).toHaveCount(0);
  const notice = page.locator("[data-dag-tasks-notice]");
  await expect(notice).toContainText("Sent to Backlog: Order the printer");
  await notice.locator("[data-dag-tasks-notice-undo]").click();
  await expect(rowIn(page, "carried", "printer")).toBeVisible();
  await expect.poll(() => read("printer")).toContain(`\nweek: ${LAST}\n`);
  await expect.poll(() => read("printer")).toContain("\nstate: todo\n");
  await expect.poll(() => logged("printer")).toMatch(/^- [^\n]+ {2}Todo to Backlog\n- [^\n]+ {2}Backlog to Todo\n$/);

  await rowIn(page, "carried", "invoice").locator('[data-dag-week-answer="cancel"]').click();
  await expect.poll(() => read("invoice")).toContain("\nstate: cancelled\n");
  await expect.poll(() => logged("invoice")).toMatch(/Todo to Cancelled\n$/);
  await expect(page.locator('[data-dag-task-row="invoice"]')).toHaveCount(0);
  await expect(notice).toContainText("Cancelled: Send the invoice");

  /* The last one answered takes the band with it. */
  await rowIn(page, "carried", "printer").locator('[data-dag-week-answer="keep"]').click();
  await expect(band(page, "carried")).toHaveCount(0);
});

test("a row picked for today yesterday and not finished is under Left this week, and its menu picks it and puts it back", async ({
  page,
}) => {
  await weekPage(page, { note: task("Send the release note", ["state: todo", `week: ${WEEK}`, `day: ${MONDAY}`]) }, TUESDAY);

  await expect(rowIn(page, "left", "note")).toBeVisible();
  await expect(band(page, "today").locator("[data-dag-task-row]")).toHaveCount(0);

  await rowMenu(page, rowIn(page, "left", "note"), "today");
  await expect(rowIn(page, "today", "note")).toBeVisible();
  await expect.poll(() => read("note")).toContain(`\nday: ${TUESDAY}\n`);

  await rowMenu(page, rowIn(page, "today", "note"), "putback");
  await expect(rowIn(page, "left", "note")).toBeVisible();
  await expect.poll(() => read("note")).not.toMatch(/\nday:/);
  await expect.poll(() => read("note")).toContain(`\nweek: ${WEEK}\n`);

  /* Out of the week, which its log says, and the week is empty. */
  await rowMenu(page, rowIn(page, "left", "note"), "out");
  await expect(page.locator("[data-dag-week-empty]")).toBeVisible();
  await expect.poll(() => logged("note")).toMatch(/Taken out of the week of [^\n]+\n$/);
});

test("finishing a task moves it to Done this week with the day, and the header's count and bar follow", async ({ page }) => {
  await weekPage(page, {
    first: task("Order the printer", ["state: todo", `week: ${WEEK}`]),
    second: task("Send the invoice", ["state: todo", `week: ${WEEK}`]),
    old: task("Book the room", ["state: todo", `week: ${LAST}`]),
  });
  const bar = page.getByRole("progressbar", { name: "Done this week" });
  await expect(count(page)).toHaveText("0 of 3 done");
  await expect(bar).toHaveAttribute("aria-valuenow", "0");

  const row = rowIn(page, "left", "first");
  await row.locator("[data-dag-task-status]").click();
  await expect(count(page)).toHaveText("1 of 3 done");
  await expect(bar).toHaveAttribute("aria-valuenow", "1");
  /* The row stays where it was, with its Undo, until the toast goes. */
  await expect(row).toHaveAttribute("data-done", "");
  await page.locator('[data-dag-task-toast="first"] [data-dag-toast-dismiss]').click();

  const done = rowIn(page, "done", "first");
  await expect(done).toBeVisible();
  await expect.poll(() => logged("first")).toMatch(/Todo to Done\n$/);
  const day = /- ([\d-]+) [\d:]+ {2}Todo to Done/.exec(read("first"))![1]!;
  await expect(done.locator("[data-dag-week-finished]")).toHaveAttribute("data-dag-week-finished", day);
  await expect(done.locator("[data-dag-week-finished] [title]")).toHaveAttribute("title", /^Finished /);

  /* A carried task finished this week stays and counts. */
  await rowIn(page, "carried", "old").locator("[data-dag-task-status]").click();
  await expect(count(page)).toHaveText("2 of 3 done");
  await page.locator('[data-dag-task-toast="old"] [data-dag-toast-dismiss]').click();
  await expect(rowIn(page, "done", "old")).toBeVisible();
  await expect(band(page, "carried")).toHaveCount(0);
  await expect(bar).toHaveAttribute("aria-valuenow", "2");
});

test("a page left open over Sunday night reads Monday's week without being touched", async ({ page }) => {
  const ws = await vault(page, { bank: task("Call the bank", ["state: todo", `week: ${LAST}`]) });
  /* A running clock, a day before the real week begins: its timers can be moved on. */
  await page.clock.install({ time: new Date(`${plusDays(MONDAY, -1)}T12:00:00`) });
  await page.goto(`/?tasks=week&vault=${ws}`);
  await expect(rowIn(page, "left", "bank")).toBeVisible({ timeout: 15_000 });
  await expect(band(page, "carried")).toHaveCount(0);

  await page.clock.fastForward("24:00:00");
  await expect(rowIn(page, "carried", "bank")).toBeVisible();
});

test("a week with nothing planned says so; Pull from Todo opens Todo beside it, and a task made here lands in both", async ({
  page,
}) => {
  await weekPage(page, {
    waiting: task("Water the plants", ["state: todo"]),
    later: task("Learn the accordion", ["state: backlog"]),
  });
  const empty = page.locator("[data-dag-week-empty]");
  await expect(empty).toContainText("Nothing planned this week");
  await expect(count(page)).toHaveText("Nothing planned");

  await empty.locator("[data-dag-week-pull]").click();
  const todo = page.locator("[data-dag-week-todo]");
  await expect(todo.locator("[data-dag-task-row]")).toHaveCount(1);
  await rowMenu(page, todo.locator('[data-dag-task-row="waiting"]'), "bring");
  await expect(rowIn(page, "left", "waiting")).toBeVisible();
  await expect.poll(() => read("waiting")).toContain(`\nweek: ${WEEK}\n`);
  await expect.poll(() => logged("waiting")).toMatch(/Planned for the week of [^\n]+\n$/);
  await expect(todo).toContainText("Nothing waits in Todo.");
  await expect(band(page, "left").locator("[data-dag-week-waiting]")).toHaveText("None waiting");

  const box = page.locator('[data-dag-task-add="todo"]');
  await box.fill("Call the landlord");
  await box.press("Enter");
  const made = path.join(root, "Tasks", "Call the landlord.md");
  await expect.poll(() => (fs.existsSync(made) ? fs.readFileSync(made, "utf8") : "")).toContain(`\nweek: ${WEEK}\n`);
  expect(fs.readFileSync(made, "utf8")).toContain("\nstate: todo\n");
  await expect(band(page, "left").locator("[data-dag-task-row]")).toHaveCount(2);

  await todo.locator("[data-dag-week-todo-close]").click();
  await expect(todo).toHaveCount(0);
});

test("This week is where the module opens, and the sidebar's places go to the whole list and back", async ({ page }) => {
  const ws = await weekPage(page, { one: task("Order the printer", ["state: todo", `week: ${WEEK}`]) });
  await expect(page.locator('[data-dag-tasks="week"]')).toBeVisible();
  /* Always a list: no board to switch to. */
  await page.locator("[data-dag-tasks-display-button]").click();
  await expect(page.locator("[data-dag-tasks-layout]")).toHaveCount(0);
  await page.keyboard.press("Escape");

  /* Each place is a row in the sidebar (#724), one press away. */
  await openSidebar(page);
  await page.locator('[data-dag-sidebar-task-place="all"]').click();
  await expect(page).toHaveURL(/tasks=1/);
  await expect(page.locator('[data-dag-task-row="one"]')).toBeVisible();
  await expect(page.locator('[data-dag-sidebar-task-place="all"]')).toHaveAttribute("aria-current", "page");
  await page.locator('[data-dag-sidebar-task-place="week"]').click();
  await expect(page).toHaveURL(/tasks=week/);
  await expect(page.locator('[data-dag-sidebar-task-place="week"]')).toHaveAttribute("aria-current", "page");

  /* From another page, the module's row in the sidebar opens it. */
  await page.goto(`/?note=one&vault=${ws}`);
  await openSidebar(page);
  await page.locator("[data-dag-sidebar-tasks]").click();
  await expect(page).toHaveURL(/tasks=week/);
  await expect(page.locator('[data-dag-tasks="week"]')).toBeVisible();
});

test("the count beside This week in the sidebar follows the task index, without a reload", async ({ page }) => {
  await weekPage(page, { one: task("Order the printer", ["state: todo", `week: ${WEEK}`]) });
  await openSidebar(page);
  const badge = page.locator('[data-dag-sidebar-task-count="week"]');
  await expect(badge).toHaveText("1");

  /* Made here, it lands in Todo and in this week, and the row's count with it. */
  const box = page.locator('[data-dag-task-add="todo"]');
  await box.fill("Call the landlord");
  await box.press("Enter");
  await expect(badge).toHaveText("2");
});

test("the keyboard reaches the answers and Pull from Todo, with a ring on each", async ({ page }) => {
  await weekPage(page, {
    old: task("Order the printer", ["state: todo", `week: ${LAST}`]),
    waiting: task("Water the plants", ["state: todo"]),
  });
  const ringed = (el: Locator) => el.evaluate((n) => n === document.activeElement && n.matches(":focus-visible"));

  await page.locator('[data-dag-task-open="old"]').focus();
  const keep = page.getByRole("button", { name: "Keep: Order the printer" });
  for (let i = 0; i < 6 && !(await ringed(keep)); i++) await page.keyboard.press("Tab");
  expect(await ringed(keep)).toBe(true);
  await page.keyboard.press("Tab");
  expect(await ringed(page.getByRole("button", { name: "Backlog: Order the printer" }))).toBe(true);
  await page.keyboard.press("Tab");
  expect(await ringed(page.getByRole("button", { name: "Cancel: Order the printer" }))).toBe(true);

  /* On to the end of *Left this week*, past the carried row's own more button. */
  const pull = page.locator("[data-dag-week-pull]");
  for (let i = 0; i < 4 && !(await ringed(pull)); i++) await page.keyboard.press("Tab");
  expect(await ringed(pull)).toBe(true);
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-dag-week-todo] [data-dag-task-open="waiting"]')).toBeFocused();
  /* Its menu, by the status key, brings it in; the focus goes with the row. */
  await page.keyboard.press("s");
  await page.locator('[data-dag-week-menu="today"]').press("Enter");
  await expect(page.locator('[data-dag-week-band="today"] [data-dag-task-open="waiting"]')).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-week-todo]")).toHaveCount(0);
  await expect(pull).toBeFocused();
  expect(await ringed(pull)).toBe(true);
});

test("on a phone Todo takes the week's place, and closing it brings the week back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await weekPage(page, {
    old: task("Order the printer", ["state: todo", `week: ${LAST}`]),
    waiting: task("Water the plants", ["state: todo"]),
  });
  await expect(rowIn(page, "carried", "old").locator('[data-dag-week-answer="keep"]')).toBeVisible();
  await page.locator("[data-dag-week-pull]").click();
  await expect(page.locator('[data-dag-week-todo] [data-dag-task-row="waiting"]')).toBeVisible();
  await expect(band(page, "left")).toBeHidden();
  await page.locator("[data-dag-week-todo-close]").click();
  await expect(band(page, "left")).toBeVisible();
  /* Nothing is wider than the window. */
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("the words of every band and of Todo meet contrast in Paper and Paper dark", async ({ page }) => {
  const ws = await weekPage(
    page,
    {
      old: task("Order the printer", ["state: todo", `week: ${LAST}`]),
      picked: task("Draft the page", ["state: todo", `week: ${WEEK}`, `day: ${MONDAY}`]),
      planned: task("Send the invoice", ["state: todo", `week: ${WEEK}`, `due: ${MONDAY}`]),
      waiting: task("Water the plants", ["state: todo"]),
    },
    TUESDAY,
  );
  for (const theme of ["paper", "paper-dark"]) {
    await page.goto(`/?tasks=week&vault=${ws}&theme=${theme}`);
    await page.locator("[data-dag-week-pull]").click();
    await expect(page.locator('[data-dag-week-todo] [data-dag-task-row="waiting"]')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const result = await auditContrast(page, 'main[data-dag-tasks="week"]');
    expect(result.text, `${theme}: text found`).toBeGreaterThan(0);
    expect(result.failures, theme).toEqual([]);
  }
});
