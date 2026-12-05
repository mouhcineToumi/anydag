import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { lineWord } from "./fileline";
import { expect, test, type Page } from "./fixture";
import { suiteVault } from "./vault";

/**
 * The reading column and the property line (#679, decisions 4.0, 4.2 and 5.3). A note, a task, a
 * project and an event read in one column, `--chrome-column` wide and centred in what the page has.
 * Under a file's title its key properties are quiet words with a dot between them, each a control:
 * a fill under the pointer, the focus ring, its menu on a press or on Enter. A word that needs the
 * person is heavy. A change made there writes the property's line of the frontmatter and not a byte
 * else, with the file's `base`, so a write over another writer's change meets the 409 and keeps both.
 *
 * Every file lives in a folder of this check's own, cleaned up by name (`details.spec.ts`).
 */

let folder = "";
const name = (file: string) => `${folder}/${file}`;
const at = (file: string) => path.join(BOARDS, folder, file);
const read = (file: string) => fs.readFileSync(at(file), "utf8");

const TASK =
  "---\ntitle: Write the copy\nkind: task\nnumber: 31\nstate: todo\npriority: medium\n# an agent's comment\nowner-note: keep me\ntags:\n  - writing\n  - launch\n---\nThe landing page.\n\nThe release note.\n";
const LATE = "---\ntitle: Renew the domain\nkind: task\nstate: todo\ndue: 2020-01-06\n---\nBefore it lapses.\n";
const NOTE = "---\ntitle: Field notes\n---\nWhat we heard.\n";

test.beforeEach(async ({ page }, info) => {
  folder = `e2e-fileline-${info.testId.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
  fs.mkdirSync(path.join(BOARDS, folder), { recursive: true });
  fs.writeFileSync(at("copy.note.md"), TASK);
  fs.writeFileSync(at("late.note.md"), LATE);
  fs.writeFileSync(at("notes.note.md"), NOTE);
  const vault = await suiteVault(page.request);
  await expect
    .poll(
      async () => {
        const body = (await (await page.request.get("/__board/list", { params: { vault } })).json()) as { notes: string[] };
        return ["copy", "late", "notes"].every((n) => body.notes.includes(name(n)));
      },
      { timeout: 10_000 },
    )
    .toBe(true);
});
test.afterEach(() => {
  /* A cleanup by name refuses an empty one: it would be the whole vault. */
  if (folder) fs.rmSync(path.join(BOARDS, folder), { recursive: true, force: true });
  folder = "";
});

async function open(page: Page, file: string, width = 1440) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/?note=${name(file)}`);
  await expect(page.locator(`[data-dag-note-view="${name(file)}"][data-dag-ready]`)).toBeVisible({ timeout: 10_000 });
}

const ring = (page: Page, selector: string) => page.locator(selector).evaluate((el) => getComputedStyle(el).boxShadow);

test("a task's status is changed from its word by the keyboard, and only its line of the file changes", {
  tag: "@smoke",
}, async ({ page }) => {
  await open(page, "copy");
  const line = page.locator('.dag-note-view [data-dag-fileline="task"]');
  await expect(line).toBeVisible();

  /* Under the title, in the order the drawing gives: status, priority, project, due, then the tags. */
  const title = await page.locator("[data-dag-note-title]").boundingBox();
  expect((await line.boundingBox())!.y).toBeGreaterThan(title!.y);
  const words = line.locator(".dag-fileline__word");
  await expect(words).toHaveText(["Todo", "Medium", "Project", "Due date", "writing", "launch"]);
  /* A property with no value is its name, quiet; a set one is not. */
  await expect(lineWord(page, "project")).toHaveAttribute("data-unset", "");
  await expect(lineWord(page, "priority")).not.toHaveAttribute("data-unset", "");

  /* The title's Tab reaches the first word, and the ring shows on it. */
  const status = lineWord(page, "status");
  await page.locator("[data-dag-note-title]").focus();
  await page.keyboard.press("Tab");
  await expect(status).toBeFocused();
  expect(await ring(page, ".dag-note-view [data-dag-fileline-status]")).not.toBe("none");

  /* Enter opens Details' own menu, its value checked; a row picked by the keyboard writes it. */
  await page.keyboard.press("Enter");
  await expect(status).toHaveAttribute("aria-expanded", "true");
  const row = page.locator('[data-dag-task-menu-status="in-progress"]');
  await expect(row).toBeVisible();
  await row.focus();
  await page.keyboard.press("Enter");
  await expect(row).toHaveCount(0);
  /* The focus comes back to the word it was opened from. */
  await expect(status).toBeFocused();
  await expect(status).toHaveText("In progress");

  /* The file is what it was but for that one line: the comment, the key nobody here writes, the body.
     (It has a `number:`: a task without one is given one by the server on its first write, #716.)
     A change of state is then logged by the server, its own write after the page's (#717): a
     `## Log` section added at the end, which is the log's and not the line's. */
  const written = TASK.replace("state: todo", "state: in-progress");
  await expect.poll(() => read("copy.note.md"), { timeout: 5_000 }).toContain("\n## Log\n");
  const after = read("copy.note.md");
  expect(after.startsWith(written)).toBe(true);
  expect(after.slice(written.length)).toMatch(/^\n## Log\n- [^\n]* Todo to In progress\n$/);
});

test("a priority taken off from the line writes that line and nothing else", async ({ page }) => {
  await open(page, "copy");
  await lineWord(page, "priority").click();
  await page.locator('[data-dag-task-menu-priority="none"]').click();
  await expect(lineWord(page, "priority")).toHaveText("Priority");
  await expect.poll(() => read("copy.note.md"), { timeout: 5_000 }).toBe(TASK.replace("priority: medium\n", ""));
});

test("a word that needs the person is heavy: a due date that has passed", async ({ page }) => {
  await open(page, "late");
  const due = lineWord(page, "due");
  await expect(due).toHaveAttribute("data-needs", "");
  await expect(lineWord(page, "status")).not.toHaveAttribute("data-needs", "");
  const weight = (selector: string) => page.locator(selector).evaluate((el) => Number(getComputedStyle(el).fontWeight));
  expect(await weight(".dag-note-view [data-dag-fileline-due]")).toBeGreaterThan(
    await weight(".dag-note-view [data-dag-fileline-status]"),
  );
});

test("a word filled under the pointer, and the line written over another writer's change meets the 409 and keeps both", async ({
  page,
}) => {
  await open(page, "copy");
  const priority = lineWord(page, "priority");
  const fill = () => priority.evaluate((el) => getComputedStyle(el).backgroundColor);
  const rest = await fill();
  await priority.hover();
  await expect.poll(fill).not.toBe(rest);

  let refused = 0;
  page.on("response", (r) => {
    if (r.url().includes("/__board/put") && r.status() === 409) refused += 1;
  });
  /* Another writer changes the body while the page cannot hear about it: the line's write is stale. */
  const asked: Promise<void>[] = [];
  let release = () => {};
  const held = new Promise<void>((r) => {
    release = r;
  });
  await page.route("**/__board/get*", (route) => {
    const sent = held.then(() => route.continue());
    asked.push(sent);
    return sent;
  });
  fs.writeFileSync(at("copy.note.md"), TASK.replace("The release note.", "The release note, theirs."));
  await expect.poll(() => asked.length, { timeout: 10_000 }).toBeGreaterThan(0);

  await priority.click();
  await page.locator('[data-dag-task-menu-priority="high"]').click();
  await expect.poll(() => read("copy.note.md"), { timeout: 5_000 }).toContain("\npriority: high\n");
  expect(refused).toBeGreaterThan(0);
  expect(read("copy.note.md")).toContain("The release note, theirs.");
  await expect(page.locator("[data-dag-note-conflict]")).toHaveCount(0);
  release();
  await Promise.all(asked);
  await page.unroute("**/__board/get*");
});

for (const width of [1440, 1024, 390]) {
  test(`the page reads in the column, centred, at ${width} px`, async ({ page }) => {
    await open(page, "notes", width);
    const measure = () =>
      page.locator(".dag-note-view__page").evaluate((el) => {
        const box = el.getBoundingClientRect();
        const view = (el.parentElement as HTMLElement).getBoundingClientRect();
        const css = getComputedStyle(el);
        const left = Number.parseFloat(css.paddingLeft);
        const right = Number.parseFloat(css.paddingRight);
        const column = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--chrome-column"));
        return {
          text: box.width - left - right,
          column,
          before: box.left + left - view.left,
          after: view.right - (box.right - right),
        };
      });
    const m = await measure();
    expect(m.column).toBe(650);
    /* The text is the column where there is room for it, and what there is where there is not. */
    if (width >= 1024) expect(Math.round(m.text)).toBe(650);
    else expect(m.text).toBeLessThan(650);
    /* Centred in what the page has. */
    expect(Math.abs(m.before - m.after)).toBeLessThanOrEqual(1);
    /* The title and the editor's first line start where the column does. */
    const title = (await page.locator("[data-dag-note-title]").boundingBox())!;
    const page_ = (await page.locator(".dag-note-view__page").boundingBox())!;
    expect(Math.abs(title.x - (page_.x + (page_.width - m.text) / 2))).toBeLessThanOrEqual(1);
  });
}

test("at 390 px the line wraps like a sentence and no word on it is under 44 px tall", async ({ page }) => {
  await open(page, "copy", 390);
  const words = page.locator('.dag-note-view [data-dag-fileline="task"] .dag-fileline__word');
  await expect(words.first()).toBeVisible();
  const boxes = await words.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
  expect(boxes.length).toBeGreaterThan(4);
  for (const box of boxes) expect(box.height).toBeGreaterThanOrEqual(44);
  /* More than one row, and every word inside the page. */
  expect(new Set(boxes.map((b) => Math.round(b.top))).size).toBeGreaterThan(1);
  for (const box of boxes) expect(box.right).toBeLessThanOrEqual(390);
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scroll).toBeLessThanOrEqual(390);
});
